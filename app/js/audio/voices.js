// voices.js — choosing the device voice, and the voice and speed settings.
//
// Ranking (DESIGN §5.11): local enhanced or premium English voices first;
// network voices are excluded while offline; the user may override.
// Settings persist under the "neptic-fathers:" localStorage stem.

import { isOnline, readPref, writePref } from "./env.js";

export const DEFAULT_RATE = 0.9;
export const MIN_RATE = 0.5;
export const MAX_RATE = 1.5;
export const PREF_VOICE = "audio.voice";
export const PREF_RATE = "audio.rate";
export const PREF_MODE = "audio.mode";
export const PREF_MODE_DAY = "audio.mode.day";

// macOS novelty and effect voices never read the Fathers.
const NOVELTY = /\b(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Deranged|Good News|Hysterical|Jester|Junior|Organ|Pipe Organ|Princess|Ralph|Superstar|Trinoids|Whisper|Wobble|Zarvox|Grandma|Grandpa|Rocko|Shelley|Flo|Eddy|Reed|Sandy|Fred)\b/;
const GOOD_NAMES = ["Ava", "Zoe", "Allison", "Samantha", "Serena", "Daniel", "Kate", "Oliver", "Moira", "Karen",
  "Tessa", "Evan", "Nathan", "Tom", "Susan", "Aria", "Jenny", "Guy", "Libby", "Sonia", "Ryan", "Natasha"];

export function normLang(lang) {
  return String(lang || "").replace("_", "-");
}

export function isEnglish(v) {
  return /^en(-|$)/i.test(normLang(v.lang));
}

export function isNovelty(v) {
  return NOVELTY.test(v.name || "");
}

export function isLocal(v) {
  // Firefox and some engines omit localService; treat absence as local.
  return v.localService !== false;
}

export function voiceScore(v, preferredLang = "en-US") {
  const n = v.name || "";
  const lang = normLang(v.lang).toLowerCase();
  let s = 0;
  if (isLocal(v)) s += 20;
  if (/premium/i.test(n)) s += 45;
  if (/enhanced/i.test(n)) s += 35;
  if (/natural|neural/i.test(n)) s += 30;
  if (/siri/i.test(n)) s += 15;
  if (/^Google\b/.test(n)) s += 8;
  if (/espeak|compact|robot/i.test(n)) s -= 25;
  const pref = normLang(preferredLang).toLowerCase();
  if (pref && lang === pref) s += 6;
  else if (lang === "en-us" || lang === "en-gb") s += 4;
  else s += 2;
  const i = GOOD_NAMES.findIndex((x) => new RegExp(`\\b${x}\\b`).test(n));
  if (i >= 0) s += 5 - i * 0.1;
  if (v.default) s += 1;
  return s;
}

export function rankVoices(voices, { online = true, preferredLang = "en-US" } = {}) {
  return voices
    .filter((v) => v && isEnglish(v) && !isNovelty(v) && (online || isLocal(v)))
    .map((v, i) => ({ v, s: voiceScore(v, preferredLang), i }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.v);
}

export function clampRate(r) {
  const n = Number(r);
  if (!Number.isFinite(n)) return DEFAULT_RATE;
  return Math.min(MAX_RATE, Math.max(MIN_RATE, Math.round(n * 100) / 100));
}

export class VoiceManager {
  constructor(env) {
    this.env = env;
    this.synth = env.speechSynthesis;
    this._listeners = new Set();
    this._loaded = false;
    if (this.synth) {
      const onChange = () => { this._loaded = true; this._notify(); };
      if (typeof this.synth.addEventListener === "function") this.synth.addEventListener("voiceschanged", onChange);
      else {
        const prev = this.synth.onvoiceschanged;
        this.synth.onvoiceschanged = (e) => { if (typeof prev === "function") prev(e); onChange(); };
      }
    }
  }

  supported() {
    return !!(this.synth && this.env.Utterance);
  }

  all() {
    if (!this.synth) return [];
    try { return this.synth.getVoices() || []; } catch { return []; }
  }

  preferredLang() {
    const nav = this.env.navigator || {};
    const l = normLang(nav.language || "");
    return /^en-/i.test(l) ? l : "en-US";
  }

  /** English voices usable now, best first. */
  list() {
    return rankVoices(this.all(), { online: isOnline(this.env), preferredLang: this.preferredLang() });
  }

  /** Resolves once the voice list is known: voices are already there, the
   * voiceschanged event fires, or the timeout passes (some engines never
   * fire it). */
  ready(timeoutMs = 2000) {
    if (!this.supported()) return Promise.resolve([]);
    if (this.all().length) { this._loaded = true; return Promise.resolve(this.all()); }
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        this._listeners.delete(finish);
        this.env.clearTimeout(timer);
        resolve(this.all());
      };
      const timer = this.env.setTimeout(finish, timeoutMs);
      this._listeners.add(finish);
    });
  }

  onChange(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _notify() {
    for (const fn of [...this._listeners]) {
      try { fn(); } catch (e) { (globalThis.console || { error() {} }).error(e); }
    }
  }

  best() {
    return this.list()[0] || null;
  }

  /** The user's chosen voice if it is still usable, otherwise the best. */
  current() {
    const uri = readPref(this.env, PREF_VOICE);
    const list = this.list();
    if (uri) {
      const v = list.find((x) => x.voiceURI === uri || x.name === uri);
      if (v) return v;
    }
    return list[0] || null;
  }

  setVoice(uriOrVoice) {
    const uri = uriOrVoice && typeof uriOrVoice === "object" ? (uriOrVoice.voiceURI || uriOrVoice.name) : uriOrVoice;
    writePref(this.env, PREF_VOICE, uri || null);
    this._notify();
  }

  getRate() {
    return clampRate(readPref(this.env, PREF_RATE, DEFAULT_RATE));
  }

  setRate(r) {
    const v = clampRate(r);
    writePref(this.env, PREF_RATE, v);
    return v;
  }

  /** "ok" | "unsupported" | "loading" | "no-voice" | "offline-network-only" */
  availability() {
    if (!this.supported()) return "unsupported";
    const all = this.all();
    if (!all.length) return this._loaded ? "no-voice" : "loading";
    const english = all.filter((v) => isEnglish(v) && !isNovelty(v));
    if (!english.length) return "no-voice";
    if (!isOnline(this.env) && !english.some(isLocal)) return "offline-network-only";
    return "ok";
  }

  /** Called when ready() timed out with an empty list: no voices at all. */
  markLoaded() {
    this._loaded = true;
  }
}
