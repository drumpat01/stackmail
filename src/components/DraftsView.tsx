import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { tagColorClass } from "../labelColors";
import type { DraftRecord, InboxRecord } from "../types";

interface DraftsViewProps {
  drafts: DraftRecord[];
  inboxes: InboxRecord[];
  onApproveSend: (draft: DraftRecord) => Promise<void>;
  onUpdateDraft: (
    draft: DraftRecord,
    updates: { to: string[]; subject: string; text: string; sendAt: string }
  ) => Promise<void>;
  onRejectDraft: (draft: DraftRecord) => Promise<void>;
  onCreateNewDraft: () => void;
  queueWidth: number;
  onResizeQueue: (width: number, commit: boolean) => void;
  isPhone?: boolean;
  isTablet?: boolean;
  onPhoneEditorOpenChange?: (open: boolean) => void;
}

export const DraftsView: React.FC<DraftsViewProps> = ({
  drafts,
  inboxes,
  onApproveSend,
  onUpdateDraft,
  onRejectDraft,
  onCreateNewDraft,
  queueWidth,
  onResizeQueue,
  isPhone = false,
  isTablet = false,
  onPhoneEditorOpenChange,
}) => {
  const compact = isPhone || isTablet;
  const [filter, setFilter] = useState<"all" | "pending" | "scheduled">("all");
  const [selectedId, setSelectedId] = useState<string | null>(drafts[0]?.draft_id ?? null);
  const [phoneEditorOpen, setPhoneEditorOpen] = useState(false);

  const setEditorOpen = (open: boolean) => {
    setPhoneEditorOpen(open);
    onPhoneEditorOpenChange?.(open);
  };
  const [toField, setToField] = useState("");
  const [subjectField, setSubjectField] = useState("");
  const [textField, setTextField] = useState("");
  const [sendAtField, setSendAtField] = useState("");
  const [busy, setBusy] = useState(false);
  const [resizing, setResizing] = useState(false);

  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const initial = queueWidth;
    let latest = initial;
    setResizing(true);

    const onMove = (ev: PointerEvent) => {
      latest = Math.min(600, Math.max(220, Math.round(initial + (ev.clientX - startX))));
      onResizeQueue(latest, false);
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setResizing(false);
      onResizeQueue(latest, true);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const filteredDrafts = useMemo(() => {
    return drafts.filter((d) => {
      const isSched = Boolean(d.send_at);
      if (filter === "scheduled") return isSched;
      if (filter === "pending") return !isSched;
      return true;
    });
  }, [drafts, filter]);

  const activeDraft = useMemo(() => {
    return (
      filteredDrafts.find((d) => d.draft_id === selectedId) ??
      filteredDrafts[0] ??
      null
    );
  }, [filteredDrafts, selectedId]);

  useEffect(() => {
    if (activeDraft) {
      setSelectedId(activeDraft.draft_id);
      setToField((activeDraft.to ?? []).join(", "));
      setSubjectField(activeDraft.subject ?? "");
      setTextField(activeDraft.text ?? "");
      setSendAtField(activeDraft.send_at ?? "");
    }
  }, [activeDraft?.draft_id]);

  const pendingCount = drafts.filter((d) => !d.send_at).length;
  const scheduledCount = drafts.filter((d) => Boolean(d.send_at)).length;

  const handleSaveChanges = async () => {
    if (!activeDraft) return;
    setBusy(true);
    try {
      const toList = toField
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      await onUpdateDraft(activeDraft, {
        to: toList,
        subject: subjectField,
        text: textField,
        sendAt: sendAtField,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async () => {
    if (!activeDraft) return;
    setBusy(true);
    try {
      await handleSaveChanges();
      await onApproveSend(activeDraft);
      if (isPhone) setEditorOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const showQueue = !isPhone || !phoneEditorOpen;
  const showEditor = !isPhone || phoneEditorOpen;

  return (
    <div
      className={`drafts-grid ${isPhone ? "layout-phone" : ""} ${isTablet ? "layout-tablet" : ""}`}
      style={
        compact
          ? undefined
          : { gridTemplateColumns: `${queueWidth}px 5px minmax(360px, 1fr)` }
      }
    >
      {showQueue && (
      <aside className="drafts-queue">
        <div
          style={{
            padding: "12px 14px",
            borderBottom: "1px solid var(--border)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span className="accent-orange" style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.1em" }}>
            ■ AGENT DRAFTS QUEUE
          </span>
          <button className="btn btn-sm" onClick={onCreateNewDraft}>
            + DRAFT
          </button>
        </div>

        <div className="queue-tabs">
          <button
            className={`queue-tab ${filter === "all" ? "active" : ""}`}
            onClick={() => setFilter("all")}
          >
            ALL ({drafts.length})
          </button>
          <button
            className={`queue-tab ${filter === "pending" ? "active" : ""}`}
            onClick={() => setFilter("pending")}
          >
            PENDING ({pendingCount})
          </button>
          <button
            className={`queue-tab ${filter === "scheduled" ? "active" : ""}`}
            onClick={() => setFilter("scheduled")}
          >
            SCHEDULED ({scheduledCount})
          </button>
        </div>

        <div className="queue-list dot-grid">
          {filteredDrafts.length === 0 ? (
            <div className="empty-state">
              <div>NO DRAFTS IN QUEUE</div>
              <div style={{ fontSize: 11 }}>
                AgentMail drafts staged by your bots or created locally appear here for review.
              </div>
            </div>
          ) : (
            filteredDrafts.map((d) => {
              const isSelected = activeDraft?.draft_id === d.draft_id;
              return (
                <button
                  key={d.draft_id}
                  className={`draft-card ${isSelected ? "selected" : ""}`}
                  onClick={() => {
                    setSelectedId(d.draft_id);
                    if (isPhone) setEditorOpen(true);
                  }}
                >
                  <div style={{ fontSize: 11, opacity: 0.78 }}>
                    TO: {(d.to ?? []).join(", ") || "(unset)"}
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>
                    {d.subject || "(no subject)"}
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }}>
                    <span className={`tag tag-upper ${tagColorClass("agent", isSelected)}`}>
                      [{d.authored_by ? `AGENT: ${d.authored_by}` : d.inbox_id}]
                    </span>
                    <span
                      className={`tag tag-upper ${tagColorClass(
                        d.send_at ? "scheduled" : "pending",
                        isSelected
                      )}`}
                    >
                      [{d.send_at ? `SCHED: ${d.send_at.slice(0, 16)}` : "AWAITING APPROVAL"}]
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>
      )}

      {!compact && (
      <div
        className={`col-resizer ${resizing ? "resizing" : ""}`}
        title="Drag to resize drafts queue (double-click to reset)"
        onPointerDown={startResize}
        onDoubleClick={() => onResizeQueue(330, true)}
      />
      )}

      {showEditor && (
      <main className="draft-workspace dot-grid">
        {isPhone && (
          <div className="phone-back-bar">
            <button type="button" className="btn btn-sm" onClick={() => setEditorOpen(false)}>
              <ChevronLeft size={18} strokeWidth={1.75} />
              BACK
            </button>
            <span className="phone-back-title">{activeDraft?.subject || "DRAFT"}</span>
          </div>
        )}
        <div className="draft-workspace-scroll">
        {!activeDraft ? (
          <div className="empty-state">
            <div>NO DRAFT SELECTED</div>
            <div style={{ fontSize: 11 }}>
              {inboxes.length > 0
                ? "Create a new draft or wait for an agent to stage a message via AgentMail API."
                : "Configure your API key to pull live drafts from your inboxes."}
            </div>
          </div>
        ) : (
          <>
            {activeDraft.incoming_context && (
              <div className="context-card">
                <div
                  style={{
                    fontSize: 11,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    color: "var(--fg-muted)",
                    marginBottom: 6,
                  }}
                >
                  INCOMING THREAD CONTEXT — FROM {activeDraft.incoming_context.from} ·{" "}
                  {activeDraft.incoming_context.timestamp}
                </div>
                <div style={{ color: "var(--fg-soft)" }}>{activeDraft.incoming_context.snippet}</div>
              </div>
            )}

            <div className="corner-box corner-orange draft-editor-panel">
              <div className="corner-b" />
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  paddingBottom: 10,
                  borderBottom: "1px solid var(--border)",
                }}
              >
                <div style={{ fontWeight: 700, letterSpacing: "0.06em" }}>
                  <span className="accent-orange">DRAFT #{activeDraft.draft_id}</span>
                  {activeDraft.authored_by ? `  //  AUTHORED BY ${activeDraft.authored_by}` : ""}
                </div>
                <span className={`tag tag-upper ${activeDraft.send_at ? "tag-blue" : "tag-yellow"}`}>
                  {activeDraft.send_at ? "SCHEDULED DRAFT" : "UNSENT DRAFT"}
                </span>
              </div>

              <div>
                <div className="form-row">
                  <label>FROM</label>
                  <div>{activeDraft.inbox_id}</div>
                </div>
                <div className="form-row">
                  <label>TO</label>
                  <input value={toField} onChange={(e) => setToField(e.target.value)} />
                </div>
                <div className="form-row">
                  <label>SUBJECT</label>
                  <input
                    value={subjectField}
                    onChange={(e) => setSubjectField(e.target.value)}
                  />
                </div>
                <div className="form-row">
                  <label>LABELS</label>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {(activeDraft.labels ?? []).length > 0 ? (
                      (activeDraft.labels ?? []).map((l) => (
                        <span key={l} className={`tag ${tagColorClass(l)}`}>
                          [{l}]
                        </span>
                      ))
                    ) : (
                      <span style={{ color: "var(--fg-dim)" }}>—</span>
                    )}
                  </div>
                </div>
                <div className="form-row">
                  <label>SCHEDULE</label>
                  <input
                    value={sendAtField}
                    onChange={(e) => setSendAtField(e.target.value)}
                    placeholder="ISO-8601 UTC, or blank to send now"
                  />
                </div>
              </div>

              <textarea
                value={textField}
                onChange={(e) => setTextField(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    e.preventDefault();
                    void handleApprove();
                  }
                }}
                style={{
                  minHeight: 230,
                  padding: 12,
                  background: "var(--bg)",
                  lineHeight: 1.6,
                }}
              />

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  paddingTop: 8,
                  borderTop: "1px solid var(--border)",
                }}
              >
                <span className="cli-hint">
                  $ agentmail inboxes:drafts send --inbox-id {activeDraft.inbox_id} --draft-id{" "}
                  {activeDraft.draft_id}
                </span>
                <div className="draft-action-row" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    className="btn btn-c-red"
                    disabled={busy}
                    onClick={() => {
                      void onRejectDraft(activeDraft).then(() => {
                        if (isPhone) setEditorOpen(false);
                      });
                    }}
                  >
                    REJECT
                  </button>
                  <button
                    className="btn btn-c-yellow"
                    disabled={busy}
                    onClick={() => void handleSaveChanges()}
                  >
                    SAVE / SCHEDULE
                  </button>
                  <button
                    className="btn btn-green"
                    disabled={busy}
                    onClick={() => void handleApprove()}
                  >
                    {busy ? "SENDING..." : isPhone ? "APPROVE & SEND" : "APPROVE & SEND ⌘↵"}
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
        </div>
      </main>
      )}
    </div>
  );
};
