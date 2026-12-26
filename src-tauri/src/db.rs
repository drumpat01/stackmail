use crate::config;
use chrono::Utc;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::sync::Mutex;

pub struct LocalDb {
    conn: Mutex<Connection>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CachedSnapshot {
    pub pods: Vec<Value>,
    pub inboxes: Vec<Value>,
    pub threads: Vec<Value>,
    pub drafts: Vec<Value>,
    pub domains: Vec<Value>,
    pub lists: Vec<Value>,
    pub events: Vec<Value>,
    pub smart_labels: Vec<SmartLabelRule>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SmartLabelRule {
    pub id: String,
    pub label: String,
    pub prompt: String,
    pub enabled: bool,
    pub created_at: String,
}

impl LocalDb {
    pub fn open() -> Result<Self, String> {
        let dir = config::data_dir();
        fs::create_dir_all(&dir).map_err(|e| format!("Failed to create data dir: {}", e))?;
        let path = config::db_path();
        let conn = Connection::open(&path)
            .map_err(|e| format!("Failed to open SQLite cache at {:?}: {}", path, e))?;

        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;

            CREATE TABLE IF NOT EXISTS pods (
                pod_id TEXT PRIMARY KEY,
                payload TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS inboxes (
                inbox_id TEXT PRIMARY KEY,
                pod_id TEXT,
                payload TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS threads (
                thread_id TEXT PRIMARY KEY,
                inbox_id TEXT NOT NULL,
                subject TEXT NOT NULL,
                preview TEXT NOT NULL,
                senders TEXT NOT NULL,
                labels TEXT NOT NULL,
                last_timestamp TEXT NOT NULL,
                payload TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS thread_details (
                thread_id TEXT PRIMARY KEY,
                inbox_id TEXT NOT NULL,
                payload TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS drafts (
                draft_id TEXT PRIMARY KEY,
                inbox_id TEXT NOT NULL,
                payload TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS domains (
                domain_id TEXT PRIMARY KEY,
                payload TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS lists (
                entry_id TEXT PRIMARY KEY,
                scope TEXT NOT NULL,
                payload TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                event_type TEXT NOT NULL,
                inbox_id TEXT,
                payload TEXT NOT NULL,
                received_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS smart_labels (
                id TEXT PRIMARY KEY,
                label TEXT NOT NULL,
                prompt TEXT NOT NULL,
                enabled INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_threads_inbox ON threads(inbox_id);
            CREATE INDEX IF NOT EXISTS idx_threads_ts ON threads(last_timestamp DESC);
            CREATE INDEX IF NOT EXISTS idx_drafts_inbox ON drafts(inbox_id);
            CREATE INDEX IF NOT EXISTS idx_events_id ON events(id DESC);
            ",
        )
        .map_err(|e| format!("Failed to initialize SQLite schema: {}", e))?;

        // Seed default smart label rule templates if empty
        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM smart_labels", [], |r| r.get(0))
            .unwrap_or(0);
        if count == 0 {
            let now = Utc::now().to_rfc3339();
            let defaults = [
                (
                    "sl_needs_reply",
                    "needs-reply",
                    "Does this email require a human response?",
                ),
                (
                    "sl_invoice",
                    "invoice",
                    "Contains receipt, billing, or payment request?",
                ),
                (
                    "sl_handoff",
                    "agent-handoff",
                    "Tagged for cross-agent routing or escalation?",
                ),
            ];
            for (id, label, prompt) in defaults {
                let _ = conn.execute(
                    "INSERT OR IGNORE INTO smart_labels (id, label, prompt, enabled, created_at) VALUES (?1, ?2, ?3, 1, ?4)",
                    params![id, label, prompt, now],
                );
            }
        }

        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    pub fn save_pods(&self, items: &[Value]) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = Utc::now().to_rfc3339();
        conn.execute("DELETE FROM pods", []).map_err(|e| e.to_string())?;
        for item in items {
            let id = item
                .get("pod_id")
                .or_else(|| item.get("id"))
                .and_then(|v| v.as_str())
                .unwrap_or("default");
            let payload = serde_json::to_string(item).unwrap_or_default();
            conn.execute(
                "INSERT OR REPLACE INTO pods (pod_id, payload, updated_at) VALUES (?1, ?2, ?3)",
                params![id, payload, now],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn save_inboxes(&self, items: &[Value]) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = Utc::now().to_rfc3339();
        conn.execute("DELETE FROM inboxes", []).map_err(|e| e.to_string())?;
        for item in items {
            let id = item
                .get("inbox_id")
                .or_else(|| item.get("email"))
                .or_else(|| item.get("id"))
                .and_then(|v| v.as_str())
                .unwrap_or_default();
            if id.is_empty() {
                continue;
            }
            let pod_id = item.get("pod_id").and_then(|v| v.as_str()).unwrap_or("");
            let payload = serde_json::to_string(item).unwrap_or_default();
            conn.execute(
                "INSERT OR REPLACE INTO inboxes (inbox_id, pod_id, payload, updated_at) VALUES (?1, ?2, ?3, ?4)",
                params![id, pod_id, payload, now],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn upsert_threads(&self, items: &[Value]) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = Utc::now().to_rfc3339();
        for item in items {
            let thread_id = item
                .get("thread_id")
                .or_else(|| item.get("id"))
                .and_then(|v| v.as_str())
                .unwrap_or_default();
            if thread_id.is_empty() {
                continue;
            }
            let inbox_id = item.get("inbox_id").and_then(|v| v.as_str()).unwrap_or("");
            let subject = item.get("subject").and_then(|v| v.as_str()).unwrap_or("(no subject)");
            let preview = item
                .get("preview")
                .or_else(|| item.get("snippet"))
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let senders = item
                .get("senders")
                .map(|v| v.to_string())
                .unwrap_or_else(|| "[]".to_string());
            let labels = item
                .get("labels")
                .map(|v| v.to_string())
                .unwrap_or_else(|| "[]".to_string());
            let last_ts = item
                .get("timestamp")
                .or_else(|| item.get("updated_at"))
                .or_else(|| item.get("created_at"))
                .and_then(|v| v.as_str())
                .unwrap_or(&now);
            let payload = serde_json::to_string(item).unwrap_or_default();
            conn.execute(
                "INSERT OR REPLACE INTO threads (thread_id, inbox_id, subject, preview, senders, labels, last_timestamp, payload, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![thread_id, inbox_id, subject, preview, senders, labels, last_ts, payload, now],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn save_thread_detail(&self, thread_id: &str, inbox_id: &str, payload: &Value) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = Utc::now().to_rfc3339();
        let raw = serde_json::to_string(payload).unwrap_or_default();
        conn.execute(
            "INSERT OR REPLACE INTO thread_details (thread_id, inbox_id, payload, updated_at) VALUES (?1, ?2, ?3, ?4)",
            params![thread_id, inbox_id, raw, now],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_cached_thread_detail(&self, thread_id: &str) -> Result<Option<Value>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare("SELECT payload FROM thread_details WHERE thread_id = ?1")
            .map_err(|e| e.to_string())?;
        let mut rows = stmt.query(params![thread_id]).map_err(|e| e.to_string())?;
        if let Some(row) = rows.next().map_err(|e| e.to_string())? {
            let raw: String = row.get(0).map_err(|e| e.to_string())?;
            let val: Value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            return Ok(Some(val));
        }
        Ok(None)
    }

    pub fn delete_thread(&self, thread_id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM threads WHERE thread_id = ?1", params![thread_id])
            .map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM thread_details WHERE thread_id = ?1", params![thread_id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn set_thread_unread(&self, thread_id: &str, unread: bool) -> Result<Vec<u32>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = Utc::now().to_rfc3339();

        let mutate_labels = |val: &mut Value| {
            let mut labels: Vec<String> = val
                .get("labels")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|x| x.as_str().map(|s| s.to_string()))
                        .collect()
                })
                .unwrap_or_default();

            labels.retain(|l| !l.eq_ignore_ascii_case("unread"));
            if unread {
                labels.push("unread".to_string());
            }

            if let Some(obj) = val.as_object_mut() {
                obj.insert(
                    "labels".to_string(),
                    Value::Array(labels.into_iter().map(Value::String).collect()),
                );
            }
        };

        // Update threads summary table
        let existing_summary: Option<String> = conn
            .query_row(
                "SELECT payload FROM threads WHERE thread_id = ?1",
                params![thread_id],
                |r| r.get(0),
            )
            .ok();
        if let Some(raw) = existing_summary {
            if let Ok(mut val) = serde_json::from_str::<Value>(&raw) {
                mutate_labels(&mut val);
                let labels_str = val
                    .get("labels")
                    .map(|v| v.to_string())
                    .unwrap_or_else(|| "[]".to_string());
                let updated_raw = serde_json::to_string(&val).unwrap_or(raw);
                let _ = conn.execute(
                    "UPDATE threads SET labels = ?1, payload = ?2, updated_at = ?3 WHERE thread_id = ?4",
                    params![labels_str, updated_raw, now, thread_id],
                );
            }
        }

        // Update thread_details table & collect IMAP UIDs (if Gmail/Proton)
        let mut imap_uids = Vec::new();
        let existing_detail: Option<String> = conn
            .query_row(
                "SELECT payload FROM thread_details WHERE thread_id = ?1",
                params![thread_id],
                |r| r.get(0),
            )
            .ok();
        if let Some(raw) = existing_detail {
            if let Ok(mut val) = serde_json::from_str::<Value>(&raw) {
                mutate_labels(&mut val);
                if let Some(msgs) = val.get("messages").and_then(|m| m.as_array()) {
                    for m in msgs {
                        if let Some(mid) = m.get("message_id").and_then(|v| v.as_str()) {
                            if let Some(uid_str) = mid
                                .strip_prefix("gmail_msg_")
                                .or_else(|| mid.strip_prefix("proton_msg_"))
                            {
                                if let Ok(uid) = uid_str.parse::<u32>() {
                                    imap_uids.push(uid);
                                }
                            }
                        }
                    }
                }
                let updated_raw = serde_json::to_string(&val).unwrap_or(raw);
                let _ = conn.execute(
                    "UPDATE thread_details SET payload = ?1, updated_at = ?2 WHERE thread_id = ?3",
                    params![updated_raw, now, thread_id],
                );
            }
        }

        Ok(imap_uids)
    }

    pub fn save_drafts(&self, items: &[Value]) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = Utc::now().to_rfc3339();
        conn.execute("DELETE FROM drafts", []).map_err(|e| e.to_string())?;
        for item in items {
            let id = item
                .get("draft_id")
                .or_else(|| item.get("id"))
                .and_then(|v| v.as_str())
                .unwrap_or_default();
            if id.is_empty() {
                continue;
            }
            let inbox_id = item.get("inbox_id").and_then(|v| v.as_str()).unwrap_or("");
            let payload = serde_json::to_string(item).unwrap_or_default();
            conn.execute(
                "INSERT OR REPLACE INTO drafts (draft_id, inbox_id, payload, updated_at) VALUES (?1, ?2, ?3, ?4)",
                params![id, inbox_id, payload, now],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn save_domains(&self, items: &[Value]) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = Utc::now().to_rfc3339();
        conn.execute("DELETE FROM domains", []).map_err(|e| e.to_string())?;
        for item in items {
            let id = item
                .get("domain_id")
                .or_else(|| item.get("domain"))
                .or_else(|| item.get("id"))
                .and_then(|v| v.as_str())
                .unwrap_or_default();
            if id.is_empty() {
                continue;
            }
            let payload = serde_json::to_string(item).unwrap_or_default();
            conn.execute(
                "INSERT OR REPLACE INTO domains (domain_id, payload, updated_at) VALUES (?1, ?2, ?3)",
                params![id, payload, now],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn save_lists(&self, scope: &str, items: &[Value]) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = Utc::now().to_rfc3339();
        conn.execute("DELETE FROM lists WHERE scope = ?1", params![scope])
            .map_err(|e| e.to_string())?;
        for item in items {
            let id = item
                .get("entry")
                .or_else(|| item.get("entry_id"))
                .or_else(|| item.get("id"))
                .and_then(|v| v.as_str())
                .unwrap_or_default();
            if id.is_empty() {
                continue;
            }
            let key = format!("{}:{}", scope, id);
            let payload = serde_json::to_string(item).unwrap_or_default();
            conn.execute(
                "INSERT OR REPLACE INTO lists (entry_id, scope, payload, updated_at) VALUES (?1, ?2, ?3, ?4)",
                params![key, scope, payload, now],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn append_event(&self, event_type: &str, inbox_id: Option<&str>, payload: &Value) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = Utc::now().to_rfc3339();
        let raw = serde_json::to_string(payload).unwrap_or_default();
        conn.execute(
            "INSERT INTO events (event_type, inbox_id, payload, received_at) VALUES (?1, ?2, ?3, ?4)",
            params![event_type, inbox_id.unwrap_or(""), raw, now],
        )
        .map_err(|e| e.to_string())?;
        // Keep last 500 events
        let _ = conn.execute(
            "DELETE FROM events WHERE id NOT IN (SELECT id FROM events ORDER BY id DESC LIMIT 500)",
            [],
        );
        Ok(())
    }

    pub fn upsert_smart_label(&self, rule: &SmartLabelRule) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT OR REPLACE INTO smart_labels (id, label, prompt, enabled, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![rule.id, rule.label, rule.prompt, if rule.enabled { 1 } else { 0 }, rule.created_at],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_smart_label(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM smart_labels WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn search_threads(&self, query: &str) -> Result<Vec<Value>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let like = format!("%{}%", query.trim());
        let mut stmt = conn
            .prepare(
                "SELECT payload FROM threads
                 WHERE subject LIKE ?1 OR preview LIKE ?1 OR senders LIKE ?1 OR labels LIKE ?1 OR inbox_id LIKE ?1
                 ORDER BY last_timestamp DESC LIMIT 100",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![like], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for row in rows {
            if let Ok(raw) = row {
                if let Ok(v) = serde_json::from_str::<Value>(&raw) {
                    out.push(v);
                }
            }
        }
        Ok(out)
    }

    pub fn load_snapshot(&self) -> Result<CachedSnapshot, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        let read_json_col = |sql: &str| -> Vec<Value> {
            let mut out = Vec::new();
            if let Ok(mut stmt) = conn.prepare(sql) {
                if let Ok(rows) = stmt.query_map([], |r| r.get::<_, String>(0)) {
                    for row in rows.flatten() {
                        if let Ok(v) = serde_json::from_str::<Value>(&row) {
                            out.push(v);
                        }
                    }
                }
            }
            out
        };

        let pods = read_json_col("SELECT payload FROM pods ORDER BY pod_id ASC");
        let inboxes = read_json_col("SELECT payload FROM inboxes ORDER BY inbox_id ASC");
        let threads = read_json_col("SELECT payload FROM threads ORDER BY last_timestamp DESC LIMIT 250");
        let drafts = read_json_col("SELECT payload FROM drafts ORDER BY updated_at DESC");
        let domains = read_json_col("SELECT payload FROM domains ORDER BY domain_id ASC");
        let lists = read_json_col("SELECT payload FROM lists ORDER BY entry_id ASC");
        let events = read_json_col("SELECT payload FROM events ORDER BY id DESC LIMIT 100");

        let mut smart_labels = Vec::new();
        if let Ok(mut stmt) = conn.prepare(
            "SELECT id, label, prompt, enabled, created_at FROM smart_labels ORDER BY created_at ASC",
        ) {
            if let Ok(rows) = stmt.query_map([], |r| {
                Ok(SmartLabelRule {
                    id: r.get(0)?,
                    label: r.get(1)?,
                    prompt: r.get(2)?,
                    enabled: r.get::<_, i64>(3)? != 0,
                    created_at: r.get(4)?,
                })
            }) {
                for row in rows.flatten() {
                    smart_labels.push(row);
                }
            }
        }

        Ok(CachedSnapshot {
            pods,
            inboxes,
            threads,
            drafts,
            domains,
            lists,
            events,
            smart_labels,
        })
    }

    pub fn clear_cache(&self) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute_batch(
            "DELETE FROM pods; DELETE FROM inboxes; DELETE FROM threads; DELETE FROM thread_details; DELETE FROM drafts; DELETE FROM domains; DELETE FROM lists; DELETE FROM events;",
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }
}
