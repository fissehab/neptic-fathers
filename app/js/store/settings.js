// Preferences in localStorage under "neptic-fathers:*" (DESIGN §2.3, §5.15).
//
// Keys (all prefixed "neptic-fathers:"):
//   theme          "auto" | "light" | "sepia" | "dark"
//   eveningTheme   "sepia" | "dark" | "off"   (Auto only; 19:00-06:00)
//   textSize       87.5 | 100 | 112.5 | 125 | 150
// Voice, speed and the default Listen mode belong to the audio module
// (app/js/audio/voices.js, keys "neptic-fathers:audio.*"); Settings calls it.
//   prayerVibrate  boolean     prayerWake  boolean
//   breathSeconds  4 .. 10     ropeKnots   33 | 50 | 100
//   reminder       {enabled, time: "HH:MM"}
//   themeOverride  {theme, until}  a manual choice from calm mode, held until
//                  the next evening boundary
// The inline boot script in index.html reads theme, eveningTheme,
// themeOverride and textSize before first paint, using the same rules.

export const PREFIX = "neptic-fathers:";
export const TEXT_SIZES = Object.freeze([87.5, 100, 112.5, 125, 150]);
export const THEMES = Object.freeze(["auto", "light", "sepia", "dark"]);
export const EVENING_START = 19;
export const EVENING_END = 6;

export const DEFAULTS = Object.freeze({
  theme: "auto",
  eveningTheme: "sepia",
  textSize: 100,
  prayerVibrate: true,
  prayerWake: true,
  breathSeconds: 6,
  ropeKnots: 33,
  reminder: Object.freeze({ enabled: false, time: "07:00" }),
  themeOverride: null,
});

const VALID = {
  theme: (v) => THEMES.includes(v),
  eveningTheme: (v) => ["sepia", "dark", "off"].includes(v),
  textSize: (v) => TEXT_SIZES.includes(v),
  prayerVibrate: (v) => typeof v === "boolean",
  prayerWake: (v) => typeof v === "boolean",
  breathSeconds: (v) => Number.isInteger(v) && v >= 4 && v <= 10,
  ropeKnots: (v) => [33, 50, 100].includes(v),
  reminder: (v) => v && typeof v.enabled === "boolean" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v.time),
  themeOverride: (v) => v === null || (v && ["light", "sepia", "dark"].includes(v.theme) && typeof v.until === "number"),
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

export function isEvening(now = new Date()) {
  const h = now.getHours();
  return h >= EVENING_START || h < EVENING_END;
}

// The next 06:00 or 19:00 after `now`, as a Date.
export function nextBoundary(now = new Date()) {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate(), h = now.getHours();
  if (h < EVENING_END) return new Date(y, m, d, EVENING_END);
  if (h < EVENING_START) return new Date(y, m, d, EVENING_START);
  return new Date(y, m, d + 1, EVENING_END);
}

// "light" | "sepia" | "dark" for the given settings and moment.
export function resolveTheme({ theme, eveningTheme, themeOverride }, now = new Date(), prefersDark = false) {
  if (themeOverride && themeOverride.until > now.getTime()) return themeOverride.theme;
  if (theme && theme !== "auto") return theme;
  if (eveningTheme !== "off" && isEvening(now)) return eveningTheme;
  return prefersDark ? "dark" : "light";
}

// A manual theme choice from calm mode holds until the next evening boundary.
export function overrideTheme(themeName, now = new Date()) {
  set("themeOverride", { theme: themeName, until: nextBoundary(now).getTime() });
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
