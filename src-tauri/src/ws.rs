use crate::config;
use crate::db::LocalDb;
use chrono::Utc;
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::sync::Mutex;
use tokio::task::JoinHandle;
use tokio_tungstenite::tungstenite::Message;

pub struct WsManager {
    handle: Mutex<Option<JoinHandle<()>>>,
}

impl WsManager {
    pub fn new() -> Self {
        Self {
            handle: Mutex::new(None),
        }
    }

    pub async fn stop(&self, app: &AppHandle) {
        let mut guard = self.handle.lock().await;
        if let Some(h) = guard.take() {
            h.abort();
        }
        let _ = app.emit(
            "agentmail:ws-status",
            json!({ "status": "disconnected", "detail": "Stopped by user" }),
        );
    }

    pub async fn start(
        &self,
        app: AppHandle,
        db: Arc<LocalDb>,
        inbox_ids: Vec<String>,
    ) -> Result<(), String> {
        self.stop(&app).await;

        let cfg = config::load_config();
        let (api_key, _) = config::resolve_api_key(&cfg);
        if api_key.is_empty() {
            let _ = app.emit(
                "agentmail:ws-status",
                json!({ "status": "offline", "detail": "No API key configured" }),
            );
            return Err("No API key configured".to_string());
        }

        let ws_url = format!(
            "{}?api_key={}",
            cfg.ws_url.trim_end_matches('/'),
            urlencoding::encode(&api_key)
        );

        let task = tokio::spawn(async move {
            let mut backoff_secs = 2u64;
            loop {
                let _ = app.emit(
                    "agentmail:ws-status",
                    json!({ "status": "connecting", "detail": "Connecting to wss://ws.agentmail.to/v0" }),
                );

                match tokio_tungstenite::connect_async(&ws_url).await {
                    Ok((ws_stream, _)) => {
                        backoff_secs = 2;
                        let _ = app.emit(
                            "agentmail:ws-status",
                            json!({ "status": "live", "detail": format!("Subscribed to {} inbox(es)", inbox_ids.len()) }),
                        );

                        let (mut write, mut read) = ws_stream.split();
                        let sub = json!({
                            "type": "subscribe",
                            "inbox_ids": inbox_ids
                        });
                        if let Err(e) = write.send(Message::Text(sub.to_string().into())).await {
                            let _ = app.emit(
                                "agentmail:ws-status",
                                json!({ "status": "error", "detail": format!("Subscribe failed: {}", e) }),
                            );
                        }

                        while let Some(msg_res) = read.next().await {
                            match msg_res {
                                Ok(Message::Text(txt)) => {
                                    let parsed: Value = serde_json::from_str(&txt)
                                        .unwrap_or_else(|_| json!({ "raw": txt.to_string() }));
                                    let event_type = parsed
                                        .get("event_type")
                                        .or_else(|| parsed.get("type"))
                                        .and_then(|v| v.as_str())
                                        .unwrap_or("event")
                                        .to_string();
                                    let inbox_id = parsed
                                        .get("message")
                                        .and_then(|m| m.get("inbox_id"))
                                        .or_else(|| parsed.get("thread").and_then(|t| t.get("inbox_id")))
                                        .or_else(|| parsed.get("inbox_id"))
                                        .and_then(|v| v.as_str())
                                        .map(|s| s.to_string());

                                    let envelope = json!({
                                        "received_at": Utc::now().to_rfc3339(),
                                        "event_type": event_type,
                                        "inbox_id": inbox_id,
                                        "payload": parsed
                                    });

                                    let _ = db.append_event(
                                        &event_type,
                                        inbox_id.as_deref(),
                                        &envelope,
                                    );
                                    let _ = app.emit("agentmail:ws-event", &envelope);
                                }
                                Ok(Message::Ping(p)) => {
                                    let _ = write.send(Message::Pong(p)).await;
                                }
                                Ok(Message::Close(_)) => break,
                                Err(e) => {
                                    let _ = app.emit(
                                        "agentmail:ws-status",
                                        json!({ "status": "reconnecting", "detail": format!("Stream error: {}", e) }),
                                    );
                                    break;
                                }
                                _ => {}
                            }
                        }
                    }
                    Err(e) => {
                        let _ = app.emit(
                            "agentmail:ws-status",
                            json!({ "status": "reconnecting", "detail": format!("Retrying in {}s: {}", backoff_secs, e) }),
                        );
                    }
                }

                tokio::time::sleep(std::time::Duration::from_secs(backoff_secs)).await;
                backoff_secs = (backoff_secs * 2).min(30);
            }
        });

        let mut guard = self.handle.lock().await;
        *guard = Some(task);
        Ok(())
    }
}
