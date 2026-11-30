// Tests for app/js/core/cardlayout.js with a fake measure (DESIGN §6).
// All text is synthetic.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  wrapWords, wrapText, wrapQuoted, paragraphs, layoutSaying, layoutTheme, layoutOgSaying, layoutOgDay,
  singleFit, themeFit, FORMATS, MIN_SAYING_PX, SINGLE_SIZES, THEME_SIZES, OPEN_QUOTE, CLOSE_QUOTE,
} from "../../app/js/core/cardlayout.js";

// Fake measure: every character is half the font size wide (italic a touch wider).
const measure = (text, f) => [...text].length * f.size * (f.style === "italic" ? 0.52 : 0.5);

const VOCAB = ["lorem", "synthetic", "test", "word", "sample", "filler", "card", "layout", "check",
  "quiet", "plain", "token", "fixture", "phrase", "line", "measure"];
function synth(n, seed = 1) {
  const out = [];
  let x = seed;
  for (let i = 0; i < n; i++) {
    x = (x * 1103515245 + 12345) % 2147483648;
    out.push(VOCAB[x % VOCAB.length]);
  }
  return out.join(" ") + ".";
}

const attribution = {
  name: "Abba Testfather", descriptor: "4th c.", prefix: null,
  citation: "Synthetic Sayings, Testfather 1, p. 10",
  credit: "Translation: Test Translator (2000)",
  appName: "The Neptic Fathers", link: "fissehab.github.io/neptic-fathers/s/test-saying-001/",
};

function sayingWords(ops, fontFamily = "saying") {
  return ops.filter((o) => o.t === "text" && o.font.family === fontFamily && o.text !== OPEN_QUOTE)
    .map((o) => o.text).join(" ").split(/\s+/).filter(Boolean);
}

test("paragraphs normalises whitespace and keeps words intact", () => {
  assert.deepEqual(paragraphs("  one  two\nthree "), [["one", "two"], ["three"]]);
});

test("wrapWords never breaks a word and keeps lines inside the width", () => {
  const f = { family: "saying", size: 44 };
  const words = synth(80).split(" ");
  const lines = wrapWords(words, 888, f, measure);
  assert.ok(lines);
  assert.deepEqual(lines.join(" ").split(" "), words);
  for (const l of lines) assert.ok(measure(l, f) <= 888, `line too wide: ${l}`);
});

test("wrapWords refuses a word wider than the line", () => {
  const f = { family: "saying", size: 64 };
  assert.equal(wrapWords(["x".repeat(40)], 888, f, measure), null);
});

test("no widow: the last line of a paragraph never holds a single word", () => {
  const f = { family: "saying", size: 10 };
  // width 100 at 5 px/char = 20 chars. Greedy would leave "dd" alone.
  const words = ["aaaa", "bbbb", "cccc", "dddd", "eeeeeee", "dd"];
  const greedyLast = "dd";
  const lines = wrapWords(words, 100, f, measure);
  assert.ok(lines);
  assert.notEqual(lines[lines.length - 1], greedyLast);
  assert.ok(lines[lines.length - 1].split(" ").length >= 2);
  assert.deepEqual(lines.join(" ").split(" "), words);
});

test("an unfixable widow fails the wrap rather than leaving one word alone", () => {
  const f = { family: "saying", size: 10 };
  // Each line can hold only one long word, so any fix would leave a widow.
  const lines = wrapWords(["aaaaaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbbbbb", "c"], 100, f, measure);
  assert.equal(lines, null);
});

test("wrapQuoted attaches the closing mark to the last word", () => {
  const f = { family: "saying", size: 44 };
  const lines = wrapQuoted("alpha beta gamma", 888, f, measure);
  assert.equal(lines[lines.length - 1].endsWith(CLOSE_QUOTE), true);
  assert.equal(wrapText("", 888, f, measure).length, 0);
});

test("a short saying fits both single formats at the largest size, never truncated", () => {
  const text = synth(20);
  for (const fmt of ["square", "portrait"]) {
    const r = layoutSaying({ ...attribution, text }, fmt, measure);
    assert.equal(r.ok, true, fmt);
    assert.equal(r.fontPx, SINGLE_SIZES[0]);
    const words = sayingWords(r.ops);
    words[words.length - 1] = words[words.length - 1].replace(CLOSE_QUOTE, "");
    assert.deepEqual(words, text.split(" "));
  }
});

