// RecordedProvider.js — plays recorded files as playlists (DESIGN §5.11).
//
// A day's playlist is assembled from per-saying files and the day's `intro`
// (theme) and `notes` (context, meditation, question) files, with silent gaps
// between them; a single saying plays its own file. Nothing is stored twice.
// Any part with no file, or whose file fails to load, falls back to the
// device voice for that part only.
//
// Audio records (frozen schema): {src, sha256, duration, voice, cues: [{seg, t}]}
// Cues give, for each speech segment of the block(s) the file covers, the time
// in seconds where it starts. In a notes file, cues may carry `block`; when
// they do not, a cue whose seg restarts at 0 begins the next block.
//
// Gaps are played as short silent WAV files through the same <audio> element,
// so playback continues on a locked screen without JavaScript timers.

import { AudioCache, silentWav } from "./cache.js";
import { DEFAULT_RATE } from "./voices.js";
import { lookupIn } from "../core/speechtext.js";
import { SAYING_BLOCKS, MAX_SAYINGS } from "../core/roles.js";

const NOTE_BLOCKS = ["context", "meditation", "question"];


function validAudio(a) {
  return !!(a && typeof a === "object" && a.src);
}

/** Which recorded file, if any, covers each block of the target. */
export function sourcesFor(target, mode, content) {
  const out = {};
  if (!content) return out;
  if (target.kind === "saying") {
    const s = lookupIn(content, "sayings", target.id);
    if (s && validAudio(s.audio)) out.saying = s.audio;
    return out;
  }
  const day = lookupIn(content, "days", target.id);
  if (!day) return out;
  const audio = day.audio || {};
  if (validAudio(audio.intro)) out.theme = audio.intro;
  (day.sayings || []).slice(0, MAX_SAYINGS).forEach((r, i) => {
    const s = lookupIn(content, "sayings", r.id || r);
    if (s && validAudio(s.audio)) out[SAYING_BLOCKS[i]] = s.audio;
  });
  if (mode === "full" && validAudio(audio.notes)) for (const b of NOTE_BLOCKS) out[b] = audio.notes;
  return out;
}

export function hasRecording(target, mode, content) {
  return Object.keys(sourcesFor(target, mode, content)).length > 0;
}

/** Normalises cues to [{block, seg, t}] for the blocks a file covers. */
export function normaliseCues(audio, blocks) {
  const cues = Array.isArray(audio.cues) ? audio.cues : [];
  let bi = 0;
  let prevSeg = -1;
  return cues.map((c) => {
    let block = c.block;
    if (!block) {
      if (c.seg <= prevSeg && bi < blocks.length - 1) bi += 1;
      block = blocks[bi];
    } else {
      const k = blocks.indexOf(block);
      if (k >= 0) bi = k;
    }
    prevSeg = c.seg;
    return { block, seg: Number(c.seg), t: Number(c.t) };
  }).sort((a, b) => a.t - b.t);
}

/** Cue problems for a file against the current segments: the build fails on
 * any (AUDIO_UPGRADE.md). Returns [] when the cues match. */
export function cueMismatch(audio, segs, blocks) {
  const problems = [];
  const cues = normaliseCues(audio, blocks);
  for (const b of blocks) {
    const want = segs.filter((s) => s.kind === "speech" && s.block === b).length;
    const got = cues.filter((c) => c.block === b).length;
    if (want !== got) problems.push(`${b}: ${got} cues for ${want} segments`);
  }
  return problems;
}

function blockOfSeg(seg, target) {
  return target.kind === "saying" ? "saying" : seg.block;
}

/** Playlist items: {type:"file", src, sha256, blocks, cues} | {type:"speech",
 * segments} | {type:"gap", ms}. `base` resolves relative src paths. */
