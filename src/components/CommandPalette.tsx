import React, { useEffect, useMemo, useRef, useState } from "react";

export interface PaletteCommand {
  id: string;
  label: string;
  shortcut: string;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  commands: PaletteCommand[];
  onClose: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ open, commands, onClose }) => {
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) => c.label.toLowerCase().includes(q) || c.shortcut.toLowerCase().includes(q)
    );
  }, [commands, query]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="corner-box corner-blue modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="corner-b" />
        <div className="palette-input-row">
          <span className="accent-blue" style={{ fontWeight: 700 }}>&gt; agentmail</span>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIdx((i) => Math.min(i + 1, Math.max(0, filtered.length - 1)));
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIdx((i) => Math.max(i - 1, 0));
              }
              if (e.key === "Enter" && filtered[activeIdx]) {
                e.preventDefault();
                filtered[activeIdx].run();
                onClose();
              }
            }}
            placeholder="type a command..."
          />
          <span className="kbd">ESC</span>
        </div>

        <div className="palette-list">
          {filtered.map((cmd, idx) => (
            <button
              key={cmd.id}
              className={`palette-item ${idx === activeIdx ? "active" : ""}`}
              onMouseEnter={() => setActiveIdx(idx)}
              onClick={() => {
                cmd.run();
                onClose();
              }}
            >
              <span>
                {idx === activeIdx ? "→  " : "   "}
                {cmd.label}
              </span>
              <span className="kbd">{cmd.shortcut}</span>
            </button>
          ))}
          {filtered.length === 0 && (
            <div style={{ padding: 16, color: "var(--fg-dim)", textAlign: "center" }}>
              NO MATCHING COMMAND
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
