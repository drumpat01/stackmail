use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    #[serde(default)]
    pub api_key: String,
    #[serde(default = "default_api_base")]
    pub api_base_url: String,
    #[serde(default = "default_ws_url")]
    pub ws_url: String,
    #[serde(default)]
    pub cli_path: String,
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default)]
    pub inbox_order: Vec<String>,
    #[serde(default = "default_font_width")]
    pub font_width: String,
    #[serde(default = "default_font_weight")]
    pub font_weight: u16,
    #[serde(default = "default_font_size")]
    pub font_size: u16,
    #[serde(default)]
    pub font_italic: bool,
    #[serde(default = "default_body_font")]
    pub body_font: String,
    #[serde(default = "default_sidebar_width")]
    pub sidebar_width: u16,
    #[serde(default = "default_thread_list_width")]
    pub thread_list_width: u16,
    #[serde(default = "default_drafts_queue_width")]
    pub drafts_queue_width: u16,
    #[serde(default = "default_cli_height")]
    pub cli_height: u16,
    #[serde(default = "default_preview_lines")]
    pub preview_lines: u8,
    #[serde(default)]
    pub gmail_email: String,
    #[serde(default)]
    pub gmail_app_password: String,
    #[serde(default)]
    pub gmail_uid_validity: Option<u32>,
    #[serde(default)]
    pub gmail_last_uid: Option<u32>,
    #[serde(default)]
    pub gmail_connected_at: String,
    #[serde(default)]
    pub proton_email: String,
    #[serde(default)]
    pub proton_password: String,
    #[serde(default = "default_proton_imap_host")]
    pub proton_imap_host: String,
    #[serde(default = "default_proton_imap_port")]
    pub proton_imap_port: u16,
    #[serde(default = "default_proton_smtp_host")]
    pub proton_smtp_host: String,
    #[serde(default = "default_proton_smtp_port")]
    pub proton_smtp_port: u16,
    #[serde(default)]
    pub proton_uid_validity: Option<u32>,
    #[serde(default)]
    pub proton_last_uid: Option<u32>,
    #[serde(default)]
    pub proton_connected_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PublicConfigStatus {
    pub has_api_key: bool,
    pub api_key_source: String,
    pub api_key_masked: String,
    pub api_base_url: String,
    pub ws_url: String,
    pub cli_path: String,
    pub cli_detected: Option<String>,
    pub theme: String,
    pub inbox_order: Vec<String>,
    pub font_width: String,
    pub font_weight: u16,
    pub font_size: u16,
    pub font_italic: bool,
    pub body_font: String,
    pub sidebar_width: u16,
    pub thread_list_width: u16,
    pub drafts_queue_width: u16,
    pub cli_height: u16,
    pub preview_lines: u8,
    pub has_gmail: bool,
    pub gmail_email: String,
    pub gmail_connected_at: String,
    pub gmail_last_uid: Option<u32>,
    pub has_proton: bool,
    pub proton_email: String,
    pub proton_imap_host: String,
    pub proton_imap_port: u16,
    pub proton_smtp_host: String,
    pub proton_smtp_port: u16,
    pub proton_connected_at: String,
    pub proton_last_uid: Option<u32>,
    pub db_path: String,
}

fn default_proton_imap_host() -> String {
    "127.0.0.1".to_string()
}

fn default_proton_imap_port() -> u16 {
    1143
}

fn default_proton_smtp_host() -> String {
    "127.0.0.1".to_string()
}

fn default_proton_smtp_port() -> u16 {
    1025
}

fn default_font_width() -> String {
    "semi-condensed".to_string()
}

fn default_font_weight() -> u16 {
    400
}

fn default_font_size() -> u16 {
    14
}

fn default_body_font() -> String {
    "openmono-regular".to_string()
}

fn default_sidebar_width() -> u16 {
    240
}

fn default_thread_list_width() -> u16 {
    340
}

fn default_drafts_queue_width() -> u16 {
    330
}

fn default_cli_height() -> u16 {
    290
}

fn default_preview_lines() -> u8 {
    2
}

fn default_api_base() -> String {
    "https://api.agentmail.to/v0".to_string()
}

fn default_ws_url() -> String {
    "wss://ws.agentmail.to/v0".to_string()
}

