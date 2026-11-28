// SpeechProvider.js — reads segments with the device voice (Web Speech API).
//
// DESIGN §5.11:
// - one utterance per sentence; sentences over 200 characters are split again;
// - a reference is kept to the utterance in flight (Chrome drops events of
//   utterances that were garbage-collected);
// - about 50 ms between cancel() and speak();
// - iOS: the first speak() happens synchronously inside the tap handler, so
//   play() and resume() never wait before speaking when nothing is queued;
// - pause is cancel() plus remembering the index;
// - a watchdog advances the queue if onend never fires (Safari, Chrome);
// - Chrome's network voices stop after ~15 s unless nudged: a keep-alive
//   pause()/resume() runs while such a voice speaks;
// - every timer is cancelled by stop(), pause() and jumps.

import { isWebKitSafari } from "./env.js";

export const MAX_CHUNK = 200;
const CANCEL_GAP_MS = 50;
const CHARS_PER_SEC = 14; // a calm reading pace at rate 1.0
const KEEPALIVE_MS = 10000;
const START_TIMEOUT_MS = 4000;

/** Splits text into chunks of at most `max` characters, preferring clause
 * boundaries, then spaces. */
export function chunkText(text, max = MAX_CHUNK) {
  const out = [];
  let rest = String(text).trim();
  while (rest.length > max) {
    const window = rest.slice(0, max + 1);
    let cut = -1;
    for (const re of [/[;:—–]\s/g, /,\s/g, /\s/g]) {
      let m;
      let last = -1;
      while ((m = re.exec(window))) if (m.index > max * 0.35) last = m.index + 1;
      if (last > 0) { cut = last; break; }
    }
    if (cut <= 0) cut = max;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

export function estimateMs(text, rate) {
  return (String(text).length / CHARS_PER_SEC / Math.max(0.1, rate)) * 1000;
}

export class SpeechProvider {
  /**
   * @param {object} o
   * @param {object} o.env     see env.js
   * @param {VoiceManager} o.voices
   */
  constructor({ env, voices }) {
    this.env = env;
    this.voices = voices;
    this.synth = env.speechSynthesis;
    this.state = "idle";
    this.segments = [];
    this.index = 0;
    this.chunks = [];
    this.chunkIndex = 0;
    this.gen = 0;
    this.current = null; // the utterance in flight (kept referenced)
    this.timers = new Set();
    this.keepAlive = null;
    this.handlers = {};
    this.rate = 1;
    this.voice = null;
  }

  supported() {
    return !!(this.synth && this.env.Utterance);
  }

  /** Starts reading `segments` from `startIndex`. Synchronous up to the
   * first speak(). Handlers: onSegment(seg), onState(state), onEnd(). */
  play(segments, { rate = 1, voice = null, startIndex = 0, onSegment, onState, onEnd } = {}) {
    this._halt();
    this.segments = segments;
    this.rate = rate;
    this.voice = voice || (this.voices ? this.voices.current() : null);
    this.handlers = { onSegment, onState, onEnd };
    this.index = Math.max(0, Math.min(startIndex, segments.length));
    this._setState("playing");
    this._step(false);
  }

  pause() {
    if (this.state !== "playing") return;
    this._halt();
    this._setState("paused");
  }

  resume() {
    if (this.state !== "paused") return;
    this._setState("playing");
    this._step(false);
  }

  stop() {
    const was = this.state;
    this._halt();
    this.segments = [];
    this.index = 0;
    if (was !== "idle") this._setState("idle");
  }

  setRate(rate) {
    this.rate = rate;
  }

  /** Moves to segment `index` (a block start). Keeps the paused state. */
  jump(index) {
    if (!this.segments.length) return;
    const playing = this.state === "playing";
    const hadSpeech = this._halt();
    this.index = Math.max(0, Math.min(index, this.segments.length - 1));
    const seg = this.segments[this.index];
    if (!playing) {
      if (seg && seg.kind === "speech") this._emitSegment(seg);
      return;
    }
    this._step(hadSpeech);
  }

  // ---- internals ---------------------------------------------------------

  _setState(s) {
    this.state = s;
    if (this.handlers.onState) this.handlers.onState(s);
  }

  _emitSegment(seg) {
    if (this.handlers.onSegment) this.handlers.onSegment(seg);
  }

  /** Cancels speech and every timer. Returns true if speech was cancelled. */
  _halt() {
    this.gen += 1;
    for (const t of this.timers) { this.env.clearTimeout(t); }
    this.timers.clear();
    this._stopKeepAlive();
    let cancelled = false;
    if (this.synth && (this.current || this.synth.speaking || this.synth.pending)) {
      try { this.synth.cancel(); } catch { /* engine already idle */ }
      cancelled = true;
    }
    this.current = null;
    this.chunks = [];
    this.chunkIndex = 0;
    return cancelled;
  }

  _timer(fn, ms) {
    const gen = this.gen;
    const t = this.env.setTimeout(() => {
      this.timers.delete(t);
      if (gen === this.gen) fn();
    }, Math.max(0, ms));
    this.timers.add(t);
    return t;
  }

  _clearTimer(t) {
    if (t == null) return;
    this.env.clearTimeout(t);
    this.timers.delete(t);
  }

  _finish() {
    this._halt();
    this.segments = [];
    this.index = 0;
    this._setState("idle");
    if (this.handlers.onEnd) this.handlers.onEnd();
  }

  /** Plays the segment at this.index. `afterCancel` delays the first speak
   * by ~50 ms, which some engines need after cancel(). */
  _step(afterCancel) {
    if (this.state !== "playing") return;
    if (this.index >= this.segments.length) { this._finish(); return; }
    const seg = this.segments[this.index];
    if (seg.kind === "pause") {
      this._timer(() => { this.index += 1; this._step(false); }, seg.ms / Math.max(0.1, this.rate));
      return;
    }
    this.chunks = chunkText(seg.spoken);
    this.chunkIndex = 0;
    this.chunkRetried = false;
    this._emitSegment(seg);
    if (!this.chunks.length) { this.index += 1; this._step(false); return; }
    if (afterCancel) this._timer(() => this._speakChunk(), CANCEL_GAP_MS);
    else this._speakChunk();
  }

  _advanceChunk() {
    this.current = null;
    this.chunkRetried = false;
    this._stopKeepAlive();
    this.chunkIndex += 1;
    if (this.chunkIndex < this.chunks.length) { this._speakChunk(); return; }
    this.index += 1;
    this._step(false);
  }

  _speakChunk() {
    if (this.state !== "playing") return;
    const text = this.chunks[this.chunkIndex];
    const { Utterance } = this.env;
    const u = new Utterance(text);
    const voice = this.voice;
    // Engines reject anything that is not their own SpeechSynthesisVoice
    // (a voice from a stale list, for example); the default voice then reads.
    if (voice) { try { u.voice = voice; } catch { /* default voice */ } }
    u.lang = (voice && voice.lang && voice.lang.replace("_", "-")) || "en-US";
    u.rate = this.rate;
    u.pitch = 1;
    u.volume = 1;
    const gen = this.gen;
    let settled = false;
    let watchdog = null;
    let startTimer = null;
    const settle = () => {
      if (settled || gen !== this.gen || this.current !== u) return false;
      settled = true;
      this._clearTimer(watchdog);
      this._clearTimer(startTimer);
      return true;
    };
    u.onstart = () => {
      if (gen !== this.gen) return;
      this._clearTimer(startTimer);
    };
    u.onend = () => { if (settle()) this._advanceChunk(); };
    u.onerror = (e) => {
      // "interrupted"/"canceled" come from our own cancel(); gen guards them.
      if (settle()) this._advanceChunk();
      void e;
    };
    this.current = u;

    // Safari can be left in a paused state by the system; speak() then queues
    // silently until resume().
    if (this.synth.paused) { try { this.synth.resume(); } catch { /* ignore */ } }
    try {
      this.synth.speak(u);
    } catch {
      // The engine refused the utterance: skip this chunk rather than hang.
      settled = true;
      this.current = null;
      this._timer(() => this._advanceChunk(), CANCEL_GAP_MS);
      return;
    }

    // Watchdog: if onend never fires, move on once the engine has gone quiet.
    const expected = estimateMs(text, this.rate);
    let extensions = 0;
    const arm = (ms) => {
      watchdog = this._timer(() => {
        if (settled || this.current !== u) return;
        if (this.synth.speaking && extensions < 2) { extensions += 1; arm(expected * 0.5 + 2000); return; }
        settled = true;
        this._clearTimer(startTimer);
        if (this.synth.speaking || this.synth.pending) {
          // The engine is stuck: cancel, then continue after the gap.
          this.current = null;
          try { this.synth.cancel(); } catch { /* ignore */ }
          this._timer(() => this._advanceChunk(), CANCEL_GAP_MS);
        } else this._advanceChunk();
      }, ms);
    };
    arm(expected * 1.5 + 3000);

    // Start watchdog: a speak() that never starts (iOS after an interruption)
    // is retried once with a fresh utterance.
    startTimer = this._timer(() => {
      if (settled || this.current !== u || this.synth.speaking || this.chunkRetried) return;
      settled = true;
      this._clearTimer(watchdog);
      this.chunkRetried = true;
      this.current = null;
      try { this.synth.cancel(); } catch { /* ignore */ }
      this._timer(() => this._speakChunk(), CANCEL_GAP_MS);
    }, START_TIMEOUT_MS);

    if (voice && voice.localService === false && !isWebKitSafari(this.env)) this._startKeepAlive(gen);
  }

  _startKeepAlive(gen) {
    this._stopKeepAlive();
    this.keepAlive = this.env.setInterval(() => {
      if (gen !== this.gen || !this.synth.speaking) return;
      try { this.synth.pause(); this.synth.resume(); } catch { /* ignore */ }
    }, KEEPALIVE_MS);
  }

  _stopKeepAlive() {
    if (this.keepAlive != null) { this.env.clearInterval(this.keepAlive); this.keepAlive = null; }
  }
}
