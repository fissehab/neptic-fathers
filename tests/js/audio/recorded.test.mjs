import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { AudioPlayer } from "../../../app/js/audio/AudioPlayer.js";
import { buildPlaylist, sourcesFor, hasRecording, normaliseCues, cueMismatch } from "../../../app/js/audio/RecordedProvider.js";
import { silentWav } from "../../../app/js/audio/cache.js";
import * as st from "../../../app/js/core/speechtext.js";
import { makeEnv, toneWav, wavDuration, flush, loadPronunciations } from "./_helpers.mjs";
import { makeContent, addFiveDay, FIVE_DAY, FIVE_IDS } from "./_fixtures.mjs";

const BASE = "https://example.test/neptic-fathers/";
const pron = loadPronunciations();

// Tone files are generated on disk, then served by the fake fetch.
const dir = mkdtempSync(path.join(tmpdir(), "nf-audio-"));
process.on("exit", () => rmSync(dir, { recursive: true, force: true }));

function toneFile(name, seconds, freq) {
  const p = path.join(dir, name);
  writeFileSync(p, toneWav(seconds, { freq }));
  const bytes = new Uint8Array(readFileSync(p));
  return { bytes, sha256: createHash("sha256").update(bytes).digest("hex") };
}

/** Evenly spaced cues for the given blocks' current segments. */
function cuesFor(segs, blocks, seconds, withBlock = false) {
  const list = segs.filter((s) => s.kind === "speech" && blocks.includes(s.block));
  return list.map((s, i) => (withBlock ? { block: s.block, seg: s.seg, t: +(i * seconds / list.length).toFixed(3) }
    : { seg: s.seg, t: +(i * seconds / list.length).toFixed(3) }));
}

function recordedContent({ s3Missing = true, notes = true } = {}) {
  const content = makeContent();
  st.configure({ content, pronunciations: pron });
  const full = st.segments({ kind: "day", id: "humility-07" }, "full");
  const files = {};
  const add = (rel, seconds, freq) => {
    const f = toneFile(path.basename(rel), seconds, freq);
    files[BASE + rel] = f.bytes;
    return { src: rel, sha256: f.sha256, duration: seconds, voice: "test-tone" };
  };
  const intro = add("audio/humility-07-intro.11111111.wav", 1.0, 330);
  intro.cues = cuesFor(full, ["theme"], 1.0);
  const s1 = add("audio/ward-poemen-021.22222222.wav", 1.5, 440);
  s1.cues = cuesFor(full, ["s1"], 1.5);
  content.days["humility-07"].audio.intro = intro;
  content.sayings["ward-poemen-021"].audio = s1;
  // s2 has no file: device voice. s3 names a file that is not on the server.
  if (s3Missing) {
    content.sayings["unseen-warfare-1-13-p0060"].audio = { src: "audio/unseen-warfare-1-13-p0060.33333333.wav", sha256: "0".repeat(64),
      duration: 1, voice: "test-tone", cues: cuesFor(full, ["s3"], 1) };
  }
  if (notes) {
    const n = add("audio/humility-07-notes.44444444.wav", 3.0, 550);
    n.cues = cuesFor(full, ["context", "meditation", "question"], 3.0);
    content.days["humility-07"].audio.notes = n;
  }
  return { content, files, full };
}

function player({ content, files, online = true, voices } = {}) {
  const h = makeEnv({ files, online, ...(voices ? { voices } : {}) });
  const p = new AudioPlayer({ env: h.env, content, pronunciations: pron, base: BASE });
  const log = { segs: [], states: [] };
  p.on("segment", (e) => log.segs.push(`${e.block}:${e.seg}`));
  p.on("state", (e) => log.states.push(e.state));
  return { p, log, ...h };
}

async function run(h, ms, step = 50) {
  for (let t = 0; t < ms; t += step) { h.clock.tick(step); await flush(2); }
}

test("the generated tone file is a valid WAV of the stated length", () => {
  const f = toneFile("check.wav", 2.5, 440);
  assert.equal(wavDuration(f.bytes), 2.5);
  assert.equal(wavDuration(silentWav(1500)), 1.5);
});