test("the chosen size is the largest that fits, and never below 44 px", () => {
  for (let n = 10; n <= 140; n += 10) {
    for (const fmt of ["square", "portrait"]) {
      const r = layoutSaying({ ...attribution, text: synth(n, n) }, fmt, measure);
      if (!r.ok) continue;
      assert.ok(r.fontPx >= MIN_SAYING_PX);
      const idx = SINGLE_SIZES.indexOf(r.fontPx);
      for (const bigger of SINGLE_SIZES.slice(0, idx)) {
        // A bigger size must fail: recompute with a measure that forbids sizes above `bigger`.
        const only = (t, f) => (f.family === "saying" && f.size > bigger - 1 && f.size !== bigger ? 1e9 : measure(t, f));
        const rr = layoutSaying({ ...attribution, text: synth(n, n) }, fmt, only);
        assert.ok(!rr.ok || rr.fontPx < bigger || rr.fontPx === bigger && bigger === r.fontPx);
      }
    }
  }
});

test("a long saying disables the format instead of truncating", () => {
  const r = layoutSaying({ ...attribution, text: synth(220) }, "square", measure);
  assert.equal(r.ok, false);
  assert.equal(r.reason, "too-long");
  assert.equal(r.ops, undefined);
  const fit = singleFit({ ...attribution, text: synth(220) }, measure);
  assert.deepEqual(fit, { square: false, portrait: false });
});

test("some lengths fit portrait but not square", () => {
  let found = false;
  for (let n = 40; n <= 160 && !found; n += 2) {
    const fit = singleFit({ ...attribution, text: synth(n, 7) }, measure);
    if (!fit.square && fit.portrait) found = true;
    assert.ok(!(fit.square && !fit.portrait), "square fit implies portrait fit");
  }
  assert.ok(found);
});

test("single card ops stay on the canvas, the quote hangs, and the saying sits above the attribution", () => {
  for (const fmt of ["square", "portrait"]) {
    const r = layoutSaying({ ...attribution, text: synth(45, 3) }, fmt, measure);
    assert.equal(r.ok, true);
    const F = FORMATS[fmt];
    const sayingOps = r.ops.filter((o) => o.t === "text" && o.font.family === "saying");
    const hung = sayingOps.find((o) => o.text === OPEN_QUOTE);
    assert.ok(hung && hung.x < F.margin, "opening quote hangs outside the margin");
    for (const o of r.ops.filter((o) => o.t === "text" && o.text !== OPEN_QUOTE)) {
      assert.ok(o.x >= F.margin && o.x + measure(o.text, o.font) <= F.w - F.margin + 0.5, `x overflow: ${o.text}`);
      assert.ok(o.y > F.margin && o.y <= F.h - F.margin, `y overflow: ${o.text}`);
    }
    const lastSaying = Math.max(...sayingOps.map((o) => o.y));
    const firstAttr = Math.min(...r.ops.filter((o) => o.font && o.font.family === "body").map((o) => o.y - o.font.size));
    assert.ok(lastSaying < firstAttr, "saying above attribution");
    const texts = r.ops.filter((o) => o.t === "text").map((o) => o.text).join(" ");
    for (const piece of ["ABBA TESTFATHER", "Synthetic Sayings", "Test Translator", "The Neptic Fathers", "/s/test-saying-001/"]) {
      assert.ok(texts.includes(piece), `missing ${piece}`);
    }
  }
});

test("a very long citation wraps and the saying box shrinks; nothing is cut", () => {
  const long = { ...attribution, citation: synth(40, 9), text: synth(20) };
  const r = layoutSaying(long, "square", measure);
  assert.equal(r.ok, true);
  const body = r.ops.filter((o) => o.font && o.font.family === "body").map((o) => o.text).join(" ");
  assert.equal(body.includes(synth(40, 9).split(" ").slice(-1)[0]), true);
});

function themeInput(n1, n2, n3) {
  return {
    themeLabel: "Testing", title: "A Synthetic Theme Title",
    sayings: [n1, n2, n3].map((n, i) => ({ text: synth(n, i + 11), attribution: `— Abba Test${i}, Synthetic Work, ${i + 1}` })),
    pages: "Pages: I p. 1 · II p. 2 · III p. 3",
    credits: "Translations: A (2000); B (2001)",
    appName: "The Neptic Fathers", link: "fissehab.github.io/neptic-fathers/d/testing-01/",
  };
}