fn default_theme() -> String {
    "dark".to_string()
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            api_key: String::new(),
            api_base_url: default_api_base(),
            ws_url: default_ws_url(),
            cli_path: String::new(),
            theme: default_theme(),
            inbox_order: Vec::new(),
            font_width: default_font_width(),
            font_weight: default_font_weight(),
            font_size: default_font_size(),
            font_italic: false,
            body_font: default_body_font(),
            sidebar_width: default_sidebar_width(),
            thread_list_width: default_thread_list_width(),
            drafts_queue_width: default_drafts_queue_width(),
            cli_height: default_cli_height(),
            preview_lines: default_preview_lines(),
            gmail_email: String::new(),
            gmail_app_password: String::new(),
            gmail_uid_validity: None,
            gmail_last_uid: None,
            gmail_connected_at: String::new(),
            proton_email: String::new(),
            proton_password: String::new(),
            proton_imap_host: default_proton_imap_host(),
            proton_imap_port: default_proton_imap_port(),
            proton_smtp_host: default_proton_smtp_host(),
            proton_smtp_port: default_proton_smtp_port(),
            proton_uid_validity: None,
            proton_last_uid: None,
            proton_connected_at: String::new(),
        }
    }
}

#[cfg(any(target_os = "android", target_os = "ios"))]
fn home_fallback_dir() -> PathBuf {
    dirs::home_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("Library/Application Support/agentmail-local")
}

#[cfg(any(target_os = "android", target_os = "ios"))]
fn dir_is_writable(dir: &PathBuf) -> bool {
    if fs::create_dir_all(dir).is_err() {
        return false;
    }
    let probe = dir.join(".write-probe");
    match fs::write(&probe, b"") {
        Ok(()) => {
            let _ = fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

#[cfg(any(target_os = "android", target_os = "ios"))]
fn resolve_mobile_dir(preferred: Option<PathBuf>) -> PathBuf {
    if let Some(base) = preferred {
        let dir = base.join("agentmail-local");
        if dir_is_writable(&dir) {
            return dir;
        }
    }
    home_fallback_dir()
}

pub fn config_dir() -> PathBuf {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        return resolve_mobile_dir(dirs::config_dir());
    }
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        dirs::config_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("agentmail-local")
    }
}

pub fn data_dir() -> PathBuf {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        return resolve_mobile_dir(dirs::data_local_dir());
    }
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        dirs::data_local_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("agentmail-local")
    }
}

pub fn config_path() -> PathBuf {
    config_dir().join("config.json")
}

pub fn db_path() -> PathBuf {
    data_dir().join("cache.db")
}

pub fn load_config() -> AppConfig {
    let path = config_path();
    let mut cfg = if let Ok(raw) = fs::read_to_string(&path) {
        serde_json::from_str::<AppConfig>(&raw).unwrap_or_default()
    } else {
        AppConfig::default()
    };

    if cfg.api_base_url.trim().is_empty() {
        cfg.api_base_url = default_api_base();
    }
    if cfg.ws_url.trim().is_empty() {
        cfg.ws_url = default_ws_url();
    }
    if cfg.theme.trim().is_empty() {
        cfg.theme = default_theme();
    }
    cfg
}

pub fn resolve_api_key(cfg: &AppConfig) -> (String, String) {
    if !cfg.api_key.trim().is_empty() {
        return (cfg.api_key.trim().to_string(), "config".to_string());
    }
    if let Ok(env_key) = std::env::var("AGENTMAIL_API_KEY") {
        if !env_key.trim().is_empty() {
            return (env_key.trim().to_string(), "env".to_string());
        }
    }
    (String::new(), "none".to_string())
}

pub fn mask_key(key: &str) -> String {
    let trimmed = key.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    if trimmed.len() <= 10 {
        return "••••••••".to_string();
    }
    let prefix = &trimmed[..6];
    let suffix = &trimmed[trimmed.len() - 4..];
    format!("{}••••••{}", prefix, suffix)
}

pub fn save_config(cfg: &AppConfig) -> Result<(), String> {
    let dir = config_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create config dir: {}", e))?;
    let path = config_path();
    let json = serde_json::to_string_pretty(cfg)
        .map_err(|e| format!("Failed to serialize config: {}", e))?;
    fs::write(&path, json).map_err(|e| format!("Failed to write config: {}", e))?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&path, fs::Permissions::from_mode(0o600));
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn masks_api_keys_safely() {
        assert_eq!(mask_key(""), "");
        assert_eq!(mask_key("short"), "••••••••");
        assert_eq!(mask_key("am_us_1234567890abcd"), "am_us_••••••abcd");
    }
}

