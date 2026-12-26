use crate::config;
use crate::db::LocalDb;
use chrono::Utc;
use lettre::message::{header, Mailbox};
use lettre::transport::smtp::authentication::Credentials;
use lettre::transport::smtp::client::{Tls, TlsParameters};
use lettre::{AsyncSmtpTransport, AsyncTransport, Message as LettreMessage, Tokio1Executor};
use mailparse::{parse_mail, MailHeaderMap, ParsedMail};
use native_tls::TlsConnector;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExternalConnectResult {
    pub provider: String,
    pub email: String,
    pub uid_validity: u32,
    pub cutoff_uid: u32,
    pub connected_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExternalSyncResult {
    pub provider: String,
    pub fetched_count: usize,
    pub last_uid: u32,
    pub new_threads: Vec<Value>,
}

fn connect_imap_tls(
    host: &str,
    port: u16,
    email: &str,
    password: &str,
    use_starttls: bool,
    accept_invalid_certs: bool,
) -> Result<imap::Session<native_tls::TlsStream<std::net::TcpStream>>, String> {
    let mut tls_builder = TlsConnector::builder();
    if accept_invalid_certs {
        tls_builder.danger_accept_invalid_certs(true);
        tls_builder.danger_accept_invalid_hostnames(true);
    }
    let tls = tls_builder
        .build()
        .map_err(|e| format!("TLS init error: {}", e))?;

    let client = if use_starttls {
        imap::connect_starttls((host, port), host, &tls)
            .map_err(|e| format!("Could not connect via STARTTLS to {}:{}: {}", host, port, e))?
    } else {
        imap::connect((host, port), host, &tls)
            .map_err(|e| format!("Could not connect via TLS to {}:{}: {}", host, port, e))?
    };

    client
        .login(email.trim(), password)
        .map_err(|(e, _)| format!("IMAP login failed for {} at {}:{}: {}", email, host, port, e))
}

fn extract_body_and_attachments(mail: &ParsedMail) -> (String, Option<String>, Vec<Value>) {
    let mut text_body = String::new();
    let mut html_body = String::new();
    let mut attachments = Vec::new();

    fn walk(
        part: &ParsedMail,
        text_body: &mut String,
        html_body: &mut String,
        attachments: &mut Vec<Value>,
    ) {
        let disp = part.get_content_disposition();
        if disp.disposition == mailparse::DispositionType::Attachment {
            let filename = disp
                .params
                .get("filename")
                .cloned()
                .or_else(|| part.ctype.params.get("name").cloned())
                .unwrap_or_else(|| "attachment".to_string());
            let size = part.get_body_raw().map(|b| b.len()).unwrap_or(0);
            attachments.push(json!({
                "attachment_id": format!("att_{}", attachments.len() + 1),
                "filename": filename,
                "content_type": part.ctype.mimetype,
                "size": size
            }));
            return;
        }

        if part.subparts.is_empty() {
            let mime = part.ctype.mimetype.to_lowercase();
            if mime == "text/plain" && text_body.is_empty() {
                if let Ok(b) = part.get_body() {
                    *text_body = b;
                }
            } else if mime == "text/html" && html_body.is_empty() {
                if let Ok(b) = part.get_body() {
                    *html_body = b;
                }
            }
        } else {
            for sub in &part.subparts {
                walk(sub, text_body, html_body, attachments);
            }
        }
    }

    walk(mail, &mut text_body, &mut html_body, &mut attachments);

    let html_opt = if html_body.trim().is_empty() {
        None
    } else {
        Some(html_body.clone())
    };

    if text_body.trim().is_empty() && !html_body.trim().is_empty() {
        text_body = strip_html_tags(&html_body);
    }

    (text_body.trim().to_string(), html_opt, attachments)
}

fn strip_html_tags(html: &str) -> String {
    let mut out = String::with_capacity(html.len());
    let mut in_tag = false;
    let mut in_style_or_script = false;
    let lower = html.to_lowercase();
    let chars: Vec<char> = html.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == '<' {
            let rest = &lower[lower
                .char_indices()
                .nth(i)
                .map(|(b, _)| b)
                .unwrap_or(lower.len())..];
            if rest.starts_with("<style") || rest.starts_with("<script") {
                in_style_or_script = true;
            } else if rest.starts_with("</style") || rest.starts_with("</script") {
                in_style_or_script = false;
            }
            in_tag = true;
        } else if chars[i] == '>' {
            in_tag = false;
            out.push(' ');
        } else if !in_tag && !in_style_or_script {
            out.push(chars[i]);
        }
        i += 1;
    }
    out.replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn extract_email_addr(raw: &str) -> String {
    if let (Some(start), Some(end)) = (raw.find('<'), raw.find('>')) {
        if end > start + 1 {
            return raw[start + 1..end].trim().to_string();
        }
    }
    raw.trim().to_string()
}

fn normalize_subject(subj: &str) -> String {
    let mut s = subj.trim();
    loop {
        let lower = s.to_lowercase();
        if lower.starts_with("re:") {
            s = s[3..].trim();
        } else if lower.starts_with("fwd:") {
            s = s[4..].trim();
        } else {
            break;
        }
    }
    s.to_lowercase()
}

async fn capture_imap_cutoff(
    host: String,
    port: u16,
    email: String,
    password: String,
    use_starttls: bool,
    accept_invalid_certs: bool,
) -> Result<(u32, u32), String> {
    tokio::task::spawn_blocking(move || -> Result<(u32, u32), String> {
        let mut session = connect_imap_tls(
            &host,
            port,
            &email,
            &password,
            use_starttls,
            accept_invalid_certs,
        )?;
        let mailbox = session
            .select("INBOX")
            .map_err(|e| format!("Failed to SELECT INBOX: {}", e))?;
        let uv = mailbox.uid_validity.unwrap_or(0);
        let cutoff = match mailbox.uid_next {
            Some(next) if next > 0 => next.saturating_sub(1),
            _ => {
                let uids = session
                    .uid_search("ALL")
                    .map_err(|e| format!("UID SEARCH failed: {}", e))?;
                uids.into_iter().max().unwrap_or(0)
            }
        };
        let _ = session.logout();
        Ok((uv, cutoff))
    })
    .await
    .map_err(|e| format!("IMAP connect task failed: {}", e))?
}

async fn poll_imap_since_uid(
    provider: &str,
    prefix: &str,
    host: String,
    port: u16,
    email: String,
    password: String,
    use_starttls: bool,
    accept_invalid_certs: bool,
    prev_uv: u32,
    prev_last_uid: u32,
    db: &LocalDb,
) -> Result<(u32, u32, Vec<Value>), String> {
    let email_clone = email.clone();
    let (new_uv, new_last_uid, raw_messages) = tokio::task::spawn_blocking(
        move || -> Result<(u32, u32, Vec<(u32, Vec<u8>)>), String> {
            let mut session = connect_imap_tls(
                &host,
                port,
                &email_clone,
                &password,
                use_starttls,
                accept_invalid_certs,
            )?;
            let mailbox = session
                .select("INBOX")
                .map_err(|e| format!("Failed to SELECT INBOX: {}", e))?;
            let current_uv = mailbox.uid_validity.unwrap_or(0);

            if prev_uv != 0 && current_uv != 0 && current_uv != prev_uv {
                let re_cutoff = mailbox
                    .uid_next
                    .map(|n| n.saturating_sub(1))
                    .unwrap_or(0);
                let _ = session.logout();
                return Ok((current_uv, re_cutoff, Vec::new()));
            }

            if let Some(next_uid) = mailbox.uid_next {
                if next_uid <= prev_last_uid.saturating_add(1) {
                    let _ = session.logout();
                    return Ok((current_uv, prev_last_uid, Vec::new()));
                }
            }

            let start_uid = prev_last_uid.saturating_add(1);
            let range = format!("{}:*", start_uid);
            let fetches = session
                .uid_fetch(&range, "(UID RFC822)")
                .map_err(|e| format!("IMAP UID FETCH failed: {}", e))?;

            let mut collected = Vec::new();
            let mut max_uid = prev_last_uid;
            for msg in fetches.iter() {
                if let Some(uid) = msg.uid {
                    // Strict cutoff guard so historical messages are NEVER pulled
                    if uid <= prev_last_uid {
                        continue;
                    }
                    if uid > max_uid {
                        max_uid = uid;
                    }
                    if let Some(body) = msg.body() {
                        collected.push((uid, body.to_vec()));
                    }
                }
            }

            let _ = session.logout();
            Ok((current_uv, max_uid, collected))
        },
    )
    .await
    .map_err(|e| format!("IMAP sync task error: {}", e))??;

    if raw_messages.is_empty() {
        return Ok((new_uv, new_last_uid, Vec::new()));
    }

    let existing = db.load_snapshot().map(|s| s.threads).unwrap_or_default();
    let mut created_or_updated = Vec::new();

    for (uid, bytes) in raw_messages {
        let parsed = match parse_mail(&bytes) {
            Ok(p) => p,
            Err(_) => continue,
        };

        let headers = &parsed.headers;
        let from_raw = headers
            .get_first_value("From")
            .unwrap_or_else(|| "unknown".into());
        let from_addr = extract_email_addr(&from_raw);
        let to_raw = headers
            .get_first_value("To")
            .unwrap_or_else(|| email.clone());
        let subject = headers
            .get_first_value("Subject")
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "(no subject)".into());
        let rfc_msg_id = headers
            .get_first_value("Message-ID")
            .or_else(|| headers.get_first_value("Message-Id"))
            .unwrap_or_else(|| format!("<{}-uid-{}@local>", provider, uid));
        let in_reply_to = headers.get_first_value("In-Reply-To");
        let date_iso = headers
            .get_first_value("Date")
            .and_then(|d| chrono::DateTime::parse_from_rfc2822(&d).ok())
            .map(|dt| dt.with_timezone(&Utc).to_rfc3339())
            .unwrap_or_else(|| Utc::now().to_rfc3339());

        let (text_body, html_opt, attachments) = extract_body_and_attachments(&parsed);
        let preview: String = text_body.chars().take(240).collect();

        let norm_subj = normalize_subject(&subject);
        let matched_thread = existing
            .iter()
            .chain(created_or_updated.iter())
            .find(|t| {
                t.get("inbox_id").and_then(|v| v.as_str()) == Some(&email)
                    && normalize_subject(t.get("subject").and_then(|v| v.as_str()).unwrap_or(""))
                        == norm_subj
                    && !norm_subj.is_empty()
            });

        let thread_id = matched_thread
            .and_then(|t| t.get("thread_id").and_then(|v| v.as_str()))
            .map(|s| s.to_string())
            .unwrap_or_else(|| format!("{}{}", prefix, uid));

        let msg_id_str = format!("{}_msg_{}", provider, uid);
        let msg_json = json!({
            "message_id": msg_id_str,
            "rfc_message_id": rfc_msg_id,
            "in_reply_to": in_reply_to,
            "thread_id": thread_id,
            "inbox_id": email,
            "from": from_addr,
            "to": [extract_email_addr(&to_raw)],
            "subject": subject,
            "text": if text_body.is_empty() { "(empty message body)".to_string() } else { text_body.clone() },
            "html": html_opt,
            "timestamp": date_iso,
            "attachments": attachments,
            "provider": provider
        });

        let mut messages = db
            .get_cached_thread_detail(&thread_id)
            .ok()
            .flatten()
            .and_then(|v| v.get("messages").and_then(|m| m.as_array()).cloned())
            .unwrap_or_default();

        if !messages
            .iter()
            .any(|m| m.get("message_id").and_then(|v| v.as_str()) == Some(&msg_id_str))
        {
            messages.push(msg_json);
        }

        let thread_summary = json!({
            "thread_id": thread_id,
            "inbox_id": email,
            "provider": provider,
            "subject": subject,
            "preview": preview,
            "senders": [from_addr],
            "recipients": [email],
            "labels": ["inbox", provider, "unread"],
            "message_count": messages.len(),
            "timestamp": date_iso,
            "rfc_message_id": rfc_msg_id,
        });

        let mut thread_detail = thread_summary.clone();
        thread_detail["messages"] = Value::Array(messages);

        let _ = db.upsert_threads(&[thread_summary.clone()]);
        let _ = db.save_thread_detail(&thread_id, &email, &thread_detail);
        created_or_updated.push(thread_summary);
    }

    Ok((new_uv, new_last_uid, created_or_updated))
}

