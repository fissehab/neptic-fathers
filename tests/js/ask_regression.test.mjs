// Ask relevance over the REAL content (code_quality H3, ux C1/M6): sensible top
// results for everyday struggles, at most 2 sayings per work and per Father,
// ordinary days before feasts, no alphabetical or single-book bias, and a
// crisis query raises the safety flag while still returning passages of hope.
import { test } from "node:test";
import assert from "node:assert/strict";
import { realContent } from "./real_content.mjs";
import { ask, buildAskIndex, crisisConfig, isCrisis } from "../../app/js/core/search.js";

const content = realContent();
const idx = buildAskIndex(content);
const days = new Map(content.days.map((d) => [d.id, d]));
const sayings = new Map(content.sayings.map((s) => [s.id, s]));
const themes = new Map(content.themes.map((t) => [t.id, t]));
const primaryOf = (id) => { let t = themes.get(id); const seen = new Set(); while (t && t.parent && !seen.has(t.id)) { seen.add(t.id); t = themes.get(t.parent) || t; } return t ? t.id : id; };

// query -> themes (any level) of which one must be among the matched themes,
// and the primary themes acceptable for the top day (null: no day required).
const CASES = {
  anger: [["anger", "anger-and-meekness"], ["passions-virtues", "love"]],
  angry: [["anger", "anger-and-meekness"], ["passions-virtues", "love"]],
  "can't pray": [["prayer", "dryness-in-prayer", "attention-in-prayer"], ["prayer"]],
  despair: [["despair", "hope-against-despair"], ["repentance", "spiritual-warfare"]],
  depression: [["despair", "hope-against-despair", "dejection"], ["repentance", "spiritual-warfare"]],
  pride: [["pride", "humility", "pride-and-humility"], ["humility"]],
  lust: [["chastity", "lust"], ["purity-of-heart", "spiritual-warfare", "passions-virtues"]],
  envy: [["envy", "not-envying", "jealousy"], null],
  fear: [["fear", "faith-in-battle", "fear-of-god"], null],
  grief: [["grief", "mourning", "inward-grief", "tears-and-mourning"], ["repentance"]],
  lonely: [["solitude", "loneliness", "stillness"], null],
  money: [["avarice", "poverty", "renunciation", "almsgiving", "greed"], ["asceticism", "love", "passions-virtues"]],
  lazy: [["acedia", "sloth", "keeping-the-cell"], null],
  tired: [["acedia", "sloth", "keeping-the-cell", "weariness"], null],
  "judging others": [["not-judging", "judgment"], null],
  forgiveness: [["forgiveness"], ["love", "repentance"]],
  "distracted in prayer": [["attention-in-prayer"], ["prayer"]],
  "distracted during prayer": [["attention-in-prayer"], ["prayer"]],
  death: [["remembrance-of-death"], ["watchfulness"]],
  humility: [["humility"], ["humility"]],
  suicide: [["hope-against-despair", "despair", "hope"], ["repentance", "spiritual-warfare"]],
};

const results = Object.fromEntries(Object.keys(CASES).map((q) => [q, ask(q, { askIndex: idx, content })]));

for (const [q, [want, dayPrimaries]] of Object.entries(CASES)) {
  test(`ask "${q}": sensible matches and top results`, () => {
    const r = results[q];
    const matched = r.matched.map((m) => m.id);
    assert.ok(want.some((t) => matched.includes(t)), `${q}: matched ${matched.join(", ")}`);
    assert.ok(r.sayings.length >= 3, `${q}: ${r.sayings.length} sayings`);
    if (dayPrimaries) {
      assert.ok(r.days.length >= 1, `${q}: no day`);
      const top = days.get(r.days[0].id);
      assert.ok(dayPrimaries.includes(primaryOf(top.theme)) || want.includes(top.day_theme), `${q}: top day ${top.id} (${top.theme})`);
    }
    const works = r.sayings.map((s) => sayings.get(s.id).work);
    const fathers = r.sayings.map((s) => { const x = sayings.get(s.id); return x.speaker || x.saint; });
    assert.ok(new Set(works).size >= Math.min(3, works.length), `${q}: works ${works}`);
    for (const w of new Set(works)) assert.ok(works.filter((x) => x === w).length <= 2, `${q}: more than 2 from ${w}`);
    for (const f of new Set(fathers)) assert.ok(fathers.filter((x) => x === f).length <= 2, `${q}: more than 2 from ${f}`);
  });
}

test("crisis queries raise the safety flag and still return hope", () => {
  const cfg = crisisConfig(idx, content);
  for (const q of ["suicide", "I want to die", "thinking of killing myself", "self-harm", "Suicidal thoughts", "depression", "I feel depressed", "hopeless", "I can't go on"]) {
    assert.ok(isCrisis(q, cfg), q);
    const r = ask(q, { askIndex: idx, content });
    assert.equal(r.crisis, true, q);
    assert.ok(r.sayings.length >= 3, `${q}: hope passages follow`);
  }
  for (const q of ["anger", "death", "pride", "dying to self", "die"]) assert.equal(ask(q, { askIndex: idx, content }).crisis, false, q);
  // the built-in list is used when the content carries none
  const bare = crisisConfig({ ask: {} }, { themes: [] });
  assert.ok(isCrisis("want to die", bare) && bare.theme === "hope-against-despair");
});

test("ordinary days come before feasts when both match", () => {
  for (const [q, r] of Object.entries(results)) {
    const kinds = r.days.map((d) => days.get(d.id).kind || "ordinary");
    const firstFeast = kinds.findIndex((k) => k !== "ordinary");
    if (firstFeast >= 0) assert.ok(!kinds.slice(firstFeast).includes("ordinary") || firstFeast > 0, `${q}: ${kinds}`);
    if (r.days.length) assert.equal(kinds[0], "ordinary", `${q}: a feast leads`);
  }
});

test("no Cassian and no alphabetical bias across the queries", () => {
  const all = Object.values(results).flatMap((r) => r.sayings.map((s) => sayings.get(s.id)));
  const share = (pred) => all.filter(pred).length / all.length;
  const cassian = share((s) => s.saint === "cassian" || /^cassian/.test(s.id) || s.work === "cassian");
  if (process.env.NF_DEBUG) console.log({ cassian, ac: share((s) => /^[a-c]/.test(s.id)), works: new Set(all.map((s) => s.work)).size });
  assert.ok(cassian <= 0.2, `Cassian share ${cassian.toFixed(2)}`);
  const ac = share((s) => /^[a-c]/.test(s.id));
  const corpusAc = content.sayings.filter((s) => /^[a-c]/.test(s.id)).length / content.sayings.length;
  assert.ok(ac <= corpusAc + 0.15, `a–c share ${ac.toFixed(2)} against ${corpusAc.toFixed(2)} in the corpus`);
  const works = new Set(all.map((s) => s.work));
  assert.ok(works.size >= 15, `${works.size} works across the queries`);
});

test("queries that once returned nothing now return passages", () => {
  for (const q of ["angry", "sadness", "laziness", "greed and money", "envy", "God", "sleep", "logismoi", "depression", "want to die"]) {
    const r = ask(q, { askIndex: idx, content });
    assert.ok(r.sayings.length + r.days.length > 0, q);
  }
});
