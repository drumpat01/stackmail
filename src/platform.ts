export function isIosRuntime(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  // iPadOS can present a desktop Safari UA while still running as a touch tablet.
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}
