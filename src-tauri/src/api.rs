use crate::config;
use reqwest::{Client, Method};
use serde_json::{json, Value};

pub struct AgentMailApi {
    client: Client,
}

impl AgentMailApi {
    pub fn new() -> Self {
        let client = Client::builder()
            .user_agent("agentmail-local/0.1.0")
            .build()
            .unwrap_or_else(|_| Client::new());
        Self { client }
    }

    fn credentials(&self) -> Result<(String, String), String> {
        let cfg = config::load_config();
        let (key, _) = config::resolve_api_key(&cfg);
        if key.is_empty() {
            return Err("No AgentMail API key configured. Set AGENTMAIL_API_KEY or configure it in Settings.".to_string());
        }
        let base = cfg.api_base_url.trim_end_matches('/').to_string();
        Ok((base, key))
    }

    pub async fn request(
        &self,
        method: Method,
        path: &str,
        body: Option<Value>,
    ) -> Result<Value, String> {
        let (base, key) = self.credentials()?;
        let url = format!("{}{}", base, path);

        let mut req = self
            .client
            .request(method, &url)
            .bearer_auth(&key)
            .header("Accept", "application/json");

        if let Some(b) = body {
            req = req.json(&b);
        }

        let resp = req
            .send()
            .await
            .map_err(|e| format!("Network error calling {}: {}", path, e))?;

        let status = resp.status();
        let text = resp
            .text()
            .await
            .map_err(|e| format!("Failed to read response body: {}", e))?;

        if !status.is_success() {
            return Err(format!("AgentMail API {} ({}): {}", status.as_u16(), path, text));
        }

        if text.trim().is_empty() {
            return Ok(json!({ "ok": true }));
        }

        serde_json::from_str::<Value>(&text)
            .map_err(|e| format!("Invalid JSON from {}: {} ({})", path, e, text))
    }

    pub fn extract_array(val: &Value, keys: &[&str]) -> Vec<Value> {
        if let Some(arr) = val.as_array() {
            return arr.clone();
        }
        for k in keys {
            if let Some(arr) = val.get(*k).and_then(|v| v.as_array()) {
                return arr.clone();
            }
        }
        Vec::new()
    }

    pub async fn list_pods(&self) -> Result<Vec<Value>, String> {
        let v = self.request(Method::GET, "/pods", None).await?;
        Ok(Self::extract_array(&v, &["pods", "items", "data"]))
    }

    pub async fn create_pod(&self, name: &str) -> Result<Value, String> {
        self.request(Method::POST, "/pods", Some(json!({ "name": name })))
            .await
    }

    pub async fn list_inboxes(&self) -> Result<Vec<Value>, String> {
        let v = self.request(Method::GET, "/inboxes?limit=100", None).await?;
        Ok(Self::extract_array(&v, &["inboxes", "items", "data"]))
    }

    pub async fn create_inbox(
        &self,
        username: Option<String>,
        domain: Option<String>,
        display_name: Option<String>,
        pod_id: Option<String>,
    ) -> Result<Value, String> {
        let mut obj = serde_json::Map::new();
        if let Some(u) = username.filter(|s| !s.trim().is_empty()) {
            obj.insert("username".into(), Value::String(u.trim().to_string()));
        }
        if let Some(d) = domain.filter(|s| !s.trim().is_empty()) {
            obj.insert("domain".into(), Value::String(d.trim().to_string()));
        }
        if let Some(n) = display_name.filter(|s| !s.trim().is_empty()) {
            obj.insert("display_name".into(), Value::String(n.trim().to_string()));
        }

        let path = match pod_id.filter(|s| !s.trim().is_empty()) {
            Some(pid) => format!("/pods/{}/inboxes", urlencoding::encode(pid.trim())),
            None => "/inboxes".to_string(),
        };
        self.request(Method::POST, &path, Some(Value::Object(obj)))
            .await
    }

    pub async fn delete_inbox(&self, inbox_id: &str) -> Result<Value, String> {
        let path = format!("/inboxes/{}", urlencoding::encode(inbox_id));
        self.request(Method::DELETE, &path, None).await
    }

