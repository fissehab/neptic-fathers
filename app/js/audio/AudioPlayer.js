// AudioPlayer.js — the one audio interface the screens use (DESIGN §5.11).
//
//   player.play(target, mode)   target {kind: "day" | "saying", id, today?}
//                               mode "sayings" | "full" (ignored for a saying)
//   pause() resume() stop() next() prev()
//   on("state", ({state, target, mode, block}) => …)
//   on("segment", ({block, seg, index, segment}) => …)
//   on("availability", ({state, note}) => …)
//   getVoices() setVoice(uri) getRate() setRate(r) getMode() setMode(m)
//
// RecordedProvider is used when the target has recorded files; otherwise, and
// for any part whose file is missing or fails, the device voice reads.
// Switching providers needs no change to the screens.

import * as speechtext from "../core/speechtext.js";
import { lookupIn } from "../core/speechtext.js";
import { Emitter, withEnv, readPref, writePref, isOnline } from "./env.js";
import { VoiceManager, PREF_MODE, PREF_MODE_DAY } from "./voices.js";
import { SpeechProvider } from "./SpeechProvider.js";
import { RecordedProvider, buildPlaylist, hasRecording } from "./RecordedProvider.js";
import { AudioCache } from "./cache.js";
import { SAYING_BLOCKS, NUMERALS } from "../core/roles.js";

export const MODES = ["sayings", "full"];

export const NOTES = {
  "no-voice": "Listening isn't available: this device has no English voice. You can add one in your device's speech settings.",
  unsupported: "Listening isn't available in this browser.",
  "offline-network-only": "Listening needs an internet connection on this device, because its English voices work only online.",
};

const BLOCK_LABEL = { theme: "Theme",
  ...Object.fromEntries(SAYING_BLOCKS.map((b, i) => [b, `Saying ${NUMERALS[i]}`])),
  context: "Context", meditation: "For Meditation", question: "For today" };


function defaultBase() {
  try { return new URL("../../", import.meta.url).href; } catch { return null; }
}

export class AudioPlayer {
  /**
   * @param {object} [o]
   * @param {object} [o.env]       overrides for browser services (tests)
   * @param {object} [o.content]   compiled content (days, sayings, saints, works, themes, pronunciations)
   * @param {object} [o.pronunciations]
   * @param {string} [o.base]      site root for recorded file paths
   */
  constructor({ env = null, content = null, pronunciations, base } = {}) {
    this.env = withEnv(env);
    this.events = new Emitter();
    this.voices = new VoiceManager(this.env);
    this.speech = new SpeechProvider({ env: this.env, voices: this.voices });
    this.cache = new AudioCache(this.env);
    this.recorded = new RecordedProvider({ env: this.env, speech: this.speech, base: base || defaultBase(), cache: this.cache });
    this.content = null;
    this.state = "idle";
    this.target = null;
    this.mode = null;
    this.segs = [];
    this.provider = null;
    this.items = null;
    this.position = { block: null, seg: null, index: -1 };
    if (content) this.setContent(content, pronunciations);
    this._wire();
  }

  // ---- content and settings ----------------------------------------------

  setContent(content, pronunciations) {
    this.content = content;
    speechtext.configure({ content, pronunciations: pronunciations !== undefined ? pronunciations : content.pronunciations });
  }

  on(type, fn) { return this.events.on(type, fn); }

  getVoices() {
    return this.voices.list().map((v) => ({ name: v.name, lang: v.lang, voiceURI: v.voiceURI || v.name,
      local: v.localService !== false, default: !!v.default }));
  }

  getVoice() {
    const v = this.voices.current();
    return v ? (v.voiceURI || v.name) : null;
  }

  setVoice(uri) {
    this.voices.setVoice(uri);
    this._emitAvailability();
  }

  getRate() { return this.voices.getRate(); }

  setRate(r) {
    const v = this.voices.setRate(r);
    this.speech.setRate(v);
    this.recorded.setRate(v);
    return v;
  }

  // The Listen mode. "full" (the full lesson) by default. A choice made from a day view is kept
  // apart ("audio.mode.day", Addendum F): getMode("day") returns it first, so a
  // reader who once chose the full lesson there gets it first there again;
  // single-saying listening is not affected.
  getMode(context = null) {
    if (context === "day") {
      const d = readPref(this.env, PREF_MODE_DAY, null);
      if (MODES.includes(d)) return d;
    }
    const m = readPref(this.env, PREF_MODE, "full");
    return MODES.includes(m) ? m : "full";
  }

  setMode(m, context = null) {
    if (!MODES.includes(m)) throw new Error(`Unknown listen mode: ${m}`);
    writePref(this.env, context === "day" ? PREF_MODE_DAY : PREF_MODE, m);
  }

