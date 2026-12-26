import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  CachedSnapshot,
  CliRunResult,
  ExternalConnectResult,
  ExternalSyncResult,
  PublicConfigStatus,
  SmartLabelRule,
  ThreadRecord,
  WsEventEnvelope,
  WsStatusEvent,
} from "./types";
import { DEMO_SNAPSHOT, findDemoThread } from "./demoData";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function getConfigStatus(): Promise<PublicConfigStatus> {
  if (!isTauriRuntime()) {
    return {
      has_api_key: false,
      api_key_source: "none",
      api_key_masked: "",
      api_base_url: "https://api.agentmail.to/v0",
      ws_url: "wss://ws.agentmail.to/v0",
      cli_path: "",
      cli_detected: null,
      theme: "dark",
      inbox_order: [],
      font_width: "semi-condensed",
      font_weight: 400,
      font_size: 14,
      font_italic: false,
      body_font: "openmono-regular",
      sidebar_width: 240,
      thread_list_width: 340,
      drafts_queue_width: 330,
      cli_height: 290,
      preview_lines: 2,
      has_gmail: false,
      gmail_email: "",
      gmail_connected_at: "",
      gmail_last_uid: null,
      has_proton: false,
      proton_email: "",
      proton_imap_host: "127.0.0.1",
      proton_imap_port: 1143,
      proton_smtp_host: "127.0.0.1",
      proton_smtp_port: 1025,
      proton_connected_at: "",
      proton_last_uid: null,
      db_path: "~/.local/share/agentmail-local/cache.db",
    };
  }
  return invoke<PublicConfigStatus>("get_config_status");
}

export async function saveAppConfig(args: {
  apiKey?: string;
  apiBaseUrl?: string;
  wsUrl?: string;
  cliPath?: string;
  theme?: "dark" | "light";
  inboxOrder?: string[];
  fontWidth?: string;
  fontWeight?: number;
  fontSize?: number;
  fontItalic?: boolean;
  bodyFont?: string;
  sidebarWidth?: number;
  threadListWidth?: number;
  draftsQueueWidth?: number;
  cliHeight?: number;
  previewLines?: number;
}): Promise<PublicConfigStatus> {
  if (!isTauriRuntime()) {
    return getConfigStatus();
  }
  return invoke<PublicConfigStatus>("save_app_config", args);
}

export async function loadLocalCache(): Promise<CachedSnapshot> {
  if (!isTauriRuntime()) {
    return DEMO_SNAPSHOT;
  }
  return invoke<CachedSnapshot>("load_local_cache");
}

export async function searchLocalCache(query: string): Promise<ThreadRecord[]> {
  if (!isTauriRuntime()) {
    const q = query.toLowerCase();
    return DEMO_SNAPSHOT.threads.filter(
      (t) =>
        (t.subject ?? "").toLowerCase().includes(q) ||
        (t.preview ?? "").toLowerCase().includes(q) ||
        (t.senders ?? []).join(" ").toLowerCase().includes(q) ||
        (t.labels ?? []).join(" ").toLowerCase().includes(q)
    );
  }
  return invoke<ThreadRecord[]>("search_local_cache", { query });
}

export async function clearLocalCache(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("clear_local_cache");
}

export async function syncAll(): Promise<CachedSnapshot> {
  if (!isTauriRuntime()) return DEMO_SNAPSHOT;
  return invoke<CachedSnapshot>("sync_all");
}

export async function getThreadDetail(inboxId: string, threadId: string): Promise<ThreadRecord> {
  if (!isTauriRuntime()) {
    return findDemoThread(threadId) ?? DEMO_SNAPSHOT.threads[0];
  }
  return invoke<ThreadRecord>("get_thread_detail", { inboxId, threadId });
}

export async function updateThreadLabels(
  inboxId: string,
  threadId: string,
  addLabels: string[],
  removeLabels: string[]
): Promise<unknown> {
  if (!isTauriRuntime()) return { ok: true };
  return invoke("update_thread_labels", { inboxId, threadId, addLabels, removeLabels });
}

export async function setThreadReadState(
  inboxId: string,
  threadId: string,
  read: boolean
): Promise<unknown> {
  if (!isTauriRuntime()) return { ok: true };
  return invoke("set_thread_read_state", { inboxId, threadId, read });
}

export async function deleteThread(inboxId: string, threadId: string): Promise<unknown> {
  if (!isTauriRuntime()) return { ok: true };
  return invoke("delete_thread", { inboxId, threadId });
}

export async function sendMessage(args: {
  inboxId: string;
  to: string[];
  cc: string[];
  subject: string;
  text: string;
  html?: string;
  labels: string[];
}): Promise<unknown> {
  if (!isTauriRuntime()) return { ok: true, demo: true };
  return invoke("send_message", args);
}

export async function replyMessage(args: {
  inboxId: string;
  messageId: string;
  text: string;
  html?: string;
  labels: string[];
}): Promise<unknown> {
  if (!isTauriRuntime()) return { ok: true, demo: true };
  return invoke("reply_message", args);
}

export async function createDraft(args: {
  inboxId: string;
  to: string[];
  subject: string;
  text: string;
  inReplyTo?: string;
  sendAt?: string;
  labels: string[];
}): Promise<unknown> {
  if (!isTauriRuntime()) return { ok: true, draft_id: `drf_${Date.now()}` };
  return invoke("create_draft", args);
}

export async function updateDraft(args: {
  inboxId: string;
  draftId: string;
  to?: string[];
  subject?: string;
  text?: string;
  sendAt?: string;
}): Promise<unknown> {
  if (!isTauriRuntime()) return { ok: true };
  return invoke("update_draft", args);
}

