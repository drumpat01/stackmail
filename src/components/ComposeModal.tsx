import React, { useEffect, useState } from "react";
import type { InboxRecord } from "../types";

interface ComposeModalProps {
  open: boolean;
  inboxes: InboxRecord[];
  defaultInboxId?: string;
  onClose: () => void;
  onSend: (args: {
    inboxId: string;
    to: string[];
    cc: string[];
    subject: string;
    text: string;
    labels: string[];
  }) => Promise<void>;
  onSaveDraft: (args: {
    inboxId: string;
    to: string[];
    subject: string;
    text: string;
    sendAt?: string;
    labels: string[];
  }) => Promise<void>;
}

export const ComposeModal: React.FC<ComposeModalProps> = ({
  open,
  inboxes,
  defaultInboxId,
  onClose,
  onSend,
  onSaveDraft,
}) => {
  const [inboxId, setInboxId] = useState(defaultInboxId || inboxes[0]?.inbox_id || "");
  const [to, setTo] = useState("");
  const [cc, setCc] = useState("");
  const [subject, setSubject] = useState("");
  const [labelsInput, setLabelsInput] = useState("");
  const [sendAt, setSendAt] = useState("");
  const [text, setText] = useState("");
  const [mode, setMode] = useState<"markdown" | "plain">("markdown");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setInboxId(defaultInboxId || inboxes[0]?.inbox_id || "");
    }
  }, [open, defaultInboxId, inboxes]);

  if (!open) return null;

  const selectedSender = inboxes.find((i) => i.inbox_id === inboxId);
  const selectedProvider = selectedSender?.provider || "agentmail";

  const parseList = (s: string) =>
    s
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);

  const handleSend = async () => {
    const toList = parseList(to);
    if (!inboxId || toList.length === 0) return;
    setBusy(true);
    try {
      await onSend({
        inboxId,
        to: toList,
        cc: parseList(cc),
        subject: subject.trim() || "(no subject)",
        text,
        labels: parseList(labelsInput),
      });
      setTo("");
      setCc("");
      setSubject("");
      setText("");
      setLabelsInput("");
      setSendAt("");
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleDraft = async () => {
    if (!inboxId) return;
    setBusy(true);
    try {
      await onSaveDraft({
        inboxId,
        to: parseList(to),
        subject: subject.trim() || "(no subject)",
        text,
        sendAt: sendAt.trim() || undefined,
        labels: parseList(labelsInput),
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="corner-box corner-blue modal-card modal-card-wide" onClick={(e) => e.stopPropagation()}>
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
          <span className="accent-blue" style={{ fontWeight: 700, letterSpacing: "0.08em" }}>
            ■ COMPOSE MESSAGE
          </span>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              className={`btn btn-sm ${mode === "markdown" ? "btn-solid" : ""}`}
              onClick={() => setMode("markdown")}
            >
              MARKDOWN
            </button>
            <button
              className={`btn btn-sm ${mode === "plain" ? "btn-solid" : ""}`}
              onClick={() => setMode("plain")}
            >
              PLAIN
            </button>
            <button className="btn btn-sm" onClick={onClose}>
              ESC ×
            </button>
          </div>
        </div>

        <div className="compose-body" style={{ padding: "8px 18px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="form-row">
            <label>FROM</label>
            <select value={inboxId} onChange={(e) => setInboxId(e.target.value)}>
              {inboxes.map((i) => (
                <option key={i.inbox_id} value={i.inbox_id}>
                  {i.inbox_id}
                  {i.provider === "gmail"
                    ? " [GMAIL]"
                    : i.provider === "proton"
                    ? " [PROTON]"
                    : " [AGENTMAIL]"}
                </option>
              ))}
            </select>
          </div>
          <div className="form-row">
            <label>TO</label>
            <input
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="recipient@domain.com (comma separated)"
            />
          </div>
          <div className="form-row">
            <label>CC</label>
            <input
              value={cc}
              onChange={(e) => setCc(e.target.value)}
              placeholder="optional cc addresses"
            />
          </div>
          <div className="form-row">
            <label>SUBJECT</label>
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subject line"
            />
          </div>
          <div className="form-row">
            <label>LABELS</label>
            <input
              value={labelsInput}
              onChange={(e) => setLabelsInput(e.target.value)}
              placeholder="tags, comma-separated"
            />
          </div>
          <div className="form-row">
            <label>SCHEDULE</label>
            <input
              value={sendAt}
              onChange={(e) => setSendAt(e.target.value)}
              placeholder="ISO-8601 UTC, optional"
            />
          </div>

          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder={
              mode === "markdown"
                ? "Write your message (Markdown supported)..."
                : "Write your message..."
            }
            style={{ minHeight: 200, padding: 12, background: "var(--bg-elev)" }}
          />

          <div className="compose-footer" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <span className="cli-hint">
              {selectedProvider === "gmail"
                ? `SMTP smtp.gmail.com:465 · FROM ${inboxId}`
                : selectedProvider === "proton"
                ? `PROTON BRIDGE SMTP · FROM ${inboxId}`
                : `$ agentmail inboxes:messages send --inbox-id ${inboxId || "inbox_id"} --to ${
                    parseList(to)[0] || "user@example.com"
                  }`}
            </span>
            <div style={{ display: "flex", gap: 8 }}>
              {selectedProvider === "agentmail" && (
                <button className="btn" disabled={busy} onClick={() => void handleDraft()}>
                  SAVE DRAFT
                </button>
              )}
              <button
                className="btn btn-solid"
                disabled={busy || !inboxId || parseList(to).length === 0}
                onClick={() => void handleSend()}
              >
                {busy ? "SENDING..." : "SEND MESSAGE ⌘↵"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
