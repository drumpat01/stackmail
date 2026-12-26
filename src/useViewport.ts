import { useEffect, useState } from "react";

export type ViewportKind = "phone" | "tablet" | "desktop";

export interface ViewportState {
  kind: ViewportKind;
  isPhone: boolean;
  isTablet: boolean;
  isDesktop: boolean;
}

const PHONE_QUERY = "(max-width: 820px)";
const TABLET_QUERY = "(min-width: 821px) and (max-width: 1100px)";

function readViewport(): ViewportState {
  if (typeof window === "undefined") {
    return { kind: "desktop", isPhone: false, isTablet: false, isDesktop: true };
  }
  const isPhone = window.matchMedia(PHONE_QUERY).matches;
  const isTablet = window.matchMedia(TABLET_QUERY).matches;
  const kind: ViewportKind = isPhone ? "phone" : isTablet ? "tablet" : "desktop";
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

export function useViewport(): ViewportState {
  const [viewport, setViewport] = useState<ViewportState>(readViewport);

  useEffect(() => {
    const phoneMq = window.matchMedia(PHONE_QUERY);
    const tabletMq = window.matchMedia(TABLET_QUERY);
    const update = () => setViewport(readViewport());
    phoneMq.addEventListener("change", update);
    tabletMq.addEventListener("change", update);
    update();
    return () => {
      phoneMq.removeEventListener("change", update);
      tabletMq.removeEventListener("change", update);
    };
  }, []);

  return viewport;
}
