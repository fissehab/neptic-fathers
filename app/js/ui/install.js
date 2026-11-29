// Install help (ux M1, M9): keeps the browser's deferred install prompt
// (Chrome, Edge, Android) and says how to install elsewhere (iOS Safari).

let deferred = null;
const listeners = new Set();

export function initInstall() {
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e;
    for (const fn of listeners) fn();
  });
  addEventListener("appinstalled", () => { deferred = null; for (const fn of listeners) fn(); });
}

export function isStandalone() {
  try {
    return (matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  } catch { return false; }
}

export function isIos() {
  const ua = navigator.userAgent || "";
  return /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function canPrompt() { return Boolean(deferred); }

export function onInstallChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

/** Shows the browser's install dialog; resolves true when accepted. */
export async function promptInstall() {
  if (!deferred) return false;
  const e = deferred;
  deferred = null;
  try {
    await e.prompt();
    const choice = await e.userChoice;
    return choice && choice.outcome === "accepted";
  } catch { return false; } finally { for (const fn of listeners) fn(); }
}

/** One plain sentence on how to install here, or null when installed. */
export function installHint() {
  if (isStandalone()) return null;
  if (isIos()) return "To keep it on your Home Screen, tap Share, then Add to Home Screen.";
  return "To keep it like an app, choose Install from your browser’s menu.";
}
