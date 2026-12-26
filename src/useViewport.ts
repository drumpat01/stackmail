import { useEffect, useState } from "react";
import { isIosRuntime } from "./platform";

export type ViewportKind = "phone" | "tablet" | "desktop";

export interface ViewportState {
  kind: ViewportKind;
  isPhone: boolean;
  isTablet: boolean;
  isDesktop: boolean;
}

const PHONE_MAX = 820;
const TABLET_MAX = 1100;

function viewportFromKind(kind: ViewportKind): ViewportState {
  switch (kind) {
    case "phone":
      return { kind, isPhone: true, isTablet: false, isDesktop: false };
    case "tablet":
      return { kind, isPhone: false, isTablet: true, isDesktop: false };
    case "desktop":
      return { kind, isPhone: false, isTablet: false, isDesktop: true };
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}

function applyViewportAttribute(kind: ViewportKind): void {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-viewport", kind);
}

export function readViewport(): ViewportState {
  if (typeof window === "undefined") {
    return viewportFromKind("desktop");
  }
  const width = window.innerWidth;
  const isPhone = width <= PHONE_MAX;
  // iPad landscape is wider than the desktop breakpoint, but it is still a tablet.
  const isTablet = !isPhone && (isIosRuntime() || width <= TABLET_MAX);
  const kind: ViewportKind = isPhone ? "phone" : isTablet ? "tablet" : "desktop";
  const viewport = viewportFromKind(kind);
  applyViewportAttribute(kind);
  return viewport;
}

if (typeof window !== "undefined") {
  readViewport();
}

export function useViewport(): ViewportState {
  const [viewport, setViewport] = useState<ViewportState>(readViewport);

  useEffect(() => {
    const update = () => setViewport(readViewport());
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    update();
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);

  return viewport;
}
