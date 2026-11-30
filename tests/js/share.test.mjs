// Tests for the pure parts of app/js/ui/share.js and card.js. All records are synthetic.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as share from "../../app/js/ui/share.js";
import { PALETTE, fileName, availability, themeAvailability } from "../../app/js/ui/card.js";
import { personWithPrefix } from "../../app/js/core/cardlayout.js";

export const REG = {
  baseUrl: "https://fissehab.github.io/neptic-fathers/",
  saints: [
    { id: "test-abba", name_line: "Abba Testfather", descriptor_short: "4th c.", attribution_prefix: null },
    { id: "test-host", name_line: "St Testhost", descriptor_short: "5th c." },
    { id: "test-speaker", name_line: "Abba Testspeaker", descriptor_short: "4th c.", attribution_prefix: "As recounted by St Testhost" },
    { id: "test-modern", name_line: "Fr Testmodern", descriptor_short: "20th c." },
  ],
  works: [
    { id: "synthwork", title: "Synthetic Sayings" },
    { id: "synthconf", title: "Synthetic Conferences" },
    { id: "synthed", title: "The Synthetic Edition" },
  ],
  translations: [
    { id: "synth-tr", translator: "T. Translator", publisher: "Test Press", year: 2000, short_credit: "T. Translator (2000)" },
    { id: "synth-pd", translator: "P. Domain", year: 1894 },
  ],
  themes: [{ id: "testing", label: "Testing" }],
};

export const S1 = {
  id: "test-abba-001", status: "published", saint: "test-abba", speaker: null, work: "synthwork", translation: "synth-tr",
  ref: { kind: "saying", volume: null, label: "Testfather 1" },
  excerpt: { text: "Synthetic words for a test. A second synthetic sentence follows.", page: { printed: 10, printed_end: 10, pdf: 44, scheme: "printed" } },
  themes: ["testing"],
};
export const S2 = {
  id: "test-conf-01-02", status: "published", saint: "test-host", speaker: "test-speaker", work: "synthconf", translation: "synth-pd",
  ref: { kind: "conference", label: "Conference 1.2" },
  excerpt: { text: "Another synthetic fixture line.", page: { printed: 300, printed_end: 301, pdf: 320, scheme: "ccel" } },
  themes: ["testing"],
};
export const S3 = {
  id: "test-ed-33-p0245", status: "published", saint: "test-modern", speaker: null, work: "synthed", translation: "synth-tr",
  ref: { kind: "chapter", label: "ch. 33" },
  excerpt: { text: "A third synthetic fixture line for practice.", page: { printed: null, printed_end: null, pdf: 245, scheme: "pdf-edition" } },
  themes: ["testing"],
};
export const DAY = {
  id: "testing-01", status: "published", kind: "ordinary", title: "A Synthetic Day", theme: "testing",
  sayings: [{ id: S1.id, role: "core" }, { id: S2.id, role: "deepening" }, { id: S3.id, role: "application" }],
  context_note: "CONTEXT-MARKER our words.", meditation: { paragraphs: ["MEDITATION-MARKER our words."] }, question: "QUESTION-MARKER?",
};

beforeEach(() => share.configure({ ...REG, sayings: [S1, S2, S3], days: [DAY] }));

test("citations follow the binding format: no saint, the page only for printed copies", () => {
  assert.equal(share.citation(S1), "Synthetic Sayings 1, p. 10");
  assert.equal(share.citation(S2), "Synthetic Conferences, Conference 1.2");
  assert.equal(share.citation(S3), "The Synthetic Edition, ch. 33");
  const mason = { ...S1, excerpt: { ...S1.excerpt, page: { printed: 7, scheme: "mason" } } };
  assert.equal(share.citation(mason), "Synthetic Sayings 1");
  assert.equal(share.citation({ ...S1, citation: "Prebuilt" }), "Prebuilt");
  assert.equal(share.translationCredit(S1), "tr. Translator");
  for (const s of [S1, S2, S3]) assert.equal(/\b(?:19|20)\d\d\b|Press/.test(share.citation(s) + share.translationCredit(s)), false);
});

test("prefixes: lead-ins precede the name, complete phrases follow it", () => {
  assert.equal(personWithPrefix("Attributed to", "St Test"), "Attributed to St Test");
  assert.equal(personWithPrefix("From Unseen Warfare, edited by", "St Test"), "From Unseen Warfare, edited by St Test");
  assert.equal(personWithPrefix("As recounted by St Host", "Abba Test"), "Abba Test, as recounted by St Host");
  assert.equal(personWithPrefix(null, "Abba Test"), "Abba Test");
});

test("speaker is named, with the host's prefix", () => {
  assert.equal(share.displayName(S2), "Abba Testspeaker");
  assert.equal(share.attributionPrefix(S2), "As recounted by St Testhost");
});

test("saying payload carries saying, saint, work, reference, page, translation and link", () => {
  const p = share.sayingPayload(S1);
  assert.equal(p.url, "https://fissehab.github.io/neptic-fathers/s/test-abba-001/");
  for (const piece of [S1.excerpt.text, "Abba Testfather", "Synthetic Sayings 1, p. 10", "\ntr. Translator\n",
    "The Neptic Fathers", p.url]) {
    assert.ok(p.text.includes(piece), `missing ${piece}`);
  }
  assert.equal(p.title, "Abba Testfather on testing");
});

