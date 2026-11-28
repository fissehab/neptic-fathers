import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { SpeechProvider, chunkText, MAX_CHUNK } from "../../../app/js/audio/SpeechProvider.js";
import { VoiceManager } from "../../../app/js/audio/voices.js";
import * as st from "../../../app/js/core/speechtext.js";
import { FakeClock, MockSynth, MockUtterance, MemoryStorage, voice, loadPronunciations } from "./_helpers.mjs";
import { makeContent } from "./_fixtures.mjs";

const pron = loadPronunciations();
beforeEach(() => st.configure({ content: makeContent(), pronunciations: pron }));

function setup({ voices = [voice("Samantha (Enhanced)")], synth: so = {}, ua = "Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/130 Safari/537.36" } = {}) {
  const clock = new FakeClock();
  const synth = new MockSynth(clock, { voices, ...so });
  const env = { speechSynthesis: synth, Utterance: MockUtterance, storage: new MemoryStorage(),
    navigator: { onLine: true, userAgent: ua },
    setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, setInterval: clock.setInterval, clearInterval: clock.clearInterval };
  const vm = new VoiceManager(env);
  const sp = new SpeechProvider({ env, voices: vm });
  const events = { segs: [], states: [], ended: 0 };
  const handlers = {
    onSegment: (s) => events.segs.push(`${s.block}:${s.seg}`),
    onState: (s) => events.states.push(s),
    onEnd: () => { events.ended += 1; },
  };
  return { clock, synth, sp, events, handlers };
}

const daySegs = (mode = "sayings") => st.segments({ kind: "day", id: "humility-07" }, mode);
const speechCount = (segs) => segs.filter((s) => s.kind === "speech").length;

test("reads sentence by sentence, in order, to the end", () => {
  const { clock, synth, sp, events, handlers } = setup();
  const segs = daySegs("full");
  sp.play(segs, { rate: 0.9, ...handlers });
  clock.tick(10 * 60 * 1000);
  assert.equal(events.ended, 1);
  assert.equal(synth.log.length, speechCount(segs));
  assert.deepEqual(synth.texts, segs.filter((s) => s.kind === "speech").map((s) => s.spoken));
  assert.equal(events.segs[0], "theme:0");
  assert.equal(events.segs.at(-1), "question:1");
  assert.deepEqual(events.states, ["playing", "idle"]);
  assert.equal(clock.pending(), 0, "no timers left");
});

test("the first speak() is synchronous (iOS tap rule)", () => {
  const { synth, sp, handlers } = setup();
  sp.play(daySegs(), { rate: 0.9, ...handlers });
  assert.equal(synth.log.length, 1);
  assert.equal(synth.log[0].text, "Today's theme: Humility.");
  assert.equal(synth.log[0].rate, 0.9);
  assert.equal(synth.log[0].voice, "Samantha (Enhanced)");
  assert.equal(synth.log[0].lang, "en-US");
});

test("pauses between sayings last 1.5 s scaled by 1/speed", () => {
  const { clock, synth, sp, handlers } = setup();
  sp.play(daySegs(), { rate: 0.75, ...handlers });
  clock.tick(10 * 60 * 1000);
  const i = synth.log.findIndex((x) => x.text.startsWith("The second saying"));
  const prev = synth.log[i - 1];
  const prevEnd = prev.at + (prev.text.length / 20) * 1000 / 0.75;
  assert.ok(Math.abs(synth.log[i].at - prevEnd - 1500 / 0.75) < 2, `gap ${synth.log[i].at - prevEnd}`);
});