// ==================== GMAIL ====================

pub async fn connect_gmail_cutoff(
    email: String,
    app_password: String,
) -> Result<ExternalConnectResult, String> {
    let email_clean = email.trim().to_string();
    let pw_clean: String = app_password.chars().filter(|c| !c.is_whitespace()).collect();
    if email_clean.is_empty() || pw_clean.is_empty() {
        return Err("Both Gmail address and App Password are required.".to_string());
    }

    let (uv, cutoff) = capture_imap_cutoff(
        "imap.gmail.com".to_string(),
        993,
        email_clean.clone(),
        pw_clean.clone(),
        false,
        false,
    )
    .await?;

    let connected_at = Utc::now().to_rfc3339();
    let mut cfg = config::load_config();
    cfg.gmail_email = email_clean.clone();
    cfg.gmail_app_password = pw_clean;
    cfg.gmail_uid_validity = Some(uv);
    cfg.gmail_last_uid = Some(cutoff);
    cfg.gmail_connected_at = connected_at.clone();
    config::save_config(&cfg)?;

    Ok(ExternalConnectResult {
        provider: "gmail".to_string(),
        email: email_clean,
        uid_validity: uv,
        cutoff_uid: cutoff,
        connected_at,
    })
}

pub async fn sync_new_gmail(db: &LocalDb) -> Result<ExternalSyncResult, String> {
    let cfg = config::load_config();
    if cfg.gmail_email.trim().is_empty() || cfg.gmail_app_password.trim().is_empty() {
        return Ok(ExternalSyncResult {
            provider: "gmail".to_string(),
            fetched_count: 0,
            last_uid: 0,
            new_threads: Vec::new(),
        });
    }

    let prev_uv = cfg.gmail_uid_validity.unwrap_or(0);
    let prev_last = cfg.gmail_last_uid.unwrap_or(0);
    let (new_uv, new_last, threads) = poll_imap_since_uid(
        "gmail",
        "gmail_thr_",
        "imap.gmail.com".to_string(),
        993,
        cfg.gmail_email.clone(),
        cfg.gmail_app_password.clone(),
        false,
        false,
        prev_uv,
        prev_last,
        db,
    )
    .await?;

    if new_last != prev_last || new_uv != prev_uv {
        let mut updated = config::load_config();
        updated.gmail_uid_validity = Some(new_uv);
        updated.gmail_last_uid = Some(new_last);
        let _ = config::save_config(&updated);
    }

    Ok(ExternalSyncResult {
        provider: "gmail".to_string(),
        fetched_count: threads.len(),
        last_uid: new_last,
        new_threads: threads,
    })
}

