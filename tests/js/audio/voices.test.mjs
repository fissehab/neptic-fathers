import { test } from "node:test";
import assert from "node:assert/strict";
import { VoiceManager, rankVoices, clampRate, DEFAULT_RATE } from "../../../app/js/audio/voices.js";
import { FakeClock, MockSynth, MockUtterance, MemoryStorage, voice } from "./_helpers.mjs";

function mgr({ voices = [], online = true, storage = new MemoryStorage(), clock = new FakeClock() } = {}) {
  const synth = new MockSynth(clock, { voices });
  const env = { speechSynthesis: synth, Utterance: MockUtterance, storage, navigator: { onLine: online, language: "en-GB" },
    setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout };
  return { vm: new VoiceManager(env), env, synth, clock, storage };
}

const MAC = [
  voice("Fred", "en-US"),
  voice("Alex", "en-US"),
  voice("Samantha", "en-US", true, { default: true }),
  voice("Ava (Premium)", "en-US"),
  voice("Daniel (Enhanced)", "en-GB"),
  voice("Thomas", "fr-FR"),
  voice("Google US English", "en-US", false),
  voice("Microsoft Aria Online (Natural) - English (United States)", "en-US", false),
];

test("prefers premium and enhanced local English voices; never novelty or other languages", () => {
  const ranked = rankVoices(MAC, { online: true });
  assert.equal(ranked[0].name, "Ava (Premium)");
  assert.equal(ranked[1].name, "Daniel (Enhanced)");
  assert.ok(!ranked.some((v) => v.name === "Fred" || v.lang === "fr-FR"));
});

test("network voices are filtered out offline", () => {
  const ranked = rankVoices(MAC, { online: false });
  assert.ok(ranked.every((v) => v.localService !== false));
  const onlyNet = rankVoices([voice("Google US English", "en-US", false)], { online: false });
  assert.deepEqual(onlyNet, []);
});

test("Edge natural voices win online when no local enhanced voice exists", () => {
  const ranked = rankVoices([voice("Microsoft David - English (United States)", "en-US"),
    voice("Microsoft Aria Online (Natural) - English (United States)", "en-US", false)], { online: true });
  assert.match(ranked[0].name, /Natural/);
});

test("accepts en_US style language tags", () => {
  assert.equal(rankVoices([voice("Android", "en_US")]).length, 1);
});

test("voices arriving later through voiceschanged resolve ready()", async () => {
  const { vm, synth } = mgr();
  assert.equal(vm.availability(), "loading");
  let changed = 0;
  vm.onChange(() => { changed += 1; });
  const p = vm.ready(2000);
  synth.setVoices(MAC);
  const list = await p;
  assert.equal(list.length, MAC.length);
  assert.ok(changed >= 1);
  assert.equal(vm.best().name, "Ava (Premium)");
  assert.equal(vm.availability(), "ok");
});

test("ready() gives up after the timeout when voiceschanged never fires", async () => {
  const { vm, clock } = mgr();
  const p = vm.ready(1500);
  clock.tick(1500);
  assert.deepEqual(await p, []);
  vm.markLoaded();
  assert.equal(vm.availability(), "no-voice");
});

test("availability: no English voice; offline with network voices only; unsupported", () => {
  assert.equal(mgr({ voices: [voice("Thomas", "fr-FR")] }).vm.availability(), "no-voice");
  assert.equal(mgr({ voices: [voice("Google US English", "en-US", false)], online: false }).vm.availability(), "offline-network-only");
  assert.equal(mgr({ voices: [voice("Google US English", "en-US", false)], online: true }).vm.availability(), "ok");
  const vm = new VoiceManager({ speechSynthesis: null, Utterance: null, navigator: {} });
  assert.equal(vm.availability(), "unsupported");
});

test("setVoice and setRate persist under the neptic-fathers: stem", () => {
  const { vm, storage } = mgr({ voices: MAC });
  vm.setVoice("uri:Samantha");
  assert.equal(vm.current().name, "Samantha");
  assert.equal(vm.setRate(1.1), 1.1);
  assert.deepEqual(storage.keys().sort(), ["neptic-fathers:audio.rate", "neptic-fathers:audio.voice"]);
  const again = new VoiceManager(mgr({ voices: MAC, storage }).env);
  assert.equal(again.current().name, "Samantha");
  assert.equal(again.getRate(), 1.1);
  vm.setVoice(null);
  assert.equal(vm.current().name, "Ava (Premium)");
});

test("a saved voice that is unusable offline falls back to the best local voice", () => {
  const storage = new MemoryStorage();
  storage.setItem("neptic-fathers:audio.voice", "uri:Google US English");
  const { vm } = mgr({ voices: MAC, online: false, storage });
  assert.equal(vm.current().name, "Ava (Premium)");
});

test("rate defaults to a slightly slow 0.9 and is clamped", () => {
  assert.equal(DEFAULT_RATE, 0.9);
  assert.equal(mgr().vm.getRate(), 0.9);
  assert.equal(clampRate(5), 1.5);
  assert.equal(clampRate(0.1), 0.5);
  assert.equal(clampRate("x"), 0.9);
});

test("works with engines that only offer onvoiceschanged", async () => {
  const clock = new FakeClock();
  const synth = { voices: [], getVoices() { return this.voices; }, onvoiceschanged: null };
  const vm = new VoiceManager({ speechSynthesis: synth, Utterance: MockUtterance, navigator: { onLine: true },
    setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout });
  const p = vm.ready(2000);
  synth.voices = [voice("Karen", "en-AU")];
  synth.onvoiceschanged({});
  assert.equal((await p).length, 1);
});
