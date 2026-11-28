// Test doubles for the audio stream: a fake clock, a mocked speechSynthesis,
// a mocked <audio> element that reads WAV durations, Cache Storage, fetch,
// localStorage and a minimal DOM. All fixtures are synthetic.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, "../../..");

export function loadPronunciations() {
  return JSON.parse(readFileSync(path.join(ROOT, "content/pronunciations.json"), "utf8"));
}

export const flush = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };

// ---------------------------------------------------------------- clock

export class FakeClock {
  constructor() { this.now = 0; this.timers = new Map(); this.seq = 0; }
  setTimeout = (fn, ms = 0) => { const id = ++this.seq; this.timers.set(id, { fn, at: this.now + Math.max(0, ms), every: null }); return id; };
  clearTimeout = (id) => { this.timers.delete(id); };
  setInterval = (fn, ms) => { const id = ++this.seq; this.timers.set(id, { fn, at: this.now + ms, every: ms }); return id; };
  clearInterval = (id) => { this.timers.delete(id); };
  pending() { return this.timers.size; }
  /** Advances time, running due timers in order. */
  tick(ms) {
    const end = this.now + ms;
    for (;;) {
      let next = null;
      for (const [id, t] of this.timers) if (t.at <= end && (!next || t.at < next[1].at || (t.at === next[1].at && id < next[0]))) next = [id, t];
      if (!next) break;
      const [id, t] = next;
      this.now = t.at;
      if (t.every) t.at += t.every; else this.timers.delete(id);
      t.fn();
    }
    this.now = end;
  }
}

// ---------------------------------------------------------------- speech

export class MockUtterance {
  constructor(text) { this.text = text; this.voice = null; this.lang = ""; this.rate = 1; this.pitch = 1; this.volume = 1; }
}

export function voice(name, lang = "en-US", localService = true, extra = {}) {
  return { name, lang, localService, voiceURI: extra.voiceURI || `uri:${name}`, default: !!extra.default };
}

export class MockSynth {
  constructor(clock, { voices = [], charsPerSec = 20, dropEnd = false, neverStart = false } = {}) {
    this.clock = clock;
    this.voices = voices;
    this.charsPerSec = charsPerSec;
    this.dropEnd = dropEnd;     // onend never fires (Safari/Chrome bug)
    this.neverStart = neverStart;
    this.speaking = false;
    this.pending = false;
    this.paused = false;
    this.queue = [];
    this.current = null;
    this.log = [];              // [{at, text, rate, voice}]
    this.cancels = 0;
    this.pauses = 0;
    this.resumes = 0;
    this.listeners = new Map();
    this.endTimer = null;
  }
  getVoices() { return this.voices; }
  addEventListener(type, fn) { if (!this.listeners.has(type)) this.listeners.set(type, []); this.listeners.get(type).push(fn); }
  setVoices(v) { this.voices = v; for (const fn of this.listeners.get("voiceschanged") || []) fn({}); }
  speak(u) {
    this.log.push({ at: this.clock.now, text: u.text, rate: u.rate, voice: u.voice && u.voice.name, lang: u.lang });
    this.queue.push(u);
    this.pending = true;
    if (!this.current) this._next();
  }
  _next() {
    const u = this.queue.shift();
    this.pending = this.queue.length > 0;
    if (!u) return;
    this.current = u;
    if (this.neverStart) return;
    this.speaking = true;
    this.startTimer = this.clock.setTimeout(() => { if (this.current === u && u.onstart) u.onstart({}); }, 0);
    const dur = (u.text.length / this.charsPerSec) * 1000 / (u.rate || 1);
    this.endTimer = this.clock.setTimeout(() => {
      if (this.current !== u) return;
      this.current = null;
      this.speaking = false;
      if (!this.dropEnd && u.onend) u.onend({});
      if (this.queue.length) this._next();
    }, dur);
  }
  cancel() {
    this.cancels += 1;
    const dropped = [this.current, ...this.queue].filter(Boolean);
    this.queue = [];
    this.current = null;
    this.speaking = false;
    this.pending = false;
    if (this.endTimer) this.clock.clearTimeout(this.endTimer);
    if (this.startTimer) this.clock.clearTimeout(this.startTimer);
    for (const u of dropped) if (u.onerror) u.onerror({ error: "interrupted" });
  }
  pause() { this.pauses += 1; this.paused = true; }
  resume() { this.resumes += 1; this.paused = false; }
  get texts() { return this.log.map((x) => x.text); }
}

// ---------------------------------------------------------------- files

