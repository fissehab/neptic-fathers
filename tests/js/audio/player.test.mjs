import { test } from "node:test";
import assert from "node:assert/strict";
import { AudioPlayer, NOTES } from "../../../app/js/audio/AudioPlayer.js";
import { createListenUI } from "../../../app/js/ui/player.js";
import { makeEnv, fakeDocument, flush, voice, loadPronunciations } from "./_helpers.mjs";
import { makeContent } from "./_fixtures.mjs";

const pron = loadPronunciations();
const DAY = { kind: "day", id: "humility-07", today: true };

function setup(opts = {}) {
  const h = makeEnv(opts);
  const content = makeContent();
  const player = new AudioPlayer({ env: h.env, content, pronunciations: pron, base: "https://example.test/nf/" });
  const doc = fakeDocument();
  const ui = createListenUI({ player, doc, win: h.win });
  // A day view as the front end would render it.
  const view = doc.createElement("main");
  doc.body.append(view);
  const units = ui.unitsFor(DAY, "full");
  const blocks = {};
  for (const b of Object.keys(units)) {
    const box = doc.createElement(b.startsWith("s") ? "figure" : "section");
    box.setAttribute("data-block", b);
    const inner = doc.createElement(b.startsWith("s") ? "blockquote" : "div");
    box.append(inner);
    view.append(box);
    ui.renderBlock(inner, b, units[b]);
    blocks[b] = box;
  }
  const actions = doc.createElement("div");
  view.append(actions);
  const control = ui.buildListenControl(DAY);
  actions.append(control);
  const sayingBtn = ui.buildSayingButton("isaac-hom-064-12");
  blocks.s2.append(sayingBtn);
  const dockSlot = doc.createElement("div");
  doc.body.append(dockSlot);
  const dock = ui.mountDock(dockSlot);
  return { ...h, player, ui, doc, view, blocks, control, sayingBtn, dock, content };
}

const q = (root, sel) => root.querySelector(sel);
const speaking = (view) => view.querySelectorAll(".is-speaking");

test("renderBlock writes one data-block/data-seg span per sentence, in paragraphs when needed", () => {
  const s = setup();
  const spans = s.blocks.s1.querySelectorAll('[data-block="s1"]').filter((e) => e.hasAttribute("data-seg"));
  assert.deepEqual(spans.map((e) => e.getAttribute("data-seg")), ["1", "2"]);
  assert.equal(spans[0].textContent, "This is a synthetic test sentence for the first slot.");
  const paras = s.blocks.meditation.querySelectorAll("[data-seg]");
  assert.ok(paras.length >= 4);
  assert.equal(s.blocks.meditation.childNodes[0].childNodes.filter((n) => n.tagName === "P").length, 2);
});

test("Listen plays the default mode; the control toggles pause and resume; the dock follows", async () => {
  const s = setup();
  const detach = s.ui.attach(s.view, DAY);
  await flush();
  const play = q(s.control, "[data-listen-play]");
  assert.equal(play.disabled, false);
  play.click();
  assert.equal(s.player.state, "playing");
  assert.equal(s.player.mode, "full");
  assert.equal(s.dock.hidden, false);
  assert.equal(q(play, ".listen-label").textContent, "Pause");
  assert.equal(q(play, ".listen-glyph").textContent, "❚❚", "the glyph follows the state");
  assert.equal(q(play, ".listen-glyph").getAttribute("aria-hidden"), "true");
  assert.equal(q(s.dock, '[data-role="label"]').textContent, "Theme");
  play.click();
  assert.equal(s.player.state, "paused");
  assert.equal(q(play, ".listen-glyph").textContent, "▷");
  assert.equal(q(play, ".listen-label").textContent, "Resume");
  assert.equal(q(s.dock, '[data-action="toggle"]').getAttribute("aria-label"), "Resume");
  q(s.dock, '[data-action="toggle"]').click();
  assert.equal(s.player.state, "playing");
  q(s.dock, '[data-action="stop"]').click();
  assert.equal(s.player.state, "idle");
  assert.equal(s.dock.hidden, true);
  assert.equal(s.clock.pending(), 0, "stop cancels every timer");
  detach();
});

test("mode menu: Sayings only plays the sayings and is remembered", async () => {
  const s = setup();
  s.ui.attach(s.view, DAY);
  await flush();
  q(s.control, ".listen-more").click();
  assert.equal(q(s.control, '[role="menu"]').hidden, false);
  q(s.control, '[data-listen-mode="sayings"]').click();
  assert.equal(s.player.mode, "sayings");
  assert.equal(q(s.control, '[data-listen-mode="sayings"]').getAttribute("aria-checked"), "true");
  // Remembered for day views only (Addendum F), not for single sayings.
  assert.equal(s.env.storage.getItem("neptic-fathers:audio.mode.day"), "sayings");
  assert.equal(s.env.storage.getItem("neptic-fathers:audio.mode"), null);
  assert.equal(s.player.getMode("day"), "sayings");
  assert.equal(s.player.getMode(), "full");
  s.clock.tick(30 * 60 * 1000);
  assert.ok(!s.synth.texts.includes("For today:"));
  assert.equal(s.player.state, "idle");
  // The next day control offers Sayings only first and plays it from Listen.
  const next = s.ui.buildListenControl(DAY);
  const modes = next.querySelectorAll("[data-listen-mode]").map((b) => b.getAttribute("data-listen-mode"));
  assert.deepEqual(modes, ["sayings", "full"]);
  q(next, "[data-listen-play]").click();
  assert.equal(s.player.mode, "sayings");
  s.player.stop();
});