test("sources and playlists: files where they exist, device voice elsewhere", () => {
  const { content, full } = recordedContent();
  const t = { kind: "day", id: "humility-07" };
  assert.ok(hasRecording(t, "sayings", content));
  assert.deepEqual(Object.keys(sourcesFor(t, "sayings", content)).sort(), ["s1", "s3", "theme"]);
  assert.deepEqual(Object.keys(sourcesFor(t, "full", content)).sort(), ["context", "meditation", "question", "s1", "s3", "theme"]);

  const items = buildPlaylist(t, "full", full, content, BASE);
  assert.deepEqual(items.map((i) => i.type + (i.blocks ? `(${i.blocks.join(",")})` : "")),
    ["file(theme)", "gap", "file(s1)", "gap", "speech", "gap", "file(s3)", "gap", "file(context,meditation,question)"]);
  assert.equal(items[0].src, BASE + "audio/humility-07-intro.11111111.wav");
  assert.deepEqual(items.filter((i) => i.type === "gap").map((g) => g.ms), [1000, 1500, 1500, 1500]);
  const speech = items[4];
  assert.deepEqual([...new Set(speech.segments.filter((s) => s.kind === "speech").map((s) => s.block))], ["s2"]);
  assert.ok(speech.segments.some((s) => s.kind === "pause"), "the pause after the lead stays inside the speech item");

  const sayingsOnly = buildPlaylist(t, "sayings", st.segments(t, "sayings"), content, BASE);
  assert.equal(sayingsOnly.at(-1).type, "file");
  assert.deepEqual(sayingsOnly.at(-1).blocks, ["s3"]);

  const single = buildPlaylist({ kind: "saying", id: "ward-poemen-021" }, "saying", st.segments({ kind: "saying", id: "ward-poemen-021" }), content, BASE);
  assert.deepEqual(single.map((i) => i.type), ["file"]);
  assert.equal(hasRecording({ kind: "saying", id: "isaac-hom-064-12" }, "saying", content), false);
});

test("cues: blocks inferred in notes files; mismatches reported for the build", () => {
  const { content, full } = recordedContent();
  const notes = content.days["humility-07"].audio.notes;
  const cues = normaliseCues(notes, ["context", "meditation", "question"]);
  assert.deepEqual([...new Set(cues.map((c) => c.block))], ["context", "meditation", "question"]);
  assert.deepEqual(cueMismatch(notes, full, ["context", "meditation", "question"]), []);
  const short = { ...notes, cues: notes.cues.slice(0, -1) };
  assert.deepEqual(cueMismatch(short, full, ["context", "meditation", "question"]), ["question: 1 cues for 2 segments"]);
  const explicit = { cues: cuesFor(full, ["context", "meditation", "question"], 3, true) };
  assert.deepEqual(cueMismatch(explicit, full, ["context", "meditation", "question"]), []);
});