pub async fn send_gmail_smtp(
    to: Vec<String>,
    cc: Vec<String>,
    subject: String,
    text: String,
    in_reply_to: Option<String>,
) -> Result<Value, String> {
    let cfg = config::load_config();
    if cfg.gmail_email.trim().is_empty() || cfg.gmail_app_password.trim().is_empty() {
        return Err("Gmail is not configured. Connect Gmail in CFG first.".to_string());
    }
    send_smtp_common(
        "gmail",
        "smtp.gmail.com",
        465,
        false,
        false,
        &cfg.gmail_email,
        &cfg.gmail_app_password,
        to,
        cc,
        subject,
        text,
        in_reply_to,
    )
    .await
}

// ==================== PROTON MAIL (BRIDGE) ====================

pub async fn connect_proton_cutoff(
    email: String,
    bridge_password: String,
    imap_host: Option<String>,
    imap_port: Option<u16>,
    smtp_host: Option<String>,
    smtp_port: Option<u16>,
) -> Result<ExternalConnectResult, String> {
    let email_clean = email.trim().to_string();
    let pw_clean = bridge_password.trim().to_string();
    if email_clean.is_empty() || pw_clean.is_empty() {
        return Err("Both Proton Mail address and Proton Bridge password are required.".to_string());
    }

    let i_host = imap_host
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "127.0.0.1".to_string());
    let i_port = imap_port.unwrap_or(1143);
    let s_host = smtp_host
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "127.0.0.1".to_string());
    let s_port = smtp_port.unwrap_or(1025);
    let is_local = i_host == "127.0.0.1" || i_host == "localhost";

    let (uv, cutoff) = capture_imap_cutoff(
        i_host.clone(),
        i_port,
        email_clean.clone(),
        pw_clean.clone(),
        true,
        is_local,
    )
    .await?;

    let connected_at = Utc::now().to_rfc3339();
    let mut cfg = config::load_config();
    cfg.proton_email = email_clean.clone();
    cfg.proton_password = pw_clean;
    cfg.proton_imap_host = i_host;
    cfg.proton_imap_port = i_port;
    cfg.proton_smtp_host = s_host;
    cfg.proton_smtp_port = s_port;
    cfg.proton_uid_validity = Some(uv);
    cfg.proton_last_uid = Some(cutoff);
    cfg.proton_connected_at = connected_at.clone();
    config::save_config(&cfg)?;

    Ok(ExternalConnectResult {
        provider: "proton".to_string(),
        email: email_clean,
        uid_validity: uv,
        cutoff_uid: cutoff,
        connected_at,
    })
}

