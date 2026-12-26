import React, { useState } from "react";
import type { CliRunResult, WsEventEnvelope, WsStatusEvent } from "../types";

interface CliDrawerProps {
  cliDetected: string | null;
  wsStatus: WsStatusEvent;
  events: WsEventEnvelope[];
  onRunCli: (command: string) => Promise<CliRunResult>;
  onReconnectWs: () => void;
  onClose: () => void;
  height: number;
  onResizeHeight: (height: number, commit: boolean) => void;
  isPhone?: boolean;
}

interface HistoryEntry {
  id: number;
  command: string;
  stdout: string;
  stderr: string;
  exit_code: number;
  duration_ms: number;
}

export const CliDrawer: React.FC<CliDrawerProps> = ({
  cliDetected,
  wsStatus,
  events,
  onRunCli,
  onReconnectWs,
  onClose,
  height,
  onResizeHeight,
  isPhone = false,
}) => {
  const [input, setInput] = useState("inboxes list");
  const [running, setRunning] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [selectedEventIdx, setSelectedEventIdx] = useState(0);
  const [resizing, setResizing] = useState(false);

  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startY = e.clientY;
    const initial = height;
    let latest = initial;
    setResizing(true);

    const onMove = (ev: PointerEvent) => {
      latest = Math.min(560, Math.max(150, Math.round(initial - (ev.clientY - startY))));
      onResizeHeight(latest, false);
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setResizing(false);
      onResizeHeight(latest, true);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const runCommand = async (cmd: string) => {
    if (!cmd.trim() || running) return;
    setRunning(true);
    try {
      const res = await onRunCli(cmd.trim());
      setHistory((prev) => [
        ...prev,
        {
          id: Date.now(),
          command: res.command,
          stdout: res.stdout,
          stderr: res.stderr,
          exit_code: res.exit_code,
          duration_ms: res.duration_ms,
        },
      ]);
      setInput("");
    } catch (err) {
      setHistory((prev) => [
        ...prev,
        {
          id: Date.now(),
          command: cmd.trim(),
          stdout: "",
          stderr: String(err),
          exit_code: 1,
          duration_ms: 0,
        },
      ]);
    } finally {
      setRunning(false);
    }
  };

  const latestEvent = events[selectedEventIdx] ?? events[0] ?? null;

  return (
    <section className={`cli-drawer ${isPhone ? "cli-drawer-phone" : ""}`} style={isPhone ? undefined : { height }}>
      {!isPhone && (
      <div
        className={`row-resizer ${resizing ? "resizing" : ""}`}
        title="Drag to resize CLI drawer (double-click to reset)"
        onPointerDown={startResize}
        onDoubleClick={() => onResizeHeight(290, true)}
      />
      )}
      <div className="drawer-bar">
        <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
          <span className="accent-blue">[ CLI TERMINAL ]</span>
          <span>
            [ WEBSOCKET STREAM{" "}
            <span className={wsStatus.status === "live" ? "accent-green" : "accent-orange"}>
              ● {wsStatus.status.toUpperCase()}
            </span>{" "}
            ]
          </span>
          <span style={{ color: "var(--fg-dim)", fontSize: 10 }}>
            {cliDetected ? `BIN: ${cliDetected}` : "CLI NOT DETECTED — npm i -g agentmail-cli"}
          </span>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-sm" onClick={onReconnectWs}>
            RECONNECT WS
          </button>
          <button className="btn btn-sm" onClick={onClose}>
            CLOSE ×
          </button>
        </div>
      </div>

      <div className="drawer-split">
        {/* Left: agentmail-cli */}
        <div className="drawer-pane">
          <div className="drawer-pane-head">
            <span>AGENTMAIL-CLI</span>
            <div style={{ display: "flex", gap: 6 }}>
              <button className="btn btn-ghost btn-sm" onClick={() => void runCommand("inboxes list")}>
                inboxes list
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => void runCommand("domains list")}>
                domains list
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => setHistory([])}>
                clear
              </button>
            </div>
          </div>

          <div className="drawer-output">
            {history.length === 0 ? (
              <div style={{ color: "var(--fg-dim)" }}>
                Run any agentmail-cli command directly (your configured AGENTMAIL_API_KEY is injected
                into the subprocess environment).
                {"\n"}Examples:
                {"\n"}  $ agentmail inboxes list
                {"\n"}  $ agentmail inboxes:threads list --inbox-id ceo@agentmail.to
                {"\n"}  $ agentmail domains list
              </div>
            ) : (
              history.map((h) => (
                <div key={h.id} style={{ marginBottom: 12 }}>
                  <div style={{ fontWeight: 700 }}>$ {h.command}</div>
                  {h.stdout && <div style={{ color: "var(--fg-soft)", marginTop: 4 }}>{h.stdout}</div>}
                  {h.stderr && <div style={{ color: "var(--fg-muted)", marginTop: 4 }}>{h.stderr}</div>}
                  <div style={{ fontSize: 10, color: "var(--fg-dim)", marginTop: 3 }}>
                    EXIT {h.exit_code} · {h.duration_ms}ms
                  </div>
                </div>
              ))
            )}
          </div>

          <form
            className="cli-input-row"
            onSubmit={(e) => {
              e.preventDefault();
              void runCommand(input);
            }}
          >
            <span className="accent-blue" style={{ fontWeight: 700 }}>$ agentmail</span>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="inboxes list --help"
              disabled={running}
            />
            <button type="submit" className="btn btn-solid btn-sm" disabled={running}>
              {running ? "RUN..." : "RUN ↵"}
            </button>
          </form>
        </div>

        {/* Right: WebSocket Event Stream */}
        <div className="drawer-pane">
          <div className="drawer-pane-head">
            <span>LIVE WEBSOCKET STREAM · wss://ws.agentmail.to/v0</span>
            <span>{events.length} EVENTS</span>
          </div>

          <div className="drawer-output">
            {events.length === 0 ? (
              <div style={{ color: "var(--fg-dim)" }}>
                Waiting for live AgentMail events (message.received, draft.created, domain.verified)...
              </div>
            ) : (
              <>
                <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 10 }}>
                  {events.slice(0, 12).map((ev, idx) => (
                    <button
                      key={`${ev.received_at}-${idx}`}
                      onClick={() => setSelectedEventIdx(idx)}
                      style={{
                        textAlign: "left",
                        padding: "3px 6px",
                        background:
                          selectedEventIdx === idx ? "var(--inv-bg)" : "transparent",
                        color: selectedEventIdx === idx ? "var(--inv-fg)" : "var(--fg-soft)",
                        fontSize: 11,
                      }}
                    >
                      {ev.received_at.slice(11, 19)}  EVENT  {ev.event_type}
                      {ev.inbox_id ? `  inbox=${ev.inbox_id}` : ""}
                    </button>
                  ))}
                </div>

                {latestEvent && (
                  <pre
                    style={{
                      margin: 0,
                      padding: 10,
                      border: "1px solid var(--border)",
                      background: "var(--bg-elev)",
                      fontSize: 11,
                      overflowX: "auto",
                    }}
                  >
                    {JSON.stringify(latestEvent.payload, null, 2)}
                  </pre>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
