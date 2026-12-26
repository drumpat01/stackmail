import React, { useEffect, useState } from "react";
import type { BodyFontMode, FontStyleConfig, OpenMonoWidth, PublicConfigStatus } from "../types";
import { isIosRuntime } from "../platform";

interface SettingsModalProps {
  open: boolean;
  config: PublicConfigStatus | null;
  fontStyle: FontStyleConfig;
  onChangeFontStyle: (next: FontStyleConfig) => void;
  onResetLayout: () => void;
  onClose: () => void;
  onSave: (args: {
    apiKey?: string;
    apiBaseUrl?: string;
    wsUrl?: string;
    cliPath?: string;
  }) => Promise<void>;
  onConnectGmail: (email: string, appPassword: string) => Promise<void>;
  onDisconnectGmail: () => Promise<void>;
  onConnectProton: (args: {
    email: string;
    bridgePassword: string;
    imapHost: string;
    imapPort: number;
    smtpHost: string;
    smtpPort: number;
  }) => Promise<void>;
  onDisconnectProton: () => Promise<void>;
  onClearCache: () => Promise<void>;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  config,
  fontStyle,
  onChangeFontStyle,
  onResetLayout,
  onClose,
  onSave,
  onConnectGmail,
  onDisconnectGmail,
  onConnectProton,
  onDisconnectProton,
  onClearCache,
}) => {
  const [apiKey, setApiKey] = useState("");
  const [apiBaseUrl, setApiBaseUrl] = useState("https://api.agentmail.to/v0");
  const [wsUrl, setWsUrl] = useState("wss://ws.agentmail.to/v0");
  const [cliPath, setCliPath] = useState("");
  const [saving, setSaving] = useState(false);

  const [gmailEmail, setGmailEmail] = useState("");
  const [gmailPass, setGmailPass] = useState("");
  const [gmailBusy, setGmailBusy] = useState(false);

  const [protonEmail, setProtonEmail] = useState("");
  const [protonPass, setProtonPass] = useState("");
  const [protonImapHost, setProtonImapHost] = useState("127.0.0.1");
  const [protonImapPort, setProtonImapPort] = useState("1143");
  const [protonSmtpHost, setProtonSmtpHost] = useState("127.0.0.1");
  const [protonSmtpPort, setProtonSmtpPort] = useState("1025");
  const [protonBusy, setProtonBusy] = useState(false);

  useEffect(() => {
    if (open && config) {
      setApiKey("");
      setApiBaseUrl(config.api_base_url || "https://api.agentmail.to/v0");
      setWsUrl(config.ws_url || "wss://ws.agentmail.to/v0");
      setCliPath(config.cli_path || "");
      setGmailEmail(config.gmail_email || "");
      setGmailPass("");
      setProtonEmail(config.proton_email || "");
      setProtonPass("");
      setProtonImapHost(config.proton_imap_host || "127.0.0.1");
      setProtonImapPort(String(config.proton_imap_port || 1143));
      setProtonSmtpHost(config.proton_smtp_host || "127.0.0.1");
      setProtonSmtpPort(String(config.proton_smtp_port || 1025));
    }
  }, [open, config]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        apiKey: apiKey.trim() ? apiKey.trim() : undefined,
        apiBaseUrl: apiBaseUrl.trim(),
        wsUrl: wsUrl.trim(),
        cliPath: cliPath.trim(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="corner-box modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="corner-b" />
        <div
          style={{
            padding: "12px 16px",
            borderBottom: "1px solid var(--border)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span style={{ fontWeight: 700, letterSpacing: "0.08em" }}>
            LOCAL CONFIGURATION // AGENTMAIL
          </span>
          <button className="btn btn-sm" onClick={onClose}>
            ESC ×
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          style={{
            padding: "14px 18px 18px",
            display: "flex",
            flexDirection: "column",
            gap: 12,
            overflowY: "auto",
          }}
        >
          <div style={{ fontSize: 11, color: "var(--fg-muted)" }}>
            API KEY STATUS:{" "}
            {config?.has_api_key
              ? `CONFIGURED (${config.api_key_source.toUpperCase()} · ${config.api_key_masked})`
              : "NOT SET (RUNNING IN LOCAL DEMO MODE)"}
          </div>

          <div className="form-row">
            <label>API KEY</label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={
                config?.has_api_key
                  ? "Leave blank to keep existing key"
                  : "Paste am_... key"
              }
            />
          </div>

          <div className="form-row">
            <label>API URL</label>
            <input value={apiBaseUrl} onChange={(e) => setApiBaseUrl(e.target.value)} />
          </div>

          <div className="form-row">
            <label>WS URL</label>
            <input value={wsUrl} onChange={(e) => setWsUrl(e.target.value)} />
          </div>

          {!isIosRuntime() && (
          <div className="form-row">
            <label>CLI BIN</label>
            <input
              value={cliPath}
              onChange={(e) => setCliPath(e.target.value)}
              placeholder={config?.cli_detected || "Auto-detect agentmail on PATH"}
            />
          </div>
          )}

          <div
            style={{
              marginTop: 4,
              paddingTop: 10,
              borderTop: "1px solid var(--border)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div className="accent-violet" style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em" }}>
              ■ OPENMONO TYPOGRAPHY
            </div>

            <div className="form-row">
              <label>WIDTH</label>
              <select
                value={fontStyle.width}
                onChange={(e) =>
                  onChangeFontStyle({ ...fontStyle, width: e.target.value as OpenMonoWidth })
                }
              >
                <option value="regular">OpenMono Regular</option>
                <option value="semi-condensed">OpenMono SemiCondensed</option>
                <option value="condensed">OpenMono Condensed</option>
                <option value="extra-condensed">OpenMono ExtraCondensed</option>
                <option value="ultra-condensed">OpenMono UltraCondensed</option>
              </select>
            </div>

            <div className="form-row">
              <label>WEIGHT</label>
              <select
                value={fontStyle.weight}
                onChange={(e) =>
                  onChangeFontStyle({ ...fontStyle, weight: Number(e.target.value) })
                }
              >
                <option value={300}>300 — Light</option>
                <option value={400}>400 — Regular</option>
                <option value={500}>500 — Medium</option>
                <option value={600}>600 — SemiBold</option>
                <option value={700}>700 — Bold</option>
              </select>
            </div>

            <div className="form-row">
              <label>BODY FONT</label>
              <select
                value={fontStyle.bodyFont}
                onChange={(e) =>
                  onChangeFontStyle({ ...fontStyle, bodyFont: e.target.value as BodyFontMode })
                }
              >
                <option value="openmono-regular">OpenMono Regular (easier prose reading)</option>
                <option value="sans">Clean Sans-Serif (Inter / System)</option>
                <option value="inherit">Match UI Width</option>
              </select>
            </div>

            <div className="form-row">
              <label>SIZE / ITALIC</label>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <select
                  value={fontStyle.size}
                  onChange={(e) =>
                    onChangeFontStyle({ ...fontStyle, size: Number(e.target.value) })
                  }
                  style={{ width: 92 }}
                >
                  <option value={11}>11 px</option>
                  <option value={12}>12 px</option>
                  <option value={13}>13 px</option>
                  <option value={14}>14 px</option>
                  <option value={15}>15 px</option>
                  <option value={16}>16 px</option>
                </select>
                <button
                  type="button"
                  className={`btn btn-sm ${fontStyle.italic ? "btn-solid" : ""}`}
                  onClick={() =>
                    onChangeFontStyle({ ...fontStyle, italic: !fontStyle.italic })
                  }
                >
                  ITALIC: {fontStyle.italic ? "ON" : "OFF"}
                </button>
              </div>
            </div>

            <div
              style={{
                padding: "8px 10px",
                border: "1px solid var(--border)",
                background: "var(--bg-elev)",
                fontSize: fontStyle.size,
              }}
            >
              PREVIEW: ceo@agentmail.to // 0123456789 !== === -&gt; [NEEDS-REPLY]
            </div>
          </div>

          {/* GMAIL SECTION */}
          <div
            style={{
              marginTop: 4,
              paddingTop: 10,
              borderTop: "1px solid var(--border)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="accent-red" style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em" }}>
                ■ GMAIL (IMAP/SMTP — NEW MAIL ONLY)
              </span>
              <span className={`tag tag-upper ${config?.has_gmail ? "tag-green" : ""}`}>
                {config?.has_gmail ? `CONNECTED · UID>${config.gmail_last_uid ?? 0}` : "DISCONNECTED"}
              </span>
            </div>
            <div style={{ fontSize: 11, color: "var(--fg-dim)" }}>
              Create a 16-char Google App Password at myaccount.google.com/apppasswords. Captures
              current UIDNEXT on connect so zero old Gmail is ever fetched.
            </div>
            <div className="form-row">
              <label>GMAIL</label>
              <input
                value={gmailEmail}
                onChange={(e) => setGmailEmail(e.target.value)}
                placeholder="you@gmail.com"
              />
            </div>
            <div className="form-row">
              <label>APP PASS</label>
              <input
                type="password"
                value={gmailPass}
                onChange={(e) => setGmailPass(e.target.value)}
                placeholder={config?.has_gmail ? "New app password" : "xxxx xxxx xxxx xxxx"}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              {config?.has_gmail && (
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  disabled={gmailBusy}
                  onClick={async () => {
                    setGmailBusy(true);
                    try {
                      await onDisconnectGmail();
                    } finally {
                      setGmailBusy(false);
                    }
                  }}
                >
                  DISCONNECT GMAIL
                </button>
              )}
              <button
                type="button"
                className="btn btn-solid btn-sm"
                disabled={gmailBusy || !gmailEmail.trim() || !gmailPass.trim()}
                onClick={async () => {
                  setGmailBusy(true);
                  try {
                    await onConnectGmail(gmailEmail.trim(), gmailPass.trim());
                    setGmailPass("");
                  } finally {
                    setGmailBusy(false);
                  }
                }}
              >
                {gmailBusy ? "CONNECTING..." : "CONNECT GMAIL (NO OLD MAIL)"}
              </button>
            </div>
          </div>

          {/* PROTON MAIL BRIDGE SECTION */}
          <div
            style={{
              marginTop: 4,
              paddingTop: 10,
              borderTop: "1px solid var(--border)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="accent-violet" style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em" }}>
                ■ PROTON MAIL (BRIDGE — NEW MAIL ONLY)
              </span>
              <span className={`tag tag-upper ${config?.has_proton ? "tag-green" : ""}`}>
                {isIosRuntime()
                  ? "DESKTOP ONLY"
                  : config?.has_proton
                    ? `CONNECTED · UID>${config.proton_last_uid ?? 0}`
                    : "DISCONNECTED"}
              </span>
            </div>
            <div style={{ fontSize: 11, color: "var(--fg-dim)" }}>
              {isIosRuntime()
                ? "Proton Mail Bridge listens on 127.0.0.1 on a computer. Connect Proton from the desktop StackMail app."
                : "Requires Proton Mail Bridge running locally (default 127.0.0.1 · IMAP 1143 / SMTP 1025). Uses your Bridge-generated password and captures UIDNEXT so zero old mail is fetched."}
            </div>
            {!isIosRuntime() && (
            <>
            <div className="form-row">
              <label>PROTON</label>
              <input
                value={protonEmail}
                onChange={(e) => setProtonEmail(e.target.value)}
                placeholder="you@proton.me"
              />
            </div>
            <div className="form-row">
              <label>BRIDGE PW</label>
              <input
                type="password"
                value={protonPass}
                onChange={(e) => setProtonPass(e.target.value)}
                placeholder={config?.has_proton ? "New Bridge password" : "Bridge mailbox password"}
              />
            </div>
            <div className="form-row">
              <label>IMAP / SMTP</label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 68px 1fr 68px", gap: 6 }}>
                <input
                  value={protonImapHost}
                  onChange={(e) => setProtonImapHost(e.target.value)}
                  placeholder="127.0.0.1"
                  style={{ border: "1px solid var(--border)", padding: "3px 6px" }}
                />
                <input
                  value={protonImapPort}
                  onChange={(e) => setProtonImapPort(e.target.value)}
                  placeholder="1143"
                  style={{ border: "1px solid var(--border)", padding: "3px 6px" }}
                />
                <input
                  value={protonSmtpHost}
                  onChange={(e) => setProtonSmtpHost(e.target.value)}
                  placeholder="127.0.0.1"
                  style={{ border: "1px solid var(--border)", padding: "3px 6px" }}
                />
                <input
                  value={protonSmtpPort}
                  onChange={(e) => setProtonSmtpPort(e.target.value)}
                  placeholder="1025"
                  style={{ border: "1px solid var(--border)", padding: "3px 6px" }}
                />
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              {config?.has_proton && (
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  disabled={protonBusy}
                  onClick={async () => {
                    setProtonBusy(true);
                    try {
                      await onDisconnectProton();
                    } finally {
                      setProtonBusy(false);
                    }
                  }}
                >
                  DISCONNECT PROTON
                </button>
              )}
              <button
                type="button"
                className="btn btn-solid btn-sm"
                disabled={protonBusy || !protonEmail.trim() || !protonPass.trim()}
                onClick={async () => {
                  setProtonBusy(true);
                  try {
                    await onConnectProton({
                      email: protonEmail.trim(),
                      bridgePassword: protonPass.trim(),
                      imapHost: protonImapHost.trim() || "127.0.0.1",
                      imapPort: Number(protonImapPort) || 1143,
                      smtpHost: protonSmtpHost.trim() || "127.0.0.1",
                      smtpPort: Number(protonSmtpPort) || 1025,
                    });
                    setProtonPass("");
                  } finally {
                    setProtonBusy(false);
                  }
                }}
              >
                {protonBusy ? "CONNECTING..." : "CONNECT PROTON (NO OLD MAIL)"}
              </button>
            </div>
            </>
            )}
          </div>

          <div style={{ fontSize: 11, color: "var(--fg-dim)" }}>
            LOCAL SQLITE CACHE: {config?.db_path || "~/.local/share/agentmail-local/cache.db"}
          </div>

          <div className="settings-footer" style={{ display: "flex", justifyContent: "space-between", paddingTop: 8, gap: 8 }}>
            <div className="settings-footer-group" style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={async () => {
                  await onClearCache();
                  onClose();
                }}
              >
                CLEAR CACHE
              </button>
              <button type="button" className="btn btn-sm" onClick={onResetLayout}>
                RESET WIDTHS
              </button>
            </div>
            <div className="settings-footer-group" style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn" onClick={onClose}>
                CANCEL
              </button>
              <button type="submit" className="btn btn-solid" disabled={saving}>
                {saving ? "SAVING..." : "SAVE & SYNC"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
