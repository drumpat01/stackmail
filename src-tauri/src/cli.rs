#[cfg(not(any(target_os = "android", target_os = "ios")))]
use crate::config;
use serde::{Deserialize, Serialize};
#[cfg(not(any(target_os = "android", target_os = "ios")))]
use std::path::PathBuf;
#[cfg(not(any(target_os = "android", target_os = "ios")))]
use std::process::Command;
#[cfg(not(any(target_os = "android", target_os = "ios")))]
use std::time::Instant;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CliRunResult {
    pub command: String,
    pub binary: String,
    pub stdout: String,
    pub stderr: String,
    pub exit_code: i32,
    pub duration_ms: u128,
}

pub fn detect_cli_binary(preferred: &str) -> Option<String> {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = preferred;
        return None;
    }

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        if !preferred.trim().is_empty() && PathBuf::from(preferred.trim()).exists() {
            return Some(preferred.trim().to_string());
        }

        let home = dirs::home_dir().unwrap_or_default();

        #[cfg(target_os = "windows")]
        {
            if let Ok(out) = Command::new("where").arg("agentmail").output() {
                if out.status.success() {
                    if let Some(first) = String::from_utf8_lossy(&out.stdout)
                        .lines()
                        .map(|l| l.trim())
                        .find(|l| !l.is_empty())
                    {
                        return Some(first.to_string());
                    }
                }
            }
            let win_candidates = vec![
                dirs::data_dir()
                    .unwrap_or_default()
                    .join("npm/agentmail.cmd"),
                home.join(".cargo/bin/agentmail.exe"),
            ];
            for c in win_candidates {
                if c.exists() {
                    return Some(c.to_string_lossy().to_string());
                }
            }
            return None;
        }

        #[cfg(not(target_os = "windows"))]
        {
            let candidates: Vec<PathBuf> = vec![
                PathBuf::from("agentmail"),
                home.join(".local/bin/agentmail"),
                home.join(".local/share/mise/shims/agentmail"),
                home.join(".cargo/bin/agentmail"),
                PathBuf::from("/usr/local/bin/agentmail"),
                PathBuf::from("/opt/homebrew/bin/agentmail"),
                PathBuf::from("/usr/bin/agentmail"),
            ];

            for c in candidates {
                if c == PathBuf::from("agentmail") {
                    if let Ok(out) = Command::new("which").arg("agentmail").output() {
                        if out.status.success() {
                            let found = String::from_utf8_lossy(&out.stdout).trim().to_string();
                            if !found.is_empty() {
                                return Some(found);
                            }
                        }
                    }
                } else if c.exists() {
                    return Some(c.to_string_lossy().to_string());
                }
            }

            None
        }
    }
}

#[cfg(any(test, not(any(target_os = "android", target_os = "ios"))))]
fn split_args(input: &str) -> Result<Vec<String>, String> {
    let mut args = Vec::new();
    let mut current = String::new();
    let mut quote: Option<char> = None;
    let mut escape = false;

    for ch in input.chars() {
        if escape {
            current.push(ch);
            escape = false;
            continue;
        }
        if ch == '\\' && quote != Some('\'') {
            escape = true;
            continue;
        }
        if let Some(q) = quote {
            if ch == q {
                quote = None;
            } else {
                current.push(ch);
            }
        } else if ch == '"' || ch == '\'' {
            quote = Some(ch);
        } else if ch.is_whitespace() {
            if !current.is_empty() {
                args.push(std::mem::take(&mut current));
            }
        } else {
            current.push(ch);
        }
    }

    if quote.is_some() {
        return Err("Unclosed quote in CLI command".to_string());
    }
    if !current.is_empty() {
        args.push(current);
    }
    Ok(args)
}

pub async fn run_agentmail_cli(raw_input: String) -> Result<CliRunResult, String> {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = raw_input;
        return Err("agentmail-cli is desktop-only and cannot run on iOS or Android.".to_string());
    }

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        let cfg = config::load_config();
        let (api_key, _) = config::resolve_api_key(&cfg);
        let binary = detect_cli_binary(&cfg.cli_path).ok_or_else(|| {
            "agentmail-cli binary not found on PATH. Install via: npm install -g agentmail-cli (or curl -LsSf https://github.com/agentmail-to/agentmail-cli/releases/latest/download/agentmail-cli-installer.sh | sh)".to_string()
        })?;

        let mut parsed = split_args(raw_input.trim())?;
        if parsed
            .first()
            .map(|s| s == "agentmail" || s == "$")
            .unwrap_or(false)
        {
            parsed.remove(0);
        }
        if parsed.first().map(|s| s == "agentmail").unwrap_or(false) {
            parsed.remove(0);
        }

        let display_cmd = format!("agentmail {}", parsed.join(" "));
        let bin_clone = binary.clone();
        let args_clone = parsed.clone();

        let output = tokio::task::spawn_blocking(move || {
            let start = Instant::now();
            let mut cmd = Command::new(&bin_clone);
            cmd.args(&args_clone);
            if !api_key.is_empty() {
                cmd.env("AGENTMAIL_API_KEY", &api_key);
            }
            let res = cmd.output();
            (res, start.elapsed().as_millis())
        })
        .await
        .map_err(|e| format!("CLI task join error: {}", e))?;

        let (res, duration_ms) = output;
        let out = res.map_err(|e| format!("Failed to execute {}: {}", binary, e))?;

        Ok(CliRunResult {
            command: display_cmd,
            binary,
            stdout: String::from_utf8_lossy(&out.stdout).to_string(),
            stderr: String::from_utf8_lossy(&out.stderr).to_string(),
            exit_code: out.status.code().unwrap_or(-1),
            duration_ms,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_quoted_cli_arguments_cleanly() {
        let args = split_args(
            r#"inboxes:messages send --inbox-id ceo@agentmail.to --subject "Hello World" --text 'Single quoted'"#,
        )
        .unwrap();
        assert_eq!(
            args,
            vec![
                "inboxes:messages",
                "send",
                "--inbox-id",
                "ceo@agentmail.to",
                "--subject",
                "Hello World",
                "--text",
                "Single quoted"
            ]
        );
    }

    #[test]
    fn rejects_unclosed_quotes() {
        assert!(split_args(r#"inboxes create --display-name "unterminated"#).is_err());
    }
}