export function buildPlaylist(target, mode, segs, content, base) {
  const sources = sourcesFor(target, mode, content);
  const srcOf = (seg) => sources[blockOfSeg(seg, target)] || null;
  const items = [];
  const resolveUrl = (src) => {
    try { return base ? new URL(src, base).href : src; } catch { return src; }
  };
  const nextSpeech = (i) => { for (let j = i + 1; j < segs.length; j++) if (segs[j].kind === "speech") return segs[j]; return null; };
  let cur = null;
  segs.forEach((seg, i) => {
    if (seg.kind === "pause") {
      const nxt = nextSpeech(i);
      if (!cur || !nxt) return;
      const a = srcOf(nxt);
      if (cur.type === "file" && a && a === cur.audio) return; // the gap is inside the file
      if (cur.type === "speech" && !a) { cur.segments.push(seg); return; }
      items.push({ type: "gap", ms: seg.ms });
      cur = null;
      return;
    }
    const a = srcOf(seg);
    if (a) {
      if (cur && cur.type === "file" && cur.audio === a) {
        if (!cur.blocks.includes(seg.block)) cur.blocks.push(seg.block);
        cur.segments.push(seg);
        return;
      }
      cur = { type: "file", audio: a, src: resolveUrl(a.src), sha256: a.sha256 || null, blocks: [seg.block], segments: [seg] };
      items.push(cur);
      return;
    }
    if (!cur || cur.type !== "speech") { cur = { type: "speech", segments: [] }; items.push(cur); }
    cur.segments.push(seg);
  });
  for (const it of items) if (it.type === "file") it.cues = normaliseCues(it.audio, it.blocks);
  return items;
}

export class RecordedProvider {
  /**
   * @param {object} o
   * @param {object} o.env
   * @param {SpeechProvider} o.speech   fallback for parts with no file
   * @param {string|URL} [o.base]       site root for relative src paths
   */
  constructor({ env, speech, base = null, cache = null }) {
    this.env = env;
    this.speech = speech;
    this.base = base;
    this.cache = cache || new AudioCache(env);
    this.state = "idle";
    this.items = [];
    this.itemIndex = 0;
    this.gen = 0;
    this.audio = null;
    this.handlers = {};
    this.rate = DEFAULT_RATE;
    this.cueIndex = -1;
    this.pending = null; // {item, offset} to start from on resume
    this.gapTimer = null;
    this.silence = new Map();
  }

  supported() {
    return typeof this.env.createAudio === "function";
  }

  _el() {
    if (!this.audio) {
      this.audio = this.env.createAudio();
      try { this.audio.preload = "auto"; } catch { /* ignore */ }
    }
    return this.audio;
  }

  playbackRate() {
    return Math.min(2, Math.max(0.5, this.rate / DEFAULT_RATE));
  }

  /** Starts a playlist. Synchronously primes the <audio> element inside the
   * user's tap, so iOS lets later files play. */
  play(items, { rate = DEFAULT_RATE, onSegment, onState, onEnd } = {}) {
    this._halt();
    this.items = items;
    this.rate = rate;
    this.handlers = { onSegment, onState, onEnd };
    this.itemIndex = 0;
    this.pending = null;
    this._prime();
    this._setState("playing");
    this._startItem(0, 0);
  }

  pause() {
    if (this.state !== "playing") return;
    const it = this.items[this.itemIndex];
    if (it && it.type === "speech") this.speech.pause();
    else if (this.audio) {
      this.pending = { item: this.itemIndex, offset: it && it.type === "file" ? this.audio.currentTime || 0 : 0 };
      this.gen += 1;
      this._clearGapTimer();
      try { this.audio.pause(); } catch { /* ignore */ }
    }
    this._setState("paused");
  }

  resume() {
    if (this.state !== "paused") return;
    this._setState("playing");
    const it = this.items[this.itemIndex];
    if (it && it.type === "speech" && !this.pending) { this.speech.resume(); return; }
    const p = this.pending || { item: this.itemIndex, offset: 0 };
    this.pending = null;
    const el = this._el();
    const sameFile = it && it.type === "file" && p.item === this.itemIndex && el.src;
    if (sameFile && this.loadedItem === p.item) {
      this.gen += 1;
      this._bind(it, this.gen);
      this._playEl(it, this.gen);
      return;
    }
    this._startItem(p.item, p.offset);
  }