  // ---- availability -------------------------------------------------------

  /** Device-voice availability: {state, note}. state is "ok", "loading",
   * "unsupported", "no-voice" or "offline-network-only". */
  availability() {
    const state = this.voices.availability();
    return { state, note: NOTES[state] || null };
  }

  /** Waits for the voice list, then reports availability. With a target, a
   * fully recorded and cached target is playable even with no voice. */
  async ready(target = null, mode = "sayings", timeoutMs = 2000) {
    await this.voices.ready(timeoutMs);
    this.voices.markLoaded();
    const a = this.availability();
    if (a.state !== "ok" && target && await this.recordedOffline(target, mode)) return { state: "ok", note: null, recorded: true };
    return a;
  }

  /** True when every part of the target has a file and every file is cached
   * (or the network is up). */
  async recordedOffline(target, mode) {
    if (!this.content || !this.recorded.supported()) return false;
    let segs;
    try { segs = speechtext.segments(target, mode); } catch { return false; }
    const items = buildPlaylist(target, mode, segs, this.content, this.recorded.base);
    if (items.some((x) => x.type === "speech")) return false;
    if (isOnline(this.env)) return true;
    const files = items.filter((x) => x.type === "file");
    const hits = await Promise.all(files.map((f) => this.cache.has(f.src)));
    return hits.every(Boolean);
  }

  /** Downloads the target's recorded files for offline listening. */
  async download(target, mode = "full") {
    const segs = speechtext.segments(target, mode);
    const items = buildPlaylist(target, mode, segs, this.content, this.recorded.base);
    return this.recorded.download(items);
  }

  // ---- playback -----------------------------------------------------------

  /** Must be called directly from the tap handler (iOS). */
  play(target, mode) {
    if (!this.content) throw new Error("AudioPlayer: setContent() first");
    const m = target.kind === "saying" ? "saying" : (MODES.includes(mode) ? mode : this.getMode("day"));
    this.stop();
    this.target = target;
    this.mode = m;
    this.segs = speechtext.segments(target, m === "saying" ? "sayings" : m);
    const rate = this.getRate();
    const handlers = {
      onSegment: (seg) => this._onSegment(seg),
      onState: (s) => this._onProviderState(s),
      onEnd: () => this._onEnd(),
    };
    if (hasRecording(target, m, this.content) && this.recorded.supported()) {
      this.provider = this.recorded;
      this.items = buildPlaylist(target, m, this.segs, this.content, this.recorded.base);
      this.recorded.play(this.items, { rate, ...handlers });
    } else {
      this.provider = this.speech;
      this.items = null;
      this.speech.play(this.segs, { rate, ...handlers });
    }
    this._mediaSession(true);
  }

  pause() {
    if (this.provider && this.state === "playing") this.provider.pause();
  }

  resume() {
    if (this.provider && this.state === "paused") this.provider.resume();
  }

  toggle() {
    if (this.state === "playing") this.pause();
    else if (this.state === "paused") this.resume();
  }

  stop() {
    const p = this.provider;
    this.provider = null;
    if (p) p.stop();
    this.speech.stop();
    const was = this.state;
    this.state = "idle";
    this.position = { block: null, seg: null, index: -1 };
    if (was !== "idle") this._emitState();
    this.target = null;
    this.mode = null;
    this._mediaSession(false);
  }

  /** Next section (theme, I, II, III, context, meditation, question). */
  next() { this._jump(1); }

  /** Previous section; at the first section, restarts it. */
  prev() { this._jump(-1); }

  sections() {
    return speechtext.blockStarts(this.segs).map((s) => s.block);
  }

  // ---- internals ----------------------------------------------------------

  _jump(dir) {
    if (!this.provider || this.mode === "saying") return;
    const cur = this.position.block;
    if (this.provider === this.recorded) {
      const starts = this.recorded.starts();
      let i = starts.findIndex((s) => s.block === cur);
      if (i < 0) i = 0;
      const k = Math.max(0, Math.min(starts.length - 1, i + dir));
      if (dir > 0 && k === i) return;
      this.position = { block: starts[k].block, seg: 0, index: -1 };
      this.recorded.jumpTo(starts[k]);
      return;
    }
    const starts = speechtext.blockStarts(this.segs);
    let i = starts.findIndex((s) => s.block === cur);
    if (i < 0) i = 0;
    const k = Math.max(0, Math.min(starts.length - 1, i + dir));
    if (dir > 0 && k === i) return;
    this.position = { block: starts[k].block, seg: 0, index: starts[k].index };
    this.speech.jump(starts[k].index);
  }

