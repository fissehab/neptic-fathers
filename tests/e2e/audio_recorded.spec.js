// Recorded audio end to end (DESIGN §5.11, docs/AUDIO_UPGRADE.md): a day whose intro, three sayings
// and notes have files plays through RecordedProvider (no device voice), the files are fetched from
// audio/, and the sentence highlighting advances through the blocks in order, in Chromium and WebKit.
// The fixture content gets `audio` records the way tools/build_site.py fills them; the files are
// synthetic tones (WAV, plus AAC .m4a where the browser plays it and afconvert exists), one cue
// every 0.4 s, so each cue lands on its segment's span.
import { test, expect } from "@playwright/test";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { segments } from "../../app/js/core/speechtext.js";
import { ready } from "./helpers.js";

const DAY = "humility-01";
const STEP = 0.4; // seconds per segment in the synthetic files
const NOTES = ["context", "meditation", "question"];

function toneWav(seconds, rate = 24000) {
  const n = Math.round(seconds * rate);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(3000 * Math.sin((2 * Math.PI * 220 * i) / rate)), 44 + i * 2);
  return buf;
}

let m4aDir = null;
function toM4a(wav, name) {
  try {
    m4aDir = m4aDir || mkdtempSync(join(tmpdir(), "nf-audio-"));
    const w = join(m4aDir, `${name}.wav`);
    const m = join(m4aDir, `${name}.m4a`);
    writeFileSync(w, wav);
    execFileSync("afconvert", ["-f", "m4af", "-d", "aac", w, m], { stdio: "ignore" });
    return readFileSync(m);
  } catch {
    return null; // no afconvert (Linux CI): WAV only
  }
}

/** Builds the audio records and files for one day, as gen_audio + build_site would. */
function recordingsFor(content, ext) {
  const files = new Map();
  const make = (id, speech) => {
    const dur = speech.length * STEP + 0.2;
    const wav = toneWav(dur);
    const body = ext === "m4a" ? toM4a(wav, id) : wav;
    if (!body) return null;
    const sha = createHash("sha256").update(body).digest("hex");
    const src = `audio/${id}.${sha.slice(0, 8)}.${ext}`;
    files.set(src, { body, type: ext === "m4a" ? "audio/mp4" : "audio/wav" });
    return { src, sha256: sha, duration: dur, voice: "af_heart",
      cues: speech.map((s, k) => ({ seg: s.seg, t: +(k * STEP).toFixed(3) })) };
  };
  const day = content.days.find((d) => d.id === DAY);
  const full = segments({ kind: "day", id: DAY }, "full", { content }).filter((s) => s.kind === "speech");
  day.audio = { intro: make(`${DAY}-intro`, full.filter((s) => s.block === "theme")),
    notes: make(`${DAY}-notes`, full.filter((s) => NOTES.includes(s.block))) };
  for (const ref of day.sayings) {
    const saying = content.sayings.find((s) => s.id === ref.id);
    const segs = segments({ kind: "saying", id: ref.id }, "sayings", { content }).filter((s) => s.kind === "speech");
    saying.audio = make(ref.id, segs);
  }
  return files;
}

async function setup(page) {
  // a device voice exists but must not be used: every speak() is counted
  await page.addInitScript(() => {
    window.__spoken = 0;
    const voices = [{ name: "Test English", lang: "en-GB", localService: true, voiceURI: "test-en", default: true }];
    const synth = {
      speaking: false, paused: false, pending: false, onvoiceschanged: null,
      getVoices: () => voices,
      speak(u) { window.__spoken += 1; setTimeout(() => { if (u.onend) u.onend(new Event("end")); }, 5); },
      cancel() {}, pause() {}, resume() {}, addEventListener() {}, removeEventListener() {},
    };
    Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
    // record the order in which sentences are highlighted
    window.__lit = [];
    new MutationObserver((muts) => {
      for (const m of muts) {
        const el = m.target;
        if (m.attributeName === "class" && el.classList && el.classList.contains("is-speaking") && el.dataset.seg != null) {
          const key = `${el.dataset.block}:${el.dataset.seg}`;
          if (window.__lit[window.__lit.length - 1] !== key) window.__lit.push(key);
        }
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["class"] });
  });
  const ext = await page.evaluate(() => (document.createElement("audio").canPlayType('audio/mp4; codecs="mp4a.40.2"') ? "m4a" : "wav"));
  let files = null;
  let content = null;
  const fetched = [];
  await page.route(/\/data\/content\.[0-9a-f]{8}\.json$/, async (route) => {
    const res = await route.fetch();
    content = await res.json();
    files = recordingsFor(content, ext);
    if (files.size === 0) files = recordingsFor(content, "wav");
    await route.fulfill({ response: res, json: content });
  });
  await page.route(/\/neptic-fathers\/audio\/[^/]+$/, async (route) => {
    const key = new URL(route.request().url()).pathname.replace(/^.*\/(audio\/[^/]+)$/, "$1");
    fetched.push(key);
    const f = files && files.get(key);
    if (!f) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 200, body: f.body, headers: { "content-type": f.type, "accept-ranges": "none" } });
  });
  await page.goto(`d/${DAY}/`);
  await ready(page);
  return { fetched, getContent: () => content };
}