export async function sendDraft(inboxId: string, draftId: string): Promise<unknown> {
  if (!isTauriRuntime()) return { ok: true };
  return invoke("send_draft", { inboxId, draftId });
}

export async function deleteDraft(inboxId: string, draftId: string): Promise<unknown> {
  if (!isTauriRuntime()) return { ok: true };
  return invoke("delete_draft", { inboxId, draftId });
}

export async function createInbox(args: {
  username?: string;
  domain?: string;
  displayName?: string;
  podId?: string;
}): Promise<unknown> {
  if (!isTauriRuntime()) return { ok: true };
  return invoke("create_inbox", args);
}

export async function deleteInbox(inboxId: string): Promise<unknown> {
  if (!isTauriRuntime()) return { ok: true };
  return invoke("delete_inbox", { inboxId });
}

export async function createPod(name: string): Promise<unknown> {
  if (!isTauriRuntime()) return { ok: true };
  return invoke("create_pod", { name });
}

export async function createDomain(domain: string): Promise<unknown> {
  if (!isTauriRuntime()) return { ok: true };
  return invoke("create_domain", { domain });
}

export async function verifyDomain(domainId: string): Promise<unknown> {
  if (!isTauriRuntime()) return { ok: true };
  return invoke("verify_domain", { domainId });
}

export async function createListEntry(args: {
  direction: string;
  listType: string;
  entry: string;
  reason?: string;
}): Promise<unknown> {
  if (!isTauriRuntime()) return { ok: true };
  return invoke("create_list_entry", args);
}

export async function deleteListEntry(args: {
  direction: string;
  listType: string;
  entry: string;
}): Promise<unknown> {
  if (!isTauriRuntime()) return { ok: true };
  return invoke("delete_list_entry", args);
}

export async function upsertSmartLabel(rule: SmartLabelRule): Promise<SmartLabelRule[]> {
  if (!isTauriRuntime()) return [...DEMO_SNAPSHOT.smart_labels, rule];
  return invoke<SmartLabelRule[]>("upsert_smart_label", { rule });
}

export async function deleteSmartLabel(id: string): Promise<SmartLabelRule[]> {
  if (!isTauriRuntime()) return DEMO_SNAPSHOT.smart_labels.filter((r) => r.id !== id);
  return invoke<SmartLabelRule[]>("delete_smart_label", { id });
}

export async function runCli(command: string): Promise<CliRunResult> {
  if (!isTauriRuntime()) {
    return {
      command: command.startsWith("agentmail") ? command : `agentmail ${command}`,
      binary: "demo-cli",
      stdout:
        "+----------------------+--------------+---------+--------+\n| INBOX_ID             | DOMAIN       | THREADS | STATUS |\n+----------------------+--------------+---------+--------+\n| ceo@agentmail.to     | agentmail.to | 48      | ACTIVE |\n| support@studio.dev   | studio.dev   | 31      | ACTIVE |\n+----------------------+--------------+---------+--------+",
      stderr: "",
      exit_code: 0,
      duration_ms: 19,
    };
  }
  return invoke<CliRunResult>("run_cli", { command });
}

export async function connectWebsocket(inboxIds: string[]): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("connect_websocket", { inboxIds });
}

export async function disconnectWebsocket(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("disconnect_websocket");
}

export async function listenWsStatus(
  cb: (ev: WsStatusEvent) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<WsStatusEvent>("agentmail:ws-status", (e) => cb(e.payload));
}

export async function listenWsEvents(
  cb: (ev: WsEventEnvelope) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<WsEventEnvelope>("agentmail:ws-event", (e) => cb(e.payload));
}

export async function listenTraySync(cb: () => void): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen("agentmail:tray-sync", () => cb());
}

export async function connectGmail(
  email: string,
  appPassword: string
): Promise<ExternalConnectResult> {
  return invoke<ExternalConnectResult>("connect_gmail", { email, appPassword });
}

export async function disconnectGmail(): Promise<PublicConfigStatus> {
  return invoke<PublicConfigStatus>("disconnect_gmail");
}

export async function syncGmail(): Promise<ExternalSyncResult> {
  if (!isTauriRuntime()) {
    return { provider: "gmail", fetched_count: 0, last_uid: 0, new_threads: [] };
  }
  return invoke<ExternalSyncResult>("sync_gmail");
}

export async function sendGmailMessage(args: {
  to: string[];
  cc: string[];
  subject: string;
  text: string;
  inReplyTo?: string;
  threadId?: string;
}): Promise<unknown> {
  return invoke("send_gmail_message", args);
}

export async function connectProton(args: {
  email: string;
  bridgePassword: string;
  imapHost?: string;
  imapPort?: number;
  smtpHost?: string;
  smtpPort?: number;
}): Promise<ExternalConnectResult> {
  return invoke<ExternalConnectResult>("connect_proton", args);
}

export async function disconnectProton(): Promise<PublicConfigStatus> {
  return invoke<PublicConfigStatus>("disconnect_proton");
}

export async function syncProton(): Promise<ExternalSyncResult> {
  if (!isTauriRuntime()) {
    return { provider: "proton", fetched_count: 0, last_uid: 0, new_threads: [] };
  }
  return invoke<ExternalSyncResult>("sync_proton");
}

export async function sendProtonMessage(args: {
  to: string[];
  cc: string[];
  subject: string;
  text: string;
  inReplyTo?: string;
  threadId?: string;
}): Promise<unknown> {
  return invoke("send_proton_message", args);
}

export async function appendLocalThreadMessage(args: {
  threadId: string;
  inboxId: string;
  fromAddr: string;
  to: string[];
  subject: string;
  text: string;
}): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("append_local_thread_message", args);
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!isTauriRuntime()) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  await invoke("open_external_url", { url });
}