test("Listen mode: the default is the full lesson, and a saying never uses the day choice", async () => {
  const s = setup();
  s.ui.attach(s.view, DAY);
  await flush();
  assert.equal(s.player.getMode("day"), "full");
  const modes = s.control.querySelectorAll("[data-listen-mode]").map((b) => b.getAttribute("data-listen-mode"));
  assert.deepEqual(modes, ["full", "sayings"]);
  s.player.setMode("sayings", "day");
  s.player.play({ kind: "saying", id: Object.keys(s.content.sayings)[0] });
  assert.equal(s.player.mode, "saying");
  s.player.stop();
});

test("highlights follow the sentence being read and clear at the end", async () => {
  const s = setup();
  s.ui.attach(s.view, DAY);
  await flush();
  q(s.control, "[data-listen-play]").click();
  assert.ok(s.blocks.theme.classList.contains("is-listening"));
  assert.equal(speaking(s.view).length, 0, "the spoken lead has no span in this view");
  for (let i = 0; i < 100 && s.player.position.seg !== 1; i++) s.clock.tick(50);
  assert.equal(speaking(s.view)[0].getAttribute("data-seg"), "1", "the title sentence");
  // advance into saying I, sentence 1
  for (let i = 0; i < 400 && !(s.player.position.block === "s1" && s.player.position.seg === 1); i++) s.clock.tick(50);
  const hl = speaking(s.view);
  assert.equal(hl.length, 1);
  assert.equal(hl[0].getAttribute("data-block"), "s1");
  assert.equal(hl[0].getAttribute("data-seg"), "1");
  assert.ok(s.blocks.s1.classList.contains("is-listening"));
  assert.ok(!s.blocks.theme.classList.contains("is-listening"));
  s.clock.tick(30 * 60 * 1000);
  assert.equal(speaking(s.view).length, 0);
  assert.ok(!s.blocks.s3.classList.contains("is-listening"));
});

test("previous and next section from the dock", async () => {
  const s = setup();
  s.player.setMode("sayings", "day");
  s.ui.attach(s.view, DAY);
  await flush();
  q(s.control, "[data-listen-play]").click();
  q(s.dock, '[data-action="next"]').click();
  s.clock.tick(60);
  assert.equal(s.player.position.block, "s1");
  q(s.dock, '[data-action="next"]').click();
  q(s.dock, '[data-action="next"]').click();
  s.clock.tick(60);
  assert.equal(s.player.position.block, "s3");
  assert.match(s.synth.log.at(-1).text, /^The third saying/);
  q(s.dock, '[data-action="next"]').click(); // last section in sayings mode: no-op
  assert.equal(s.player.position.block, "s3");
  q(s.dock, '[data-action="prev"]').click();
  s.clock.tick(60);
  assert.equal(s.player.position.block, "s2");
  assert.equal(q(s.dock, '[data-role="label"]').textContent, "Saying II · St Isaac the Syrian");
});

test("single saying: ▷ plays only that saying; section buttons hidden", async () => {
  const s = setup();
  s.ui.attach(s.view, DAY);
  await flush();
  s.sayingBtn.click();
  assert.equal(s.player.mode, "saying");
  assert.equal(q(s.dock, '[data-action="prev"]').hidden, true);
  assert.equal(q(s.dock, '[data-action="next"]').hidden, true);
  assert.equal(s.sayingBtn.getAttribute("aria-pressed"), "true");
  assert.ok(s.blocks.s2.classList.contains("is-listening"));
  for (let i = 0; i < 400 && s.player.position.seg !== 1; i++) s.clock.tick(50);
  assert.equal(speaking(s.view)[0].getAttribute("data-block"), "s2");
  s.clock.tick(60000);
  assert.equal(s.synth.log.length, 3);
  assert.equal(s.player.state, "idle");
  assert.equal(s.sayingBtn.getAttribute("aria-pressed"), "false");
});

test("navigation stops playback and cancels timers: detach, popstate, neptic:navigate", async () => {
  for (const how of ["detach", "popstate", "neptic:navigate"]) {
    const s = setup();
    const detach = s.ui.attach(s.view, DAY);
    await flush();
    q(s.control, "[data-listen-play]").click();
    s.clock.tick(3000);
    if (how === "detach") detach(); else s.win.dispatch(how);
    assert.equal(s.player.state, "idle", how);
    assert.equal(s.clock.pending(), 0, `${how}: timers cancelled`);
    assert.equal(speaking(s.view).length, 0);
    const n = s.synth.log.length;
    s.clock.tick(60000);
    assert.equal(s.synth.log.length, n, `${how}: silent afterwards`);
  }
});

