import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { check as checkAppUpdate, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import * as bridge from "./bridge";
import { DEMO_SNAPSHOT } from "./demoData";
import type {
  CachedSnapshot,
  DraftRecord,
  FontStyleConfig,
  InboxFilterView,
  LayoutWidths,
  ListEntryRecord,
  MainTab,
  OpenMonoWidth,
  PublicConfigStatus,
  SmartLabelRule,
  ThemeMode,
  ThreadRecord,
  WsStatusEvent,
} from "./types";
import { TopBar } from "./components/TopBar";
import { InboxView } from "./components/InboxView";
import { DraftsView } from "./components/DraftsView";
import { InfrastructureView } from "./components/InfrastructureView";
import { CliDrawer } from "./components/CliDrawer";
import { CommandPalette, type PaletteCommand } from "./components/CommandPalette";
import { ComposeModal } from "./components/ComposeModal";
import { SettingsModal } from "./components/SettingsModal";
import { MailboxWalkthroughModal } from "./components/MailboxWalkthroughModal";
import { BottomTabBar } from "./components/BottomTabBar";
import { MoreSheet } from "./components/MoreSheet";
import { useViewport } from "./useViewport";
import { isIosRuntime } from "./platform";

export const App: React.FC = () => {
  const { isPhone, isTablet } = useViewport();
  const [config, setConfig] = useState<PublicConfigStatus | null>(null);
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [activeTab, setActiveTab] = useState<MainTab>("inbox");
  const [snapshot, setSnapshot] = useState<CachedSnapshot>(DEMO_SNAPSHOT);
  const [demoMode, setDemoMode] = useState(true);

  const [selectedPod, setSelectedPod] = useState("all");
  const [selectedInbox, setSelectedInbox] = useState("all");
  const [selectedView, setSelectedView] = useState<InboxFilterView>("inbox");
  const [selectedLabel, setSelectedLabel] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [inboxOrder, setInboxOrder] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("agentmail_inbox_order");
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [fontStyle, setFontStyle] = useState<FontStyleConfig>(() => {
    try {
      const saved = localStorage.getItem("agentmail_font_style");
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<FontStyleConfig>;
        return {
          width: parsed.width || "semi-condensed",
          weight: parsed.weight || 400,
          size: parsed.size || 14,
          italic: Boolean(parsed.italic),
          bodyFont: parsed.bodyFont || "openmono-regular",
        };
      }
    } catch {
      // fall through
    }
    return { width: "semi-condensed", weight: 400, size: 14, italic: false, bodyFont: "openmono-regular" };
  });
  const [layoutWidths, setLayoutWidths] = useState<LayoutWidths>(() => {
    try {
      const saved = localStorage.getItem("agentmail_layout_widths");
      if (saved) return JSON.parse(saved) as LayoutWidths;
    } catch {
      // fall through
    }
    return { sidebarWidth: 240, threadListWidth: 340, draftsQueueWidth: 330, cliHeight: 290 };
  });
  const [previewLines, setPreviewLines] = useState<number>(() => {
    try {
      const saved = localStorage.getItem("agentmail_preview_lines");
      if (saved !== null) {
        const n = Number(saved);
        if (!Number.isNaN(n) && n >= 0 && n <= 4) return n;
      }
    } catch {
      // fall through
    }
    return 2;
  });

  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(
    DEMO_SNAPSHOT.threads[0]?.thread_id ?? null
  );
  const [activeThreadDetail, setActiveThreadDetail] = useState<ThreadRecord | null>(
    DEMO_SNAPSHOT.threads[0] ?? null
  );
  const [loadingThread, setLoadingThread] = useState(false);

  const [wsStatus, setWsStatus] = useState<WsStatusEvent>({
    status: "demo",
    detail: "Demo mode — connect API key to stream live WebSocket events",
  });
  const [syncing, setSyncing] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [pendingUpdate, setPendingUpdate] = useState<Update | null>(null);
  const [updatingApp, setUpdatingApp] = useState(false);
  const [updateProgress, setUpdateProgress] = useState("");

  const [cliOpen, setCliOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [walkthroughOpen, setWalkthroughOpen] = useState(false);
  const [phoneReaderOpen, setPhoneReaderOpen] = useState(false);
  const [phoneDraftEditorOpen, setPhoneDraftEditorOpen] = useState(false);
  const [mailboxesOpen, setMailboxesOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    const kind = isPhone ? "phone" : isTablet ? "tablet" : "desktop";
    document.documentElement.setAttribute("data-viewport", kind);
  }, [isPhone, isTablet]);

  useEffect(() => {
    if (!isPhone && !isTablet) {
      setMailboxesOpen(false);
      setMoreOpen(false);
      setPhoneReaderOpen(false);
      setPhoneDraftEditorOpen(false);
    }
  }, [isPhone, isTablet]);

  useEffect(() => {
    if (activeTab !== "inbox") setPhoneReaderOpen(false);
    if (activeTab !== "drafts") setPhoneDraftEditorOpen(false);
  }, [activeTab]);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-font-width", fontStyle.width);
    root.setAttribute("data-body-font", fontStyle.bodyFont || "openmono-regular");
    root.style.setProperty("--font-weight-ui", String(fontStyle.weight));
    root.style.setProperty("--font-size-ui", `${fontStyle.size}px`);
    root.style.setProperty("--font-style-ui", fontStyle.italic ? "italic" : "normal");
  }, [fontStyle]);

  const showNotice = useCallback((msg: string) => {
    setBanner(msg);
    setTimeout(() => {
      setBanner((prev) => (prev === msg ? null : prev));
    }, 5000);
  }, []);

  const performSync = useCallback(async () => {
    setSyncing(true);
    try {
      const cfg = await bridge.getConfigStatus();
      setConfig(cfg);
      let gmailNew = 0;
      let protonNew = 0;

      if (cfg.has_gmail) {
        try {
          const gRes = await bridge.syncGmail();
          gmailNew = gRes.fetched_count;
        } catch (err) {
          showNotice(`GMAIL SYNC ERROR: ${String(err)}`);
        }
      }
      if (cfg.has_proton && !isIosRuntime()) {
        try {
          const pRes = await bridge.syncProton();
          protonNew = pRes.fetched_count;
        } catch (err) {
          showNotice(`PROTON SYNC ERROR: ${String(err)}`);
        }
      }

      if (cfg.has_api_key) {
        const fresh = await bridge.syncAll();
        setSnapshot(fresh);
        setDemoMode(false);
        if (fresh.threads.length > 0 && !selectedThreadId) {
          setSelectedThreadId(fresh.threads[0].thread_id);
        }
        const inboxIds = fresh.inboxes.map((i) => i.inbox_id);
        if (inboxIds.length > 0) {
          await bridge.connectWebsocket(inboxIds);
        }
        const extNote =
          gmailNew + protonNew > 0
            ? ` · +${gmailNew} GMAIL · +${protonNew} PROTON`
            : "";
        showNotice(
          `SYNCED ${fresh.inboxes.length} INBOXES · ${fresh.threads.length} THREADS${extNote}`
        );
      } else if (cfg.has_gmail || cfg.has_proton) {
        const cached = await bridge.loadLocalCache();
        setSnapshot(cached);
        setDemoMode(false);
        if (cached.threads.length > 0 && !selectedThreadId) {
          setSelectedThreadId(cached.threads[0].thread_id);
        }
        showNotice(`SYNCED EXTERNAL MAIL · +${gmailNew} GMAIL · +${protonNew} PROTON`);
      }
    } catch (err) {
      showNotice(`SYNC ERROR: ${String(err)}`);
    } finally {
      setSyncing(false);
    }
  }, [selectedThreadId, showNotice]);

  // Initial load: config + SQLite cache + live sync if key is present
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const cfg = await bridge.getConfigStatus();
        if (!mounted) return;
        setConfig(cfg);
        if (cfg.theme === "light" || cfg.theme === "dark") {
          setTheme(cfg.theme);
        }
        if (cfg.inbox_order && cfg.inbox_order.length > 0) {
          setInboxOrder(cfg.inbox_order);
        }
        if (cfg.font_width) {
          setFontStyle({
            width: cfg.font_width,
            weight: cfg.font_weight || 400,
            size: cfg.font_size || 14,
            italic: Boolean(cfg.font_italic),
            bodyFont: cfg.body_font || "openmono-regular",
          });
        }
        setLayoutWidths({
          sidebarWidth: cfg.sidebar_width || 240,
          threadListWidth: cfg.thread_list_width || 340,
          draftsQueueWidth: cfg.drafts_queue_width || 330,
          cliHeight: cfg.cli_height || 290,
        });
        if (typeof cfg.preview_lines === "number") {
          setPreviewLines(Math.min(4, Math.max(0, cfg.preview_lines)));
        }

        if (cfg.has_api_key || cfg.has_gmail || cfg.has_proton) {
          setDemoMode(false);
          const cached = await bridge.loadLocalCache();
          if (!mounted) return;
          if (cached.inboxes.length > 0 || cached.threads.length > 0) {
            setSnapshot(cached);
            setSelectedThreadId(cached.threads[0]?.thread_id ?? null);
          }
          await performSync();
        } else {
          setDemoMode(true);
          setSnapshot(DEMO_SNAPSHOT);
          setSelectedThreadId(DEMO_SNAPSHOT.threads[0]?.thread_id ?? null);
          setActiveThreadDetail(DEMO_SNAPSHOT.threads[0] ?? null);
        }
      } catch (err) {
        if (mounted) showNotice(`INIT ERROR: ${String(err)}`);
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  // WebSocket + Tray sync event listeners
  useEffect(() => {
    let unlistenStatus: (() => void) | undefined;
    let unlistenEvents: (() => void) | undefined;
    let unlistenTraySync: (() => void) | undefined;

    (async () => {
      unlistenStatus = await bridge.listenWsStatus((st) => {
        setWsStatus(st);
      });
      unlistenTraySync = await bridge.listenTraySync(() => {
        void performSync();
      });
      unlistenEvents = await bridge.listenWsEvents((ev) => {
        setSnapshot((prev) => ({
          ...prev,
          events: [ev, ...prev.events].slice(0, 100),
        }));
        if (
          ev.event_type === "message.received" ||
          ev.event_type === "message_received" ||
          ev.event_type === "draft.created"
        ) {
          void performSync();
        }
      });
    })();

    return () => {
      unlistenStatus?.();
      unlistenEvents?.();
      unlistenTraySync?.();
    };
  }, [performSync]);

  const runUpdateCheck = useCallback(
    async (manual: boolean) => {
      if (!bridge.isTauriRuntime()) return;
      if (isIosRuntime()) return;
      try {
        const update = await checkAppUpdate();
        if (update?.available) {
          setPendingUpdate(update);
        } else if (manual) {
          showNotice("STACKMAIL IS UP TO DATE");
        }
      } catch (err) {
        if (manual) showNotice(`UPDATE CHECK FAILED: ${String(err)}`);
      }
    },
    [showNotice]
  );

  const installPendingUpdate = useCallback(async () => {
    if (!pendingUpdate || updatingApp) return;
    setUpdatingApp(true);
    setUpdateProgress("DOWNLOADING...");
    try {
      let downloaded = 0;
      let total = 0;
      await pendingUpdate.downloadAndInstall((ev) => {
        if (ev.event === "Started") {
          total = ev.data.contentLength || 0;
        } else if (ev.event === "Progress") {
          downloaded += ev.data.chunkLength;
          if (total > 0) {
            const pct = Math.min(100, Math.round((downloaded / total) * 100));
            setUpdateProgress(`DOWNLOADING ${pct}%`);
          }
        } else if (ev.event === "Finished") {
          setUpdateProgress("INSTALLING...");
        }
      });
      await relaunch();
    } catch (err) {
      setUpdatingApp(false);
      setUpdateProgress("");
      showNotice(`UPDATE FAILED: ${String(err)}`);
    }
  }, [pendingUpdate, updatingApp, showNotice]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void runUpdateCheck(false);
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [runUpdateCheck]);

  // Background 30s polling for new Gmail / Proton Mail messages (strictly UID > cutoff)
  useEffect(() => {
    if (!config?.has_gmail && !config?.has_proton) return;
    const timer = window.setInterval(async () => {
      let anyNew = false;
      if (config.has_gmail) {
        try {
          const r = await bridge.syncGmail();
          if (r.fetched_count > 0) anyNew = true;
        } catch {
          // silent background retry
        }
      }
      if (config.has_proton && !isIosRuntime()) {
        try {
          const r = await bridge.syncProton();
          if (r.fetched_count > 0) anyNew = true;
        } catch {
          // silent background retry
        }
      }
      if (anyNew) {
        const cached = await bridge.loadLocalCache();
        setSnapshot(cached);
      }
    }, 30000);
    return () => window.clearInterval(timer);
  }, [config?.has_gmail, config?.has_proton]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT";

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (e.ctrlKey && e.key === "`") {
        e.preventDefault();
        if (!isIosRuntime()) setCliOpen((v) => !v);
        return;
      }
      if (e.key === "Escape") {
        setPaletteOpen(false);
        setComposeOpen(false);
        setSettingsOpen(false);
        setWalkthroughOpen(false);
        setMailboxesOpen(false);
        setMoreOpen(false);
        setCliOpen(false);
        return;
      }
      if (typing) return;

      if (e.key === "/") {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key.toLowerCase() === "c") {
        e.preventDefault();
        setComposeOpen(true);
      } else if (e.key === "1") {
        setActiveTab("inbox");
      } else if (e.key === "2") {
        setActiveTab("drafts");
      } else if (e.key === "3") {
        setActiveTab("infrastructure");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const combinedInboxes = useMemo(() => {
    const base = snapshot.inboxes.map((i) => ({ ...i, provider: i.provider || ("agentmail" as const) }));
    const extras = [...base];
    if (config?.has_gmail && config.gmail_email) {
      if (!extras.some((i) => i.inbox_id === config.gmail_email)) {
        extras.push({
          inbox_id: config.gmail_email,
          display_name: "Gmail",
          domain: "gmail.com",
          provider: "gmail",
        });
      }
    }
    if (config?.has_proton && config.proton_email) {
      if (!extras.some((i) => i.inbox_id === config.proton_email)) {
        extras.push({
          inbox_id: config.proton_email,
          display_name: "Proton Mail",
          domain: config.proton_email.split("@")[1] || "proton.me",
          provider: "proton",
        });
      }
    }
    return extras;
  }, [snapshot.inboxes, config?.has_gmail, config?.gmail_email, config?.has_proton, config?.proton_email]);

  const orderedInboxes = useMemo(() => {
    if (inboxOrder.length === 0) return combinedInboxes;
    const rank = new Map(inboxOrder.map((id, idx) => [id, idx]));
    return [...combinedInboxes].sort((a, b) => {
      const ra = rank.has(a.inbox_id) ? rank.get(a.inbox_id)! : Number.MAX_SAFE_INTEGER;
      const rb = rank.has(b.inbox_id) ? rank.get(b.inbox_id)! : Number.MAX_SAFE_INTEGER;
      if (ra !== rb) return ra - rb;
      return a.inbox_id.localeCompare(b.inbox_id);
    });
  }, [combinedInboxes, inboxOrder]);

  const persistInboxOrder = useCallback((nextOrder: string[]) => {
    setInboxOrder(nextOrder);
    try {
      localStorage.setItem("agentmail_inbox_order", JSON.stringify(nextOrder));
    } catch {
      // ignore storage quota errors
    }
    void bridge.saveAppConfig({ inboxOrder: nextOrder }).catch(() => {});
  }, []);

  const handleReorderInboxes = useCallback(
    (fromId: string, toId: string) => {
      const ids = orderedInboxes.map((i) => i.inbox_id);
      const fromIdx = ids.indexOf(fromId);
      const toIdx = ids.indexOf(toId);
      if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;
      const next = [...ids];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      persistInboxOrder(next);
    },
    [orderedInboxes, persistInboxOrder]
  );

  const handleMoveInbox = useCallback(
    (inboxId: string, delta: -1 | 1) => {
      const ids = orderedInboxes.map((i) => i.inbox_id);
      const idx = ids.indexOf(inboxId);
      const target = idx + delta;
      if (idx === -1 || target < 0 || target >= ids.length) return;
      const next = [...ids];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      persistInboxOrder(next);
    },
    [orderedInboxes, persistInboxOrder]
  );

  const updateFontStyle = useCallback((next: FontStyleConfig) => {
    setFontStyle(next);
    try {
      localStorage.setItem("agentmail_font_style", JSON.stringify(next));
    } catch {
      // ignore
    }
    void bridge
      .saveAppConfig({
        fontWidth: next.width,
        fontWeight: next.weight,
        fontSize: next.size,
        fontItalic: next.italic,
        bodyFont: next.bodyFont,
      })
      .catch(() => {});
  }, []);

  const updateLayoutWidth = useCallback(
    (patch: Partial<LayoutWidths>, commit: boolean) => {
      setLayoutWidths((prev) => {
        const next = { ...prev, ...patch };
        if (commit) {
          try {
            localStorage.setItem("agentmail_layout_widths", JSON.stringify(next));
          } catch {
            // ignore
          }
          void bridge
            .saveAppConfig({
              sidebarWidth: next.sidebarWidth,
              threadListWidth: next.threadListWidth,
              draftsQueueWidth: next.draftsQueueWidth,
              cliHeight: next.cliHeight,
            })
            .catch(() => {});
        }
        return next;
      });
    },
    []
  );

  const updatePreviewLines = useCallback((lines: number) => {
    const clamped = Math.min(4, Math.max(0, lines));
    setPreviewLines(clamped);
    try {
      localStorage.setItem("agentmail_preview_lines", String(clamped));
    } catch {
      // ignore
    }
    void bridge.saveAppConfig({ previewLines: clamped }).catch(() => {});
  }, []);

  const visibleThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return snapshot.threads;
    return snapshot.threads.filter((t) => {
      const hay = [
        t.subject ?? "",
        t.preview ?? "",
        t.snippet ?? "",
        t.inbox_id ?? "",
        ...(t.senders ?? []),
        ...(t.labels ?? []),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [snapshot.threads, searchQuery]);

  const stripUnreadLabel = (labels?: string[]) =>
    (labels ?? []).filter((l) => l.toLowerCase() !== "unread");

  const handleSelectThread = async (thread: ThreadRecord) => {
    setSelectedThreadId(thread.thread_id);
    const wasUnread = (thread.labels ?? []).some((l) => l.toLowerCase() === "unread");

    // Optimistically mark thread read immediately on click
    const readThread: ThreadRecord = wasUnread
      ? { ...thread, labels: stripUnreadLabel(thread.labels) }
      : thread;

    if (wasUnread) {
      setSnapshot((prev) => ({
        ...prev,
        threads: prev.threads.map((t) =>
          t.thread_id === thread.thread_id
            ? { ...t, labels: stripUnreadLabel(t.labels) }
            : t
        ),
      }));
    }

    if (demoMode) {
      setActiveThreadDetail(readThread);
      return;
    }

    setActiveThreadDetail(readThread);
    if (wasUnread) {
      void bridge.setThreadReadState(thread.inbox_id, thread.thread_id, true).catch(() => {});
    }

    setLoadingThread(true);
    try {
      const full = await bridge.getThreadDetail(thread.inbox_id, thread.thread_id);
      setActiveThreadDetail(
        wasUnread ? { ...full, labels: stripUnreadLabel(full.labels) } : full
      );
    } catch (err) {
      showNotice(`THREAD LOAD ERROR: ${String(err)}`);
    } finally {
      setLoadingThread(false);
    }
  };

  const handleMarkUnread = async (thread: ThreadRecord) => {
    const addUnread = (labels?: string[]) =>
      Array.from(new Set([...(labels ?? []), "unread"]));

    setSnapshot((prev) => ({
      ...prev,
      threads: prev.threads.map((t) =>
        t.thread_id === thread.thread_id ? { ...t, labels: addUnread(t.labels) } : t
      ),
    }));
    setActiveThreadDetail((prev) =>
      prev && prev.thread_id === thread.thread_id
        ? { ...prev, labels: addUnread(prev.labels) }
        : prev
    );

    if (!demoMode) {
      try {
        await bridge.setThreadReadState(thread.inbox_id, thread.thread_id, false);
      } catch (err) {
        showNotice(`MARK UNREAD ERROR: ${String(err)}`);
      }
    }
    showNotice("MARKED AS UNREAD");
  };

  const handleMarkThreadsRead = async (threadsToMark: ThreadRecord[]) => {
    if (threadsToMark.length === 0) return;
    const idSet = new Set(threadsToMark.map((t) => t.thread_id));
    const unreadThreads = threadsToMark.filter((t) =>
      (t.labels ?? []).some((l) => l.toLowerCase() === "unread")
    );

    setSnapshot((prev) => ({
      ...prev,
      threads: prev.threads.map((t) =>
        idSet.has(t.thread_id)
          ? { ...t, labels: stripUnreadLabel(t.labels) }
          : t
      ),
    }));
    setActiveThreadDetail((prev) =>
      prev && idSet.has(prev.thread_id)
        ? { ...prev, labels: stripUnreadLabel(prev.labels) }
        : prev
    );

    if (!demoMode && unreadThreads.length > 0) {
      const results = await Promise.allSettled(
        unreadThreads.map((t) => bridge.setThreadReadState(t.inbox_id, t.thread_id, true))
      );
      const failed = results.filter((r) => r.status === "rejected").length;
      if (failed > 0) {
        showNotice(`MARKED READ (${failed} FAILED)`);
        return;
      }
    }

    const count = unreadThreads.length > 0 ? unreadThreads.length : threadsToMark.length;
    showNotice(`MARKED ${count} AS READ`);
  };

  const handleToggleTheme = async () => {
    const next: ThemeMode = theme === "dark" ? "light" : "dark";
    setTheme(next);
    try {
      const updated = await bridge.saveAppConfig({ theme: next });
      setConfig(updated);
    } catch {
      // keep visual toggle even if outside Tauri
    }
  };

  const handleSendReply = async (thread: ThreadRecord, text: string, fromInboxId: string) => {
    if (demoMode) {
      const newMsg = {
        message_id: `msg_${Date.now()}`,
        thread_id: thread.thread_id,
        inbox_id: fromInboxId,
        from: fromInboxId,
        to: thread.senders ?? [],
        subject: `Re: ${thread.subject ?? ""}`,
        text,
        timestamp: new Date().toISOString(),
      };
      setSnapshot((prev) => ({
        ...prev,
        threads: prev.threads.map((t) =>
          t.thread_id === thread.thread_id
            ? { ...t, messages: [...(t.messages ?? []), newMsg] }
            : t
        ),
      }));
      setActiveThreadDetail((prev) =>
        prev ? { ...prev, messages: [...(prev.messages ?? []), newMsg] } : prev
      );
      showNotice(`DEMO REPLY SENT AS ${fromInboxId}`);
      return;
    }

    const senderRecord = orderedInboxes.find((i) => i.inbox_id === fromInboxId);
    const provider = senderRecord?.provider || "agentmail";
    const lastMsg = thread.messages?.[thread.messages.length - 1];
    const replyRecipients =
      thread.senders && thread.senders.length > 0
        ? thread.senders.filter((s) => s !== fromInboxId)
        : lastMsg?.from
        ? [lastMsg.from]
        : [];
    const finalTo = replyRecipients.length > 0 ? replyRecipients : thread.senders ?? [];
    const replySubject = (thread.subject ?? "").toLowerCase().startsWith("re:")
      ? thread.subject ?? "(no subject)"
      : `Re: ${thread.subject ?? "(no subject)"}`;
    const rfcReplyId = lastMsg?.rfc_message_id || thread.rfc_message_id;

    if (provider === "gmail") {
      await bridge.sendGmailMessage({
        to: finalTo,
        cc: [],
        subject: replySubject,
        text,
        inReplyTo: rfcReplyId,
        threadId: thread.thread_id,
      });
      showNotice(`REPLY SENT VIA GMAIL (${fromInboxId})`);
      await handleSelectThread(thread);
      return;
    }

    if (provider === "proton") {
      await bridge.sendProtonMessage({
        to: finalTo,
        cc: [],
        subject: replySubject,
        text,
        inReplyTo: rfcReplyId,
        threadId: thread.thread_id,
      });
      showNotice(`REPLY SENT VIA PROTON MAIL (${fromInboxId})`);
      await handleSelectThread(thread);
      return;
    }

    // Sending as an AgentMail inbox
    const isSameAgentMailThread =
      !thread.thread_id.startsWith("gmail_thr_") &&
      !thread.thread_id.startsWith("proton_thr_") &&
      thread.inbox_id === fromInboxId &&
      Boolean(lastMsg?.message_id);

    if (isSameAgentMailThread && lastMsg?.message_id) {
      await bridge.replyMessage({
        inboxId: fromInboxId,
        messageId: lastMsg.message_id,
        text,
        labels: [],
      });
    } else {
      await bridge.sendMessage({
        inboxId: fromInboxId,
        to: finalTo,
        cc: [],
        subject: replySubject,
        text,
        labels: [],
      });
      if (thread.thread_id.startsWith("gmail_thr_") || thread.thread_id.startsWith("proton_thr_")) {
        await bridge.appendLocalThreadMessage({
          threadId: thread.thread_id,
          inboxId: thread.inbox_id,
          fromAddr: fromInboxId,
          to: finalTo,
          subject: replySubject,
          text,
        });
      }
    }
    showNotice(`REPLY SENT AS ${fromInboxId}`);
    await handleSelectThread(thread);
  };

  const handleSaveReplyDraft = async (thread: ThreadRecord, text: string, fromInboxId: string) => {
    const lastMsg = thread.messages?.[thread.messages.length - 1];
    if (demoMode) {
      const draft: DraftRecord = {
        draft_id: `drf_${String(Date.now()).slice(-6)}`,
        inbox_id: fromInboxId,
        thread_id: thread.thread_id,
        to: thread.senders ?? [],
        subject: `Re: ${thread.subject ?? ""}`,
        text,
        labels: ["draft"],
        authored_by: "LOCAL-USER",
        updated_at: new Date().toISOString(),
      };
      setSnapshot((prev) => ({ ...prev, drafts: [draft, ...prev.drafts] }));
      showNotice("SAVED TO LOCAL DEMO DRAFTS QUEUE");
      return;
    }
    await bridge.createDraft({
      inboxId: fromInboxId,
      to: thread.senders ?? [],
      subject: `Re: ${thread.subject ?? ""}`,
      text,
      inReplyTo:
        !thread.thread_id.startsWith("gmail_thr_") && !thread.thread_id.startsWith("proton_thr_")
          ? lastMsg?.message_id
          : undefined,
      labels: ["needs-approval"],
    });
    showNotice(`DRAFT CREATED IN ${fromInboxId}`);
    await performSync();
  };

  const handleAddLabel = async (thread: ThreadRecord, label: string) => {
    const clean = label.trim().toLowerCase();
    if (!clean) return;
    if (demoMode) {
      const addTo = (t: ThreadRecord) => ({
        ...t,
        labels: Array.from(new Set([...(t.labels ?? []), clean])),
      });
      setSnapshot((prev) => ({
        ...prev,
        threads: prev.threads.map((t) => (t.thread_id === thread.thread_id ? addTo(t) : t)),
      }));
      setActiveThreadDetail((prev) => (prev ? addTo(prev) : prev));
      return;
    }
    await bridge.updateThreadLabels(thread.inbox_id, thread.thread_id, [clean], []);
    await performSync();
    await handleSelectThread(thread);
  };

  const handleRemoveLabel = async (thread: ThreadRecord, label: string) => {
    if (demoMode) {
      const rem = (t: ThreadRecord) => ({
        ...t,
        labels: (t.labels ?? []).filter((l) => l !== label),
      });
      setSnapshot((prev) => ({
        ...prev,
        threads: prev.threads.map((t) => (t.thread_id === thread.thread_id ? rem(t) : t)),
      }));
      setActiveThreadDetail((prev) => (prev ? rem(prev) : prev));
      return;
    }
    await bridge.updateThreadLabels(thread.inbox_id, thread.thread_id, [], [label]);
    await performSync();
    await handleSelectThread(thread);
  };

  const handleDeleteThread = async (thread: ThreadRecord) => {
    if (demoMode) {
      setSnapshot((prev) => ({
        ...prev,
        threads: prev.threads.filter((t) => t.thread_id !== thread.thread_id),
      }));
      setActiveThreadDetail(null);
      setSelectedThreadId(null);
      setPhoneReaderOpen(false);
      showNotice(`DELETED ${thread.thread_id}`);
      return;
    }
    await bridge.deleteThread(thread.inbox_id, thread.thread_id);
    setActiveThreadDetail(null);
    setSelectedThreadId(null);
    setPhoneReaderOpen(false);
    await performSync();
  };

  const paletteCommands: PaletteCommand[] = useMemo(
    () => [
      { id: "compose", label: "Compose New Email", shortcut: "C", run: () => setComposeOpen(true) },
      {
        id: "add-mailbox",
        label: isIosRuntime()
          ? "Add Mailbox Walkthrough (AgentMail / Gmail)"
          : "Add Mailbox Walkthrough (AgentMail / Gmail / Proton)",
        shortcut: "N M",
        run: () => setWalkthroughOpen(true),
      },
      { id: "inbox", label: "Go to Unified Inbox", shortcut: "1", run: () => setActiveTab("inbox") },
      {
        id: "drafts",
        label: "Open Agent Drafts Approval Queue",
        shortcut: "2",
        run: () => setActiveTab("drafts"),
      },
      {
        id: "infra",
        label: "Open Infrastructure Control Room",
        shortcut: "3",
        run: () => setActiveTab("infrastructure"),
      },
      ...(isIosRuntime()
        ? []
        : [
            {
              id: "cli",
              label: "Toggle agentmail-cli & WebSocket Drawer",
              shortcut: "CTRL `",
              run: () => setCliOpen((v) => !v),
            },
          ]),
      {
        id: "sync",
        label: "Sync All Inboxes, Threads & Drafts",
        shortcut: "S",
        run: () => void performSync(),
      },
      {
        id: "theme",
        label: `Switch to ${theme === "dark" ? "Light (Paper & Ink)" : "Dark"} Monochrome`,
        shortcut: "T",
        run: () => void handleToggleTheme(),
      },
      {
        id: "font-cycle",
        label: "Cycle OpenMono Width Style",
        shortcut: "F",
        run: () => {
          const widths: OpenMonoWidth[] = [
            "regular",
            "semi-condensed",
            "condensed",
            "extra-condensed",
            "ultra-condensed",
          ];
          const next = widths[(widths.indexOf(fontStyle.width) + 1) % widths.length];
          updateFontStyle({ ...fontStyle, width: next });
        },
      },
      ...(isIosRuntime()
        ? []
        : [
            {
              id: "check-updates",
              label: "Check for StackMail Updates",
              shortcut: "U",
              run: () => void runUpdateCheck(true),
            },
          ]),
      {
        id: "settings",
        label: "Configure AgentMail API Key, OpenMono & Layout",
        shortcut: ",",
        run: () => setSettingsOpen(true),
      },
    ],
    [performSync, theme, fontStyle, updateFontStyle, runUpdateCheck]
  );

  const scheduledCount = snapshot.drafts.filter((d) => Boolean(d.send_at)).length;

  const phoneReaderActive = isPhone && activeTab === "inbox" && phoneReaderOpen;
  const phoneDraftEditorActive = isPhone && activeTab === "drafts" && phoneDraftEditorOpen;
  const phoneFocusActive = phoneReaderActive || phoneDraftEditorActive;

  return (
    <div className={`app-shell ${phoneFocusActive ? "phone-focus-active" : ""}`}>
      {!phoneFocusActive && (
      <TopBar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          setMoreOpen(false);
          setMailboxesOpen(false);
          setPhoneReaderOpen(false);
          setPhoneDraftEditorOpen(false);
        }}
        draftCount={snapshot.drafts.length}
        wsStatus={wsStatus}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchInputRef={searchInputRef}
        theme={theme}
        onToggleTheme={() => void handleToggleTheme()}
        fontWidth={fontStyle.width}
        onChangeFontWidth={(w) => updateFontStyle({ ...fontStyle, width: w })}
        cliOpen={cliOpen}
        onToggleCli={() => setCliOpen((v) => !v)}
        onOpenPalette={() => setPaletteOpen(true)}
        onOpenCompose={() => setComposeOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onSync={() => void performSync()}
        syncing={syncing}
        demoMode={demoMode}
        isPhone={isPhone}
        showCli={!isIosRuntime()}
      />
      )}

      {demoMode && !phoneFocusActive && (
        <div className="notice-banner">
          <span>
            DEMO MODE ACTIVE — Showing local sample data. Run the walkthrough to connect AgentMail
            {isIosRuntime() ? " or Gmail." : ", Gmail, or Proton Mail."}
          </span>
          <div style={{ display: "flex", gap: 6 }}>
            <button className="btn btn-green btn-sm" onClick={() => setWalkthroughOpen(true)}>
              + ADD MAILBOX GUIDE
            </button>
            <button className="btn btn-sm" onClick={() => setSettingsOpen(true)}>
              CFG
            </button>
          </div>
        </div>
      )}

      {pendingUpdate && !phoneFocusActive && (
        <div className="notice-banner" style={{ borderBottomColor: "var(--c-green)" }}>
          <span>
            <strong className="accent-green">UPDATE v{pendingUpdate.version} AVAILABLE</strong>
            {updateProgress ? ` — ${updateProgress}` : " — Click to download, verify signature, and restart."}
          </span>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              className="btn btn-green btn-sm"
              disabled={updatingApp}
              onClick={() => void installPendingUpdate()}
            >
              {updatingApp ? updateProgress || "UPDATING..." : "UPDATE & RESTART"}
            </button>
            {!updatingApp && (
              <button className="btn btn-sm" onClick={() => setPendingUpdate(null)}>
                LATER
              </button>
            )}
          </div>
        </div>
      )}

      {banner && (
        <div className="notice-banner">
          <span>{banner}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setBanner(null)}>
            ×
          </button>
        </div>
      )}

      <div className="app-main">
        {activeTab === "inbox" && (
          <InboxView
            theme={theme}
            pods={snapshot.pods}
            inboxes={orderedInboxes}
            threads={visibleThreads}
            draftCount={snapshot.drafts.length}
            scheduledCount={scheduledCount}
            smartLabels={snapshot.smart_labels}
            selectedPod={selectedPod}
            onSelectPod={setSelectedPod}
            selectedInbox={selectedInbox}
            onSelectInbox={setSelectedInbox}
            selectedView={selectedView}
            onSelectView={setSelectedView}
            selectedLabel={selectedLabel}
            onSelectLabel={setSelectedLabel}
            selectedThreadId={selectedThreadId}
            activeThreadDetail={activeThreadDetail}
            loadingThread={loadingThread}
            onSelectThread={(t) => void handleSelectThread(t)}
            onSendReply={handleSendReply}
            onSaveReplyDraft={handleSaveReplyDraft}
            onAddLabel={handleAddLabel}
            onRemoveLabel={handleRemoveLabel}
            onMarkUnread={handleMarkUnread}
            onMarkThreadsRead={handleMarkThreadsRead}
            onDeleteThread={handleDeleteThread}
            onOpenNewInbox={() => setWalkthroughOpen(true)}
            onGoToDrafts={() => setActiveTab("drafts")}
            onReorderInboxes={handleReorderInboxes}
            onMoveInbox={handleMoveInbox}
            sidebarWidth={layoutWidths.sidebarWidth}
            threadListWidth={layoutWidths.threadListWidth}
            onResizeSidebar={(w, commit) => updateLayoutWidth({ sidebarWidth: w }, commit)}
            onResizeThreadList={(w, commit) => updateLayoutWidth({ threadListWidth: w }, commit)}
            previewLines={previewLines}
            onChangePreviewLines={updatePreviewLines}
            isPhone={isPhone}
            isTablet={isTablet}
            readerOpen={phoneReaderOpen}
            onOpenReader={() => setPhoneReaderOpen(true)}
            onBackFromReader={() => setPhoneReaderOpen(false)}
            mailboxesOpen={mailboxesOpen}
            onOpenMailboxes={() => setMailboxesOpen(true)}
            onCloseMailboxes={() => setMailboxesOpen(false)}
          />
        )}

        {activeTab === "drafts" && (
          <DraftsView
            drafts={snapshot.drafts}
            inboxes={orderedInboxes}
            onApproveSend={async (draft) => {
              if (demoMode) {
                setSnapshot((prev) => ({
                  ...prev,
                  drafts: prev.drafts.filter((d) => d.draft_id !== draft.draft_id),
                }));
                showNotice(`DEMO: APPROVED & SENT ${draft.draft_id}`);
                return;
              }
              await bridge.sendDraft(draft.inbox_id, draft.draft_id);
              showNotice(`SENT DRAFT ${draft.draft_id}`);
              await performSync();
            }}
            onUpdateDraft={async (draft, updates) => {
              if (demoMode) {
                setSnapshot((prev) => ({
                  ...prev,
                  drafts: prev.drafts.map((d) =>
                    d.draft_id === draft.draft_id
                      ? {
                          ...d,
                          to: updates.to,
                          subject: updates.subject,
                          text: updates.text,
                          send_at: updates.sendAt || null,
                        }
                      : d
                  ),
                }));
                showNotice(`DEMO: UPDATED ${draft.draft_id}`);
                return;
              }
              await bridge.updateDraft({
                inboxId: draft.inbox_id,
                draftId: draft.draft_id,
                to: updates.to,
                subject: updates.subject,
                text: updates.text,
                sendAt: updates.sendAt,
              });
              showNotice(`UPDATED DRAFT ${draft.draft_id}`);
              await performSync();
            }}
            onRejectDraft={async (draft) => {
              if (demoMode) {
                setSnapshot((prev) => ({
                  ...prev,
                  drafts: prev.drafts.filter((d) => d.draft_id !== draft.draft_id),
                }));
                showNotice(`DEMO: REJECTED ${draft.draft_id}`);
                return;
              }
              await bridge.deleteDraft(draft.inbox_id, draft.draft_id);
              showNotice(`DELETED DRAFT ${draft.draft_id}`);
              await performSync();
            }}
            onCreateNewDraft={() => setComposeOpen(true)}
            queueWidth={layoutWidths.draftsQueueWidth}
            onResizeQueue={(w, commit) => updateLayoutWidth({ draftsQueueWidth: w }, commit)}
            isPhone={isPhone}
            isTablet={isTablet}
            onPhoneEditorOpenChange={setPhoneDraftEditorOpen}
          />
        )}

        {activeTab === "infrastructure" && (
          <InfrastructureView
            pods={snapshot.pods}
            inboxes={orderedInboxes}
            threads={snapshot.threads}
            domains={snapshot.domains}
            lists={snapshot.lists}
            smartLabels={snapshot.smart_labels}
            wsStatus={wsStatus}
            onCreateInbox={async (args) => {
              if (demoMode) {
                const email = `${args.username || "agent"}@${args.domain || "agentmail.to"}`;
                setSnapshot((prev) => ({
                  ...prev,
                  inboxes: [
                    ...prev.inboxes,
                    {
                      inbox_id: email,
                      pod_id: args.podId || undefined,
                      display_name: args.displayName || email,
                      domain: args.domain || "agentmail.to",
                    },
                  ],
                }));
                showNotice(`DEMO: PROVISIONED ${email}`);
                return;
              }
              await bridge.createInbox(args);
              showNotice("INBOX PROVISIONED");
              await performSync();
            }}
            onDeleteInbox={async (inboxId) => {
              if (demoMode) {
                setSnapshot((prev) => ({
                  ...prev,
                  inboxes: prev.inboxes.filter((i) => i.inbox_id !== inboxId),
                }));
                showNotice(`DEMO: REMOVED ${inboxId}`);
                return;
              }
              await bridge.deleteInbox(inboxId);
              showNotice(`DELETED INBOX ${inboxId}`);
              await performSync();
            }}
            onCreatePod={async (name) => {
              if (demoMode) {
                setSnapshot((prev) => ({
                  ...prev,
                  pods: [...prev.pods, { pod_id: `pod_${name.toLowerCase()}`, name: name.toUpperCase() }],
                }));
                showNotice(`DEMO: CREATED POD ${name}`);
                return;
              }
              await bridge.createPod(name);
              showNotice(`CREATED POD ${name}`);
              await performSync();
            }}
            onCreateDomain={async (domain) => {
              if (demoMode) {
                setSnapshot((prev) => ({
                  ...prev,
                  domains: [...prev.domains, { domain_id: `dom_${Date.now()}`, domain, status: "PENDING" }],
                }));
                showNotice(`DEMO: ADDED DOMAIN ${domain}`);
                return;
              }
              await bridge.createDomain(domain);
              showNotice(`ADDED DOMAIN ${domain}`);
              await performSync();
            }}
            onVerifyDomain={async (domainId) => {
              if (demoMode) {
                showNotice(`DEMO: VERIFIED ${domainId}`);
                return;
              }
              await bridge.verifyDomain(domainId);
              showNotice(`TRIGGERED DNS VERIFY FOR ${domainId}`);
              await performSync();
            }}
            onCreateListEntry={async (args) => {
              if (demoMode) {
                setSnapshot((prev) => ({
                  ...prev,
                  lists: [
                    ...prev.lists,
                    { entry: args.entry, direction: args.direction, type: args.listType, reason: args.reason },
                  ],
                }));
                showNotice(`DEMO: ADDED ${args.entry} TO ${args.listType.toUpperCase()}LIST`);
                return;
              }
              await bridge.createListEntry(args);
              await performSync();
            }}
            onDeleteListEntry={async (entry: ListEntryRecord) => {
              if (demoMode) {
                setSnapshot((prev) => ({
                  ...prev,
                  lists: prev.lists.filter((l) => l.entry !== entry.entry),
                }));
                return;
              }
              await bridge.deleteListEntry({
                direction: entry.direction || "receive",
                listType: entry.type || entry.list_type || "allow",
                entry: entry.entry || "",
              });
              await performSync();
            }}
            onUpsertSmartLabel={async (rule: SmartLabelRule) => {
              const updated = await bridge.upsertSmartLabel(rule);
              setSnapshot((prev) => ({ ...prev, smart_labels: updated }));
              showNotice(`SAVED SMART LABEL [${rule.label}]`);
            }}
            onDeleteSmartLabel={async (id: string) => {
              const updated = await bridge.deleteSmartLabel(id);
              setSnapshot((prev) => ({ ...prev, smart_labels: updated }));
            }}
            onMoveInbox={handleMoveInbox}
          />
        )}

        {cliOpen && !isIosRuntime() && (
          <CliDrawer
            cliDetected={config?.cli_detected ?? null}
            wsStatus={wsStatus}
            events={snapshot.events}
            onRunCli={bridge.runCli}
            onReconnectWs={() => {
              const ids = snapshot.inboxes.map((i) => i.inbox_id);
              void bridge.connectWebsocket(ids);
            }}
            onClose={() => setCliOpen(false)}
            height={layoutWidths.cliHeight}
            onResizeHeight={(h, commit) => updateLayoutWidth({ cliHeight: h }, commit)}
            isPhone={isPhone}
          />
        )}
      </div>

      {isPhone && !phoneFocusActive && (
        <BottomTabBar
          activeTab={activeTab}
          moreOpen={moreOpen}
          draftCount={snapshot.drafts.length}
          onSelectTab={(tab) => {
            setActiveTab(tab);
            setMoreOpen(false);
            setMailboxesOpen(false);
            setPhoneReaderOpen(false);
            setPhoneDraftEditorOpen(false);
          }}
          onOpenMore={() => setMoreOpen(true)}
        />
      )}

      <MoreSheet
        open={moreOpen}
        theme={theme}
        fontWidth={fontStyle.width}
        cliOpen={cliOpen}
        onClose={() => setMoreOpen(false)}
        onToggleTheme={() => void handleToggleTheme()}
        onChangeFontWidth={(w) => updateFontStyle({ ...fontStyle, width: w })}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenWalkthrough={() => setWalkthroughOpen(true)}
        onToggleCli={() => setCliOpen((v) => !v)}
        onOpenPalette={() => setPaletteOpen(true)}
        showCli={!isIosRuntime()}
      />

      <CommandPalette
        open={paletteOpen}
        commands={paletteCommands}
        onClose={() => setPaletteOpen(false)}
      />

      <ComposeModal
        open={composeOpen}
        inboxes={orderedInboxes}
        defaultInboxId={selectedInbox === "all" ? orderedInboxes[0]?.inbox_id : selectedInbox}
        onClose={() => setComposeOpen(false)}
        onSend={async (args) => {
          if (demoMode) {
            showNotice(`DEMO: SENT MESSAGE TO ${args.to.join(", ")}`);
            return;
          }
          const sender = orderedInboxes.find((i) => i.inbox_id === args.inboxId);
          if (sender?.provider === "gmail") {
            await bridge.sendGmailMessage({
              to: args.to,
              cc: args.cc,
              subject: args.subject,
              text: args.text,
            });
            showNotice(`GMAIL SENT TO ${args.to.join(", ")}`);
            return;
          }
          if (sender?.provider === "proton") {
            await bridge.sendProtonMessage({
              to: args.to,
              cc: args.cc,
              subject: args.subject,
              text: args.text,
            });
            showNotice(`PROTON MAIL SENT TO ${args.to.join(", ")}`);
            return;
          }
          await bridge.sendMessage(args);
          showNotice(`MESSAGE SENT TO ${args.to.join(", ")}`);
          await performSync();
        }}
        onSaveDraft={async (args) => {
          if (demoMode) {
            setSnapshot((prev) => ({
              ...prev,
              drafts: [
                {
                  draft_id: `drf_${String(Date.now()).slice(-6)}`,
                  inbox_id: args.inboxId,
                  to: args.to,
                  subject: args.subject,
                  text: args.text,
                  send_at: args.sendAt || null,
                  labels: args.labels,
                  authored_by: "LOCAL-USER",
                },
                ...prev.drafts,
              ],
            }));
            showNotice("DEMO: DRAFT SAVED");
            return;
          }
          await bridge.createDraft(args);
          showNotice("DRAFT CREATED");
          await performSync();
        }}
      />

      <MailboxWalkthroughModal
        open={walkthroughOpen}
        config={config}
        pods={snapshot.pods}
        domains={snapshot.domains}
        onClose={() => setWalkthroughOpen(false)}
        onSaveApiKey={async (apiKey) => {
          const updated = await bridge.saveAppConfig({ apiKey });
          setConfig(updated);
          if (updated.has_api_key) {
            await performSync();
          }
        }}
        onCreateAgentMailInbox={async (args) => {
          const res = (await bridge.createInbox({
            username: args.username || undefined,
            domain: args.domain || undefined,
            displayName: args.displayName || undefined,
            podId: args.podId || undefined,
          })) as { inbox_id?: string; email?: string };
          await performSync();
          const addr =
            res?.inbox_id ||
            res?.email ||
            `${args.username || "inbox"}@${args.domain || "agentmail.to"}`;
          showNotice(`PROVISIONED ${addr}`);
          return addr;
        }}
        onConnectGmail={async (email, appPassword) => {
          const res = await bridge.connectGmail(email, appPassword);
          const updated = await bridge.getConfigStatus();
          setConfig(updated);
          setDemoMode(false);
          showNotice(`GMAIL CONNECTED (${res.email} · CUTOFF UID ${res.cutoff_uid})`);
          return res;
        }}
        onConnectProton={async (args) => {
          const res = await bridge.connectProton(args);
          const updated = await bridge.getConfigStatus();
          setConfig(updated);
          setDemoMode(false);
          showNotice(`PROTON CONNECTED (${res.email} · CUTOFF UID ${res.cutoff_uid})`);
          return res;
        }}
        onSelectNewInbox={(inboxId) => {
          setActiveTab("inbox");
          setSelectedPod("all");
          setSelectedInbox(inboxId);
        }}
      />

      <SettingsModal
        open={settingsOpen}
        config={config}
        fontStyle={fontStyle}
        onChangeFontStyle={updateFontStyle}
        onResetLayout={() => {
          updateLayoutWidth(
            { sidebarWidth: 240, threadListWidth: 340, draftsQueueWidth: 330, cliHeight: 290 },
            true
          );
          showNotice("COLUMN WIDTHS RESET TO DEFAULT");
        }}
        onClose={() => setSettingsOpen(false)}
        onSave={async (args) => {
          const updated = await bridge.saveAppConfig(args);
          setConfig(updated);
          if (updated.has_api_key || updated.has_gmail || updated.has_proton) {
            await performSync();
          }
        }}
        onConnectGmail={async (email, appPassword) => {
          try {
            const res = await bridge.connectGmail(email, appPassword);
            const updated = await bridge.getConfigStatus();
            setConfig(updated);
            setDemoMode(false);
            showNotice(`GMAIL CONNECTED (${res.email} · CUTOFF UID ${res.cutoff_uid} · NO OLD MAIL)`);
          } catch (err) {
            showNotice(`GMAIL CONNECT FAILED: ${String(err)}`);
            throw err;
          }
        }}
        onDisconnectGmail={async () => {
          const updated = await bridge.disconnectGmail();
          setConfig(updated);
          showNotice("GMAIL DISCONNECTED");
        }}
        onConnectProton={async (args) => {
          try {
            const res = await bridge.connectProton(args);
            const updated = await bridge.getConfigStatus();
            setConfig(updated);
            setDemoMode(false);
            showNotice(`PROTON CONNECTED (${res.email} · CUTOFF UID ${res.cutoff_uid} · NO OLD MAIL)`);
          } catch (err) {
            showNotice(`PROTON CONNECT FAILED: ${String(err)}`);
            throw err;
          }
        }}
        onDisconnectProton={async () => {
          const updated = await bridge.disconnectProton();
          setConfig(updated);
          showNotice("PROTON MAIL DISCONNECTED");
        }}
        onClearCache={async () => {
          await bridge.clearLocalCache();
          showNotice("LOCAL SQLITE CACHE CLEARED");
        }}
      />
    </div>
  );
};

export default App;