test("pause cancels speech and timers; resume restarts the sentence", () => {
  const { clock, synth, sp, events, handlers } = setup();
  sp.play(daySegs(), { rate: 1, ...handlers });
  clock.tick(1000); // inside the first sentence
  sp.pause();
  assert.equal(sp.state, "paused");
  assert.ok(synth.cancels >= 1);
  assert.equal(clock.pending(), 0, "pause leaves no timers");
  const spoken = synth.log.length;
  clock.tick(60000);
  assert.equal(synth.log.length, spoken, "nothing speaks while paused");
  sp.resume();
  assert.equal(synth.log.at(-1).text, synth.log[spoken - 1].text, "same sentence again");
  clock.tick(10 * 60 * 1000);
  assert.equal(events.ended, 1);
});

test("pausing during a silent gap cancels the gap timer", () => {
  const { clock, synth, sp, handlers } = setup();
  const segs = daySegs();
  sp.play(segs, { rate: 1, ...handlers });
  // advance to just after the theme title ends (into the 1 s pause)
  const t = (segs[0].spoken.length + segs[1].spoken.length) / 20 * 1000;
  clock.tick(t + 200);
  assert.equal(sp.segments[sp.index].kind, "pause");
  sp.pause();
  assert.equal(clock.pending(), 0);
  const n = synth.log.length;
  clock.tick(5000);
  assert.equal(synth.log.length, n);
});

test("stop cancels everything and resets", () => {
  const { clock, synth, sp, events, handlers } = setup();
  sp.play(daySegs(), { rate: 1, ...handlers });
  clock.tick(500);
  sp.stop();
  assert.equal(sp.state, "idle");
  assert.equal(clock.pending(), 0);
  assert.equal(synth.speaking, false);
  assert.equal(events.ended, 0, "stop is not an end");
  const n = synth.log.length;
  clock.tick(60000);
  assert.equal(synth.log.length, n);
});

test("events of cancelled utterances never advance the queue", () => {
  const { clock, synth, sp, handlers } = setup();
  sp.play(daySegs(), { rate: 1, ...handlers });
  sp.jump(st.blockStarts(sp.segments)[2].index); // to s2
  clock.tick(60); // the 50 ms cancel gap
  assert.match(synth.log.at(-1).text, /^The second saying/);
  assert.equal(synth.log.length, 2, "the cancelled theme utterance did not trigger a second speak");
});

test("jump waits ~50 ms after cancel() before speaking", () => {
  const { clock, synth, sp, handlers } = setup();
  sp.play(daySegs(), { rate: 1, ...handlers });
  sp.jump(st.blockStarts(sp.segments)[1].index);
  assert.equal(synth.log.length, 1);
  clock.tick(49);
  assert.equal(synth.log.length, 1);
  clock.tick(2);
  assert.equal(synth.log.length, 2);
});

test("jumping while paused stays paused and reports the new position", () => {
  const { clock, synth, sp, events, handlers } = setup();
  sp.play(daySegs(), { rate: 1, ...handlers });
  sp.pause();
  sp.jump(st.blockStarts(sp.segments)[3].index);
  assert.equal(sp.state, "paused");
  assert.equal(events.segs.at(-1), "s3:0");
  clock.tick(5000);
  assert.equal(synth.log.length, 1);
  sp.resume();
  assert.match(synth.log.at(-1).text, /^The third saying/);
});

test("watchdog advances when onend never fires", () => {
  const { clock, synth, sp, events, handlers } = setup({ synth: { dropEnd: true } });
  const segs = daySegs();
  sp.play(segs, { rate: 1, ...handlers });
  clock.tick(30 * 60 * 1000);
  assert.equal(synth.log.length, speechCount(segs), "every sentence was still spoken");
  assert.equal(events.ended, 1);
  assert.equal(clock.pending(), 0);
});

test("a speak() that never starts is retried once, then skipped by the watchdog", () => {
  const { clock, synth, sp, events, handlers } = setup({ synth: { neverStart: true } });
  sp.play(daySegs(), { rate: 1, ...handlers });
  clock.tick(4100);
  assert.equal(synth.log.length, 2);
  assert.equal(synth.log[0].text, synth.log[1].text, "retried the same chunk");
  clock.tick(30 * 60 * 1000);
  assert.equal(events.ended, 1, "the queue still finishes");
});

