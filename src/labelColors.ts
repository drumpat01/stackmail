export type CrayolaAccent =
  | "red"
  | "orange"
  | "yellow"
  | "green"
  | "blue"
  | "violet"
  | "brown";

const RED_KEYS = ["urgent", "priority", "block", "error", "trash", "spam", "reject", "critical", "alert"];
const ORANGE_KEYS = ["handoff", "sched", "warn", "pending", "awaiting", "review", "followup"];
const YELLOW_KEYS = ["invoice", "billing", "draft", "demo", "payment"];
const GREEN_KEYS = ["allow", "verified", "active", "live", "approved", "sent", "ok"];
const BLUE_KEYS = ["needs-reply", "reply", "client", "sales", "receive", "send", "inbox"];
const VIOLET_KEYS = ["agent", "ai", "smart", "pod", "research", "bot", "auto"];
const BROWN_KEYS = ["digest", "archive", "domain", "log", "notes"];

export function labelAccent(raw: string): CrayolaAccent {
  const s = raw.trim().toLowerCase();
  if (RED_KEYS.some((k) => s.includes(k))) return "red";
  if (ORANGE_KEYS.some((k) => s.includes(k))) return "orange";
  if (YELLOW_KEYS.some((k) => s.includes(k))) return "yellow";
  if (GREEN_KEYS.some((k) => s.includes(k))) return "green";
  if (BLUE_KEYS.some((k) => s.includes(k))) return "blue";
  if (VIOLET_KEYS.some((k) => s.includes(k))) return "violet";
  if (BROWN_KEYS.some((k) => s.includes(k))) return "brown";

  let hash = 0;
  for (let i = 0; i < s.length; i++) {
    hash = (hash * 31 + s.charCodeAt(i)) | 0;
  }
  const palette: CrayolaAccent[] = ["blue", "green", "orange", "violet", "yellow", "red", "brown"];
  return palette[Math.abs(hash) % palette.length];
}

export const ROYGBV_ORDER: CrayolaAccent[] = [
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "violet",
];

export function rainbowAccent(index: number): CrayolaAccent {
  const safe = ((index % ROYGBV_ORDER.length) + ROYGBV_ORDER.length) % ROYGBV_ORDER.length;
  return ROYGBV_ORDER[safe];
}

export function tagColorClass(label: string, inverted = false): string {
  const accent = labelAccent(label);
  return inverted ? `tag-inv tag-inv-${accent}` : `tag-${accent}`;
}