pub async fn sync_new_proton(db: &LocalDb) -> Result<ExternalSyncResult, String> {
    let cfg = config::load_config();
    if cfg.proton_email.trim().is_empty() || cfg.proton_password.trim().is_empty() {
        return Ok(ExternalSyncResult {
            provider: "proton".to_string(),
            fetched_count: 0,
            last_uid: 0,
            new_threads: Vec::new(),
        });
    }

    let prev_uv = cfg.proton_uid_validity.unwrap_or(0);
    let prev_last = cfg.proton_last_uid.unwrap_or(0);
    let is_local = cfg.proton_imap_host == "127.0.0.1" || cfg.proton_imap_host == "localhost";

    let (new_uv, new_last, threads) = poll_imap_since_uid(
        "proton",
        "proton_thr_",
        cfg.proton_imap_host.clone(),
        cfg.proton_imap_port,
        cfg.proton_email.clone(),
        cfg.proton_password.clone(),
        true,
        is_local,
        prev_uv,
        prev_last,
        db,
    )
    .await?;

    if new_last != prev_last || new_uv != prev_uv {
        let mut updated = config::load_config();
        updated.proton_uid_validity = Some(new_uv);
        updated.proton_last_uid = Some(new_last);
        let _ = config::save_config(&updated);
    }

    Ok(ExternalSyncResult {
        provider: "proton".to_string(),
        fetched_count: threads.len(),
        last_uid: new_last,
        new_threads: threads,
    })
}