/** A 16-bit mono PCM WAV with a sine tone. */
export function toneWav(seconds, { freq = 440, sampleRate = 8000 } = {}) {
  const n = Math.round(seconds * sampleRate);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24); buf.writeUInt32LE(sampleRate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * freq * i) / sampleRate) * 12000), 44 + i * 2);
  return new Uint8Array(buf);
}

export function wavDuration(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ascii = (o) => String.fromCharCode(...bytes.slice(o, o + 4));
  if (ascii(0) !== "RIFF" || ascii(8) !== "WAVE") return null;
  return v.getUint32(40, true) / v.getUint32(28, true);
}

export class FakeBlob {
  constructor(parts, opts = {}) { this.parts = parts; this.type = opts.type || ""; }
  bytes() { return this.parts[0] instanceof Uint8Array ? this.parts[0] : new Uint8Array(this.parts[0]); }
}

export function fakeURL() {
  const blobs = new Map();
  let n = 0;
  return {
    blobs,
    revoked: [],
    createObjectURL(blob) { const u = `blob:test/${++n}`; blobs.set(u, blob); return u; },
    revokeObjectURL(u) { this.revoked.push(u); blobs.delete(u); },
  };
}

function response(bytes, ok = true) {
  return {
    ok, status: ok ? 200 : 404,
    clone() { return response(bytes, ok); },
    async arrayBuffer() { return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength); },
    async blob() { return new FakeBlob([bytes]); },
    _bytes: bytes,
  };
}

/** fetch over an in-memory file table {url: bytes}. */
export function fakeFetch(files) {
  const f = async (url) => { f.calls.push(url); return files[url] ? response(files[url]) : response(new Uint8Array(0), false); };
  f.calls = [];
  return f;
}

export function fakeCaches() {
  const stores = new Map();
  const open = async (name) => {
    if (!stores.has(name)) {
      const m = new Map();
      stores.set(name, {
        _m: m,
        async match(url) { return m.has(url) ? response(m.get(url)) : undefined; },
        async put(url, res) { m.set(url, res._bytes || new Uint8Array(await res.arrayBuffer())); },
        async delete(url) { return m.delete(url); },
        async keys() { return [...m.keys()]; },
      });
    }
    return stores.get(name);
  };
  return { open, stores, async keys() { return [...stores.keys()]; } };
}

/** An <audio> double: durations come from WAV bytes (files table or blob). */
export class MockAudio {
  constructor({ clock, files, URL }) {
    this.clock = clock; this.files = files; this.URLs = URL;
    this._src = ""; this.currentTime = 0; this.duration = NaN; this.paused = true; this.playbackRate = 1;
    this.onended = null; this.onerror = null; this.ontimeupdate = null; this.onloadedmetadata = null;
    this.ticker = null; this.history = []; this.preload = "";
  }
  get src() { return this._src; }
  set src(v) {
    this.pause();
    this._src = v; this.currentTime = 0;
    let bytes = this.files[v];
    if (!bytes && this.URLs.blobs.has(v)) bytes = this.URLs.blobs.get(v).bytes();
    this.duration = bytes ? wavDuration(bytes) : null;
    this.history.push(v);
    if (this.duration != null) this.clock.setTimeout(() => { if (this._src === v && this.onloadedmetadata) this.onloadedmetadata({}); }, 0);
  }
  removeAttribute(n) { if (n === "src") this._src = ""; }
  play() {
    if (this.duration == null) {
      this.clock.setTimeout(() => { if (this.onerror) this.onerror({}); }, 0);
      const e = new Error("no source"); e.name = "NotSupportedError";
      return Promise.reject(e);
    }
    this.paused = false;
    if (this.ticker) this.clock.clearInterval(this.ticker);
    this.ticker = this.clock.setInterval(() => {
      this.currentTime = Math.min(this.duration, this.currentTime + 0.1 * this.playbackRate);
      if (this.ontimeupdate) this.ontimeupdate({});
      if (this.currentTime >= this.duration - 1e-9) {
        this.pause();
        if (this.onended) this.onended({});
      }
    }, 100);
    return Promise.resolve();
  }
  pause() { this.paused = true; if (this.ticker) { this.clock.clearInterval(this.ticker); this.ticker = null; } }
}

