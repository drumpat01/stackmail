export type ThemeMode = "dark" | "light";
export type MainTab = "inbox" | "drafts" | "infrastructure";
export type InboxFilterView = "inbox" | "drafts" | "scheduled" | "sent" | "trash";
export type OpenMonoWidth =
  | "regular"
  | "semi-condensed"
  | "condensed"
  | "extra-condensed"
  | "ultra-condensed";

export type BodyFontMode = "openmono-regular" | "inherit" | "sans";

export interface FontStyleConfig {
  width: OpenMonoWidth;
  weight: number;
  size: number;
  italic: boolean;
  bodyFont: BodyFontMode;
}

export interface LayoutWidths {
  sidebarWidth: number;
  threadListWidth: number;
  draftsQueueWidth: number;
  cliHeight: number;
}

export interface PublicConfigStatus {
  has_api_key: boolean;
  api_key_source: string;
  api_key_masked: string;
  api_base_url: string;
  ws_url: string;
  cli_path: string;
  cli_detected: string | null;
  theme: ThemeMode;
  inbox_order: string[];
  font_width: OpenMonoWidth;
  font_weight: number;
  font_size: number;
  font_italic: boolean;
  body_font: BodyFontMode;
  sidebar_width: number;
  thread_list_width: number;
  drafts_queue_width: number;
  cli_height: number;
  preview_lines: number;
  has_gmail: boolean;
  gmail_email: string;
  gmail_connected_at: string;
  gmail_last_uid: number | null;
  has_proton: boolean;
  proton_email: string;
  proton_imap_host: string;
  proton_imap_port: number;
  proton_smtp_host: string;
  proton_smtp_port: number;
  proton_connected_at: string;
  proton_last_uid: number | null;
  db_path: string;
}

export interface ExternalConnectResult {
  provider: string;
  email: string;
  uid_validity: number;
  cutoff_uid: number;
  connected_at: string;
}

export interface ExternalSyncResult {
  provider: string;
  fetched_count: number;
  last_uid: number;
  new_threads: ThreadRecord[];
}

export interface PodRecord {
  pod_id: string;
  name?: string;
  created_at?: string;
}

export interface InboxRecord {
  inbox_id: string;
  pod_id?: string;
  display_name?: string;
  domain?: string;
  provider?: "agentmail" | "gmail" | "proton";
  created_at?: string;
  updated_at?: string;
}

export interface AttachmentRecord {
  attachment_id?: string;
  filename?: string;
  content_type?: string;
  size?: number;
}

export interface MessageRecord {
  message_id: string;
  rfc_message_id?: string;
  in_reply_to?: string;
  thread_id?: string;
  inbox_id?: string;
  provider?: "agentmail" | "gmail" | "proton";
  from?: string;
  from_?: string;
  to?: string[];
  cc?: string[];
  subject?: string;
  text?: string;
  html?: string | null;
  extracted_text?: string;
  labels?: string[];
  timestamp?: string;
  created_at?: string;
  attachments?: AttachmentRecord[];
}

export interface ThreadRecord {
  thread_id: string;
  inbox_id: string;
  provider?: "agentmail" | "gmail" | "proton";
  rfc_message_id?: string;
  subject?: string;
  preview?: string;
  snippet?: string;
  senders?: string[];
  recipients?: string[];
  labels?: string[];
  message_count?: number;
  timestamp?: string;
  updated_at?: string;
  created_at?: string;
  messages?: MessageRecord[];
}

export interface DraftRecord {
  draft_id: string;
  inbox_id: string;
  thread_id?: string;
  in_reply_to?: string;
  to?: string[];
  cc?: string[];
  subject?: string;
  text?: string;
  html?: string;
  labels?: string[];
  send_at?: string | null;
  send_status?: string;
  authored_by?: string;
  incoming_context?: {
    from: string;
    timestamp: string;
    snippet: string;
  };
  created_at?: string;
  updated_at?: string;
}

export interface DomainRecord {
  domain_id?: string;
  domain?: string;
  status?: string;
  records?: Array<{
    type?: string;
    name?: string;
    value?: string;
    status?: string;
  }>;
  mx_verified?: boolean;
  spf_verified?: boolean;
  dkim_verified?: boolean;
  dmarc_verified?: boolean;
}

export interface ListEntryRecord {
  entry?: string;
  entry_id?: string;
  direction?: string;
  type?: string;
  list_type?: string;
  reason?: string;
  created_at?: string;
}

export interface SmartLabelRule {
  id: string;
  label: string;
  prompt: string;
  enabled: boolean;
  created_at: string;
}

export interface WsEventEnvelope {
  received_at: string;
  event_type: string;
  inbox_id?: string | null;
  payload: Record<string, unknown>;
}

export interface WsStatusEvent {
  status: "live" | "connecting" | "reconnecting" | "disconnected" | "offline" | "error" | "demo";
  detail: string;
}

export interface CachedSnapshot {
  pods: PodRecord[];
  inboxes: InboxRecord[];
  threads: ThreadRecord[];
  drafts: DraftRecord[];
  domains: DomainRecord[];
  lists: ListEntryRecord[];
  events: WsEventEnvelope[];
  smart_labels: SmartLabelRule[];
}

export interface CliRunResult {
  command: string;
  binary: string;
  stdout: string;
  stderr: string;
  exit_code: number;
  duration_ms: number;
}
