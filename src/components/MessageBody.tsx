import React, { useEffect, useRef, useState } from "react";
import { openExternalUrl } from "../bridge";

interface MessageBodyProps {
  text?: string;
  html?: string | null;
  theme: "dark" | "light";
}

const URL_REGEX = /(https?:\/\/[^\s<>"'`]+|mailto:[^\s<>"'`]+|www\.[^\s<>"'`]+)/gi;

function splitTrailingPunctuation(raw: string): [string, string] {
  let url = raw;
  let trail = "";
  while (url.length > 0 && /[.,;:!?)]$/.test(url)) {
    const last = url[url.length - 1];
    if (last === ")") {
      const opens = (url.match(/\(/g) || []).length;
      const closes = (url.match(/\)/g) || []).length;
      if (closes <= opens) break;
    }
    trail = last + trail;
    url = url.slice(0, -1);
  }
  return [url, trail];
}

function renderLinkifiedText(content: string): React.ReactNode {
  const parts: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  const regex = new RegExp(URL_REGEX.source, "gi");

  while ((match = regex.exec(content)) !== null) {
    const start = match.index;
    if (start > lastIdx) {
      parts.push(content.slice(lastIdx, start));
    }
    const [cleanUrl, trailing] = splitTrailingPunctuation(match[0]);
    const href = cleanUrl.toLowerCase().startsWith("www.") ? `https://${cleanUrl}` : cleanUrl;

    parts.push(
      <a
        key={`${start}-${cleanUrl}`}
        href={href}
        className="msg-link"
        onClick={(e) => {
          e.preventDefault();
          void openExternalUrl(href);
        }}
        title={`Open ${href}`}
      >
        {cleanUrl}
      </a>
    );
    if (trailing) {
      parts.push(trailing);
    }
    lastIdx = start + match[0].length;
  }

  if (lastIdx < content.length) {
    parts.push(content.slice(lastIdx));
  }
  return parts;
}

function sanitizeAndWrapHtml(rawHtml: string, surface: "dark" | "paper"): string {
  const stripped = rawHtml.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "");

  const baseCss =
    surface === "dark"
      ? `
    <style>
      :root { color-scheme: dark; }
      html, body {
        margin: 0;
        padding: 14px 16px;
        background: #141414 !important;
        color: #eaeae6 !important;
        font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 14px;
        line-height: 1.65;
        max-width: 78ch;
        word-wrap: break-word;
        overflow-wrap: anywhere;
      }
      body * {
        color: #eaeae6 !important;
        border-color: #2f2f2f !important;
      }
      body table, body td, body th, body div, body section, body article, body main {
        background-color: transparent !important;
      }
      h1, h2, h3, h4, strong, b { color: #ffffff !important; }
      img { max-width: 100% !important; height: auto !important; border-radius: 2px; }
      table { max-width: 100% !important; }
      a, a * { color: #5c9bff !important; text-decoration: underline; cursor: pointer; }
      pre, code {
        font-family: ui-monospace, Menlo, monospace;
        background: #1e1e1e !important;
        padding: 1px 4px;
        white-space: pre-wrap;
      }
    </style>
  `
      : `
    <style>
      :root { color-scheme: light; }
      html, body {
        margin: 0;
        padding: 14px 16px;
        background: #ecece7;
        color: #111111;
        font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 14px;
        line-height: 1.65;
        word-wrap: break-word;
        overflow-wrap: anywhere;
      }
      img { max-width: 100% !important; height: auto !important; }
      table { max-width: 100% !important; }
      a { color: #1f75fe !important; text-decoration: underline; cursor: pointer; }
      pre, code { font-family: ui-monospace, Menlo, monospace; white-space: pre-wrap; }
    </style>
  `;

  if (/<head[\s>]/i.test(stripped)) {
    return stripped.replace(/<head[^>]*>/i, (m) => `${m}<base target="_blank">${baseCss}`);
  }
  return `<!doctype html><html><head><meta charset="utf-8"><base target="_blank">${baseCss}</head><body>${stripped}</body></html>`;
}

export const MessageBody: React.FC<MessageBodyProps> = ({ text, html, theme }) => {
  const hasHtml = Boolean(html && html.trim().length > 0);
  const [viewMode, setViewMode] = useState<"html" | "plain">(hasHtml ? "html" : "plain");
  const [htmlSurface, setHtmlSurface] = useState<"dark" | "paper">(
    theme === "dark" ? "dark" : "paper"
  );
  const [frameHeight, setFrameHeight] = useState(220);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    setViewMode(hasHtml ? "html" : "plain");
  }, [hasHtml, html]);

  useEffect(() => {
    setHtmlSurface(theme === "dark" ? "dark" : "paper");
  }, [theme]);

  const wireIframe = () => {
    const frame = iframeRef.current;
    if (!frame) return;
    try {
      const doc = frame.contentDocument;
      if (!doc) return;

      const resize = () => {
        const h = Math.max(
          80,
          Math.min(2400, (doc.documentElement?.scrollHeight || doc.body?.scrollHeight || 200) + 14)
        );
        setFrameHeight(h);
      };
      resize();
      setTimeout(resize, 150);
      setTimeout(resize, 600);

      doc.addEventListener("click", (ev) => {
        const target = ev.target as HTMLElement | null;
        const anchor = target?.closest("a");
        if (anchor) {
          const href = anchor.getAttribute("href");
          if (href && /^(https?:|mailto:)/i.test(href.trim())) {
            ev.preventDefault();
            void openExternalUrl(href.trim());
          }
        }
      });
    } catch {
      // ignore cross-origin restrictions
    }
  };

  if (!hasHtml || viewMode === "plain") {
    return (
      <div className="message-body-wrap">
        {hasHtml && (
          <div className="msg-mode-bar">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setViewMode("html")}
            >
              VIEW HTML
            </button>
          </div>
        )}
        <div className="message-body">
          {renderLinkifiedText(text || "(empty message body)")}
        </div>
      </div>
    );
  }

  return (
    <div className="message-body-wrap">
      <div className="msg-mode-bar">
        <span style={{ fontSize: 10, color: "var(--fg-dim)", letterSpacing: "0.08em" }}>
          HTML ({htmlSurface === "dark" ? "DARK" : "PAPER"})
        </span>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setHtmlSurface((s) => (s === "dark" ? "paper" : "dark"))}
          title="Switch between Dark HTML and original Paper HTML"
        >
          {htmlSurface === "dark" ? "PAPER HTML" : "DARK HTML"}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setViewMode("plain")}
        >
          VIEW PLAIN
        </button>
      </div>
      <iframe
        ref={iframeRef}
        className="html-mail-frame"
        style={{
          height: frameHeight,
          background: htmlSurface === "dark" ? "#141414" : "#ecece7",
        }}
        sandbox="allow-same-origin"
        srcDoc={sanitizeAndWrapHtml(html!, htmlSurface)}
        onLoad={wireIframe}
        title="HTML Email Content"
      />
    </div>
  );
};