  stop() {
    const was = this.state;
    this._halt();
    this.items = [];
    this.cache.release();
    if (was !== "idle") this._setState("idle");
  }

  setRate(rate) {
    this.rate = rate;
    if (this.audio) {
      try { this.audio.playbackRate = this.playbackRate(); } catch { /* ignore */ }
    }
    if (this.speech) this.speech.setRate(rate);
  }

  /** Block starts across the playlist: [{item, block, offset}] where offset
   * is seconds into a file, or a segment index inside a speech item. */
  starts() {
    const out = [];
    this.items.forEach((it, i) => {
      if (it.type === "file") {
        for (const b of it.blocks) {
          const cue = it.cues.find((c) => c.block === b);
          out.push({ item: i, block: b, offset: cue ? cue.t : 0 });
        }
      } else if (it.type === "speech") {
        let last = null;
        it.segments.forEach((s, k) => {
          if (s.kind === "speech" && s.block !== last) { out.push({ item: i, block: s.block, offset: k }); last = s.block; }
        });
      }
    });
    return out;
  }

  /** Moves to a block start (from starts()). */
  jumpTo(start) {
    if (!start) return;
    const playing = this.state === "playing";
    this._halt();
    this.itemIndex = start.item;
    const it = this.items[start.item];
    const seg = it.type === "file"
      ? it.segments.find((s) => s.block === start.block)
      : it.segments[start.offset];
    if (!playing) {
      this.pending = { item: start.item, offset: start.offset };
      if (seg) this._emit(seg);
      return;
    }
    this._startItem(start.item, start.offset);
  }

  // ---- internals ---------------------------------------------------------

  _setState(s) {
    this.state = s;
    if (this.handlers.onState) this.handlers.onState(s);
  }

  _emit(seg) {
    if (this.handlers.onSegment) this.handlers.onSegment(seg);
  }

  _halt() {
    this.gen += 1;
    this._clearGapTimer();
    if (this.audio) {
      try { this.audio.pause(); } catch { /* ignore */ }
    }
    if (this.speech && this.speech.state !== "idle") this.speech.stop();
    this.cueIndex = -1;
    this.loadedItem = -1;
  }

  _clearGapTimer() {
    if (this.gapTimer != null) { this.env.clearTimeout(this.gapTimer); this.gapTimer = null; }
  }

  _silenceUrl(ms) {
    const { Blob, URL } = this.env;
    if (!Blob || !URL || typeof URL.createObjectURL !== "function") return null;
    const key = Math.round(ms);
    if (!this.silence.has(key)) {
      this.silence.set(key, URL.createObjectURL(new Blob([silentWav(key)], { type: "audio/wav" })));
    }
    return this.silence.get(key);
  }

