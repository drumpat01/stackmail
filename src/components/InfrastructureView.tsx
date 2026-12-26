import React, { useState } from "react";
import { rainbowAccent, tagColorClass } from "../labelColors";
import type {
  DomainRecord,
  InboxRecord,
  ListEntryRecord,
  PodRecord,
  SmartLabelRule,
  ThreadRecord,
  WsStatusEvent,
} from "../types";

interface InfrastructureViewProps {
  pods: PodRecord[];
  inboxes: InboxRecord[];
  threads: ThreadRecord[];
  domains: DomainRecord[];
  lists: ListEntryRecord[];
  smartLabels: SmartLabelRule[];
  wsStatus: WsStatusEvent;
  onCreateInbox: (args: {
    username: string;
    domain: string;
    displayName: string;
    podId: string;
  }) => Promise<void>;
  onDeleteInbox: (inboxId: string) => Promise<void>;
  onCreatePod: (name: string) => Promise<void>;
  onCreateDomain: (domain: string) => Promise<void>;
  onVerifyDomain: (domainId: string) => Promise<void>;
  onCreateListEntry: (args: {
    direction: string;
    listType: string;
    entry: string;
    reason: string;
  }) => Promise<void>;
  onDeleteListEntry: (entry: ListEntryRecord) => Promise<void>;
  onUpsertSmartLabel: (rule: SmartLabelRule) => Promise<void>;
  onDeleteSmartLabel: (id: string) => Promise<void>;
  onMoveInbox: (inboxId: string, delta: -1 | 1) => void;
}