    pub async fn list_threads(&self, inbox_id: &str, limit: u32) -> Result<Vec<Value>, String> {
        let path = format!(
            "/inboxes/{}/threads?limit={}",
            urlencoding::encode(inbox_id),
            limit
        );
        let v = self.request(Method::GET, &path, None).await?;
        let mut items = Self::extract_array(&v, &["threads", "items", "data"]);
        for item in &mut items {
            if let Some(map) = item.as_object_mut() {
                map.entry("inbox_id".to_string())
                    .or_insert_with(|| Value::String(inbox_id.to_string()));
            }
        }
        Ok(items)
    }

    pub async fn get_thread(&self, inbox_id: &str, thread_id: &str) -> Result<Value, String> {
        let path = format!(
            "/inboxes/{}/threads/{}",
            urlencoding::encode(inbox_id),
            urlencoding::encode(thread_id)
        );
        self.request(Method::GET, &path, None).await
    }

    pub async fn update_thread_labels(
        &self,
        inbox_id: &str,
        thread_id: &str,
        add_labels: Vec<String>,
        remove_labels: Vec<String>,
    ) -> Result<Value, String> {
        let path = format!(
            "/inboxes/{}/threads/{}",
            urlencoding::encode(inbox_id),
            urlencoding::encode(thread_id)
        );
        self.request(
            Method::PATCH,
            &path,
            Some(json!({
                "add_labels": add_labels,
                "remove_labels": remove_labels
            })),
        )
        .await
    }

    pub async fn delete_thread(&self, inbox_id: &str, thread_id: &str) -> Result<Value, String> {
        let path = format!(
            "/inboxes/{}/threads/{}",
            urlencoding::encode(inbox_id),
            urlencoding::encode(thread_id)
        );
        self.request(Method::DELETE, &path, None).await
    }

    pub async fn send_message(
        &self,
        inbox_id: &str,
        to: Vec<String>,
        cc: Vec<String>,
        subject: &str,
        text: &str,
        html: Option<String>,
        labels: Vec<String>,
    ) -> Result<Value, String> {
        let path = format!("/inboxes/{}/messages/send", urlencoding::encode(inbox_id));
        let mut payload = json!({
            "to": to,
            "subject": subject,
            "text": text,
        });
        if !cc.is_empty() {
            payload["cc"] = json!(cc);
        }
        if let Some(h) = html.filter(|s| !s.trim().is_empty()) {
            payload["html"] = json!(h);
        }
        if !labels.is_empty() {
            payload["labels"] = json!(labels);
        }
        self.request(Method::POST, &path, Some(payload)).await
    }

    pub async fn reply_message(
        &self,
        inbox_id: &str,
        message_id: &str,
        text: &str,
        html: Option<String>,
        labels: Vec<String>,
    ) -> Result<Value, String> {
        let path = format!(
            "/inboxes/{}/messages/{}/reply",
            urlencoding::encode(inbox_id),
            urlencoding::encode(message_id)
        );
        let mut payload = json!({ "text": text });
        if let Some(h) = html.filter(|s| !s.trim().is_empty()) {
            payload["html"] = json!(h);
        }
        if !labels.is_empty() {
            payload["labels"] = json!(labels);
        }
        self.request(Method::POST, &path, Some(payload)).await
    }

    pub async fn list_drafts(&self, inbox_id: &str) -> Result<Vec<Value>, String> {
        let path = format!("/inboxes/{}/drafts?limit=100", urlencoding::encode(inbox_id));
        let v = self.request(Method::GET, &path, None).await?;
        let mut items = Self::extract_array(&v, &["drafts", "items", "data"]);
        for item in &mut items {
            if let Some(map) = item.as_object_mut() {
                map.entry("inbox_id".to_string())
                    .or_insert_with(|| Value::String(inbox_id.to_string()));
            }
        }
        Ok(items)
    }