test("theme card: three short sayings share one size of 44 px or more, nothing truncated", () => {
  const input = themeInput(14, 16, 15);
  const r = layoutTheme(input, measure);
  assert.equal(r.ok, true);
  assert.ok(r.fontPx >= MIN_SAYING_PX && r.fontPx <= THEME_SIZES[0]);
  const sizes = new Set(r.ops.filter((o) => o.t === "text" && o.font.family === "saying").map((o) => o.font.size));
  assert.equal(sizes.size, 1, "one shared size");
  const words = sayingWords(r.ops).map((w) => w.replace(CLOSE_QUOTE, ""));
  assert.deepEqual(words, input.sayings.flatMap((s) => s.text.split(" ")));
  for (const o of r.ops.filter((o) => o.t === "text" && o.text !== OPEN_QUOTE)) {
    assert.ok(o.x + measure(o.text, o.font) <= FORMATS.theme.w - FORMATS.theme.margin + 0.5);
    assert.ok(o.y <= FORMATS.theme.h - FORMATS.theme.margin);
  }
});

test("theme card is disabled when the three do not fit at 44 px", () => {
  const r = layoutTheme(themeInput(60, 70, 65), measure);
  assert.equal(r.ok, false);
  assert.deepEqual(themeFit(themeInput(60, 70, 65), measure), { portrait: false });
});

test("theme card needs three or five sayings", () => {
  const input = themeInput(10, 10, 10);
  input.sayings.pop();
  assert.equal(layoutTheme(input, measure).ok, false);
  const four = themeInput(5, 5, 5);
  four.sayings.push({ text: synth(5, 40), attribution: "— Abba Test3, Synthetic Work, 4" });
  assert.equal(layoutTheme(four, measure).reason, "needs-three-or-five-sayings");
});

test("theme card with five short sayings: one size, five attributions, four ornaments, 'Five sayings'", () => {
  const input = themeInput(5, 6, 5);
  input.sayings.push({ text: synth(6, 31), attribution: "— Abba Test3, Synthetic Work, 4" },
    { text: synth(5, 32), attribution: "— Abba Test4, Synthetic Work, 5" });
  const r = layoutTheme(input, measure);
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.lines.length, 5);
  const texts = r.ops.filter((o) => o.t === "text").map((o) => o.text);
  assert.ok(texts.includes("Five sayings of the Fathers"));
  assert.ok(texts.includes("— Abba Test4, Synthetic Work, 5"));
  const sizes = new Set(r.ops.filter((o) => o.t === "text" && o.font.family === "saying").map((o) => o.font.size));
  assert.equal(sizes.size, 1);
  for (const o of r.ops.filter((o) => o.t === "text")) assert.ok(o.y <= FORMATS.theme.h - FORMATS.theme.margin);
});

test("theme card fit is monotone in total length", () => {
  let lastOk = true;
  for (let n = 10; n <= 60; n += 2) {
    const ok = layoutTheme(themeInput(n, n, n), measure).ok;
    if (!lastOk) assert.equal(ok, false, `fit again at ${n}`);
    lastOk = ok;
  }
});

test("OG saying image: full saying when it fits at 44 px, else saint and theme with no saying text", () => {
  const base = { ...attribution, themeLabel: "Testing" };
  const short = layoutOgSaying({ ...base, text: synth(16) }, measure);
  assert.equal(short.mode, "full");
  assert.ok(short.fontPx >= MIN_SAYING_PX);
  const longText = synth(90, 5);
  const long = layoutOgSaying({ ...base, text: longText }, measure);
  assert.equal(long.ok, true);
  assert.equal(long.mode, "fallback");
  const all = long.ops.filter((o) => o.t === "text").map((o) => o.text).join(" ");
  assert.ok(all.includes("Abba Testfather"));
  assert.ok(all.toLowerCase().includes("testing"));
  assert.equal(long.ops.some((o) => o.font && o.font.family === "saying"), false);
});

test("OG day image carries the theme, title and three names, never saying text", () => {
  const r = layoutOgDay({
    themeLabel: "Testing", title: "A Synthetic Theme Title",
    names: ["Abba One", "St Two", "St Three"], appName: "The Neptic Fathers", link: "x/d/testing-01/",
  }, measure);
  assert.equal(r.ok, true);
  const texts = r.ops.filter((o) => o.t === "text").map((o) => o.text).join(" | ");
  for (const p of ["TESTING", "A Synthetic Theme Title", "Abba One", "St Two", "St Three"]) assert.ok(texts.includes(p), p);
  assert.equal(r.ops.some((o) => o.font && o.font.family === "saying"), false);
  for (const o of r.ops.filter((o) => o.t === "text")) {
    assert.ok(o.x + measure(o.text, o.font) <= FORMATS.og.w - FORMATS.og.margin + 0.5);
  }
});