export const InfrastructureView: React.FC<InfrastructureViewProps> = ({
  pods,
  inboxes,
  threads,
  domains,
  lists,
  smartLabels,
  wsStatus,
  onCreateInbox,
  onDeleteInbox,
  onCreatePod,
  onCreateDomain,
  onVerifyDomain,
  onCreateListEntry,
  onDeleteListEntry,
  onUpsertSmartLabel,
  onDeleteSmartLabel,
  onMoveInbox,
}) => {
  const [listFilter, setListFilter] = useState<"allow" | "block">("allow");
  const [showNewInbox, setShowNewInbox] = useState(false);
  const [newUsername, setNewUsername] = useState("");
  const [newDomain, setNewDomain] = useState("");
  const [newDisplayName, setNewDisplayName] = useState("");
  const [newPodId, setNewPodId] = useState("");

  const [podNameInput, setPodNameInput] = useState("");
  const [domainInput, setDomainInput] = useState("");
  const [slLabel, setSlLabel] = useState("");
  const [slPrompt, setSlPrompt] = useState("");
  const [listEntryInput, setListEntryInput] = useState("");
  const [listDirection, setListDirection] = useState("receive");

  const threadCountFor = (inboxId: string) =>
    threads.filter((t) => t.inbox_id === inboxId).length;

  const filteredLists = lists.filter((l) => {
    const kind = (l.type || l.list_type || "allow").toLowerCase();
    return kind === listFilter;
  });

  const handleProvision = async (e: React.FormEvent) => {
    e.preventDefault();
    await onCreateInbox({
      username: newUsername,
      domain: newDomain,
      displayName: newDisplayName,
      podId: newPodId,
    });
    setNewUsername("");
    setNewDomain("");
    setNewDisplayName("");
    setShowNewInbox(false);
  };

  return (
    <div className="infra-page">
      {/* Top 4-Cell Metrics Strip */}
      <div className="metrics-strip">
        <div className="metric-cell">
          <div className="metric-label accent-blue">ACTIVE INBOXES</div>
          <div className="metric-value">{String(inboxes.length).padStart(2, "0")}</div>
        </div>
        <div className="metric-cell">
          <div className="metric-label accent-brown">CUSTOM DOMAINS</div>
          <div className="metric-value">
            {String(domains.length).padStart(2, "0")} VERIFIED
          </div>
        </div>
        <div className="metric-cell">
          <div className="metric-label accent-violet">CACHED THREADS / PODS</div>
          <div className="metric-value">
            {threads.length} THR / {pods.length} PODS
          </div>
        </div>
        <div className="metric-cell">
          <div className="metric-label accent-green">WEBSOCKET STREAM</div>
          <div className="metric-value">{wsStatus.status.toUpperCase()}</div>
        </div>
      </div>

      {/* Inline Provision Bar */}
      <div className="infra-toolbar" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!podNameInput.trim()) return;
            await onCreatePod(podNameInput.trim());
            setPodNameInput("");
          }}
          style={{ display: "flex", gap: 6, alignItems: "center" }}
        >
          <input
            value={podNameInput}
            onChange={(e) => setPodNameInput(e.target.value)}
            placeholder="NEW POD NAME..."
            style={{ height: 26, padding: "0 8px", fontSize: 11, width: 190 }}
          />
          <button className="btn btn-sm" type="submit">
            + CREATE POD
          </button>
        </form>

        <button className="btn btn-solid" onClick={() => setShowNewInbox((v) => !v)}>
          {showNewInbox ? "CLOSE PROVISIONER" : "+ PROVISION INBOX"}
        </button>
      </div>

      {showNewInbox && (
        <form
          onSubmit={handleProvision}
          className="corner-box infra-provision-grid"
          style={{ padding: 14, display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr auto", gap: 8 }}
        >
          <div className="corner-b" />
          <input
            value={newUsername}
            onChange={(e) => setNewUsername(e.target.value)}
            placeholder="username (optional)"
            style={{ padding: "5px 8px" }}
          />
          <input
            value={newDomain}
            onChange={(e) => setNewDomain(e.target.value)}
            placeholder="domain (default agentmail.to)"
            style={{ padding: "5px 8px" }}
          />
          <input
            value={newDisplayName}
            onChange={(e) => setNewDisplayName(e.target.value)}
            placeholder="display name"
            style={{ padding: "5px 8px" }}
          />
          <select
            value={newPodId}
            onChange={(e) => setNewPodId(e.target.value)}
            style={{ padding: "5px 8px" }}
          >
            <option value="">NO POD</option>
            {pods.map((p) => (
              <option key={p.pod_id} value={p.pod_id}>
                {p.name || p.pod_id}
              </option>
            ))}
          </select>
          <button type="submit" className="btn btn-solid">
            CREATE
          </button>
        </form>
      )}

      {/* 2x2 Architectural Bento Grid */}
      <div className="bento-grid">
        {/* 01 // INBOXES */}
        <section className="corner-box corner-blue bento-card">
          <div className="corner-b" />
          <div className="bento-head">
            <span className="bento-title accent-blue">INBOXES</span>
            <span className="bento-index">01 // INBOXES</span>
          </div>
          <table className="mono-table">
            <thead>
              <tr>
                <th>ADDRESS</th>
                <th>POD</th>
                <th>THREADS</th>
                <th>STATE</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {inboxes.map((ibx, idx) => {
                const color = rainbowAccent(idx);
                return (
                  <tr key={ibx.inbox_id}>
                    <td className={`accent-${color}`} style={{ fontWeight: 600 }}>
                      ■ {ibx.inbox_id}
                    </td>
                    <td>{ibx.pod_id || "DEFAULT"}</td>
                    <td>{String(threadCountFor(ibx.inbox_id)).padStart(2, "0")}</td>
                    <td>
                      <span className="tag tag-upper tag-green">[ACTIVE]</span>
                    </td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      <button
                        className="btn btn-ghost btn-sm"
                        disabled={idx === 0}
                        onClick={() => onMoveInbox(ibx.inbox_id, -1)}
                        title="Move up"
                      >
                        ↑
                      </button>
                      <button
                        className="btn btn-ghost btn-sm"
                        disabled={idx === inboxes.length - 1}
                        onClick={() => onMoveInbox(ibx.inbox_id, 1)}
                        title="Move down"
                      >
                        ↓
                      </button>
                      <button
                        className="btn btn-ghost btn-sm btn-danger"
                        onClick={() => void onDeleteInbox(ibx.inbox_id)}
                        title="Delete inbox"
                      >
                        DEL
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        {/* 02 // CUSTOM DOMAINS & DNS */}
        <section className="corner-box corner-green bento-card">
          <div className="corner-b" />
          <div className="bento-head">
            <span className="bento-title accent-green">CUSTOM DOMAINS & DNS</span>
            <span className="bento-index">02 // DOMAINS</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {domains.map((d) => {
              const name = d.domain || d.domain_id || "unknown";
              const verified =
                (d.status || "").toUpperCase() === "VERIFIED" || d.mx_verified;
              return (
                <div
                  key={d.domain_id || name}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "6px 0",
                    borderBottom: "1px solid var(--border)",
                    gap: 8,
                  }}
                >
                  <span style={{ fontWeight: 600 }}>{name}</span>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 11 }}>
                    <span>
                      MX [<span className={d.mx_verified ?? verified ? "accent-green" : ""}>{d.mx_verified ?? verified ? "✓" : "·"}</span>]
                    </span>
                    <span>
                      SPF [<span className={d.spf_verified ?? verified ? "accent-green" : ""}>{d.spf_verified ?? verified ? "✓" : "·"}</span>]
                    </span>
                    <span>
                      DKIM [<span className={d.dkim_verified ?? verified ? "accent-green" : ""}>{d.dkim_verified ?? verified ? "✓" : "·"}</span>]
                    </span>
                    <span>
                      DMARC [<span className={d.dmarc_verified ?? verified ? "accent-green" : ""}>{d.dmarc_verified ?? verified ? "✓" : "·"}</span>]
                    </span>
                    {d.domain_id && (
                      <button
                        className="btn btn-sm"
                        onClick={() => void onVerifyDomain(d.domain_id!)}
                      >
                        VERIFY
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!domainInput.trim()) return;
                await onCreateDomain(domainInput.trim());
                setDomainInput("");
              }}
              style={{ display: "flex", gap: 6, marginTop: 4 }}
            >
              <input
                value={domainInput}
                onChange={(e) => setDomainInput(e.target.value)}
                placeholder="add custom domain (e.g. mail.mydomain.com)"
                style={{ flex: 1, padding: "4px 8px", fontSize: 12 }}
              />
              <button className="btn btn-sm" type="submit">
                + ADD
              </button>
            </form>
          </div>
        </section>

        {/* 03 // SMART LABELS // AI RULES */}
        <section className="corner-box corner-violet bento-card">
          <div className="corner-b" />
          <div className="bento-head">
            <span className="bento-title accent-violet">SMART LABELS // AI RULES</span>
            <span className="bento-index">03 // RULES</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {smartLabels.map((r) => (
              <div
                key={r.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  padding: "6px 0",
                  borderBottom: "1px solid var(--border)",
                }}
              >
                <div style={{ display: "flex", gap: 10, alignItems: "baseline", minWidth: 0 }}>
                  <span className={`tag ${tagColorClass(r.label)}`}>[{r.label}]</span>
                  <span style={{ color: "var(--fg-muted)" }}>→</span>
                  <span style={{ color: "var(--fg-soft)" }}>{r.prompt}</span>
                </div>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => void onDeleteSmartLabel(r.id)}
                >
                  ×
                </button>
              </div>
            ))}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!slLabel.trim() || !slPrompt.trim()) return;
                await onUpsertSmartLabel({
                  id: `sl_${Date.now()}`,
                  label: slLabel.trim().toLowerCase(),
                  prompt: slPrompt.trim(),
                  enabled: true,
                  created_at: new Date().toISOString(),
                });
                setSlLabel("");
                setSlPrompt("");
              }}
              style={{ display: "grid", gridTemplateColumns: "130px 1fr auto", gap: 6, marginTop: 4 }}
            >
              <input
                value={slLabel}
                onChange={(e) => setSlLabel(e.target.value)}
                placeholder="label-name"
                style={{ padding: "4px 8px", fontSize: 12 }}
              />
              <input
                value={slPrompt}
                onChange={(e) => setSlPrompt(e.target.value)}
                placeholder="Yes/No AI classification question..."
                style={{ padding: "4px 8px", fontSize: 12 }}
              />
              <button className="btn btn-sm" type="submit">
                + RULE
              </button>
            </form>
          </div>
        </section>

        {/* 04 // ALLOW / BLOCK LISTS */}
        <section className="corner-box corner-red bento-card">
          <div className="corner-b" />
          <div className="bento-head">
            <span className="bento-title accent-red">ALLOW / BLOCK LISTS</span>
            <span className="bento-index">04 // FILTERS</span>
          </div>

          <div style={{ display: "flex", gap: 12, borderBottom: "1px solid var(--border)", paddingBottom: 6 }}>
            <button
              className={`queue-tab ${listFilter === "allow" ? "active" : ""}`}
              onClick={() => setListFilter("allow")}
            >
              ALLOWLIST ({lists.filter((l) => (l.type || l.list_type) === "allow").length})
            </button>
            <button
              className={`queue-tab ${listFilter === "block" ? "active" : ""}`}
              onClick={() => setListFilter("block")}
            >
              BLOCKLIST ({lists.filter((l) => (l.type || l.list_type) === "block").length})
            </button>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {filteredLists.map((item, idx) => (
              <div
                key={`${item.entry || idx}`}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "6px 0",
                  borderBottom: "1px solid var(--border)",
                }}
              >
                <span>{item.entry}</span>
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <span className="tag tag-upper tag-blue">[{(item.direction || "receive").toUpperCase()}]</span>
                  <span className={`tag tag-upper ${listFilter === "allow" ? "tag-green" : "tag-red"}`}>
                    [{listFilter.toUpperCase()}]
                  </span>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => void onDeleteListEntry(item)}
                  >
                    ×
                  </button>
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!listEntryInput.trim()) return;
              await onCreateListEntry({
                direction: listDirection,
                listType: listFilter,
                entry: listEntryInput.trim(),
                reason: "Added from AGENTMAIL // LOCAL",
              });
              setListEntryInput("");
            }}
            style={{ display: "grid", gridTemplateColumns: "1fr 110px auto", gap: 6, marginTop: 4 }}
          >
            <input
              value={listEntryInput}
              onChange={(e) => setListEntryInput(e.target.value)}
              placeholder="domain.com or user@domain.com"
              style={{ padding: "4px 8px", fontSize: 12 }}
            />
            <select
              value={listDirection}
              onChange={(e) => setListDirection(e.target.value)}
              style={{ padding: "4px 6px", fontSize: 11 }}
            >
              <option value="receive">RECEIVE</option>
              <option value="send">SEND</option>
              <option value="reply">REPLY</option>
            </select>
            <button className="btn btn-sm" type="submit">
              + ADD
            </button>
          </form>
        </section>
      </div>
    </div>
  );
};