pub async fn send_proton_smtp(
    to: Vec<String>,
    cc: Vec<String>,
    subject: String,
    text: String,
    in_reply_to: Option<String>,
) -> Result<Value, String> {
    let cfg = config::load_config();
    if cfg.proton_email.trim().is_empty() || cfg.proton_password.trim().is_empty() {
        return Err("Proton Mail is not configured. Connect Proton Bridge in CFG first.".to_string());
    }
    let is_local = cfg.proton_smtp_host == "127.0.0.1" || cfg.proton_smtp_host == "localhost";
    send_smtp_common(
        "proton",
        &cfg.proton_smtp_host,
        cfg.proton_smtp_port,
        true,
        is_local,
        &cfg.proton_email,
        &cfg.proton_password,
        to,
        cc,
        subject,
        text,
        in_reply_to,
    )
    .await
}

#[allow(clippy::too_many_arguments)]
async fn send_smtp_common(
    provider: &str,
    host: &str,
    port: u16,
    use_starttls: bool,
    accept_invalid_certs: bool,
    from_email: &str,
    password: &str,
    to: Vec<String>,
    cc: Vec<String>,
    subject: String,
    text: String,
    in_reply_to: Option<String>,
) -> Result<Value, String> {
    let from_mb: Mailbox = from_email
        .parse()
        .map_err(|e| format!("Invalid sender address '{}': {}", from_email, e))?;

    let mut builder = LettreMessage::builder()
        .from(from_mb)
        .subject(subject.clone());

    if to.is_empty() {
        return Err("At least one recipient is required.".to_string());
    }
    for addr in &to {
        let mb: Mailbox = addr
            .trim()
            .parse()
            .map_err(|e| format!("Invalid To address '{}': {}", addr, e))?;
        builder = builder.to(mb);
    }
    for addr in &cc {
        if addr.trim().is_empty() {
            continue;
        }
        let mb: Mailbox = addr
            .trim()
            .parse()
            .map_err(|e| format!("Invalid Cc address '{}': {}", addr, e))?;
        builder = builder.cc(mb);
    }

    if let Some(reply_id) = in_reply_to.filter(|s| !s.trim().is_empty()) {
        builder = builder.in_reply_to(reply_id.clone());
        builder = builder.references(reply_id);
    }

    let email_msg = builder
        .header(header::ContentType::TEXT_PLAIN)
        .body(text)
        .map_err(|e| format!("Failed to construct email: {}", e))?;

    let creds = Credentials::new(from_email.to_string(), password.to_string());

    let mailer: AsyncSmtpTransport<Tokio1Executor> = if use_starttls {
        let mut tls_builder = TlsParameters::builder(host.to_string());
        if accept_invalid_certs {
            tls_builder = tls_builder
                .dangerous_accept_invalid_certs(true)
                .dangerous_accept_invalid_hostnames(true);
        }
        let tls_params = tls_builder
            .build()
            .map_err(|e| format!("SMTP TLS setup failed: {}", e))?;
        AsyncSmtpTransport::<Tokio1Executor>::builder_dangerous(host)
            .port(port)
            .tls(Tls::Required(tls_params))
            .credentials(creds)
            .build()
    } else {
        AsyncSmtpTransport::<Tokio1Executor>::relay(host)
            .map_err(|e| format!("SMTP relay setup failed: {}", e))?
            .port(port)
            .credentials(creds)
            .build()
    };

    mailer
        .send(email_msg)
        .await
        .map_err(|e| format!("{} SMTP send failed: {}", provider, e))?;

    Ok(json!({
        "ok": true,
        "provider": provider,
        "from": from_email,
        "to": to,
        "subject": subject
    }))
}

