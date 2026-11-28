// Applies the colour theme and text size to <html> (DESIGN §2.3, §2.4).
// Auto follows the system by day and switches to the evening theme
// (Sepia by default) from 19:00 to 06:00; the boot script in index.html
// applies the same rules before first paint.

import * as settings from "../store/settings.js";

const THEME_COLOR = { light: "#F8F4EC", sepia: "#F2E8D2", dark: "#1B1714" };
let timer = null;
let mq = null;

export function currentTheme(now = new Date()) {
  const prefersDark = Boolean(mq && mq.matches);
  return settings.resolveTheme(settings.all(), now, prefersDark);
}

export function applyTheme(now = new Date()) {
  const root = document.documentElement;
  const theme = currentTheme(now);
  root.dataset.theme = theme;
  root.dataset.textSize = String(settings.get("textSize"));
  const meta = document.querySelector('meta[name="theme-color"]:not([media])') || document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", THEME_COLOR[theme]);
  scheduleNext(now);
  return theme;
}

// Re-apply at the next evening boundary or override expiry.
function scheduleNext(now) {
  clearTimeout(timer);
  const ov = settings.get("themeOverride");
  let next = settings.nextBoundary(now).getTime();
  if (ov && ov.until > now.getTime()) next = Math.min(next, ov.until);
  else if (ov) settings.reset("themeOverride");
  timer = setTimeout(() => applyTheme(new Date()), Math.max(1000, next - now.getTime() + 500));
}

export function initTheme() {
  mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  if (mq && mq.addEventListener) mq.addEventListener("change", () => applyTheme());
  settings.onChange((name) => {
    if (["theme", "eveningTheme", "textSize", "themeOverride"].includes(name)) applyTheme();
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) applyTheme(); });
  return applyTheme();
}
