import React from "react";
import { FileText, Inbox, MoreHorizontal, Server } from "lucide-react";
import type { MainTab } from "../types";

export type PhoneTab = MainTab | "more";

interface BottomTabBarProps {
  activeTab: MainTab;
  moreOpen: boolean;
  draftCount: number;
  onSelectTab: (tab: MainTab) => void;
  onOpenMore: () => void;
}

export const BottomTabBar: React.FC<BottomTabBarProps> = ({
  activeTab,
  moreOpen,
  draftCount,
  onSelectTab,
  onOpenMore,
}) => {
  const items: Array<{
    id: PhoneTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    { id: "inbox", label: "INBOX", icon: <Inbox size={20} strokeWidth={1.75} /> },
    {
      id: "drafts",
      label: "DRAFTS",
      icon: <FileText size={20} strokeWidth={1.75} />,
      badge: draftCount,
    },
    { id: "infrastructure", label: "INFRA", icon: <Server size={20} strokeWidth={1.75} /> },
    { id: "more", label: "MORE", icon: <MoreHorizontal size={20} strokeWidth={1.75} /> },
  ];

  return (
    <nav className="bottom-tabbar" aria-label="Primary">
      {items.map((item) => {
        const active = item.id === "more" ? moreOpen : !moreOpen && activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            className={`bottom-tab ${active ? "active" : ""} ${
              item.id === "drafts" ? "tab-orange" : item.id === "infrastructure" ? "tab-violet" : ""
            }`}
            onClick={() => {
              if (item.id === "more") {
                onOpenMore();
                return;
              }
              onSelectTab(item.id);
            }}
          >
            <span className="bottom-tab-icon" aria-hidden="true">
              {item.icon}
              {item.badge && item.badge > 0 ? (
                <span className="bottom-tab-badge">{item.badge > 99 ? "99+" : item.badge}</span>
              ) : null}
            </span>
            <span className="bottom-tab-label">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