test("hiding the page pauses device speech and cancels its timers; pagehide stops", async () => {
  const s = setup();
  s.ui.attach(s.view, DAY);
  await flush();
  q(s.control, "[data-listen-play]").click();
  s.clock.tick(2500);
  s.doc.visibilityState = "hidden";
  s.env.document.visibilityState = "hidden";
  s.env.document.dispatch("visibilitychange");
  assert.equal(s.player.state, "paused");
  assert.equal(s.clock.pending(), 0);
  s.env.document.visibilityState = "visible";
  s.player.resume();
  assert.equal(s.player.state, "playing");
  s.win.dispatch("pagehide");
  assert.equal(s.player.state, "idle");
  assert.equal(s.clock.pending(), 0);
});

test("unavailable: no English voice hides Listen and shows a note", async () => {
  const s = setup({ voices: [voice("Thomas", "fr-FR")] });
  await s.ui.attach(s.view, DAY) && flush();
  await flush();
  const play = q(s.control, "[data-listen-play]");
  const note = q(s.control, "[data-listen-note]");
  assert.equal(play.hidden, true);
  assert.equal(q(s.control, ".listen-more").hidden, true);
  assert.equal(s.sayingBtn.hidden, true);
  assert.equal(note.hidden, false);
  assert.equal(note.textContent, NOTES["no-voice"]);
});

test("unavailable: only network voices while offline disables Listen with a note; online re-enables", async () => {
  const s = setup({ voices: [voice("Google US English", "en-US", false)], online: false });
  s.ui.attach(s.view, DAY);
  await flush();
  const play = q(s.control, "[data-listen-play]");
  const note = q(s.control, "[data-listen-note]");
  assert.equal(play.hidden, false);
  assert.equal(play.disabled, true);
  assert.equal(s.sayingBtn.disabled, true);
  assert.equal(note.textContent, NOTES["offline-network-only"]);
  s.navigator.onLine = true;
  s.win.dispatch("online");
  await flush();
  assert.equal(play.disabled, false);
  assert.equal(note.hidden, true);
});

test("no speechSynthesis at all: Listen hidden with a note", async () => {
  const s = setup();
  s.env.speechSynthesis = null;
  const player = new AudioPlayer({ env: s.env, content: s.content, pronunciations: pron });
  const ui = createListenUI({ player, doc: s.doc, win: s.win });
  const control = ui.buildListenControl(DAY);
  ui.attach(s.view, DAY);
  await flush();
  assert.equal(q(control, "[data-listen-play]").hidden, true);
  assert.equal(q(control, "[data-listen-note]").textContent, NOTES.unsupported);
});

test("voices arriving late enable Listen (asynchronous voiceschanged)", async () => {
  const s = setup({ voices: [] });
  s.ui.attach(s.view, DAY);
  await flush();
  const play = q(s.control, "[data-listen-play]");
  assert.equal(play.disabled, true, "loading");
  s.synth.setVoices([voice("Daniel (Enhanced)", "en-GB")]);
  await flush();
  assert.equal(play.disabled, false);
  assert.equal(play.hidden, false);
});

test("getVoices, setVoice and setRate on the player; the rate button cycles and persists", async () => {
  const s = setup({ voices: [voice("Samantha"), voice("Ava (Premium)"), voice("Google UK English Female", "en-GB", false)] });
  const vs = s.player.getVoices();
  assert.deepEqual(vs.map((v) => v.name), ["Ava (Premium)", "Samantha", "Google UK English Female"]);
  assert.equal(vs[2].local, false);
  s.player.setVoice("uri:Samantha");
  assert.equal(s.player.getVoice(), "uri:Samantha");
  assert.equal(s.player.getRate(), 0.9);
  const rate = q(s.dock, '[data-action="rate"]');
  assert.equal(rate.textContent, "0.9×");
  rate.click();
  assert.equal(s.player.getRate(), 1);
  assert.equal(rate.textContent, "1.0×");
  assert.equal(s.env.storage.getItem("neptic-fathers:audio.rate"), "1");
  q(s.control, "[data-listen-play]").click();
  assert.equal(s.synth.log[0].voice, "Samantha");
  assert.equal(s.synth.log[0].rate, 1);
  for (const k of s.env.storage.keys()) assert.match(k, /^neptic-fathers:/);
});

test("play() replaces playback already running", async () => {
  const s = setup();
  s.ui.attach(s.view, DAY);
  await flush();
  q(s.control, "[data-listen-play]").click();
  s.clock.tick(1500);
  s.sayingBtn.click();
  assert.equal(s.player.mode, "saying");
  s.clock.tick(60000);
  const after = s.synth.texts.slice(s.synth.texts.findIndex((t) => /^Saint Isaac/.test(t)));
  assert.equal(after.length, 3);
});

test("destroy removes listeners and the dock", async () => {
  const s = setup();
  s.ui.attach(s.view, DAY);
  s.ui.destroy();
  assert.equal(s.dock.parentNode, null);
  assert.equal(s.win.l.get("neptic:navigate").size, 0);
});
