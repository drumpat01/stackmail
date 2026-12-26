import React, { useEffect, useRef, useState } from "react";
import { PenSquare, RefreshCw } from "lucide-react";
import type { MainTab, OpenMonoWidth, ThemeMode, WsStatusEvent } from "../types";

const FONT_OPTIONS: Array<{ value: OpenMonoWidth; short: string; label: string }> = [
  { value: "regular", short: "REGULAR", label: "OpenMono Regular" },
  { value: "semi-condensed", short: "SEMI-COND", label: "OpenMono SemiCondensed" },
  { value: "condensed", short: "CONDENSED", label: "OpenMono Condensed" },
  { value: "extra-condensed", short: "EXTRA-COND", label: "OpenMono ExtraCondensed" },
  { value: "ultra-condensed", short: "ULTRA-COND", label: "OpenMono UltraCondensed" },
];

interface TopBarProps {
  activeTab: MainTab;
  onSelectTab: (tab: MainTab) => void;
  draftCount: number;
  wsStatus: WsStatusEvent;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  theme: ThemeMode;
  onToggleTheme: () => void;
  fontWidth: OpenMonoWidth;
  onChangeFontWidth: (w: OpenMonoWidth) => void;
  cliOpen: boolean;
  onToggleCli: () => void;
  onOpenPalette: () => void;
  onOpenCompose: () => void;
  onOpenSettings: () => void;
  onSync: () => void;
  syncing: boolean;
  demoMode: boolean;
  isPhone?: boolean;
  showCli?: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  draftCount,
  wsStatus,
  searchQuery,
  onSearchChange,
  searchInputRef,
  theme,
  onToggleTheme,
  fontWidth,
  onChangeFontWidth,
  cliOpen,
  onToggleCli,
  onOpenPalette,
  onOpenCompose,
  onOpenSettings,
  onSync,
  syncing,
  demoMode,
  isPhone = false,
  showCli = true,
}) => {
  const [fontMenuOpen, setFontMenuOpen] = useState(false);
  const fontMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!fontMenuOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (fontMenuRef.current && !fontMenuRef.current.contains(e.target as Node)) {
        setFontMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onClickOutside);
    return () => window.removeEventListener("mousedown", onClickOutside);
  }, [fontMenuOpen]);

  const currentFontShort =
    FONT_OPTIONS.find((o) => o.value === fontWidth)?.short ?? "SEMI-COND";

  const isLive = wsStatus.status === "live";
  const isWarn = demoMode || wsStatus.status === "connecting" || wsStatus.status === "reconnecting";
  const isErr = wsStatus.status === "error" || wsStatus.status === "offline";
  const dotClass = isLive ? "live" : isErr ? "err" : isWarn ? "warn" : "";

  if (isPhone) {
    return (
      <header className="topbar topbar-phone">
        <div className="topbar-phone-row">
          <span className="brand-mark">StackMail</span>
          <span className="status-pill" title={wsStatus.detail}>
            <span className={`status-dot ${dotClass}`} />
            <span className={isLive ? "accent-green" : isErr ? "accent-red" : isWarn ? "accent-orange" : ""}>
              {demoMode ? "DEMO" : wsStatus.status.toUpperCase()}
            </span>
          </span>
          <div className="topbar-phone-actions">
            <button
              className="btn btn-icon btn-c-blue"
              onClick={onSync}
              disabled={syncing}
              title="Sync"
              aria-label="Sync"
            >
              <RefreshCw size={18} strokeWidth={1.75} className={syncing ? "spin" : ""} />
            </button>
            <button
              className="btn btn-icon btn-green"
              onClick={onOpenCompose}
              title="Compose"
              aria-label="Compose"
            >
              <PenSquare size={18} strokeWidth={1.75} />
            </button>
          </div>
        </div>
        <div className="search-box search-box-phone">
          <input
            ref={searchInputRef}
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="SEARCH THREADS, LABELS, INBOXES..."
          />
          {searchQuery && (
            <button className="search-key" onClick={() => onSearchChange("")} title="Clear search">
              ×
            </button>
          )}
        </div>
      </header>
    );
  }

  return (
    <header className="topbar">
      <div className="topbar-left">
        <span className="brand-mark">StackMail</span>
        <span className="status-pill" title={wsStatus.detail}>
          <span className={`status-dot ${dotClass}`} />
          <span className={isLive ? "accent-green" : isErr ? "accent-red" : isWarn ? "accent-orange" : ""}>
            {demoMode ? "DEMO" : `WS: ${wsStatus.status.toUpperCase()}`}
          </span>
        </span>
        <nav className="nav-tabs">
          <button
            className={`nav-tab ${activeTab === "inbox" ? "active" : ""}`}
            onClick={() => onSelectTab("inbox")}
          >
            INBOX
          </button>
          <button
            className={`nav-tab tab-orange ${activeTab === "drafts" ? "active" : ""}`}
            onClick={() => onSelectTab("drafts")}
          >
            DRAFTS <span className={draftCount > 0 ? "accent-orange" : ""}>({draftCount})</span>
          </button>
          <button
            className={`nav-tab tab-violet ${activeTab === "infrastructure" ? "active" : ""}`}
            onClick={() => onSelectTab("infrastructure")}
          >
            INFRASTRUCTURE
          </button>
        </nav>
      </div>

      <div className="topbar-center">
        <div className="search-box">
          <span className="search-key">[ / ]</span>
          <input
            ref={searchInputRef}
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="SEARCH THREADS, LABELS, INBOXES..."
          />
          {searchQuery && (
            <button
              className="search-key"
              onClick={() => onSearchChange("")}
              title="Clear search"
            >
              ×
            </button>
          )}
        </div>
      </div>

      <div className="topbar-right">
        <button className="btn btn-sm btn-c-blue" onClick={onSync} disabled={syncing} title="Sync with AgentMail API">
          {syncing ? "SYNCING..." : "SYNC"}
        </button>
        {showCli && (
        <button
          className={`btn btn-sm ${cliOpen ? "btn-solid" : "btn-c-violet"}`}
          onClick={onToggleCli}
          title="Toggle CLI & WebSocket drawer (Ctrl+`)"
        >
          CLI
        </button>
        )}
        <div className="font-menu-wrap" ref={fontMenuRef}>
          <button
            type="button"
            className="btn btn-sm btn-c-yellow"
            onClick={() => setFontMenuOpen((v) => !v)}
            title="OpenMono width style (more options in CFG)"
          >
            OM: {currentFontShort} ▾
          </button>
          {fontMenuOpen && (
            <div className="font-menu-popover">
              {FONT_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`font-menu-item ${opt.value === fontWidth ? "active" : ""}`}
                  onClick={() => {
                    onChangeFontWidth(opt.value);
                    setFontMenuOpen(false);
                  }}
                >
                  <span>{opt.short}</span>
                  {opt.value === fontWidth && <span>●</span>}
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          className="btn btn-sm btn-c-orange"
          onClick={onToggleTheme}
          title="Toggle Dark / Light monochrome theme"
        >
          {theme === "dark" ? "DARK ● / LIGHT" : "LIGHT ● / DARK"}
        </button>
        <button className="btn btn-sm btn-c-brown" onClick={onOpenSettings} title="API Key & Local Settings">
          CFG
        </button>
        <button className="btn btn-sm btn-c-red" onClick={onOpenPalette} title="Command Palette (Ctrl+K)">
          ⌘K
        </button>
        <button className="btn btn-green" onClick={onOpenCompose}>
          + COMPOSE
        </button>
      </div>
    </header>
  );
};