export class MemoryStorage {
  constructor() { this.m = new Map(); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
  keys() { return [...this.m.keys()]; }
}

export class FakeEventTarget {
  constructor() { this.l = new Map(); }
  addEventListener(t, fn) { if (!this.l.has(t)) this.l.set(t, new Set()); this.l.get(t).add(fn); }
  removeEventListener(t, fn) { const s = this.l.get(t); if (s) s.delete(fn); }
  dispatch(t, e = {}) { for (const fn of [...(this.l.get(t) || [])]) fn({ type: t, ...e }); }
}

export class FakeMediaSession {
  constructor() { this.handlers = {}; this.metadata = null; this.playbackState = "none"; }
  setActionHandler(a, fn) { if (fn) this.handlers[a] = fn; else delete this.handlers[a]; }
}

/** A complete env for AudioPlayer tests. */
export function makeEnv({ voices = [voice("Samantha (Enhanced)")], online = true, files = {}, synth: synthOpts = {} } = {}) {
  const clock = new FakeClock();
  const synth = new MockSynth(clock, { voices, ...synthOpts });
  const URL_ = fakeURL();
  const doc = new FakeEventTarget();
  doc.visibilityState = "visible";
  const win = new FakeEventTarget();
  const navigator = { onLine: online, language: "en-US", userAgent: "Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/130 Safari/537.36", mediaSession: new FakeMediaSession() };
  const audios = [];
  const env = {
    speechSynthesis: synth,
    Utterance: MockUtterance,
    createAudio: () => { const a = new MockAudio({ clock, files, URL: URL_ }); audios.push(a); return a; },
    caches: fakeCaches(),
    fetch: fakeFetch(files),
    storage: new MemoryStorage(),
    setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
    setInterval: clock.setInterval, clearInterval: clock.clearInterval,
    navigator, document: doc, window: win,
    URL: URL_, Blob: FakeBlob, crypto: globalThis.crypto,
    MediaMetadata: class { constructor(o) { Object.assign(this, o); } },
  };
  return { env, clock, synth, audios, doc, win, navigator, files };
}

// ---------------------------------------------------------------- DOM

class ClassList {
  constructor(el) { this.el = el; this.s = new Set(); }
  add(...c) { c.forEach((x) => this.s.add(x)); }
  remove(...c) { c.forEach((x) => this.s.delete(x)); }
  contains(c) { return this.s.has(c); }
  toggle(c, f) { const on = f === undefined ? !this.s.has(c) : f; if (on) this.s.add(c); else this.s.delete(c); return on; }
}

export class FakeNode extends FakeEventTarget {
  constructor(tag, doc) {
    super();
    this.tagName = tag.toUpperCase(); this.ownerDocument = doc; this.attrs = new Map(); this.childNodes = []; this.parentNode = null;
    this.classList = new ClassList(this); this._text = ""; this.hidden = false; this.disabled = false;
  }
  setAttribute(k, v) { if (k === "hidden") this.hidden = true; else if (k === "class") v.split(/\s+/).filter(Boolean).forEach((c) => this.classList.add(c)); else this.attrs.set(k, String(v)); }
  getAttribute(k) { return k === "class" ? [...this.classList.s].join(" ") : this.attrs.has(k) ? this.attrs.get(k) : null; }
  hasAttribute(k) { return this.attrs.has(k); }
  removeAttribute(k) { this.attrs.delete(k); }
  append(...nodes) { for (const n of nodes) { n.parentNode = this; this.childNodes.push(n); } }
  appendChild(n) { this.append(n); return n; }
  removeChild(n) { this.childNodes = this.childNodes.filter((x) => x !== n); n.parentNode = null; return n; }
  get firstChild() { return this.childNodes[0] || null; }
  get textContent() { return this.tagName === "#TEXT" ? this._text : this._text + this.childNodes.map((c) => c.textContent).join(""); }
  set textContent(v) { this.childNodes = []; this._text = String(v); }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument.body; }
  click() { this.dispatch("click"); }
  *walk() { for (const c of this.childNodes) { yield c; yield* c.walk(); } }
  matches(sel) {
    const parts = sel.match(/\[[^\]]+\]|\.[\w-]+/g) || [];
    return parts.every((p) => {
      if (p[0] === ".") return this.classList.contains(p.slice(1));
      const m = p.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/);
      if (!m) return false;
      if (m[2] === undefined) return this.attrs.has(m[1]);
      return this.getAttribute(m[1]) === m[2];
    });
  }
  querySelectorAll(sel) { return [...this.walk()].filter((n) => n.tagName !== "#TEXT" && n.matches(sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}

export function fakeDocument() {
  const doc = new FakeEventTarget();
  doc.createElement = (t) => new FakeNode(t, doc);
  doc.createTextNode = (s) => { const n = new FakeNode("#text", doc); n._text = s; return n; };
  doc.body = new FakeNode("body", doc);
  return doc;
}