test("day payload: theme, title, three sayings with citations, the /d/ link, never the meditation", () => {
  const p = share.dayPayload(DAY);
  assert.equal(p.url, "https://fissehab.github.io/neptic-fathers/d/testing-01/");
  assert.ok(p.text.startsWith("Testing: A Synthetic Day"));
  for (const s of [S1, S2, S3]) {
    assert.ok(p.text.includes(s.excerpt.text));
    assert.ok(p.text.includes(share.citation(s)));
  }
  assert.ok(p.text.includes("(tr. Translator)"));
  assert.ok(p.text.includes("\u2014 Abba Testspeaker, as recounted by St Testhost, Synthetic Conferences"));
  for (const marker of ["CONTEXT-MARKER", "MEDITATION-MARKER", "QUESTION-MARKER"]) assert.equal(p.text.includes(marker), false);
  assert.ok(p.text.trim().endsWith(p.url));
});

test("five-saying day: the payload carries all five sayings; the theme card input numbers I-V", () => {
  const extra = [4, 5].map((n) => ({ ...S1, id: `test-abba-00${n + 5}`, ref: { ...S1.ref, label: `Testfather ${n}` },
    excerpt: { ...S1.excerpt, text: `Synthetic saying number ${n} for a five-saying day.` } }));
  const five = { ...DAY, id: "testing-05", sayings: [{ id: S1.id, role: "core" }, { id: S2.id, role: "deepening" },
    { id: extra[0].id, role: "illumination" }, { id: S3.id, role: "application" }, { id: extra[1].id, role: "encouragement" }] };
  share.configure({ ...REG, sayings: [S1, S2, S3, ...extra], days: [five] });
  const p = share.dayPayload(five);
  for (const s of [S1, S2, S3, ...extra]) assert.ok(p.text.includes(s.excerpt.text), s.id);
  const inp = share.themeCardInput(five);
  assert.equal(inp.sayings.length, 5);
  assert.equal(inp.pages, "Pages: I p. 10 · III p. 10 · V p. 10");
});

test("short-excerpt rule: an over-long or withdrawn saying is never shared in full", () => {
  const long = { ...S1, id: "test-abba-002", excerpt: { ...S1.excerpt, text: Array(130).fill("word").join(" ") } };
  const p = share.sayingPayload(long);
  assert.equal(p.text.includes("word word word"), false);
  assert.ok(p.text.includes("Abba Testfather"));
  const gone = share.sayingPayload({ ...S1, status: "withdrawn" });
  assert.equal(gone.text.includes(S1.excerpt.text), false);
});

test("prepare caches the payload and resolves items by id", () => {
  const a = share.prepare({ kind: "saying", id: S1.id });
  const b = share.prepare({ kind: "saying", id: S1.id });
  assert.equal(a, b);
  assert.equal(share.prepare({ kind: "day", id: DAY.id }).kind, "day");
  assert.throws(() => share.prepare({ kind: "saying", id: "nope-nope" }));
  assert.throws(() => share.prepare({ kind: "other", id: "x" }));
});

test("facebook sharer link is URL-only", () => {
  assert.equal(share.facebookUrl("https://fissehab.github.io/neptic-fathers/s/a-b/"),
    "https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Ffissehab.github.io%2Fneptic-fathers%2Fs%2Fa-b%2F");
});

test("card inputs carry only the Fathers' words and attribution", () => {
  const c = share.cardInput(S1);
  assert.equal(c.text, S1.excerpt.text);
  assert.equal(c.link, "fissehab.github.io/neptic-fathers/s/test-abba-001/");
  const t = share.themeCardInput(DAY);
  assert.equal(t.sayings.length, 3);
  assert.equal(t.pages, "Pages: I p. 10");
  assert.equal(t.credits, "Translations: Translator; Domain");
  assert.equal(c.citation, "Synthetic Sayings 1, p. 10");
  assert.equal(c.credit, "tr. Translator");
  assert.equal(JSON.stringify(t).includes("MARKER"), false);
  assert.deepEqual(share.ogDayInput(DAY).names, ["Abba Testfather", "Abba Testspeaker", "Fr Testmodern"]);
});

test("card availability uses the build precheck when present", () => {
  assert.deepEqual(availability({ ...S1, card: { square: false, portrait: true } }), { square: false, portrait: true });
  assert.deepEqual(themeAvailability({ ...DAY, theme_card: { portrait: true } }), { portrait: true });
  assert.equal(fileName("x-y", "theme"), "neptic-fathers-x-y-theme.png");
});

test("card palette text colours meet 4.5:1 on parchment", () => {
  const L = (h) => {
    const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const bg = L(PALETTE.background);
  for (const k of ["ink", "accent", "muted", "gilt"]) {
    const fg = L(PALETTE[k]);
    assert.ok((Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05) >= 4.5, k);
  }
});