  _onSegment(seg) {
    this.position = { block: seg.block, seg: seg.seg, index: seg.index == null ? -1 : seg.index };
    this.events.emit("segment", { block: seg.block, seg: seg.seg, index: seg.index, segment: seg });
    this._mediaMetadata();
  }

  _onProviderState(s) {
    // A provider reports "idle" when it finishes; _onEnd handles that.
    if (s === "idle") return;
    if (this.state === s) return;
    this.state = s;
    this._emitState();
    this._playbackState();
  }

  _onEnd() {
    this.provider = null;
    this.state = "idle";
    this.position = { block: null, seg: null, index: -1 };
    this._emitState({ ended: true });
    this.target = null;
    this.mode = null;
    this._mediaSession(false);
  }

  _emitState(extra = {}) {
    this.events.emit("state", { state: this.state, target: this.target, mode: this.mode, block: this.position.block, ...extra });
  }

  _emitAvailability() {
    this.events.emit("availability", this.availability());
  }

  label() {
    const b = this.position.block;
    if (!b) return "";
    let label = BLOCK_LABEL[b] || "";
    const m = /^s([123])$/.exec(b);
    if (m && this.content && this.target) {
      let id = null;
      if (this.target.kind === "saying") id = this.target.id;
      else {
        const day = lookupIn(this.content, "days", this.target.id);
        const r = day && day.sayings && day.sayings[Number(m[1]) - 1];
        id = r && (r.id || r);
      }
      const s = id && lookupIn(this.content, "sayings", id);
      const who = s && lookupIn(this.content, "saints", s.speaker || s.saint);
      if (who && who.name_line) label += ` · ${who.name_line}`;
    }
    return label;
  }

  _wire() {
    const { window: win, document: doc } = this.env;
    if (win && typeof win.addEventListener === "function") {
      win.addEventListener("pagehide", () => this.stop());
      win.addEventListener("online", () => this._emitAvailability());
      win.addEventListener("offline", () => this._emitAvailability());
    }
    if (doc && typeof doc.addEventListener === "function") {
      doc.addEventListener("visibilitychange", () => {
        // Speech timers are cancelled when the page is hidden; recorded audio
        // keeps playing (lock screen, Media Session).
        if (doc.visibilityState === "hidden" && this.provider === this.speech) this.pause();
      });
    }
    this.voices.onChange(() => this._emitAvailability());
  }

  _session() {
    const nav = this.env.navigator;
    return nav && nav.mediaSession ? nav.mediaSession : null;
  }

  _mediaSession(active) {
    const ms = this._session();
    if (!ms) return;
    const set = (action, fn) => { try { ms.setActionHandler(action, fn); } catch { /* unsupported action */ } };
    if (!active) {
      for (const a of ["play", "pause", "stop", "previoustrack", "nexttrack"]) set(a, null);
      try { ms.metadata = null; ms.playbackState = "none"; } catch { /* ignore */ }
      return;
    }
    set("play", () => this.resume());
    set("pause", () => this.pause());
    set("stop", () => this.stop());
    const sections = this.mode !== "saying";
    set("previoustrack", sections ? () => this.prev() : null);
    set("nexttrack", sections ? () => this.next() : null);
    this._mediaMetadata();
    this._playbackState();
  }

  _mediaMetadata() {
    const ms = this._session();
    const MM = this.env.MediaMetadata;
    if (!ms || !MM || !this.target || !this.content) return;
    let title = "";
    let album = "The Neptic Fathers";
    if (this.target.kind === "day") {
      const day = lookupIn(this.content, "days", this.target.id);
      title = (day && day.title) || "";
      const theme = day && lookupIn(this.content, "themes", day.theme);
      if (theme && theme.label) album = `${theme.label} · The Neptic Fathers`;
    } else {
      const s = lookupIn(this.content, "sayings", this.target.id);
      const who = s && lookupIn(this.content, "saints", s.speaker || s.saint);
      title = (who && who.name_line) || "A saying of the Fathers";
    }
    const artist = this.label() || "The Neptic Fathers";
    const key = `${title}|${artist}|${album}`;
    if (this._metaKey === key) return;
    this._metaKey = key;
    try { ms.metadata = new MM({ title, artist, album }); } catch { /* ignore */ }
  }

  _playbackState() {
    const ms = this._session();
    if (!ms) return;
    try { ms.playbackState = this.state === "playing" ? "playing" : this.state === "paused" ? "paused" : "none"; } catch { /* ignore */ }
  }
}

let singleton = null;

/** The app-wide player. */
export function getPlayer(options) {
  if (!singleton) singleton = new AudioPlayer(options);
  else if (options && options.content) singleton.setContent(options.content, options.pronunciations);
  return singleton;
}
