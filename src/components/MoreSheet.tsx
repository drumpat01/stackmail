import React from "react";
import type { OpenMonoWidth, ThemeMode } from "../types";

const FONT_OPTIONS: Array<{ value: OpenMonoWidth; short: string }> = [
  { value: "regular", short: "REGULAR" },
  { value: "semi-condensed", short: "SEMI-COND" },
  { value: "condensed", short: "CONDENSED" },
  { value: "extra-condensed", short: "EXTRA-COND" },
  { value: "ultra-condensed", short: "ULTRA-COND" },
];

interface MoreSheetProps {
  open: boolean;
  theme: ThemeMode;
  fontWidth: OpenMonoWidth;
  cliOpen: boolean;
  onClose: () => void;
  onToggleTheme: () => void;
  onChangeFontWidth: (w: OpenMonoWidth) => void;
  onOpenSettings: () => void;
  onOpenWalkthrough: () => void;
  onToggleCli: () => void;
  onOpenPalette: () => void;
  showCli?: boolean;
}

export const MoreSheet: React.FC<MoreSheetProps> = ({
  open,
  theme,
  fontWidth,
  cliOpen,
  onClose,
  onToggleTheme,
  onChangeFontWidth,
  onOpenSettings,
  onOpenWalkthrough,
  onToggleCli,
  onOpenPalette,
  showCli = true,
}) => {
  if (!open) return null;

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="more-sheet"
        role="dialog"
        aria-label="More"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-handle" aria-hidden="true" />
        <div className="sheet-head">
          <span className="accent-blue">■ MORE</span>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            CLOSE
          </button>
        </div>
        <div className="more-sheet-body">
          <button
            type="button"
            className="more-row"
            onClick={() => {
              onToggleTheme();
            }}
          >
            <span>THEME</span>
            <span className="accent-orange">
              {theme === "dark" ? "DARK ● / LIGHT" : "LIGHT ● / DARK"}
            </span>
          </button>
          <div className="more-font-block">
            <div className="more-row-label">OPENMONO WIDTH</div>
            <div className="more-font-grid">
              {FONT_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`btn btn-sm ${opt.value === fontWidth ? "btn-solid" : "btn-c-yellow"}`}
                  onClick={() => onChangeFontWidth(opt.value)}
                >
                  {opt.short}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            className="more-row"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
          >
            <span>SETTINGS / CFG</span>
            <span className="accent-brown">API KEY · LAYOUT</span>
          </button>
          <button
            type="button"
            className="more-row"
            onClick={() => {
              onClose();
              onOpenWalkthrough();
            }}
          >
            <span>ADD MAILBOX</span>
            <span className="accent-blue">WALKTHROUGH</span>
          </button>
          {showCli && (
          <button
            type="button"
            className="more-row"
            onClick={() => {
              onClose();
              onToggleCli();
            }}
          >
            <span>CLI & EVENTS</span>
            <span className="accent-violet">{cliOpen ? "OPEN" : "DRAWER"}</span>
          </button>
          )}
          <button
            type="button"
            className="more-row"
            onClick={() => {
              onClose();
              onOpenPalette();
            }}
          >
            <span>COMMAND PALETTE</span>
            <span className="accent-red">COMMANDS</span>
          </button>
        </div>
      </div>
    </div>
  );
};
