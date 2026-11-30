// Search and Ask ranking (DESIGN §2.3, §3.7, §6): at most 3 days, then at most
// 6 sayings with at most 2 per Father; fuzzy, offline; normalisation mirrors §5.4.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { normalize, comparisonKey, fold, tokens, stem, editDistance } from "../../app/js/core/normalize.js";
import { ask, buildAskIndex, createSearcher, matchTerms, ASK_LIMITS, asList } from "../../app/js/core/search.js";

const dataDir = new URL("../fixtures/ui/data/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", dataDir), "utf8"));
const content = JSON.parse(readFileSync(new URL(manifest.files.content, dataDir), "utf8"));
const askIndex = JSON.parse(readFileSync(new URL(manifest.files.search, dataDir), "utf8"));

test("normalize mirrors tools/normalize.py steps 1-6", () => {
  assert.equal(normalize("“Watch,” he said — ‘always’."), '"Watch," he said - \'always\'.');
  assert.equal(normalize("watch-\nfulness of the heart"), "watchfulness of the heart");
  assert.equal(normalize("soft­hyphen and zero​width"), "softhyphen and zerowidth");
  assert.equal(normalize("a b   c\n\td"), "a b c d");
  assert.equal(normalize("What then ? Pray ; watch : always !"), "What then? Pray; watch: always!");
  assert.equal(normalize("ﬁne"), "fine", "NFKC folds ligatures");
  assert.equal(normalize("Keep Case, and Punctuation."), "Keep Case, and Punctuation.");
  assert.equal(comparisonKey("self-reproach and long-suffering"), "selfreproach and longsuffering");
  assert.equal(normalize(null), "");
});

test("fold and tokens for search", () => {
  assert.equal(fold("Can’t PRAY — at all!"), "cant pray at all");
  assert.equal(fold("Hesychía"), "hesychia");
  assert.deepEqual(tokens("The prayer of the heart"), ["prayer", "heart"]);
  assert.equal(stem("praying"), stem("prayers"));
  assert.equal(stem("judging"), stem("judgement"));
  assert.equal(stem("humbled"), stem("humble"));
  assert.notEqual(stem("pray"), stem("prey"));
  assert.equal(editDistance("humilty", "humility"), 1);
  assert.equal(editDistance("anger", "angre"), 1);
  assert.ok(editDistance("prayer", "despair", 2) > 2);
});

test("the shipped fixture index equals buildAskIndex(content)", () => {
  assert.deepEqual(buildAskIndex(content), askIndex);
});

test("ask index weights: day theme 3, primary theme 2, saying subtheme 2", () => {
  const e = askIndex.ask["judging others"];
  const days = Object.fromEntries(e.days);
  assert.equal(days["humility-01"], 3);
  assert.equal(days["humility-03"], 3);
  assert.equal(days["humility-02"], undefined, "a sibling day theme does not match a day-theme phrase");
  const h = Object.fromEntries(askIndex.ask["humility"].days);
  assert.equal(h["humility-02"], 2);
  assert.ok(e.sayings.every(([, w]) => w === 2));
});

test("ask: days first, at most 3; sayings at most 6, at most 2 per Father", () => {
  for (const q of ["humility", "prayer", "watchfulness", "pride", "thoughts", "repentance tears", "humility prayer watchfulness love"]) {
    const r = ask(q, { askIndex, content });
    assert.ok(r.days.length <= ASK_LIMITS.days, q);
    assert.ok(r.sayings.length <= ASK_LIMITS.sayings, q);
    const per = new Map();
    for (const s of r.sayings) per.set(s.father, (per.get(s.father) || 0) + 1);
    assert.ok([...per.values()].every((n) => n <= 2), `${q}: per-Father cap`);
    const scores = r.days.map((d) => d.score);
    assert.deepEqual(scores, [...scores].sort((a, b) => b - a), `${q}: days ranked`);
  }
  const wide = ask("humility prayer watchfulness love", { askIndex, content });
  assert.equal(wide.days.length, 3);
  assert.equal(wide.sayings.length, 6);
});