pub async fn set_imap_seen_flags(provider: &str, uids: Vec<u32>, seen: bool) -> Result<(), String> {
    if uids.is_empty() {
        return Ok(());
    }
    let cfg = config::load_config();
    let (host, port, email, password, use_starttls, accept_invalid_certs) = match provider {
        "gmail" => {
            if cfg.gmail_email.trim().is_empty() || cfg.gmail_app_password.trim().is_empty() {
                return Ok(());
            }
            (
                "imap.gmail.com".to_string(),
                993u16,
                cfg.gmail_email,
                cfg.gmail_app_password,
                false,
                false,
            )
        }
        "proton" => {
            if cfg.proton_email.trim().is_empty() || cfg.proton_password.trim().is_empty() {
                return Ok(());
            }
            let is_local =
                cfg.proton_imap_host == "127.0.0.1" || cfg.proton_imap_host == "localhost";
            (
                cfg.proton_imap_host,
                cfg.proton_imap_port,
                cfg.proton_email,
                cfg.proton_password,
                true,
                is_local,
            )
        }
        _ => return Ok(()),
    };

    let uid_set = uids
        .iter()
        .map(|u| u.to_string())
        .collect::<Vec<_>>()
        .join(",");
    let query = if seen {
        "+FLAGS.SILENT (\\Seen)"
    } else {
        "-FLAGS.SILENT (\\Seen)"
    };

    tokio::task::spawn_blocking(move || -> Result<(), String> {
        let mut session = connect_imap_tls(
            &host,
            port,
            &email,
            &password,
            use_starttls,
            accept_invalid_certs,
        )?;
        session
            .select("INBOX")
            .map_err(|e| format!("Failed to SELECT INBOX: {}", e))?;
        session
            .uid_store(&uid_set, query)
            .map_err(|e| format!("IMAP UID STORE failed: {}", e))?;
        let _ = session.logout();
        Ok(())
    })
    .await
    .map_err(|e| format!("IMAP flag update task error: {}", e))?
}
