import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, Menu } from "lucide-react";
import { labelAccent, rainbowAccent, tagColorClass } from "../labelColors";
import { MessageBody } from "./MessageBody";
import type {
  InboxFilterView,
  InboxRecord,
  PodRecord,
  SmartLabelRule,
  ThemeMode,
  ThreadRecord,
} from "../types";

interface InboxViewProps {
  theme: ThemeMode;
  pods: PodRecord[];
  inboxes: InboxRecord[];
  threads: ThreadRecord[];
  draftCount: number;
  scheduledCount: number;
  smartLabels: SmartLabelRule[];
  selectedPod: string;
  onSelectPod: (podId: string) => void;
  selectedInbox: string;
  onSelectInbox: (inboxId: string) => void;
  selectedView: InboxFilterView;
  onSelectView: (v: InboxFilterView) => void;
  selectedLabel: string;
  onSelectLabel: (label: string) => void;
  selectedThreadId: string | null;
  activeThreadDetail: ThreadRecord | null;
  loadingThread: boolean;
  onSelectThread: (thread: ThreadRecord) => void;
  onSendReply: (thread: ThreadRecord, text: string, fromInboxId: string) => Promise<void>;
  onSaveReplyDraft: (thread: ThreadRecord, text: string, fromInboxId: string) => Promise<void>;
  onAddLabel: (thread: ThreadRecord, label: string) => Promise<void>;
  onRemoveLabel: (thread: ThreadRecord, label: string) => Promise<void>;
  onMarkUnread: (thread: ThreadRecord) => Promise<void>;
  onMarkThreadsRead: (threads: ThreadRecord[]) => Promise<void>;
  onDeleteThread: (thread: ThreadRecord) => Promise<void>;
  onOpenNewInbox: () => void;
  onGoToDrafts: () => void;
  onReorderInboxes: (fromId: string, toId: string) => void;
  onMoveInbox: (inboxId: string, delta: -1 | 1) => void;
  sidebarWidth: number;
  threadListWidth: number;
  onResizeSidebar: (width: number, commit: boolean) => void;
  onResizeThreadList: (width: number, commit: boolean) => void;
  previewLines: number;
  onChangePreviewLines: (lines: number) => void;
  isPhone?: boolean;
  isTablet?: boolean;
  readerOpen?: boolean;
  onOpenReader?: () => void;
  onBackFromReader?: () => void;
  mailboxesOpen?: boolean;
  onOpenMailboxes?: () => void;
  onCloseMailboxes?: () => void;
}

function formatTime(ts?: string): string {
  if (!ts) return "--:--";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts.slice(0, 10);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
}

