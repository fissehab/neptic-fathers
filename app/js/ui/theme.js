// Applies the colour theme and text size to <html> (DESIGN §2.3, §2.4,
// Addendum F). Auto follows the system; when the system is light, it switches
// to the evening theme (off by default; Sepia or Dark if chosen) from approximate local sunset to
// sunrise, computed from the date and the device's time zone (core/sun.js).
// The window is cached under "neptic-fathers:sun" so the boot script in
// index.html applies the same rule before first paint.

import * as settings from "../store/settings.js";
import { eveningWindow, deviceZone } from "../core/sun.js";

const THEME_COLOR = { light: "#F8F4EC", sepia: "#F2E8D2", dark: "#1B1714" };
const SUN_KEY = "sun";
let timer = null;
let mq = null;

const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Today's evening window {set, rise}, computed once a day and cached for the boot script. */
export function windowFor(now = new Date()) {
  const day = isoDay(now);
  const cached = settings.readRaw(SUN_KEY);
  if (cached && cached.d === day && Number.isFinite(cached.set) && Number.isFinite(cached.rise)) return cached;
  const { zone, offset } = deviceZone(now);
  const w = eveningWindow(now.getFullYear(), now.getMonth(), now.getDate(), zone, offset);
  const out = { d: day, set: w.set, rise: w.rise };
  settings.writeRaw(SUN_KEY, out);
  return out;
}

export function currentTheme(now = new Date()) {
  const prefersDark = Boolean(mq && mq.matches);
  return settings.resolveTheme(settings.all(), now, prefersDark, windowFor(now));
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

// Re-apply at the next sunrise or sunset.
function scheduleNext(now) {
  clearTimeout(timer);
  const next = settings.nextBoundary(now, windowFor(now)).getTime();
  timer = setTimeout(() => applyTheme(new Date()), Math.min(2 ** 31 - 1, Math.max(1000, next - now.getTime() + 500)));
}

// ---- the device's text size (first run only, Addendum F)

/** 125 for a default of 20 px or more, 112.5 for 18 px or more, else null. */
export function osTextSize(px) {
  if (!(px > 0)) return null;
  if (px >= 20) return 125;
  if (px >= 18) return 112.5;
  return null;
}

/**
 * On the first run only, and never over an explicit choice: if the device's
 * default text is larger than 16 px, start at 112.5 % or 125 %.
 * measure() returns {rem, body}: the browser's default rem in px, and Apple's
 * Dynamic Type body size (17 px at the default setting) where it exists.
 * When the browser's own default is large, "osText" makes the sizes absolute
 * (logic.css), so the text is not scaled twice.
 */
export function checkOsTextSize(measure = measureText) {
  if (settings.readRaw("osTextChecked") || settings.readRaw("textSize") != null) {
    settings.writeRaw("osTextChecked", true);
    return null;
  }
  settings.writeRaw("osTextChecked", true);
  let m;
  try { m = measure(); } catch { return null; }
  if (!m) return null;
  const fromRem = m.rem > 16 ? m.rem : 0;
  const fromBody = m.body && Math.abs(m.body - m.rem) > 0.5 ? (m.body * 16) / 17 : 0;
  const size = osTextSize(Math.max(fromRem, fromBody));
  if (!size) return null;
  if (fromRem >= fromBody) settings.writeRaw("osText", true);
  settings.set("textSize", size);
  return size;
}

function measureText() {
  const root = document.documentElement;
  const rem = parseFloat(getComputedStyle(root).fontSize) || 16;
  const probe = document.createElement("span");
  probe.className = "nf-os-probe";
  probe.textContent = "x";
  root.append(probe);
  const body = parseFloat(getComputedStyle(probe).fontSize) || 0;
  probe.remove();
  return { rem, body };
}

export function initTheme() {
  try { checkOsTextSize(); } catch { /* measuring is optional */ }
  if (settings.readRaw("osText")) document.documentElement.setAttribute("data-os-text", "");
  mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  if (mq && mq.addEventListener) mq.addEventListener("change", () => applyTheme());
  settings.onChange((name) => {
    if (["theme", "eveningTheme", "textSize"].includes(name)) applyTheme();
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) applyTheme(); });
  return applyTheme();
}