test("long sentences are chunked at 200 characters or less", () => {
  const long = "Synthetic clause one, which goes on for a while; synthetic clause two, which also continues at length, and then clause three arrives, with more words after it, until finally we come to a clause four that keeps going and going without end, and a clause five.";
  const chunks = chunkText(long);
  assert.ok(long.length > MAX_CHUNK);
  assert.ok(chunks.every((c) => c.length <= MAX_CHUNK));
  assert.equal(chunks.join(" "), long);
  const { clock, synth, sp, events, handlers } = setup();
  sp.play([{ kind: "speech", block: "s1", seg: 0, spoken: long, display: long }], { rate: 1, ...handlers });
  clock.tick(60000);
  assert.equal(synth.log.length, chunks.length);
  assert.deepEqual(events.segs, ["s1:0"], "one highlight per sentence, not per chunk");
});

test("chunkText hard-splits text without spaces", () => {
  const s = "x".repeat(450);
  const c = chunkText(s);
  assert.deepEqual(c.map((x) => x.length), [200, 200, 50]);
});

test("Chrome keep-alive nudges network voices; not for local voices or Safari", () => {
  const net = voice("Google US English", "en-US", false);
  const long = [{ kind: "speech", block: "s1", seg: 0, spoken: "word ".repeat(39).trim(), display: "" }];
  let { clock, synth, sp, handlers } = setup({ voices: [net], synth: { charsPerSec: 5 } });
  sp.play(long, { rate: 1, ...handlers });
  clock.tick(25000);
  assert.ok(synth.pauses >= 2 && synth.resumes >= 2, `pauses ${synth.pauses}`);
  sp.stop();
  assert.equal(clock.pending(), 0);

  ({ clock, synth, sp, handlers } = setup({ synth: { charsPerSec: 5 } }));
  sp.play(long, { rate: 1, ...handlers });
  clock.tick(25000);
  assert.equal(synth.pauses, 0);

  ({ clock, synth, sp, handlers } = setup({ voices: [net], synth: { charsPerSec: 5 }, ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1" }));
  sp.play(long, { rate: 1, ...handlers });
  clock.tick(25000);
  assert.equal(synth.pauses, 0);
});

test("a Safari synth left paused is resumed before speaking", () => {
  const { synth, sp, handlers } = setup();
  synth.paused = true;
  sp.play(daySegs(), { rate: 1, ...handlers });
  assert.equal(synth.paused, false);
  assert.equal(synth.resumes, 1);
});

test("single saying: attribution then the sentences, then end", () => {
  const { clock, synth, sp, events, handlers } = setup();
  sp.play(st.segments({ kind: "saying", id: "ward-poemen-021" }), { rate: 1, ...handlers });
  clock.tick(60000);
  assert.equal(synth.log.length, 3);
  assert.match(synth.log[0].text, /^Abba Pee-men, from the Sayings of the Desert Fathers, saying twenty-one\.$/);
  assert.equal(events.ended, 1);
});

test("an engine that rejects the voice or the utterance never hangs the queue", () => {
  const { clock, synth, sp, events, handlers } = setup();
  const realSpeak = synth.speak.bind(synth);
  let calls = 0;
  synth.speak = (u) => { calls += 1; if (calls === 2) throw new Error("refused"); realSpeak(u); };
  class StrictUtterance extends MockUtterance {
    set voice(v) { if (v) throw new TypeError("not a SpeechSynthesisVoice"); }
    get voice() { return null; }
  }
  sp.env.Utterance = StrictUtterance;
  sp.play(daySegs(), { rate: 1, ...handlers });
  clock.tick(10 * 60 * 1000);
  assert.equal(events.ended, 1);
  assert.equal(synth.log.length, daySegs().filter((s) => s.kind === "speech").length - 1, "one refused chunk skipped");
  assert.equal(clock.pending(), 0);
});