    pub async fn create_draft(
        &self,
        inbox_id: &str,
        to: Vec<String>,
        subject: &str,
        text: &str,
        in_reply_to: Option<String>,
        send_at: Option<String>,
        labels: Vec<String>,
    ) -> Result<Value, String> {
        let path = format!("/inboxes/{}/drafts", urlencoding::encode(inbox_id));
        let mut payload = json!({
            "to": to,
            "subject": subject,
            "text": text
        });
        if let Some(r) = in_reply_to.filter(|s| !s.trim().is_empty()) {
            payload["in_reply_to"] = json!(r);
        }
        if let Some(sa) = send_at.filter(|s| !s.trim().is_empty()) {
            payload["send_at"] = json!(sa);
        }
        if !labels.is_empty() {
            payload["labels"] = json!(labels);
        }
        self.request(Method::POST, &path, Some(payload)).await
    }

    pub async fn update_draft(
        &self,
        inbox_id: &str,
        draft_id: &str,
        to: Option<Vec<String>>,
        subject: Option<String>,
        text: Option<String>,
        send_at: Option<String>,
    ) -> Result<Value, String> {
        let path = format!(
            "/inboxes/{}/drafts/{}",
            urlencoding::encode(inbox_id),
            urlencoding::encode(draft_id)
        );
        let mut obj = serde_json::Map::new();
        if let Some(t) = to {
            obj.insert("to".into(), json!(t));
        }
        if let Some(s) = subject {
            obj.insert("subject".into(), json!(s));
        }
        if let Some(txt) = text {
            obj.insert("text".into(), json!(txt));
        }
        if let Some(sa) = send_at {
            if sa.trim().is_empty() {
                obj.insert("send_at".into(), Value::Null);
            } else {
                obj.insert("send_at".into(), json!(sa));
            }
        }
        self.request(Method::PATCH, &path, Some(Value::Object(obj)))
            .await
    }

    pub async fn send_draft(&self, inbox_id: &str, draft_id: &str) -> Result<Value, String> {
        let path = format!(
            "/inboxes/{}/drafts/{}/send",
            urlencoding::encode(inbox_id),
            urlencoding::encode(draft_id)
        );
        self.request(Method::POST, &path, Some(json!({}))).await
    }

    pub async fn delete_draft(&self, inbox_id: &str, draft_id: &str) -> Result<Value, String> {
        let path = format!(
            "/inboxes/{}/drafts/{}",
            urlencoding::encode(inbox_id),
            urlencoding::encode(draft_id)
        );
        self.request(Method::DELETE, &path, None).await
    }

    pub async fn list_domains(&self) -> Result<Vec<Value>, String> {
        let v = self.request(Method::GET, "/domains?limit=100", None).await?;
        Ok(Self::extract_array(&v, &["domains", "items", "data"]))
    }

    pub async fn create_domain(&self, domain: &str) -> Result<Value, String> {
        self.request(
            Method::POST,
            "/domains",
            Some(json!({ "domain": domain.trim(), "feedback_enabled": true })),
        )
        .await
    }

    pub async fn verify_domain(&self, domain_id: &str) -> Result<Value, String> {
        let path = format!("/domains/{}/verify", urlencoding::encode(domain_id));
        self.request(Method::POST, &path, Some(json!({}))).await
    }

    pub async fn list_lists(&self) -> Result<Vec<Value>, String> {
        let v = self.request(Method::GET, "/lists", None).await?;
        Ok(Self::extract_array(&v, &["entries", "lists", "items", "data"]))
    }

    pub async fn create_list_entry(
        &self,
        direction: &str,
        list_type: &str,
        entry: &str,
        reason: Option<String>,
    ) -> Result<Value, String> {
        let path = format!(
            "/lists/{}/{}",
            urlencoding::encode(direction),
            urlencoding::encode(list_type)
        );
        let mut payload = json!({ "entry": entry.trim() });
        if let Some(r) = reason.filter(|s| !s.trim().is_empty()) {
            payload["reason"] = json!(r);
        }
        self.request(Method::POST, &path, Some(payload)).await
    }

    pub async fn delete_list_entry(
        &self,
        direction: &str,
        list_type: &str,
        entry: &str,
    ) -> Result<Value, String> {
        let path = format!(
            "/lists/{}/{}/{}",
            urlencoding::encode(direction),
            urlencoding::encode(list_type),
            urlencoding::encode(entry)
        );
        self.request(Method::DELETE, &path, None).await
    }
}