test("ask: everyday phrases, synonyms, opposites and typos", () => {
  const cant = ask("I can't pray", { askIndex, content });
  assert.deepEqual(cant.days.map((d) => d.id), ["prayer-02"]);
  assert.ok(cant.matched.some((m) => m.label === "Prayer in dryness"));

  const anger = ask("anger", { askIndex, content });
  // both love-of-enemies days; the ordinary (five-saying) day leads the feast
  assert.deepEqual(anger.days.map((d) => d.id), ["love-01", "feast-abba-alpha"]);

  const typo = ask("humilty", { askIndex, content });
  assert.ok(typo.days.length > 0 && typo.days.every((d) => d.id.startsWith("humility-")));

  const judged = ask("I keep judging people", { askIndex, content });
  assert.ok(judged.days.length && judged.days[0].id.startsWith("humility-"));

  const wander = ask("My mind wanders when I pray", { askIndex, content });
  assert.ok(wander.days.some((d) => d.id.startsWith("watchfulness-")));
  assert.ok(wander.matched.length >= 1);
});

test("ask: nothing matched gives an empty result, never invented text", () => {
  const r = ask("quantum spreadsheets", { askIndex, content });
  assert.deepEqual([r.days, r.sayings, r.matched], [[], [], []]);
  assert.deepEqual(ask("", { askIndex, content }).days, []);
});

test("ask skips withdrawn and unpublished records", () => {
  const r1 = ask("judging others", { askIndex, content });
  const first = r1.days[0].id;
  const r2 = ask("judging others", { askIndex, content, withdrawn: new Set([first]) });
  assert.ok(!r2.days.some((d) => d.id === first));
  const sid = r1.sayings[0].id;
  const r3 = ask("judging others", { askIndex, content, withdrawn: new Set([sid]) });
  assert.ok(!r3.sayings.some((s) => s.id === sid));
});

test("ask works without the search bundle, building the index from content", () => {
  const a = ask("can't pray", { askIndex, content });
  const b = ask("can't pray", { content });
  assert.deepEqual(a, b);
});

test("matchTerms reports phrase and fuzzy matches with confidence", () => {
  const m = matchTerms("gossip about others", askIndex);
  assert.equal(m.get("gossip about others"), 1);
  const f = matchTerms("distractoin", askIndex);
  assert.equal(f.get("distraction"), 0.6);
});

test("full-text search groups the Fathers' words before the notes", () => {
  const s = createSearcher(content);
  const r = s.search("synthetic fixture humility");
  assert.ok(r.fathers.length > 0);
  assert.ok(r.fathers.every((x) => x.kind === "saying"));
  const n = s.search("Not Judging Your Brother");
  assert.equal(n.notes[0].kind, "day");
  assert.equal(n.notes[0].id, "humility-01");
  const g = s.search("hesychia");
  assert.ok(g.notes.some((x) => x.kind === "glossary" && x.id === "hesychia"));
  const saint = s.search("Amma Beta");
  assert.ok(saint.fathers.length > 0 && saint.fathers.every((x) => content.sayings.find((y) => y.id === x.id).saint === "amma-beta"));
  const prefix = s.search("watchf");
  assert.ok(prefix.notes.some((x) => x.id.startsWith("watchfulness")));
  assert.deepEqual(s.search("   ").fathers, []);
});

test("full-text search runs well under 50 ms on a 150-day-sized corpus", () => {
  const big = { ...content, days: [], sayings: [] };
  for (let k = 0; k < 13; k++) {
    for (const d of content.days) big.days.push({ ...d, id: `${d.id}-k${k}` });
    for (const x of content.sayings) big.sayings.push({ ...x, id: `${x.id}-k${k}` });
  }
  const s = createSearcher(big);
  s.search("warm up");
  const t0 = performance.now();
  for (let i = 0; i < 10; i++) s.search(`fixture saying layout ${i}`);
  assert.ok((performance.now() - t0) / 10 < 50);
});

test("asList accepts arrays and id maps", () => {
  assert.deepEqual(asList({ "a-1": { label: "A" } }), [{ id: "a-1", label: "A" }]);
  assert.deepEqual(asList(null), []);
});

test("fixtures are synthetic", () => {
  for (const s of content.sayings) assert.match(s.excerpt.text, /synthetic fixture text/);
  assert.ok(readdirSync(dataDir).every((f) => /^(manifest|content\.[0-9a-f]{8}|search\.[0-9a-f]{8})\.json$/.test(f)));
});
