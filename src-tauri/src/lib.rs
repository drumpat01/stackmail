mod api;
mod cli;
mod config;
mod db;
mod gmail;
mod ws;

use api::AgentMailApi;
use cli::CliRunResult;
use config::{AppConfig, PublicConfigStatus};
use db::{CachedSnapshot, LocalDb, SmartLabelRule};
use gmail::{ExternalConnectResult, ExternalSyncResult};
use serde_json::{json, Value};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, State};
#[cfg(desktop)]
use tauri::Manager;
#[cfg(desktop)]
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
#[cfg(desktop)]
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
#[cfg(desktop)]
use tauri::WindowEvent;
use tauri_plugin_opener::OpenerExt;
use ws::WsManager;

pub struct AppState {
    pub db: Arc<LocalDb>,
    pub api: AgentMailApi,
    pub ws: WsManager,
}

#[tauri::command]
fn get_config_status() -> PublicConfigStatus {
    let cfg = config::load_config();
    let (key, source) = config::resolve_api_key(&cfg);
    let cli_detected = cli::detect_cli_binary(&cfg.cli_path);
    PublicConfigStatus {
        has_api_key: !key.is_empty(),
        api_key_source: source,
        api_key_masked: config::mask_key(&key),
        api_base_url: cfg.api_base_url,
        ws_url: cfg.ws_url,
        cli_path: cfg.cli_path,
        cli_detected,
        theme: cfg.theme,
        inbox_order: cfg.inbox_order,
        font_width: cfg.font_width,
        font_weight: cfg.font_weight,
        font_size: cfg.font_size,
        font_italic: cfg.font_italic,
        body_font: cfg.body_font,
        sidebar_width: cfg.sidebar_width,
        thread_list_width: cfg.thread_list_width,
        drafts_queue_width: cfg.drafts_queue_width,
        cli_height: cfg.cli_height,
        preview_lines: cfg.preview_lines,
        has_gmail: !cfg.gmail_email.trim().is_empty() && !cfg.gmail_app_password.trim().is_empty(),
        gmail_email: cfg.gmail_email,
        gmail_connected_at: cfg.gmail_connected_at,
        gmail_last_uid: cfg.gmail_last_uid,
        has_proton: !cfg.proton_email.trim().is_empty() && !cfg.proton_password.trim().is_empty(),
        proton_email: cfg.proton_email,
        proton_imap_host: cfg.proton_imap_host,
        proton_imap_port: cfg.proton_imap_port,
        proton_smtp_host: cfg.proton_smtp_host,
        proton_smtp_port: cfg.proton_smtp_port,
        proton_connected_at: cfg.proton_connected_at,
        proton_last_uid: cfg.proton_last_uid,
        db_path: config::db_path().to_string_lossy().to_string(),
    }
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn save_app_config(
    api_key: Option<String>,
    api_base_url: Option<String>,
    ws_url: Option<String>,
    cli_path: Option<String>,
    theme: Option<String>,
    inbox_order: Option<Vec<String>>,
    font_width: Option<String>,
    font_weight: Option<u16>,
    font_size: Option<u16>,
    font_italic: Option<bool>,
    body_font: Option<String>,
    sidebar_width: Option<u16>,
    thread_list_width: Option<u16>,
    drafts_queue_width: Option<u16>,
    cli_height: Option<u16>,
    preview_lines: Option<u8>,
) -> Result<PublicConfigStatus, String> {
    let mut cfg: AppConfig = config::load_config();
    if let Some(k) = api_key {
        cfg.api_key = k.trim().to_string();
    }
    if let Some(b) = api_base_url {
        if !b.trim().is_empty() {
            cfg.api_base_url = b.trim().to_string();
        }
    }
    if let Some(w) = ws_url {
        if !w.trim().is_empty() {
            cfg.ws_url = w.trim().to_string();
        }
    }
    if let Some(c) = cli_path {
        cfg.cli_path = c.trim().to_string();
    }
    if let Some(t) = theme {
        if t == "dark" || t == "light" {
            cfg.theme = t;
        }
    }
    if let Some(order) = inbox_order {
        cfg.inbox_order = order;
    }
    if let Some(fw) = font_width {
        if matches!(
            fw.as_str(),
            "regular" | "semi-condensed" | "condensed" | "extra-condensed" | "ultra-condensed"
        ) {
            cfg.font_width = fw;
        }
    }
    if let Some(w) = font_weight {
        if matches!(w, 300 | 400 | 500 | 600 | 700) {
            cfg.font_weight = w;
        }
    }
    if let Some(sz) = font_size {
        cfg.font_size = sz.clamp(11, 18);
    }
    if let Some(it) = font_italic {
        cfg.font_italic = it;
    }
    if let Some(bf) = body_font {
        if matches!(bf.as_str(), "openmono-regular" | "inherit" | "sans") {
            cfg.body_font = bf;
        }
    }
    if let Some(sw) = sidebar_width {
        cfg.sidebar_width = sw.clamp(160, 480);
    }
    if let Some(tw) = thread_list_width {
        cfg.thread_list_width = tw.clamp(220, 680);
    }
    if let Some(dw) = drafts_queue_width {
        cfg.drafts_queue_width = dw.clamp(220, 600);
    }
    if let Some(ch) = cli_height {
        cfg.cli_height = ch.clamp(150, 560);
    }
    if let Some(pl) = preview_lines {
        cfg.preview_lines = pl.min(4);
    }
    config::save_config(&cfg)?;
    Ok(get_config_status())
}

#[tauri::command]
fn load_local_cache(state: State<'_, AppState>) -> Result<CachedSnapshot, String> {
    state.db.load_snapshot()
}

#[tauri::command]
fn search_local_cache(state: State<'_, AppState>, query: String) -> Result<Vec<Value>, String> {
    state.db.search_threads(&query)
}

#[tauri::command]
fn clear_local_cache(state: State<'_, AppState>) -> Result<(), String> {
    state.db.clear_cache()
}

#[tauri::command]
async fn sync_all(state: State<'_, AppState>) -> Result<CachedSnapshot, String> {
    let pods = state.api.list_pods().await.unwrap_or_default();
    let _ = state.db.save_pods(&pods);

    let inboxes = state.api.list_inboxes().await?;
    let _ = state.db.save_inboxes(&inboxes);

    let mut all_threads = Vec::new();
    let mut all_drafts = Vec::new();
    for ibx in &inboxes {
        if let Some(id) = ibx
            .get("inbox_id")
            .or_else(|| ibx.get("email"))
            .and_then(|v| v.as_str())
        {
            if let Ok(mut th) = state.api.list_threads(id, 50).await {
                all_threads.append(&mut th);
            }
            if let Ok(mut dr) = state.api.list_drafts(id).await {
                all_drafts.append(&mut dr);
            }
        }
    }
    let _ = state.db.upsert_threads(&all_threads);
    let _ = state.db.save_drafts(&all_drafts);

    if let Ok(domains) = state.api.list_domains().await {
        let _ = state.db.save_domains(&domains);
    }
    if let Ok(lists) = state.api.list_lists().await {
        let _ = state.db.save_lists("org", &lists);
    }

    state.db.load_snapshot()
}

#[tauri::command]
async fn get_thread_detail(
    state: State<'_, AppState>,
    inbox_id: String,
    thread_id: String,
) -> Result<Value, String> {
    if thread_id.starts_with("gmail_thr_") || thread_id.starts_with("proton_thr_") {
        if let Ok(Some(cached)) = state.db.get_cached_thread_detail(&thread_id) {
            return Ok(cached);
        }
        return Err(format!("Local IMAP thread {} not found in cache", thread_id));
    }
    match state.api.get_thread(&inbox_id, &thread_id).await {
        Ok(val) => {
            let _ = state.db.save_thread_detail(&thread_id, &inbox_id, &val);
            Ok(val)
        }
        Err(err) => {
            if let Ok(Some(cached)) = state.db.get_cached_thread_detail(&thread_id) {
                return Ok(cached);
            }
            Err(err)
        }
    }
}

#[tauri::command]
async fn set_thread_read_state(
    state: State<'_, AppState>,
    inbox_id: String,
    thread_id: String,
    read: bool,
) -> Result<Value, String> {
    let imap_uids = state.db.set_thread_unread(&thread_id, !read)?;

    if thread_id.starts_with("gmail_thr_") {
        let _ = gmail::set_imap_seen_flags("gmail", imap_uids, read).await;
        return Ok(json!({ "ok": true, "provider": "gmail", "read": read }));
    }
    if thread_id.starts_with("proton_thr_") {
        let _ = gmail::set_imap_seen_flags("proton", imap_uids, read).await;
        return Ok(json!({ "ok": true, "provider": "proton", "read": read }));
    }

    let (add_labels, remove_labels) = if read {
        (Vec::new(), vec!["unread".to_string()])
    } else {
        (vec!["unread".to_string()], Vec::new())
    };
    let res = state
        .api
        .update_thread_labels(&inbox_id, &thread_id, add_labels, remove_labels)
        .await?;
    Ok(res)
}

#[tauri::command]
async fn update_thread_labels(
    state: State<'_, AppState>,
    inbox_id: String,
    thread_id: String,
    add_labels: Vec<String>,
    remove_labels: Vec<String>,
) -> Result<Value, String> {
    state
        .api
        .update_thread_labels(&inbox_id, &thread_id, add_labels, remove_labels)
        .await
}

#[tauri::command]
async fn delete_thread(
    state: State<'_, AppState>,
    inbox_id: String,
    thread_id: String,
) -> Result<Value, String> {
    if thread_id.starts_with("gmail_thr_") || thread_id.starts_with("proton_thr_") {
        state.db.delete_thread(&thread_id)?;
        return Ok(json!({ "ok": true, "provider": "imap" }));
    }
    let res = state.api.delete_thread(&inbox_id, &thread_id).await?;
    let _ = state.db.delete_thread(&thread_id);
    Ok(res)
}

#[tauri::command]
async fn send_message(
    state: State<'_, AppState>,
    inbox_id: String,
    to: Vec<String>,
    cc: Vec<String>,
    subject: String,
    text: String,
    html: Option<String>,
    labels: Vec<String>,
) -> Result<Value, String> {
    state
        .api
        .send_message(&inbox_id, to, cc, &subject, &text, html, labels)
        .await
}

#[tauri::command]
async fn reply_message(
    state: State<'_, AppState>,
    inbox_id: String,
    message_id: String,
    text: String,
    html: Option<String>,
    labels: Vec<String>,
) -> Result<Value, String> {
    state
        .api
        .reply_message(&inbox_id, &message_id, &text, html, labels)
        .await
}

#[tauri::command]
async fn create_draft(
    state: State<'_, AppState>,
    inbox_id: String,
    to: Vec<String>,
    subject: String,
    text: String,
    in_reply_to: Option<String>,
    send_at: Option<String>,
    labels: Vec<String>,
) -> Result<Value, String> {
    state
        .api
        .create_draft(&inbox_id, to, &subject, &text, in_reply_to, send_at, labels)
        .await
}

#[tauri::command]
async fn update_draft(
    state: State<'_, AppState>,
    inbox_id: String,
    draft_id: String,
    to: Option<Vec<String>>,
    subject: Option<String>,
    text: Option<String>,
    send_at: Option<String>,
) -> Result<Value, String> {
    state
        .api
        .update_draft(&inbox_id, &draft_id, to, subject, text, send_at)
        .await
}

#[tauri::command]
async fn send_draft(
    state: State<'_, AppState>,
    inbox_id: String,
    draft_id: String,
) -> Result<Value, String> {
    state.api.send_draft(&inbox_id, &draft_id).await
}

#[tauri::command]
async fn delete_draft(
    state: State<'_, AppState>,
    inbox_id: String,
    draft_id: String,
) -> Result<Value, String> {
    state.api.delete_draft(&inbox_id, &draft_id).await
}

#[tauri::command]
async fn create_inbox(
    state: State<'_, AppState>,
    username: Option<String>,
    domain: Option<String>,
    display_name: Option<String>,
    pod_id: Option<String>,
) -> Result<Value, String> {
    state
        .api
        .create_inbox(username, domain, display_name, pod_id)
        .await
}

#[tauri::command]
async fn delete_inbox(state: State<'_, AppState>, inbox_id: String) -> Result<Value, String> {
    state.api.delete_inbox(&inbox_id).await
}

#[tauri::command]
async fn create_pod(state: State<'_, AppState>, name: String) -> Result<Value, String> {
    state.api.create_pod(&name).await
}

#[tauri::command]
async fn create_domain(state: State<'_, AppState>, domain: String) -> Result<Value, String> {
    state.api.create_domain(&domain).await
}

#[tauri::command]
async fn verify_domain(state: State<'_, AppState>, domain_id: String) -> Result<Value, String> {
    state.api.verify_domain(&domain_id).await
}

#[tauri::command]
async fn create_list_entry(
    state: State<'_, AppState>,
    direction: String,
    list_type: String,
    entry: String,
    reason: Option<String>,
) -> Result<Value, String> {
    state
        .api
        .create_list_entry(&direction, &list_type, &entry, reason)
        .await
}

#[tauri::command]
async fn delete_list_entry(
    state: State<'_, AppState>,
    direction: String,
    list_type: String,
    entry: String,
) -> Result<Value, String> {
    state
        .api
        .delete_list_entry(&direction, &list_type, &entry)
        .await
}

#[tauri::command]
fn upsert_smart_label(
    state: State<'_, AppState>,
    rule: SmartLabelRule,
) -> Result<Vec<SmartLabelRule>, String> {
    state.db.upsert_smart_label(&rule)?;
    Ok(state.db.load_snapshot()?.smart_labels)
}

#[tauri::command]
fn delete_smart_label(
    state: State<'_, AppState>,
    id: String,
) -> Result<Vec<SmartLabelRule>, String> {
    state.db.delete_smart_label(&id)?;
    Ok(state.db.load_snapshot()?.smart_labels)
}

#[tauri::command]
async fn run_cli(command: String) -> Result<CliRunResult, String> {
    cli::run_agentmail_cli(command).await
}

#[tauri::command]
async fn connect_gmail(
    email: String,
    app_password: String,
) -> Result<ExternalConnectResult, String> {
    gmail::connect_gmail_cutoff(email, app_password).await
}

#[tauri::command]
fn disconnect_gmail() -> Result<PublicConfigStatus, String> {
    let mut cfg = config::load_config();
    cfg.gmail_email.clear();
    cfg.gmail_app_password.clear();
    cfg.gmail_uid_validity = None;
    cfg.gmail_last_uid = None;
    cfg.gmail_connected_at.clear();
    config::save_config(&cfg)?;
    Ok(get_config_status())
}

#[tauri::command]
async fn sync_gmail(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<ExternalSyncResult, String> {
    let res = gmail::sync_new_gmail(&state.db).await?;
    for thr in &res.new_threads {
        let envelope = json!({
            "received_at": chrono::Utc::now().to_rfc3339(),
            "event_type": "gmail.received",
            "inbox_id": thr.get("inbox_id"),
            "payload": thr
        });
        let _ = state.db.append_event(
            "gmail.received",
            thr.get("inbox_id").and_then(|v| v.as_str()),
            &envelope,
        );
        let _ = app.emit("agentmail:ws-event", &envelope);
    }
    Ok(res)
}

#[tauri::command]
async fn send_gmail_message(
    state: State<'_, AppState>,
    to: Vec<String>,
    cc: Vec<String>,
    subject: String,
    text: String,
    in_reply_to: Option<String>,
    thread_id: Option<String>,
) -> Result<Value, String> {
    let res =
        gmail::send_gmail_smtp(to.clone(), cc, subject.clone(), text.clone(), in_reply_to).await?;

    if let Some(tid) =
        thread_id.filter(|s| s.starts_with("gmail_thr_") || s.starts_with("proton_thr_"))
    {
        if let Ok(Some(mut detail)) = state.db.get_cached_thread_detail(&tid) {
            let cfg = config::load_config();
            let sent_msg = json!({
                "message_id": format!("gmail_sent_{}", chrono::Utc::now().timestamp_millis()),
                "thread_id": tid,
                "inbox_id": cfg.gmail_email,
                "from": cfg.gmail_email,
                "to": to,
                "subject": subject,
                "text": text,
                "timestamp": chrono::Utc::now().to_rfc3339(),
                "provider": "gmail"
            });
            if let Some(arr) = detail.get_mut("messages").and_then(|m| m.as_array_mut()) {
                arr.push(sent_msg);
            }
            let _ = state.db.save_thread_detail(&tid, &cfg.gmail_email, &detail);
        }
    }

    Ok(res)
}

#[tauri::command]
async fn connect_proton(
    email: String,
    bridge_password: String,
    imap_host: Option<String>,
    imap_port: Option<u16>,
    smtp_host: Option<String>,
    smtp_port: Option<u16>,
) -> Result<ExternalConnectResult, String> {
    gmail::connect_proton_cutoff(email, bridge_password, imap_host, imap_port, smtp_host, smtp_port)
        .await
}

#[tauri::command]
fn disconnect_proton() -> Result<PublicConfigStatus, String> {
    let mut cfg = config::load_config();
    cfg.proton_email.clear();
    cfg.proton_password.clear();
    cfg.proton_uid_validity = None;
    cfg.proton_last_uid = None;
    cfg.proton_connected_at.clear();
    config::save_config(&cfg)?;
    Ok(get_config_status())
}

#[tauri::command]
async fn sync_proton(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<ExternalSyncResult, String> {
    let res = gmail::sync_new_proton(&state.db).await?;
    for thr in &res.new_threads {
        let envelope = json!({
            "received_at": chrono::Utc::now().to_rfc3339(),
            "event_type": "proton.received",
            "inbox_id": thr.get("inbox_id"),
            "payload": thr
        });
        let _ = state.db.append_event(
            "proton.received",
            thr.get("inbox_id").and_then(|v| v.as_str()),
            &envelope,
        );
        let _ = app.emit("agentmail:ws-event", &envelope);
    }
    Ok(res)
}

#[tauri::command]
async fn send_proton_message(
    state: State<'_, AppState>,
    to: Vec<String>,
    cc: Vec<String>,
    subject: String,
    text: String,
    in_reply_to: Option<String>,
    thread_id: Option<String>,
) -> Result<Value, String> {
    let res =
        gmail::send_proton_smtp(to.clone(), cc, subject.clone(), text.clone(), in_reply_to).await?;

    if let Some(tid) =
        thread_id.filter(|s| s.starts_with("gmail_thr_") || s.starts_with("proton_thr_"))
    {
        if let Ok(Some(mut detail)) = state.db.get_cached_thread_detail(&tid) {
            let cfg = config::load_config();
            let sent_msg = json!({
                "message_id": format!("proton_sent_{}", chrono::Utc::now().timestamp_millis()),
                "thread_id": tid,
                "inbox_id": cfg.proton_email,
                "from": cfg.proton_email,
                "to": to,
                "subject": subject,
                "text": text,
                "timestamp": chrono::Utc::now().to_rfc3339(),
                "provider": "proton"
            });
            if let Some(arr) = detail.get_mut("messages").and_then(|m| m.as_array_mut()) {
                arr.push(sent_msg);
            }
            let _ = state.db.save_thread_detail(&tid, &cfg.proton_email, &detail);
        }
    }

    Ok(res)
}

#[tauri::command]
fn open_external_url(app: AppHandle, url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("https://")
        || trimmed.starts_with("http://")
        || trimmed.starts_with("mailto:"))
    {
        return Err(format!("Blocked unsupported URL scheme: {}", trimmed));
    }

    app.opener()
        .open_url(trimmed, None::<&str>)
        .map_err(|e| format!("Failed to launch browser for URL: {}", e))?;
    Ok(())
}

#[tauri::command]
fn append_local_thread_message(
    state: State<'_, AppState>,
    thread_id: String,
    inbox_id: String,
    from_addr: String,
    to: Vec<String>,
    subject: String,
    text: String,
) -> Result<(), String> {
    if let Ok(Some(mut detail)) = state.db.get_cached_thread_detail(&thread_id) {
        let msg = json!({
            "message_id": format!("local_sent_{}", chrono::Utc::now().timestamp_millis()),
            "thread_id": thread_id,
            "inbox_id": inbox_id,
            "from": from_addr,
            "to": to,
            "subject": subject,
            "text": text,
            "timestamp": chrono::Utc::now().to_rfc3339(),
        });
        if let Some(arr) = detail.get_mut("messages").and_then(|m| m.as_array_mut()) {
            arr.push(msg);
        }
        state.db.save_thread_detail(&thread_id, &inbox_id, &detail)?;
    }
    Ok(())
}

#[tauri::command]
async fn connect_websocket(
    app: AppHandle,
    state: State<'_, AppState>,
    inbox_ids: Vec<String>,
) -> Result<Value, String> {
    state.ws.start(app, state.db.clone(), inbox_ids).await?;
    Ok(json!({ "ok": true }))
}

#[tauri::command]
async fn disconnect_websocket(app: AppHandle, state: State<'_, AppState>) -> Result<Value, String> {
    state.ws.stop(&app).await;
    Ok(json!({ "ok": true }))
}

#[cfg(desktop)]
fn show_and_focus_main(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

#[cfg(desktop)]
fn toggle_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let visible = win.is_visible().unwrap_or(false);
        if visible {
            let _ = win.hide();
        } else {
            let _ = win.unminimize();
            let _ = win.show();
            let _ = win.set_focus();
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let db = Arc::new(LocalDb::open().expect("Failed to open local SQLite cache"));
    let app_state = AppState {
        db,
        api: AgentMailApi::new(),
        ws: WsManager::new(),
    };

    #[cfg(desktop)]
    let mut builder = tauri::Builder::default().plugin(tauri_plugin_opener::init());
    #[cfg(mobile)]
    let builder = tauri::Builder::default().plugin(tauri_plugin_opener::init());

    #[cfg(desktop)]
    {
        builder = builder
            .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
                show_and_focus_main(app);
            }))
            .plugin(tauri_plugin_updater::Builder::new().build())
            .plugin(tauri_plugin_process::init());
    }

    builder
        .manage(app_state)
        .setup(|app| {
            #[cfg(desktop)]
            {
                let show_item = MenuItem::with_id(app, "show", "Open StackMail", true, None::<&str>)?;
                let toggle_item =
                    MenuItem::with_id(app, "toggle", "Show / Hide Window", true, None::<&str>)?;
                let sync_item = MenuItem::with_id(app, "sync", "Sync Mail Now", true, None::<&str>)?;
                let sep = PredefinedMenuItem::separator(app)?;
                let quit_item = MenuItem::with_id(app, "quit", "Quit StackMail", true, None::<&str>)?;

                let menu =
                    Menu::with_items(app, &[&show_item, &toggle_item, &sync_item, &sep, &quit_item])?;

                let mut tray_builder = TrayIconBuilder::with_id("agentmail-tray")
                    .tooltip("StackMail")
                    .menu(&menu)
                    .show_menu_on_left_click(false)
                    .on_menu_event(|app, event| match event.id.as_ref() {
                        "show" => show_and_focus_main(app),
                        "toggle" => toggle_main_window(app),
                        "sync" => {
                            let _ = app.emit("agentmail:tray-sync", json!({}));
                        }
                        "quit" => {
                            app.exit(0);
                        }
                        _ => {}
                    })
                    .on_tray_icon_event(|tray, event| {
                        if let TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        } = event
                        {
                            toggle_main_window(tray.app_handle());
                        }
                    });

                if let Some(icon) = app.default_window_icon() {
                    tray_builder = tray_builder.icon(icon.clone());
                }

                let _tray = tray_builder.build(app)?;
            }
            #[cfg(mobile)]
            {
                let _ = app;
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            #[cfg(desktop)]
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
            #[cfg(mobile)]
            {
                let _ = (window, event);
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_config_status,
            save_app_config,
            load_local_cache,
            search_local_cache,
            clear_local_cache,
            sync_all,
            get_thread_detail,
            set_thread_read_state,
            update_thread_labels,
            delete_thread,
            send_message,
            reply_message,
            create_draft,
            update_draft,
            send_draft,
            delete_draft,
            create_inbox,
            delete_inbox,
            create_pod,
            create_domain,
            verify_domain,
            create_list_entry,
            delete_list_entry,
            upsert_smart_label,
            delete_smart_label,
            run_cli,
            connect_gmail,
            disconnect_gmail,
            sync_gmail,
            send_gmail_message,
            connect_proton,
            disconnect_proton,
            sync_proton,
            send_proton_message,
            append_local_thread_message,
            open_external_url,
            connect_websocket,
            disconnect_websocket,
        ])
        .build(tauri::generate_context!())
        .expect("error while building StackMail")
        .run(|app_handle, event| {
            #[cfg(all(desktop, target_os = "macos"))]
            if let tauri::RunEvent::Reopen {
                has_visible_windows: false,
                ..
            } = event
            {
                show_and_focus_main(app_handle);
            }
            let _ = (app_handle, event);
        });
}
