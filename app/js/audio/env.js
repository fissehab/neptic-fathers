// env.js — the browser services the audio code uses, gathered in one object
// so tests can pass fakes (a mocked speechSynthesis, Audio, caches, clock).

export const STORAGE_STEM = "neptic-fathers:";
export const AUDIO_CACHE = "neptic-fathers-audio-v1";

function safeStorage(g) {
  try {
    const s = g.localStorage;
    if (!s) return null;
    return s;
  } catch {
    return null;
  }
}

export function defaultEnv() {
  const g = globalThis;
  const nav = g.navigator || {};
  return {
    speechSynthesis: g.speechSynthesis || null,
    Utterance: g.SpeechSynthesisUtterance || null,
    createAudio: typeof g.Audio === "function" ? () => new g.Audio() : null,
    caches: g.caches || null,
    fetch: typeof g.fetch === "function" ? g.fetch.bind(g) : null,
    storage: safeStorage(g),
    setTimeout: g.setTimeout.bind(g),
    clearTimeout: g.clearTimeout.bind(g),
    setInterval: g.setInterval.bind(g),
    clearInterval: g.clearInterval.bind(g),
    navigator: nav,
    document: g.document || null,
    window: typeof g.addEventListener === "function" ? g : null,
    URL: g.URL,
    Blob: g.Blob || null,
    crypto: g.crypto || null,
    MediaMetadata: g.MediaMetadata || null,
  };
}

export function withEnv(partial) {
  return partial ? { ...defaultEnv(), ...partial } : defaultEnv();
}

export function isOnline(env) {
  const nav = env.navigator;
  return !nav || nav.onLine !== false;
}

export function userAgent(env) {
  return String((env.navigator && env.navigator.userAgent) || "");
}

/** Safari (macOS and every iOS browser, which all use WebKit). */
export function isWebKitSafari(env) {
  const ua = userAgent(env);
  return /AppleWebKit/.test(ua) && !/Chrome|Chromium|CriOS|Edg|Android|Firefox|FxiOS/.test(ua)
    || /iPhone|iPad|iPod/.test(ua);
}

export function readPref(env, key, fallback = null) {
  try {
    const v = env.storage && env.storage.getItem(STORAGE_STEM + key);
    return v == null ? fallback : v;
  } catch {
    return fallback;
  }
}

export function writePref(env, key, value) {
  try {
    if (!env.storage) return;
    if (value == null) env.storage.removeItem(STORAGE_STEM + key);
    else env.storage.setItem(STORAGE_STEM + key, String(value));
  } catch {
    // storage full or blocked: the choice simply is not remembered
  }
}

/** A tiny event emitter. */
export class Emitter {
  constructor() { this._h = new Map(); }
  on(type, fn) {
    if (!this._h.has(type)) this._h.set(type, new Set());
    this._h.get(type).add(fn);
    return () => this.off(type, fn);
  }
  off(type, fn) { const s = this._h.get(type); if (s) s.delete(fn); }
  emit(type, detail) {
    const s = this._h.get(type);
    if (!s) return;
    for (const fn of [...s]) {
      try { fn(detail); } catch (e) { (globalThis.console || { error() {} }).error(e); }
    }
  }
}
