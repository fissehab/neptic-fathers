// Preferences in localStorage under "neptic-fathers:*" (DESIGN §2.3, §5.15).
//
// Keys (all prefixed "neptic-fathers:"):
//   theme          "auto" | "light" | "sepia" | "dark"
//   eveningTheme   "sepia" | "dark" | "off"   (Auto only; about sunset to sunrise)
//   textSize       87.5 | 100 | 112.5 | 125 | 150
// Voice, speed and the default Listen mode belong to the audio module
// (app/js/audio/voices.js, keys "neptic-fathers:audio.*"); Settings calls it.
//   reminder       {enabled, time: "HH:MM"}
//   highlightTheme true (default): the day's theme words are highlighted in the sayings
//   introDismissed true once the first-run note on Today is closed
//   offlineReadyShown true once "Ready to read offline" has been shown
// The inline boot script in index.html reads theme, eveningTheme and
// textSize before first paint, using the same rules.

export const PREFIX = "neptic-fathers:";
export const TEXT_SIZES = Object.freeze([87.5, 100, 112.5, 125, 150]);
export const THEMES = Object.freeze(["auto", "light", "sepia", "dark"]);
export const EVENING_START = 19;
export const EVENING_END = 6;

export const DEFAULTS = Object.freeze({
  theme: "auto",
  eveningTheme: "off",   // owner: light by default; sepia/dark in the evening is opt-in
  textSize: 100,
  reminder: Object.freeze({ enabled: false, time: "07:00" }),
  introDismissed: false,
  offlineReadyShown: false,
  highlightTheme: true,
});

const VALID = {
  theme: (v) => THEMES.includes(v),
  eveningTheme: (v) => ["sepia", "dark", "off"].includes(v),
  textSize: (v) => TEXT_SIZES.includes(v),
  reminder: (v) => v && typeof v.enabled === "boolean" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v.time),
  introDismissed: (v) => typeof v === "boolean",
  highlightTheme: (v) => typeof v === "boolean",
  offlineReadyShown: (v) => typeof v === "boolean",
};

let storage = (() => {
  try { return globalThis.localStorage || null; } catch { return null; }
})();
const memory = new Map();
const listeners = new Set();

export function setStorage(s) {
  storage = s;
  memory.clear();
}

function read(key) {
  try {
    if (storage) return storage.getItem(PREFIX + key);
  } catch { /* private mode or blocked */ }
  return memory.has(key) ? memory.get(key) : null;
}

function write(key, raw) {
  try {
    if (storage) {
      if (raw === null) storage.removeItem(PREFIX + key);
      else storage.setItem(PREFIX + key, raw);
      return;
    }
  } catch { /* fall through to memory */ }
  if (raw === null) memory.delete(key);
  else memory.set(key, raw);
}

export function get(name) {
  if (!(name in DEFAULTS)) throw new Error(`Unknown setting: ${name}`);
  const raw = read(name);
  if (raw == null) return DEFAULTS[name];
  try {
    const v = JSON.parse(raw);
    return VALID[name](v) ? v : DEFAULTS[name];
  } catch {
    return DEFAULTS[name];
  }
}

export function set(name, value) {
  if (!(name in DEFAULTS)) throw new Error(`Unknown setting: ${name}`);
  if (!VALID[name](value)) throw new RangeError(`Invalid value for ${name}`);
  write(name, JSON.stringify(value));
  for (const fn of listeners) fn(name, value);
}

export function reset(name) {
  write(name, null);
  for (const fn of listeners) fn(name, DEFAULTS[name]);
}

export function all() {
  return Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, get(k)]));
}

export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// The evening window in minutes after local midnight: {set, rise}. Auto uses
// approximate local sunset to sunrise (core/sun.js, cached by ui/theme.js under
// "neptic-fathers:sun" for the boot script); 19:00–06:00 when unknown.
export const DEFAULT_WINDOW = Object.freeze({ set: EVENING_START * 60, rise: EVENING_END * 60 });

function validWindow(w) {
  return w && Number.isFinite(w.set) && Number.isFinite(w.rise) && w.set > w.rise && w.set < 1440 && w.rise >= 0;
}

export function isEvening(now = new Date(), win = DEFAULT_WINDOW) {
  const w = validWindow(win) ? win : DEFAULT_WINDOW;
  const m = now.getHours() * 60 + now.getMinutes();
  return m >= w.set || m < w.rise;
}

// The next sunrise or sunset boundary after `now` (the same window is assumed
// for tomorrow; the theme module recomputes at each boundary).
export function nextBoundary(now = new Date(), win = DEFAULT_WINDOW) {
  const w = validWindow(win) ? win : DEFAULT_WINDOW;
  const y = now.getFullYear(), mo = now.getMonth(), d = now.getDate();
  const m = now.getHours() * 60 + now.getMinutes();
  const at = (day, mins) => new Date(y, mo, day, Math.floor(mins / 60), mins % 60);
  if (m < w.rise) return at(d, w.rise);
  if (m < w.set) return at(d, w.set);
  return at(d + 1, w.rise);
}

// "light" | "sepia" | "dark" for the given settings and moment.
export function resolveTheme({ theme, eveningTheme }, now = new Date(), prefersDark = false, win = DEFAULT_WINDOW) {
  if (theme && theme !== "auto") return theme;
  // The evening theme rests the eyes: it never makes a dark-mode screen
  // lighter (ux H6). A system set to dark stays dark.
  if (prefersDark) return "dark";
  if (eveningTheme !== "off" && isEvening(now, win)) return eveningTheme;
  return "light";
}

// Raw cached values outside the settings list (not shown in Settings).
export function readRaw(key) {
  try { const v = read(key); return v == null ? null : JSON.parse(v); } catch { return null; }
}
export function writeRaw(key, value) {
  write(key, value == null ? null : JSON.stringify(value));
}

// Every localStorage key this app owns.
export function ownKeys() {
  const out = [];
  try {
    if (!storage) return [...memory.keys()].map((k) => PREFIX + k);
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith(PREFIX)) out.push(k);
    }
  } catch { /* blocked */ }
  return out;
}

export function removeOwnKeys() {
  const keys = ownKeys();
  try {
    for (const k of keys) storage ? storage.removeItem(k) : memory.delete(k.slice(PREFIX.length));
  } catch { /* blocked */ }
  return keys;
}