function formatSize(bytes?: number): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const InboxView: React.FC<InboxViewProps> = ({
  theme,
  pods,
  inboxes,
  threads,
  draftCount,
  scheduledCount,
  smartLabels,
  selectedPod,
  onSelectPod,
  selectedInbox,
  onSelectInbox,
  selectedView,
  onSelectView,
  selectedLabel,
  onSelectLabel,
  selectedThreadId,
  activeThreadDetail,
  loadingThread,
  onSelectThread,
  onSendReply,
  onSaveReplyDraft,
  onAddLabel,
  onRemoveLabel,
  onMarkUnread,
  onMarkThreadsRead,
  onDeleteThread,
  onOpenNewInbox,
  onGoToDrafts,
  onReorderInboxes,
  onMoveInbox,
  sidebarWidth,
  threadListWidth,
  onResizeSidebar,
  onResizeThreadList,
  previewLines,
  onChangePreviewLines,
  isPhone = false,
  isTablet = false,
  readerOpen = false,
  onOpenReader,
  onBackFromReader,
  mailboxesOpen = false,
  onOpenMailboxes,
  onCloseMailboxes,
}) => {
  const compact = isPhone || isTablet;
  const [replyText, setReplyText] = useState("");
  const [replyAs, setReplyAs] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [newLabelInput, setNewLabelInput] = useState("");
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [resizingCol, setResizingCol] = useState<"sidebar" | "threads" | null>(null);
  const [multiSelectedIds, setMultiSelectedIds] = useState<Set<string>>(() => new Set());
  const [selectionAnchorId, setSelectionAnchorId] = useState<string | null>(null);
  const [markingBulkRead, setMarkingBulkRead] = useState(false);
  const inboxRowRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const startColResize = (
    which: "sidebar" | "threads",
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.preventDefault();
    const startX = e.clientX;
    const initial = which === "sidebar" ? sidebarWidth : threadListWidth;
    const min = which === "sidebar" ? 160 : 220;
    const max = which === "sidebar" ? 480 : 680;
    let latest = initial;
    setResizingCol(which);

    const onMove = (ev: PointerEvent) => {
      latest = Math.min(max, Math.max(min, Math.round(initial + (ev.clientX - startX))));
      if (which === "sidebar") onResizeSidebar(latest, false);
      else onResizeThreadList(latest, false);
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setResizingCol(null);
      if (which === "sidebar") onResizeSidebar(latest, true);
      else onResizeThreadList(latest, true);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startPointerDrag = (inboxId: string, e: React.PointerEvent) => {
    e.preventDefault();
    setDraggingId(inboxId);
    setDragOverId(inboxId);
    let currentOver = inboxId;

    const onMove = (ev: PointerEvent) => {
      for (const [id, el] of Object.entries(inboxRowRefs.current)) {
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (ev.clientY >= rect.top && ev.clientY <= rect.bottom) {
          currentOver = id;
          setDragOverId(id);
          break;
        }
      }
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (currentOver && currentOver !== inboxId) {
        onReorderInboxes(inboxId, currentOver);
      }
      setDraggingId(null);
      setDragOverId(null);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const visibleInboxes = useMemo(() => {
    if (selectedPod === "all") return inboxes;
    return inboxes.filter((i) => i.pod_id === selectedPod);
  }, [inboxes, selectedPod]);

  const unreadCountByInbox = useMemo(() => {
    const map: Record<string, number> = {};
    for (const t of threads) {
      const lower = (t.labels ?? []).map((l) => l.toLowerCase());
      if (lower.includes("unread") && !lower.includes("trash")) {
        map[t.inbox_id] = (map[t.inbox_id] ?? 0) + 1;
      }
    }
    return map;
  }, [threads]);

  const totalUnreadCount = useMemo(
    () => Object.values(unreadCountByInbox).reduce((sum, n) => sum + n, 0),
    [unreadCountByInbox]
  );

  const allLabels = useMemo(() => {
    const set = new Set<string>(smartLabels.map((s) => s.label));
    for (const t of threads) {
      for (const l of t.labels ?? []) {
        if (!["inbox", "unread", "sent", "trash", "spam", "received"].includes(l.toLowerCase())) {
          set.add(l);
        }
      }
    }
    return Array.from(set);
  }, [smartLabels, threads]);

  const filteredThreads = useMemo(() => {
    const allowedInboxIds = new Set(visibleInboxes.map((i) => i.inbox_id));
    return threads.filter((t) => {
      if (selectedPod !== "all" && allowedInboxIds.size > 0 && !allowedInboxIds.has(t.inbox_id)) {
        return false;
      }
      if (selectedInbox !== "all" && t.inbox_id !== selectedInbox) {
        return false;
      }
      const labels = (t.labels ?? []).map((l) => l.toLowerCase());
      if (selectedView === "sent" && !labels.includes("sent")) return false;
      if (selectedView === "trash" && !labels.includes("trash")) return false;
      if (selectedView === "inbox" && labels.includes("trash")) return false;
      if (selectedLabel && !labels.includes(selectedLabel.toLowerCase())) return false;
      return true;
    });
  }, [threads, visibleInboxes, selectedPod, selectedInbox, selectedView, selectedLabel]);

  const displayThread = activeThreadDetail ?? filteredThreads.find((t) => t.thread_id === selectedThreadId) ?? null;

  useEffect(() => {
    setMultiSelectedIds(new Set());
    setSelectionAnchorId(null);
  }, [selectedPod, selectedInbox, selectedView, selectedLabel]);

  useEffect(() => {
    if (multiSelectedIds.size === 0) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        setMultiSelectedIds(new Set());
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [multiSelectedIds.size]);

  const handleThreadRowClick = (
    e: React.MouseEvent<HTMLButtonElement>,
    t: ThreadRecord,
    idx: number
  ) => {
    if (e.shiftKey) {
      e.preventDefault();
      const anchorId = selectionAnchorId ?? selectedThreadId;
      const anchorIdx = anchorId
        ? filteredThreads.findIndex((item) => item.thread_id === anchorId)
        : -1;
      const start = anchorIdx >= 0 ? Math.min(anchorIdx, idx) : idx;
      const end = anchorIdx >= 0 ? Math.max(anchorIdx, idx) : idx;
      const next = new Set<string>();
      for (let i = start; i <= end; i++) {
        next.add(filteredThreads[i].thread_id);
      }
      setMultiSelectedIds(next);
      if (!selectionAnchorId && anchorId) {
        setSelectionAnchorId(anchorId);
      } else if (!selectionAnchorId) {
        setSelectionAnchorId(t.thread_id);
      }
      return;
    }

    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      setMultiSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.size === 0 && selectedThreadId && selectedThreadId !== t.thread_id) {
          next.add(selectedThreadId);
        }
        if (next.has(t.thread_id)) {
          next.delete(t.thread_id);
        } else {
          next.add(t.thread_id);
        }
        return next;
      });
      setSelectionAnchorId(t.thread_id);
      return;
    }

    if (multiSelectedIds.size > 0) {
      setMultiSelectedIds(new Set());
    }
    setSelectionAnchorId(t.thread_id);
    onSelectThread(t);
    if (isPhone) onOpenReader?.();
  };

  const handleBulkMarkRead = async () => {
    if (multiSelectedIds.size === 0 || markingBulkRead) return;
    const selectedThreads = filteredThreads.filter((t) => multiSelectedIds.has(t.thread_id));
    if (selectedThreads.length === 0) return;
    setMarkingBulkRead(true);
    try {
      await onMarkThreadsRead(selectedThreads);
      setMultiSelectedIds(new Set());
    } finally {
      setMarkingBulkRead(false);
    }
  };

  useEffect(() => {
    if (displayThread) {
      setReplyAs(displayThread.inbox_id || inboxes[0]?.inbox_id || "");
    }
  }, [displayThread?.thread_id, displayThread?.inbox_id]);

  const effectiveReplyAs = replyAs || displayThread?.inbox_id || inboxes[0]?.inbox_id || "";
  const replyAsRecord = inboxes.find((i) => i.inbox_id === effectiveReplyAs);
  const replyAsProvider = replyAsRecord?.provider || "agentmail";

  const handleSend = async () => {
    if (!displayThread || !replyText.trim() || !effectiveReplyAs) return;
    setSendingReply(true);
    try {
      await onSendReply(displayThread, replyText.trim(), effectiveReplyAs);
      setReplyText("");
    } finally {
      setSendingReply(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!displayThread || !replyText.trim() || !effectiveReplyAs) return;
    setSendingReply(true);
    try {
      await onSaveReplyDraft(displayThread, replyText.trim(), effectiveReplyAs);
      setReplyText("");
    } finally {
      setSendingReply(false);
    }
  };

  const handleAddLabelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayThread || !newLabelInput.trim()) return;
    await onAddLabel(displayThread, newLabelInput.trim());
    setNewLabelInput("");
  };

  const closeMailboxes = () => onCloseMailboxes?.();

  const sidebarInner = (
    <>
        {pods.length > 1 && (
          <div>
            <div className="side-section-title">
              <span className="accent-violet">■ PODS</span>
              <span>{pods.length}</span>
            </div>
            <div className="side-list">
              <button
                className={`side-item ${selectedPod === "all" ? "active-inv" : ""}`}
                onClick={() => {
                  onSelectPod("all");
                  onSelectInbox("all");
                  closeMailboxes();
                }}
              >
                <span className="side-item-label">ALL PODS ({inboxes.length})</span>
              </button>
              {pods.map((p) => (
                <button
                  key={p.pod_id}
                  className={`side-item ${selectedPod === p.pod_id ? "active-inv" : ""}`}
                  onClick={() => {
                    onSelectPod(p.pod_id);
                    onSelectInbox("all");
                    closeMailboxes();
                  }}
                >
                  <span className="side-item-label">{(p.name || p.pod_id).toUpperCase()}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <div className="side-section-title">
            <span className="accent-blue">■ INBOXES</span>
            <span>{visibleInboxes.length}</span>
          </div>
          <div className="side-list">
            <button
              className={`side-item ${selectedInbox === "all" ? "active" : ""}`}
              onClick={() => {
                onSelectInbox("all");
                closeMailboxes();
              }}
            >
              <span className="side-item-label">ALL INBOXES</span>
              <span className="side-count">{totalUnreadCount}</span>
            </button>
            {visibleInboxes.map((ibx, idx) => {
              const color = rainbowAccent(idx);
              const isSelected = selectedInbox === ibx.inbox_id;
              const isDragging = draggingId === ibx.inbox_id;
              const isDragOver = dragOverId === ibx.inbox_id && draggingId !== ibx.inbox_id;
              return (
                <div
                  key={ibx.inbox_id}
                  ref={(el) => {
                    inboxRowRefs.current[ibx.inbox_id] = el;
                  }}
                  className={`inbox-row-wrap roygbv-${color} ${isSelected ? "active" : ""} ${
                    isDragging ? "dragging" : ""
                  } ${isDragOver ? "drag-over" : ""}`}
                >
                  <span
                    className="inbox-drag-handle"
                    title="Drag to reorder inbox"
                    onPointerDown={(e) => startPointerDrag(ibx.inbox_id, e)}
                  >
                    ⋮⋮
                  </span>
                  <button
                    className="inbox-row-btn"
                    onClick={() => {
                      onSelectInbox(ibx.inbox_id);
                      closeMailboxes();
                    }}
                    title={ibx.inbox_id}
                  >
                    <span className="side-item-label inbox-name">
                      <span className="inbox-dot" aria-hidden="true" />
                      {ibx.inbox_id}
                      {ibx.provider === "gmail" && <span className="provider-pill">GM</span>}
                      {ibx.provider === "proton" && <span className="provider-pill">PM</span>}
                    </span>
                    <span className="side-count">{unreadCountByInbox[ibx.inbox_id] ?? 0}</span>
                  </button>
                  <div className="inbox-reorder-btns">
                    <button
                      type="button"
                      className="inbox-move-btn"
                      disabled={idx === 0}
                      title="Move up"
                      onClick={(e) => {
                        e.stopPropagation();
                        onMoveInbox(ibx.inbox_id, -1);
                      }}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="inbox-move-btn"
                      disabled={idx === visibleInboxes.length - 1}
                      title="Move down"
                      onClick={(e) => {
                        e.stopPropagation();
                        onMoveInbox(ibx.inbox_id, 1);
                      }}
                    >
                      ↓
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <div style={{ padding: "8px 4px 0" }}>
            <button
              className="btn btn-c-blue"
              style={{ width: "100%" }}
              onClick={() => {
                closeMailboxes();
                onOpenNewInbox();
              }}
            >
              + ADD MAILBOX
            </button>
          </div>
        </div>

        <div>
          <div className="side-section-title">
            <span className="accent-orange">■ VIEWS</span>
          </div>
          <div className="side-list">
            <button
              className={`side-item ${selectedView === "inbox" ? "active" : ""}`}
              onClick={() => {
                onSelectView("inbox");
                closeMailboxes();
              }}
            >
              <span>
                <span className="accent-blue">●</span> INBOX
              </span>
              <span className="side-count accent-blue">{totalUnreadCount}</span>
            </button>
            <button
              className="side-item"
              onClick={() => {
                closeMailboxes();
                onGoToDrafts();
              }}
            >
              <span>
                <span className="accent-orange">●</span> DRAFTS
              </span>
              <span className="side-count accent-orange">{draftCount}</span>
            </button>
            <button
              className="side-item"
              onClick={() => {
                closeMailboxes();
                onGoToDrafts();
              }}
            >
              <span>
                <span className="accent-yellow">●</span> SCHEDULED
              </span>
              <span className="side-count accent-yellow">{scheduledCount}</span>
            </button>
            <button
              className={`side-item ${selectedView === "sent" ? "active" : ""}`}
              onClick={() => {
                onSelectView("sent");
                closeMailboxes();
              }}
            >
              <span>
                <span className="accent-green">●</span> SENT
              </span>
            </button>
            <button
              className={`side-item ${selectedView === "trash" ? "active" : ""}`}
              onClick={() => {
                onSelectView("trash");
                closeMailboxes();
              }}
            >
              <span>
                <span className="accent-red">●</span> TRASH
              </span>
            </button>
          </div>
        </div>

        <div>
          <div className="side-section-title">
            <span className="accent-green">■ SMART LABELS</span>
            {selectedLabel && (
              <button
                style={{ fontSize: 10, color: "var(--fg)" }}
                onClick={() => onSelectLabel("")}
              >
                CLEAR
              </button>
            )}
          </div>
          <div className="label-cloud">
            {allLabels.map((lbl) => (
              <button
                key={lbl}
                className={`label-chip chip-${labelAccent(lbl)} ${selectedLabel === lbl ? "active" : ""}`}
                onClick={() => {
                  onSelectLabel(selectedLabel === lbl ? "" : lbl);
                  closeMailboxes();
                }}
              >
                [{lbl}]
              </button>
            ))}
          </div>
        </div>
    </>
  );

  const mailboxTitle =
    selectedInbox === "all" ? "UNIFIED STREAM" : selectedInbox;

  const showList = !isPhone || !readerOpen;
  const showReader = !isPhone || readerOpen;

  return (
    <div
      className={`inbox-grid ${isPhone ? "layout-phone" : ""} ${isTablet ? "layout-tablet" : ""}`}
      style={
        compact
          ? undefined
          : {
              gridTemplateColumns: `${sidebarWidth}px 5px ${threadListWidth}px 5px minmax(300px, 1fr)`,
            }
      }
    >
      {!compact && (
        <>
      {/* Left Rail */}
      <aside className="sidebar">
        {sidebarInner}
      </aside>

      <div
        className={`col-resizer ${resizingCol === "sidebar" ? "resizing" : ""}`}
        title="Drag to resize sidebar (double-click to reset)"
        onPointerDown={(e) => startColResize("sidebar", e)}
        onDoubleClick={() => onResizeSidebar(240, true)}
      />
        </>
      )}

      {compact && mailboxesOpen && (
        <div className="sheet-backdrop mailbox-sheet-backdrop" onClick={closeMailboxes}>
          <aside
            className="sidebar mailbox-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sheet-head">
              <span className="accent-blue">■ MAILBOXES</span>
              <button type="button" className="btn btn-sm" onClick={closeMailboxes}>
                CLOSE
              </button>
            </div>
            {sidebarInner}
          </aside>
        </div>
      )}

      {showList && (
      <>
      {/* Middle Thread List */}
      <section className="thread-list">
        <div className="thread-list-header">
          {compact && (
            <button
              type="button"
              className="btn btn-sm btn-c-blue mailbox-open-btn"
              onClick={() => onOpenMailboxes?.()}
            >
              <Menu size={16} strokeWidth={1.75} />
              MAILBOXES
            </button>
          )}
          <span
            className="accent-blue"
            style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 700 }}
          >
            {mailboxTitle} · {filteredThreads.length}
            {selectedLabel ? ` [${selectedLabel}]` : ""}
          </span>
          <div
            className="preview-picker"
            title="Preview lines in thread list (0 = sender & subject only, 1–4 = wrapped preview lines)"
          >
            <span className="preview-picker-label">LINES</span>
            {[0, 1, 2, 3, 4].map((n) => (
              <button
                key={n}
                type="button"
                className={`preview-step ${previewLines === n ? "active" : ""}`}
                onClick={() => onChangePreviewLines(n)}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
        {multiSelectedIds.size > 0 && (
          <div className="bulk-action-bar">
            <span className="bulk-action-count">
              {multiSelectedIds.size} SELECTED
            </span>
            <div className="bulk-action-buttons">
              <button
                type="button"
                className="btn btn-sm btn-solid"
                disabled={markingBulkRead}
                onClick={() => void handleBulkMarkRead()}
              >
                {markingBulkRead ? "MARKING..." : "MARK READ"}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setMultiSelectedIds(new Set())}
              >
                CLEAR
              </button>
            </div>
          </div>
        )}
        {filteredThreads.length === 0 ? (
          <div className="empty-state">
            <div>NO THREADS MATCH FILTER</div>
            <div style={{ fontSize: 11 }}>Adjust pod, inbox, label, or search query.</div>
          </div>
        ) : (
          filteredThreads.map((t, idx) => {
            const isSelected = t.thread_id === selectedThreadId;
            const isMultiSelected = multiSelectedIds.has(t.thread_id);
            const sender = t.senders?.[0] || t.inbox_id;
            const visibleTags = (t.labels ?? []).filter(
              (l) => !["inbox", "unread", "received"].includes(l.toLowerCase())
            );
            const inboxIdx = visibleInboxes.findIndex((i) => i.inbox_id === t.inbox_id);
            const rowColor = inboxIdx >= 0 ? rainbowAccent(inboxIdx) : "blue";
            const isUnread = (t.labels ?? []).some((l) => l.toLowerCase() === "unread");
            return (
              <button
                key={t.thread_id}
                className={`thread-row row-${rowColor} ${isUnread ? "unread" : ""} ${
                  isSelected ? "selected" : ""
                } ${isMultiSelected ? "multi-selected" : ""}`}
                onClick={(e) => handleThreadRowClick(e, t, idx)}
              >
                <div className="thread-row-top">
                  <span className="thread-sender">
                    {isUnread && <span className="unread-dot" aria-label="Unread" />}
                    {sender}
                  </span>
                  <span className="thread-time">{formatTime(t.timestamp || t.updated_at)}</span>
                </div>
                <div className="thread-subject">{t.subject || "(no subject)"}</div>
                {previewLines > 0 && (
                  <div
                    className="thread-preview"
                    style={{ WebkitLineClamp: previewLines }}
                  >
                    {t.preview || t.snippet || t.messages?.[0]?.text || t.inbox_id}
                  </div>
                )}
                {visibleTags.length > 0 && (
                  <div className="thread-tags">
                    {visibleTags.slice(0, 3).map((tag) => (
                      <span
                        key={tag}
                        className={`tag tag-upper ${tagColorClass(tag, false)}`}
                      >
                        [{tag}]
                      </span>
                    ))}
                  </div>
                )}
              </button>
            );
          })
        )}
      </section>
      </>
      )}

      {!compact && (
      <div
        className={`col-resizer ${resizingCol === "threads" ? "resizing" : ""}`}
        title="Drag to resize thread list (double-click to reset)"
        onPointerDown={(e) => startColResize("threads", e)}
        onDoubleClick={() => onResizeThreadList(340, true)}
      />
      )}

      {showReader && (
      <>
      {/* Right Thread Reader */}
      <section className="reader-pane">
        {isPhone && (
          <div className="phone-back-bar">
            <button type="button" className="btn btn-sm" onClick={() => onBackFromReader?.()}>
              <ChevronLeft size={18} strokeWidth={1.75} />
              BACK
            </button>
            <span className="phone-back-title">
              {displayThread?.subject || "THREAD"}
            </span>
          </div>
        )}
        {!displayThread ? (
          <div className="empty-state">
            <div>SELECT A THREAD</div>
            <div style={{ fontSize: 11 }}>Use J / K or click any thread to inspect messages.</div>
          </div>
        ) : (
          <>
            <div className="reader-scroll">
              <div className="corner-box corner-blue reader-header">
                <div className="corner-b" />
                <div className="reader-header-top">
                  <h1 className="reader-subject">{displayThread.subject || "(no subject)"}</h1>
                  <div className="reader-header-actions">
                    <button
                      className="btn btn-sm btn-c-blue"
                      onClick={() => void onMarkUnread(displayThread)}
                      title="Mark thread as unread"
                    >
                      MARK UNREAD
                    </button>
                    <button
                      className="btn btn-sm btn-danger"
                      onClick={() => {
                        void onDeleteThread(displayThread);
                        if (isPhone) onBackFromReader?.();
                      }}
                      title="Delete thread"
                    >
                      DELETE
                    </button>
                  </div>
                </div>

                <div className="meta-grid">
                  <div className="meta-row">
                    <span className="meta-key accent-red">FROM:</span>
                    <span className="meta-val">
                      {displayThread.senders?.join(", ") ||
                        displayThread.messages?.[0]?.from ||
                        displayThread.messages?.[0]?.from_ ||
                        "—"}
                    </span>
                  </div>
                  <div className="meta-row">
                    <span className="meta-key accent-violet">THREAD:</span>
                    <span className="meta-val">{displayThread.thread_id}</span>
                  </div>
                  <div className="meta-row">
                    <span className="meta-key accent-green">TO:</span>
                    <span className="meta-val">{displayThread.inbox_id}</span>
                  </div>
                  <div className="meta-row" style={{ alignItems: "center", flexWrap: "wrap" }}>
                    <span className="meta-key accent-yellow">LABELS:</span>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
                      {(displayThread.labels ?? []).map((lbl) => (
                        <button
                          key={lbl}
                          className={`tag ${tagColorClass(lbl)}`}
                          title="Click to remove label"
                          onClick={() => onRemoveLabel(displayThread, lbl)}
                        >
                          [{lbl}] ×
                        </button>
                      ))}
                      <form onSubmit={handleAddLabelSubmit} style={{ display: "inline-flex" }}>
                        <input
                          value={newLabelInput}
                          onChange={(e) => setNewLabelInput(e.target.value)}
                          placeholder="+label"
                          className="label-add-input"
                        />
                      </form>
                    </div>
                  </div>
                </div>
              </div>

              {loadingThread && (
                <div style={{ fontSize: 11, color: "var(--fg-muted)" }}>
                  LOADING THREAD MESSAGES FROM AGENTMAIL API...
                </div>
              )}

              {(displayThread.messages ?? []).map((msg) => (
                <article key={msg.message_id} className="message-card">
                  <div className="message-head">
                    <span className="message-from">{msg.from || msg.from_ || displayThread.inbox_id}</span>
                    <span className="thread-time">{formatTime(msg.timestamp || msg.created_at)}</span>
                  </div>
                  <MessageBody
                    text={msg.text || msg.extracted_text}
                    html={msg.html}
                    theme={theme}
                  />
                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className="attachments-row">
                      {msg.attachments.map((att, idx) => (
                        <div key={att.attachment_id || idx} className="attachment-chip">
                          <span className="accent-yellow">[ATT]</span>
                          <span>{att.filename || "attachment"}</span>
                          {att.size ? (
                            <span style={{ color: "var(--fg-dim)" }}>{formatSize(att.size)}</span>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>

            <div className="reply-dock">
              <div className="corner-box corner-green reply-box">
                <div className="corner-b" />
                <div className="reply-as-row">
                  <span className="meta-key accent-blue">REPLY AS:</span>
                  <select
                    className="reply-as-select"
                    value={effectiveReplyAs}
                    onChange={(e) => setReplyAs(e.target.value)}
                  >
                    {inboxes.map((ibx) => (
                      <option key={ibx.inbox_id} value={ibx.inbox_id}>
                        {ibx.inbox_id}
                        {ibx.provider === "gmail"
                          ? " [GMAIL]"
                          : ibx.provider === "proton"
                          ? " [PROTON]"
                          : " [AGENTMAIL]"}
                      </option>
                    ))}
                  </select>
                </div>
                <textarea
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder={`Reply as ${effectiveReplyAs}... (Ctrl+Enter to send)`}
                />
                <div className="reply-actions">
                  <span className="cli-hint">
                    {replyAsProvider === "gmail"
                      ? `SMTP smtp.gmail.com:465 · FROM ${effectiveReplyAs}`
                      : replyAsProvider === "proton"
                      ? `PROTON BRIDGE SMTP · FROM ${effectiveReplyAs}`
                      : `$ agentmail inboxes:messages reply --inbox-id ${effectiveReplyAs}`}
                  </span>
                  <div style={{ display: "flex", gap: 8 }}>
                    {replyAsProvider === "agentmail" && (
                      <button
                        className="btn btn-c-yellow"
                        disabled={sendingReply || !replyText.trim()}
                        onClick={() => void handleSaveDraft()}
                      >
                        SAVE DRAFT
                      </button>
                    )}
                    <button
                      className="btn btn-green"
                      disabled={sendingReply || !replyText.trim() || !effectiveReplyAs}
                      onClick={() => void handleSend()}
                    >
                      {sendingReply ? "SENDING..." : isPhone ? "SEND" : "SEND ⌘↵"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </section>
      </>
      )}
    </div>
  );
};