test("full lesson plays the playlist: cues drive highlights, gaps are silent files, missing parts use the device voice", async () => {
  const rc = recordedContent();
  const h = player(rc);
  h.p.play({ kind: "day", id: "humility-07" }, "full");
  assert.equal(h.p.provider, h.p.recorded);
  await run(h, 120000);
  assert.equal(h.p.state, "idle");
  assert.equal(h.log.states.at(-1), "idle");

  // every segment of the lesson was highlighted once, in order
  const want = rc.full.filter((s) => s.kind === "speech").map((s) => `${s.block}:${s.seg}`);
  assert.deepEqual(h.log.segs, want);

  // the device voice read only s2 and the s3 fallback (its file is missing)
  const spokenBlocks = h.synth.texts.map((t) => (/^The second saying/.test(t) ? "s2" : /^The third saying/.test(t) ? "s3" : null)).filter(Boolean);
  assert.deepEqual(spokenBlocks, ["s2", "s3"]);
  assert.ok(!h.synth.texts.some((t) => /^Today's theme|^Context|^For Meditation/.test(t)));

  // one <audio> element, reused (iOS unlock), with silent gaps in between
  assert.equal(h.audios.length, 1);
  const hist = h.audios[0].history;
  assert.ok(hist.filter((u) => u.startsWith("blob:")).length >= 4, "primer and gaps are silent blobs");
  assert.ok(hist.includes(BASE + "audio/humility-07-intro.11111111.wav"));
  assert.ok(hist.includes(BASE + "audio/humility-07-notes.44444444.wav"));
  assert.equal(h.clock.pending(), 0);
});

test("files are cached on demand and verified by sha256", async () => {
  const rc = recordedContent();
  const h = player(rc);
  h.p.play({ kind: "saying", id: "ward-poemen-021" });
  await run(h, 5000);
  const cache = await h.env.caches.open("neptic-fathers-audio-v1");
  assert.deepEqual(await cache.keys(), [BASE + "audio/ward-poemen-021.22222222.wav"]);
  // a file whose hash does not match is not cached
  const ok = await h.p.cache.store(BASE + "audio/unseen-warfare-1-13-p0060.33333333.wav", "0".repeat(64));
  assert.equal(ok, false);
  rc.files[BASE + "bad.wav"] = toneWav(0.5);
  assert.equal(await h.p.cache.store(BASE + "bad.wav", "f".repeat(64)), false);
  assert.equal((await cache.keys()).length, 1);
  assert.deepEqual(await h.env.caches.keys(), ["neptic-fathers-audio-v1"], "only the stem-named cache");
});

test("offline: cached files play from blob URLs; uncached ones fall back to the device voice", async () => {
  const rc = recordedContent();
  const h = player(rc);
  await h.p.download({ kind: "saying", id: "ward-poemen-021" });
  h.navigator.onLine = false;
  delete rc.files[BASE + "audio/ward-poemen-021.22222222.wav"]; // the network copy is gone
  h.p.play({ kind: "saying", id: "ward-poemen-021" });
  await run(h, 5000);
  assert.deepEqual(h.log.segs, ["s1:0", "s1:1", "s1:2"]);
  assert.equal(h.synth.log.length, 0, "the device voice was not needed");
  assert.ok(h.audios[0].history.at(-1).startsWith("blob:"));
  assert.ok(await h.p.recordedOffline({ kind: "saying", id: "ward-poemen-021" }, "saying"));

  // the intro is not cached: offline, the theme is read by the device voice
  h.log.segs.length = 0;
  h.p.play({ kind: "day", id: "humility-07" }, "sayings");
  await run(h, 2000);
  assert.equal(h.synth.log[0].text, "Today's theme: Humility.");
  h.p.stop();
});

test("a fully recorded and cached day is playable with no device voice", async () => {
  const rc = recordedContent({ s3Missing: false });
  const content = rc.content;
  // give s2 and s3 files too
  for (const [id, block] of [["isaac-hom-064-12", "s2"], ["unseen-warfare-1-13-p0060", "s3"]]) {
    const f = toneFile(`${id}.wav`, 1, 600);
    rc.files[BASE + `audio/${id}.wav`] = f.bytes;
    content.sayings[id].audio = { src: `audio/${id}.wav`, sha256: f.sha256, cues: cuesFor(rc.full, [block], 1) };
  }
  const h = player({ ...rc, voices: [] });
  const t = { kind: "day", id: "humility-07" };
  assert.equal((await (async () => { const p = h.p.ready(t, "full", 10); h.clock.tick(10); return p; })()).state, "ok");
  await h.p.download(t, "full");
  h.navigator.onLine = false;
  assert.equal(await h.p.recordedOffline(t, "full"), true);
  h.p.play(t, "full");
  await run(h, 60000);
  assert.equal(h.synth.log.length, 0);
  assert.equal(h.log.segs.length, rc.full.filter((s) => s.kind === "speech").length);
});

test("next and previous section move across files and speech", async () => {
  const rc = recordedContent();
  const h = player(rc);
  h.p.play({ kind: "day", id: "humility-07" }, "full");
  await run(h, 300);
  assert.equal(h.p.position.block, "theme");
  h.p.next();
  await run(h, 200);
  assert.equal(h.p.position.block, "s1");
  h.p.next();
  await run(h, 200);
  assert.equal(h.p.position.block, "s2");
  assert.match(h.synth.log.at(-1).text, /^The second saying/);
  h.p.next(); h.p.next();
  await run(h, 300);
  assert.equal(h.p.position.block, "context");
  h.p.next();
  await run(h, 300);
  assert.equal(h.p.position.block, "meditation");
  assert.ok(h.audios[0].currentTime >= 0.9, "seeked into the notes file");
  h.p.prev();
  await run(h, 200);
  assert.equal(h.p.position.block, "context");
  h.p.stop();
  assert.equal(h.clock.pending(), 0);
});

test("pause and resume inside a file keep the position", async () => {
  const rc = recordedContent();
  const h = player(rc);
  h.p.play({ kind: "saying", id: "ward-poemen-021" });
  await run(h, 700);
  h.p.pause();
  assert.equal(h.p.state, "paused");
  const t = h.audios[0].currentTime;
  await run(h, 3000);
  assert.equal(h.audios[0].currentTime, t);
  h.p.resume();
  await run(h, 200);
  assert.ok(h.audios[0].currentTime > t);
  await run(h, 3000);
  assert.equal(h.p.state, "idle");
});

test("recorded audio keeps playing when the page is hidden; pagehide stops it", async () => {
  const rc = recordedContent();
  const h = player(rc);
  h.p.play({ kind: "saying", id: "ward-poemen-021" });
  await run(h, 300);
  h.doc.visibilityState = "hidden";
  h.doc.dispatch("visibilitychange");
  assert.equal(h.p.state, "playing");
  h.win.dispatch("pagehide");
  assert.equal(h.p.state, "idle");
  assert.equal(h.audios[0].paused, true);
});

test("Media Session: metadata and handlers while playing, cleared on stop", async () => {
  const rc = recordedContent();
  const h = player(rc);
  const ms = h.navigator.mediaSession;
  h.p.play({ kind: "day", id: "humility-07" }, "sayings");
  await run(h, 300);
  assert.equal(ms.metadata.title, "A Synthetic Test Title");
  assert.equal(ms.metadata.album, "Humility · The Neptic Fathers");
  assert.equal(ms.playbackState, "playing");
  ms.handlers.pause();
  assert.equal(h.p.state, "paused");
  assert.equal(ms.playbackState, "paused");
  ms.handlers.play();
  assert.equal(h.p.state, "playing");
  ms.handlers.nexttrack();
  await run(h, 200);
  assert.equal(h.p.position.block, "s1");
  ms.handlers.stop();
  assert.equal(h.p.state, "idle");
  assert.equal(ms.metadata, null);
  assert.deepEqual(Object.keys(ms.handlers), []);
});

test("a file that fails to load falls back to the device voice for that part", async () => {
  const rc = recordedContent();
  const h = player(rc);
  h.p.play({ kind: "saying", id: "unseen-warfare-1-13-p0060" });
  await run(h, 30000);
  assert.equal(h.synth.log.length, 3);
  assert.match(h.synth.log[0].text, /^From Unseen Warfare, edited by/);
  assert.equal(h.p.state, "idle");
});

// A five-saying day (Addendum H): files for the intro, s1, s3, s5 and the notes; s2 and s4 use the device voice.
function recordedFive() {
  const content = addFiveDay(makeContent());
  st.configure({ content, pronunciations: pron });
  const full = st.segments({ kind: "day", id: FIVE_DAY }, "full");
  const files = {};
  const add = (rel, seconds, freq, blocks) => {
    const f = toneFile(path.basename(rel), seconds, freq);
    files[BASE + rel] = f.bytes;
    return { src: rel, sha256: f.sha256, duration: seconds, voice: "test-tone", cues: cuesFor(full, blocks, seconds) };
  };
  content.days[FIVE_DAY].audio.intro = add(`audio/${FIVE_DAY}-intro.55555555.wav`, 1.0, 330, ["theme"]);
  [0, 2, 4].forEach((i) => {
    content.sayings[FIVE_IDS[i]].audio = add(`audio/${FIVE_IDS[i]}.6666666${i}.wav`, 1.5, 440 + 20 * i, [`s${i + 1}`]);
  });
  content.days[FIVE_DAY].audio.notes = add(`audio/${FIVE_DAY}-notes.77777777.wav`, 3.0, 550, ["context", "meditation", "question"]);
  return { content, files, full };
}

test("five-saying day: sources and playlist cover s1..s5, gaps between all five", () => {
  const { content, full } = recordedFive();
  const t = { kind: "day", id: FIVE_DAY };
  assert.deepEqual(Object.keys(sourcesFor(t, "sayings", content)).sort(), ["s1", "s3", "s5", "theme"]);
  const items = buildPlaylist(t, "full", full, content, BASE);
  assert.deepEqual(items.map((i) => i.type + (i.blocks ? `(${i.blocks.join(",")})` : "")),
    ["file(theme)", "gap", "file(s1)", "gap", "speech", "gap", "file(s3)", "gap", "speech", "gap", "file(s5)", "gap",
      "file(context,meditation,question)"]);
  assert.deepEqual(items.filter((i) => i.type === "gap").map((g) => g.ms), [1000, 1500, 1500, 1500, 1500, 1500]);
  const sayingsOnly = buildPlaylist(t, "sayings", st.segments(t, "sayings"), content, BASE);
  assert.deepEqual(sayingsOnly.at(-1).blocks, ["s5"]);
});

test("five-saying day: the full lesson plays every segment in order; the device voice reads s2 and s4", async () => {
  const rc = recordedFive();
  const h = player(rc);
  h.p.play({ kind: "day", id: FIVE_DAY }, "full");
  await run(h, 150000);
  assert.equal(h.p.state, "idle");
  const want = rc.full.filter((s) => s.kind === "speech").map((s) => `${s.block}:${s.seg}`);
  assert.deepEqual(h.log.segs, want);
  assert.ok(want.some((k) => k.startsWith("s5:")));
  const spoken = h.synth.texts.map((t) => (/^The second saying/.test(t) ? "s2" : /^The fourth saying/.test(t) ? "s4" : null)).filter(Boolean);
  assert.deepEqual(spoken, ["s2", "s4"]);
  assert.ok(h.audios[0].history.includes(BASE + `audio/${FIVE_IDS[4]}.66666664.wav`));
});
