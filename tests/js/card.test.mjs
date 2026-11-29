// The single-saying quote card layout in card.js (layoutCard). Synthetic text only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { layoutCard, smartQuotes, typeset, PALETTE, DARK_PALETTE } from "../../app/js/ui/card.js";
import { FORMATS } from "../../app/js/core/cardlayout.js";

const measure = (t, f) => t.length * f.size * (f.style === "italic" ? 0.46 : 0.5);
const input = {
  text: "Synthetic sample words stand here so that the card layout can be checked without any real saying at all.",
  name: "Abba Sample", descriptor: "4th c.", prefix: null,
  citation: "A Sample Text 27 · Anthology II, p. 19", citationTitle: "Anthology",
  credit: "tr. Example", appName: "The Neptic Fathers", link: "example.org/neptic-fathers/s/sample-001/",
};
const texts = (r) => r.ops.filter((o) => o.t === "text");

for (const fmt of ["square", "portrait"]) {
  test(`${fmt}: every word kept, footer on two lines with no stray separator`, () => {
    const r = layoutCard(input, fmt, measure);
    assert.ok(r.ok);
    assert.equal(r.lines.join(" ").replace(/”$/, ""), input.text);
    const t = texts(r);
    assert.ok(!t.some((o) => /^\s*·/.test(o.text)), "a line starts with ·");
    const app = t.find((o) => o.text === "The Neptic Fathers");
    const link = t.find((o) => o.text === input.link);
    assert.ok(app && link && link.y > app.y);
  });
  test(`${fmt}: small print at 26 px or more, the work title in italic`, () => {
    const r = layoutCard(input, fmt, measure);
    for (const o of texts(r)) if (o.text !== input.link) assert.ok(o.font.size >= 26, `${o.text}: ${o.font.size}`);
    const title = texts(r).find((o) => o.text === "Anthology");
    assert.equal(title.font.style, "italic");
    assert.equal(texts(r).find((o) => o.text === "tr. Example").font.style, "normal");
  });
  test(`${fmt}: the block is centred vertically`, () => {
    const r = layoutCard(input, fmt, measure);
    const ys = r.ops.map((o) => o.y);
    const top = Math.min(...ys) - r.fontPx, bottom = Math.max(...ys);
    const { h } = FORMATS[fmt];
    assert.ok(Math.abs((h - bottom) - top) < 90, `top ${top}, bottom gap ${h - bottom}`);
  });
}

test("a saying that is too long is reported, never truncated", () => {
  const long = { ...input, text: Array(400).fill("sample").join(" ") };
  assert.equal(layoutCard(long, "square", measure).ok, false);
});

test("curly quotes and en dashes in our small print; nested quotes in the words", () => {
  assert.equal(smartQuotes('He said "go" and it\'s done', { nested: true }), "He said ‘go’ and it’s done");
  assert.equal(smartQuotes('"Yes," he said'), "“Yes,” he said");
  assert.equal(typeset("Conferences 1-2, 9th-10th c."), "Conferences 1–2, 9th–10th c.");
});

test("both card palettes keep text at 4.5:1 or more", () => {
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const p of [PALETTE, DARK_PALETTE]) for (const k of ["ink", "accent", "muted", "gilt"]) assert.ok(ratio(p[k], p.background) >= 4.5, k);
});