test("a fully recorded day plays through RecordedProvider and the highlighting advances", async ({ page }) => {
  test.setTimeout(60000);
  // the full lesson is the default; this test listens in Sayings only mode
  await page.addInitScript(() => { try { localStorage.setItem("neptic-fathers:audio.mode.day", "sayings"); } catch {} });
  const ctx = await setup(page);
  const play = page.locator(".day-actions [data-listen-play]");
  await expect(play).toBeEnabled();
  await play.click();
  await expect(play.locator(".listen-glyph")).toHaveText("❚❚");
  // highlighting reaches the third saying, and playback ends by itself
  await expect.poll(() => page.evaluate(() => window.__lit.filter((k) => k.startsWith("s3:")).length), { timeout: 40000 })
    .toBeGreaterThan(1);
  await expect(play.locator(".listen-glyph")).toHaveText("▷", { timeout: 20000 });
  const lit = await page.evaluate(() => window.__lit);
  const spoken = await page.evaluate(() => window.__spoken);
  expect(spoken, "the device voice must not speak a recorded day").toBe(0);
  // files fetched: the intro and the three sayings (sayings mode), never the notes
  const kinds = ctx.fetched.map((f) => f.split("/")[1].split(".")[0]);
  const content = ctx.getContent();
  const day = content.days.find((d) => d.id === DAY);
  for (const id of [`${DAY}-intro`, ...day.sayings.map((s) => s.id)]) expect(kinds).toContain(id);
  expect(kinds).not.toContain(`${DAY}-notes`);
  // the order of highlighted sentences follows the blocks and the segments
  const order = ["theme", "s1", "s2", "s3"];
  let last = [-1, -1];
  for (const k of lit) {
    const [b, s] = k.split(":");
    const pos = [order.indexOf(b), Number(s)];
    expect(pos[0], `unexpected block in ${lit.join(" ")}`).toBeGreaterThanOrEqual(0);
    expect(pos[0] > last[0] || (pos[0] === last[0] && pos[1] > last[1]), `order ${lit.join(" ")}`).toBe(true);
    last = pos;
  }
  for (const b of ["s1", "s2", "s3"]) {
    const nSegs = segments({ kind: "day", id: DAY }, "sayings", { content }).filter((s) => s.kind === "speech" && s.block === b).length;
    const seen = lit.filter((k) => k.startsWith(`${b}:`)).length;
    expect(seen, `${b}: ${seen} of ${nSegs} sentences highlighted (${lit.join(" ")})`).toBeGreaterThanOrEqual(nSegs - 1);
  }
});

test("a recorded single saying plays its own file with its cues", async ({ page }) => {
  test.setTimeout(40000);
  const ctx = await setup(page);
  const btn = page.locator(".saying-actions [data-listen-saying]").first();
  await btn.click();
  const content = ctx.getContent();
  const first = content.days.find((d) => d.id === DAY).sayings[0].id;
  await expect.poll(() => ctx.fetched.some((f) => f.includes(`/${first}.`)), { timeout: 10000 }).toBe(true);
  // every sentence of the saying is highlighted in order (the attribution has no span), then it stops
  const want = segments({ kind: "saying", id: first }, "sayings", { content })
    .filter((s) => s.kind === "speech" && s.display != null).map((s) => `${s.block}:${s.seg}`);
  await expect.poll(() => page.evaluate(() => window.__lit), { timeout: 20000 }).toEqual(want);
  await expect(btn).toHaveAttribute("data-state", "idle", { timeout: 10000 });
  expect(await page.evaluate(() => window.__spoken)).toBe(0);
});