  _prime() {
    const el = this._el();
    const u = this._silenceUrl(60);
    if (!u) return;
    try {
      el.src = u;
      const p = el.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch { /* ignore */ }
  }

  _finish() {
    this._halt();
    this.items = [];
    this._setState("idle");
    if (this.handlers.onEnd) this.handlers.onEnd();
  }

  _next() {
    this._startItem(this.itemIndex + 1, 0);
  }

  _startItem(i, offset) {
    if (this.state !== "playing") return;
    if (i >= this.items.length) { this._finish(); return; }
    this.itemIndex = i;
    this.gen += 1;
    const gen = this.gen;
    this.cueIndex = -1;
    const it = this.items[i];
    if (it.type === "gap") this._playGap(it, gen);
    else if (it.type === "speech") this._playSpeech(it, offset || 0, gen);
    else this._playFile(it, offset || 0, gen);
  }

  _playGap(it, gen) {
    const ms = it.ms / Math.max(0.1, this.rate);
    const el = this._el();
    const url = this._silenceUrl(ms * this.playbackRate());
    if (!url) {
      this.gapTimer = this.env.setTimeout(() => { this.gapTimer = null; if (gen === this.gen) this._next(); }, ms);
      return;
    }
    el.onended = () => { if (gen === this.gen) this._next(); };
    el.onerror = () => { if (gen === this.gen) this._next(); };
    el.ontimeupdate = null;
    el.onloadedmetadata = null;
    el.src = url;
    try { el.playbackRate = this.playbackRate(); } catch { /* ignore */ }
    const p = el.play();
    if (p && typeof p.catch === "function") p.catch(() => { if (gen === this.gen) this._next(); });
  }

  _playSpeech(it, startIndex, gen) {
    if (!this.speech || !this.speech.supported()) {
      // No device voice: skip the parts without a file.
      if (gen === this.gen) this._next();
      return;
    }
    this.speech.play(it.segments, {
      rate: this.rate,
      startIndex,
      onSegment: (seg) => { if (gen === this.gen) this._emit(seg); },
      onEnd: () => { if (gen === this.gen) this._next(); },
    });
  }

  _fallback(it, gen) {
    if (gen !== this.gen) return;
    const i = this.items.indexOf(it);
    if (i < 0) return;
    const replacement = { type: "speech", segments: it.segments, fallbackFor: it.src };
    this.items[i] = replacement;
    this._startItem(i, 0);
  }

  _bind(it, gen) {
    const el = this._el();
    el.onended = () => { if (gen === this.gen) this._next(); };
    el.onerror = () => this._fallback(it, gen);
    el.ontimeupdate = () => { if (gen === this.gen) this._cue(it, el.currentTime || 0); };
  }

  _playEl(it, gen) {
    const el = this._el();
    try { el.playbackRate = this.playbackRate(); el.preservesPitch = true; } catch { /* ignore */ }
    let p;
    try { p = el.play(); } catch (e) { p = Promise.reject(e); }
    if (p && typeof p.then === "function") {
      p.then(() => { if (gen === this.gen) this._cue(it, el.currentTime || 0); }, (e) => {
        if (gen !== this.gen) return;
        if (e && e.name === "NotAllowedError") {
          // The browser wants a tap: wait in the paused state.
          this.pending = { item: this.items.indexOf(it), offset: el.currentTime || 0 };
          this._setState("paused");
          return;
        }
        if (e && e.name === "AbortError") return;
        this._fallback(it, gen);
      });
    }
  }

  _playFile(it, offset, gen) {
    this.cache.resolve(it.src, it.sha256).then((r) => {
      if (gen !== this.gen) return;
      if (!r) { this._fallback(it, gen); return; } // offline and not cached
      const el = this._el();
      this._bind(it, gen);
      el.onloadedmetadata = () => {
        if (gen !== this.gen) return;
        if (offset > 0) { try { el.currentTime = offset; } catch { /* ignore */ } }
        this.loadedItem = this.items.indexOf(it);
      };
      el.src = r.url;
      if (offset > 0) { try { el.currentTime = offset; } catch { /* ignore */ } }
      this._playEl(it, gen);
    }, () => this._fallback(it, gen));
  }

  _cue(it, t) {
    const cues = it.cues || [];
    let k = -1;
    for (let j = 0; j < cues.length; j++) { if (cues[j].t <= t + 0.05) k = j; else break; }
    if (k < 0 && cues.length) k = 0;
    if (k === this.cueIndex || k < 0) return;
    this.cueIndex = k;
    const c = cues[k];
    const seg = it.segments.find((s) => s.block === c.block && s.seg === c.seg)
      || { kind: "speech", block: c.block, seg: c.seg, display: null, spoken: "" };
    this._emit(seg);
  }

  /** Downloads every file of a playlist for offline use. */
  async download(items) {
    const files = items.filter((x) => x.type === "file");
    const results = await Promise.all(files.map((f) => this.cache.store(f.src, f.sha256)));
    return results.every(Boolean);
  }
}
