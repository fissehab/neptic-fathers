import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as st from "../../../app/js/core/speechtext.js";
import { makeContent, addFiveDay, FIVE_DAY } from "./_fixtures.mjs";
import { loadPronunciations } from "./_helpers.mjs";

const pron = loadPronunciations();
let content;
beforeEach(() => { content = makeContent(); st.configure({ content, pronunciations: pron }); });

const speech = (segs) => segs.filter((s) => s.kind === "speech");
const blocksInOrder = (segs) => [...new Set(speech(segs).map((s) => s.block))];

describe("order and modes", () => {
  test("sayings mode: theme, then three sayings, no notes", () => {
    const segs = st.segments({ kind: "day", id: "humility-07" }, "sayings");
    assert.deepEqual(blocksInOrder(segs), ["theme", "s1", "s2", "s3"]);
    assert.equal(segs[0].spoken, "Today's theme: Humility.");
    assert.equal(segs[1].spoken, "A Synthetic Test Title.");
    assert.equal(segs.at(-1).kind, "speech", "no trailing pause");
  });

  test("full mode adds context, meditation and question in order", () => {
    const segs = st.segments({ kind: "day", id: "humility-07" }, "full");
    assert.deepEqual(blocksInOrder(segs), ["theme", "s1", "s2", "s3", "context", "meditation", "question"]);
    const leads = speech(segs).filter((s) => s.role === "lead").map((s) => s.spoken);
    assert.deepEqual(leads.slice(-3), ["Context.", "For Meditation, written for this app.", "For today:"]);
    assert.equal(speech(segs).at(-1).spoken, "What synthetic question will you carry today?");
  });

  test("each saying is introduced by its Father and source", () => {
    const segs = st.segments({ kind: "day", id: "humility-07" }, "sayings");
    const leads = speech(segs).filter((s) => /^s\d$/.test(s.block) && s.role === "lead").map((s) => s.spoken);
    assert.equal(leads[0], "The first saying. Abba Pee-men, from the Sayings of the Desert Fathers, saying twenty-one.");
    assert.equal(leads[1], "The second saying. Saint Isaac the Syrian, from the Ascetical Homilies, homily sixty-four.");
    assert.equal(leads[2], st.speakable("The third saying. From Unseen Warfare, edited by Saint Nicodemus and Saint Theophan, part one, chapter thirteen."));
    assert.equal(leads[2], "The third saying. From Unseen Warfare, edited by Saint Nik-o-dee-mus and Saint Thee-o-fan, part one, chapter thirteen.");
  });

  test("1.5 s pause between sayings, 1.0 s after the theme", () => {
    const segs = st.segments({ kind: "day", id: "humility-07" }, "full");
    const pauses = segs.filter((s) => s.kind === "pause");
    const after = (b) => pauses.filter((p) => p.after === b).at(-1).ms;
    assert.equal(after("theme"), 1000);
    assert.equal(after("s1"), 1500);
    assert.equal(after("s2"), 1500);
    assert.equal(after("s3"), 1500);
    // a pause always sits between two speech segments
    segs.forEach((s, i) => { if (s.kind === "pause") { assert.equal(segs[i - 1].kind, "speech"); assert.equal(segs[i + 1].kind, "speech"); } });
  });

  test("single saying: attribution and the saying, then stop", () => {
    const segs = st.segments({ kind: "saying", id: "isaac-hom-064-12" }, "full");
    const sp = speech(segs);
    assert.deepEqual([...new Set(sp.map((s) => s.block))], ["s2"], "keeps its block in the day");
    assert.equal(sp[0].spoken, "Saint Isaac the Syrian, from the Ascetical Homilies, homily sixty-four.");
    assert.equal(sp.length, 3);
    assert.ok(!sp.some((s) => /Context|Meditation/.test(s.spoken)));
  });

  test("feast day marks the first saying", () => {
    const segs = st.segments({ kind: "day", id: "feast-moses" }, "sayings");
    const lead = speech(segs).find((s) => s.block === "s1" && s.role === "lead");
    assert.match(lead.spoken, /^The first saying, on the feast of Abba Moses\. Abba Moses, as recounted by Saint John Kass-ee-un, from the Conferences, conference one, chapter seven\.$/);
  });

  test("a day page that is not today says 'The theme'", () => {
    const segs = st.segments({ kind: "day", id: "humility-07", today: false }, "sayings");
    assert.equal(segs[0].spoken, "The theme: Humility.");
  });

  test("unknown targets throw", () => {
    assert.throws(() => st.segments({ kind: "day", id: "nope-01" }), /unknown day/);
    assert.throws(() => st.segments({ kind: "saying", id: "nope-01" }), /unknown saying/);
  });
});

describe("indexes", () => {
  test("seg numbers restart at 0 in every block and index is global", () => {
    const segs = st.segments({ kind: "day", id: "humility-07" }, "full");
    const byBlock = {};
    for (const s of speech(segs)) (byBlock[s.block] = byBlock[s.block] || []).push(s.seg);
    for (const [b, list] of Object.entries(byBlock)) assert.deepEqual(list, list.map((_, i) => i), b);
    segs.forEach((s, i) => assert.equal(s.index, i));
  });

  test("saying sentences are displayed exactly, one span per sentence", () => {
    const segs = st.segments({ kind: "day", id: "humility-07" }, "sayings");
    const s1 = speech(segs).filter((s) => s.block === "s1" && s.role === "text");
    assert.equal(s1.map((s) => s.display).join(" "), content.sayings["ward-poemen-021"].excerpt.text);
    assert.deepEqual(s1.map((s) => s.seg), [1, 2]);
  });

  test("displayUnits groups display text by block, same seg numbers", () => {
    const units = st.displayUnits({ kind: "day", id: "humility-07" }, "full");
    assert.deepEqual(Object.keys(units), ["theme", "s1", "s2", "s3", "context", "meditation", "question"]);
    assert.equal(units.theme[0].text, "Humility");
    assert.equal(units.theme[1].text, "A Synthetic Test Title");
    assert.ok(units.meditation.some((u) => u.para === 1));
    const single = st.displayUnits({ kind: "saying", id: "ward-poemen-021" });
    assert.deepEqual(single.s1.map((u) => u.seg), units.s1.map((u) => u.seg));
  });

  test("blockStarts lists each block's first segment", () => {
    const segs = st.segments({ kind: "day", id: "humility-07" }, "full");
    const starts = st.blockStarts(segs);
    assert.deepEqual(starts.map((s) => s.block), st.BLOCKS.filter((b) => b !== "s4" && b !== "s5"));
    for (const s of starts) assert.equal(segs[s.index].seg, 0);
  });
});

describe("five-saying day (Addendum H)", () => {
  beforeEach(() => { addFiveDay(content); st.configure({ content, pronunciations: pron }); });

  test("blocks s1..s5, then the notes; every block starts at seg 0", () => {
    const segs = st.segments({ kind: "day", id: FIVE_DAY }, "full");
    assert.deepEqual(blocksInOrder(segs), ["theme", "s1", "s2", "s3", "s4", "s5", "context", "meditation", "question"]);
    assert.deepEqual(st.blockStarts(segs).map((s) => s.block), st.BLOCKS);
    assert.deepEqual(blocksInOrder(st.segments({ kind: "day", id: FIVE_DAY }, "sayings")), ["theme", "s1", "s2", "s3", "s4", "s5"]);
  });

  test("leads: the first saying ... the fifth saying", () => {
    const segs = st.segments({ kind: "day", id: FIVE_DAY }, "sayings");
    const leads = speech(segs).filter((s) => /^s\d$/.test(s.block) && s.role === "lead").map((s) => s.spoken.split(".")[0]);
    assert.deepEqual(leads, ["The first saying", "The second saying", "The third saying", "The fourth saying", "The fifth saying"]);
  });

  test("1.5 s between sayings and before the notes; a single saying keeps its block (s4)", () => {
    const segs = st.segments({ kind: "day", id: FIVE_DAY }, "full");
    const pauses = segs.filter((s) => s.kind === "pause");
    for (const b of ["s1", "s2", "s3", "s4", "s5"]) assert.equal(pauses.filter((p) => p.after === b).at(-1).ms, 1500);
    const single = speech(st.segments({ kind: "saying", id: "isaac-hom-021-03" }, "sayings"));
    assert.deepEqual([...new Set(single.map((s) => s.block))], ["s4"]);
    assert.equal(single[0].spoken.startsWith("The"), false, "a single saying's lead has no ordinal");
  });

  test("the three-saying day is unchanged alongside it", () => {
    const segs = st.segments({ kind: "day", id: "humility-07" }, "full");
    assert.deepEqual(blocksInOrder(segs), ["theme", "s1", "s2", "s3", "context", "meditation", "question"]);
  });
});

describe("spoken text", () => {
  test("Scripture references, LXX only", () => {
    assert.equal(st.speakable("Ps 50:17 (51:17 KJV)"), "Psalm fifty, verse seventeen");
    assert.equal(st.speakable("Ps 118:1–3"), "Psalm one hundred eighteen, verses one to three");
    assert.equal(st.speakable("Mt 5:8"), "Matthew, chapter five, verse eight");
    assert.equal(st.speakable("1 Cor 13:4-7"), "First Corinthians, chapter thirteen, verses four to seven");
    assert.equal(st.speakable("Rom 8:26, 28"), "Romans, chapter eight, verses twenty-six and twenty-eight");
    assert.equal(st.speakable("1 Kingdoms (1 Samuel) 2:3"), "First Kingdoms, chapter two, verse three");
    assert.equal(st.speakable("Psalm 50"), "Psalm fifty");
    assert.equal(st.speakable("Mark 5 is a number"), "Mark 5 is a number", "a book name with a bare chapter is left alone");
    assert.equal(st.speakable("Lk 18:13, KJV"), "Luke, chapter eighteen, verse thirteen");
    assert.equal(st.speakable("Lk 18:13, RSV"), "Luke, chapter eighteen, verse thirteen", "the RSV tag is not read");
    assert.equal(st.speakable("Ps 50:17 (51:17 Hebrew), Brenton LXX"), "Psalm fifty, verse seventeen", "nor the Brenton LXX tag");
  });

  test("meditation markers: the quote and the spoken reference", () => {
    const segs = st.segments({ kind: "day", id: "humility-07" }, "full");
    const m = speech(segs).filter((s) => s.block === "meditation");
    const withQuote = m.find((s) => /open my lips/.test(s.display));
    assert.equal(withQuote.display, "The psalmist prays “O Lord, thou shalt open my lips” (Ps 50:17 (51:17 Hebrew), Brenton LXX).");
    assert.equal(withQuote.spoken, "The psalmist prays “O Lord, thou shalt open my lips” (Psalm fifty, verse seventeen).");
    const father = m.find((s) => /Step 25/.test(s.display));
    assert.match(father.spoken, /Saint John Klim-a-kus, Step 25/);
  });

  test("page numbers are never read", () => {
    assert.equal(st.speakable("ch. 33 · p. 245 of this edition"), "chapter 33");
    assert.equal(st.speakable("Abba Poemen 21, p. 171"), "Abba Pee-men 21");
    assert.equal(st.speakable("See pp. 12–14 (PDF) here."), "See here.");
    assert.equal(st.speakable("on page 9 of the owner's copy, then"), "on, then");
    for (const s of speech(st.segments({ kind: "day", id: "humility-07" }, "full"))) {
      assert.doesNotMatch(s.spoken, /\b(171|205|300|60)\b/, s.spoken);
    }
  });

  test("Unseen Warfare credit is read as specified", () => {
    assert.equal(st.UNSEEN_WARFARE_CREDIT, "From Unseen Warfare, edited by Saint Nicodemus and Saint Theophan");
    const a = st.attribution(content.sayings["unseen-warfare-1-13-p0060"], content);
    assert.equal(a, "From Unseen Warfare, edited by Saint Nicodemus and Saint Theophan, part one, chapter thirteen");
  });

  test("source wording per reference kind", () => {
    assert.equal(st.attribution(content.sayings["brianchaninov-arena-33-p0245"], content),
      "St Ignatius Brianchaninov, from The Arena, chapter thirty-three");
    assert.equal(st.attribution(content.sayings["climacus-ladder-25-03"], content),
      "St John Climacus, from The Ladder of Divine Ascent, step twenty-five");
    content.works.ward = { id: "ward", title: "The Sayings of the Desert Fathers", spoken: "the Sayings of the Desert Fathers, the Alphabetical Collection" };
    assert.equal(st.attribution(content.sayings["ward-poemen-021"], content),
      "Abba Poemen, from the Sayings of the Desert Fathers, the Alphabetical Collection, saying twenty-one");
  });

  test("pronunciations apply to names and Greek terms, not to display", () => {
    const segs = st.segments({ kind: "saying", id: "brianchaninov-arena-33-p0245" });
    const sp = speech(segs);
    assert.match(sp[0].spoken, /Bree-an-chah-nee-noff/);
    assert.match(sp[1].spoken, /nep-sis/);
    assert.match(sp[2].spoken, /lo-ghiz-moy/);
    assert.equal(sp[1].display, "Synthetic sentence about watchfulness and nepsis.");
  });

  test("pronunciation matching is whole-word and longest-first", () => {
    const p = st.compilePronunciations({ entries: [
      { term: "Matta", spoken: "MAT" }, { term: "Matta El-Meskeen", spoken: "FULL" }, { term: "nous", spoken: "noose" },
      { term: "Abba Or", spoken: "Abba Ore", case_sensitive: true },
    ] });
    assert.equal(st.applyPronunciations("Matta El-Meskeen and Matta", p), "FULL and MAT");
    assert.equal(st.applyPronunciations("Nous, nousy, and nous.", p), "noose, nousy, and noose.");
    assert.equal(st.applyPronunciations("Abba Or or abba or", p), "Abba Ore or abba or");
  });

  test("abbreviations and regnal numbers", () => {
    assert.equal(st.speakable("St Silouan and Sts Peter and Paul"), "Saint See-loo-ahn and Saints Peter and Paul");
    assert.equal(st.speakable("H.H. Pope Shenouda III"), "His Holiness Pope Sheh-noo-da the Third");
    assert.equal(st.speakable("cf. the Psalms, e.g. this"), "compare the Psalms, for example, this");
  });
});

describe("sentences and numbers", () => {
  test("splits on sentence ends, not on abbreviations or initials", () => {
    assert.deepEqual(st.sentences("St. John spoke. Then he said, “Go.” And he went! Ps. 50 helps. A. B. Smith wrote."),
      ["St. John spoke.", "Then he said, “Go.”", "And he went!", "Ps. 50 helps.", "A. B. Smith wrote."]);
    assert.deepEqual(st.sentences("e.g. this one. And another"), ["e.g. this one.", "And another"]);
    assert.deepEqual(st.sentences("no capital. after it"), ["no capital. after it"]);
    assert.deepEqual(st.sentences(""), []);
  });

  test("number words", () => {
    assert.equal(st.numberToWords(0), "zero");
    assert.equal(st.numberToWords(17), "seventeen");
    assert.equal(st.numberToWords(21), "twenty-one");
    assert.equal(st.numberToWords(118), "one hundred eighteen");
    assert.equal(st.numberToWords(150), "one hundred fifty");
    assert.equal(st.ordinalWord(1), "first");
    assert.equal(st.ordinalWord(3), "third");
    assert.equal(st.ordinalWord(20), "twentieth");
    assert.equal(st.ordinalWord(42), "forty-second");
  });
});

test("audio modules avoid regex lookbehind, which iOS Safari before 16.4 cannot parse", async () => {
  const { readFileSync, readdirSync } = await import("node:fs");
  const { ROOT } = await import("./_helpers.mjs");
  const files = ["app/js/core/speechtext.js", "app/js/ui/player.js",
    ...readdirSync(`${ROOT}/app/js/audio`).map((f) => `app/js/audio/${f}`)];
  for (const f of files) assert.doesNotMatch(readFileSync(`${ROOT}/${f}`, "utf8"), /\(\?<[!=]/, f);
});

test("content collections may be maps, arrays or registry wrappers", () => {
  const c = makeContent();
  const arrays = {
    days: Object.values(c.days),
    sayings: Object.values(c.sayings),
    saints: { saints: Object.values(c.saints) },
    themes: { themes: Object.values(c.themes) },
    works: { works: [{ id: "isaac", book: "isaac", title: "The Ascetical Homilies of Saint Isaac the Syrian", short_title: "Homilies" },
      { id: "hesychios-watchfulness", book: "philokalia", title: "On Watchfulness and Holiness" }] },
  };
  const segs = st.segments({ kind: "day", id: "humility-07" }, "sayings", { content: arrays, pronunciations: null });
  assert.equal(segs[0].spoken, "Today's theme: Humility.");
  const lead2 = segs.find((s) => s.block === "s2" && s.seg === 0).spoken;
  assert.equal(lead2, "The second saying. Saint Isaac the Syrian, from The Ascetical Homilies of Saint Isaac the Syrian, homily sixty-four.");
  const phil = { id: "hesychios-watchfulness-005", saint: "hesychios", work: "hesychios-watchfulness", ref: { kind: "text", number: 5 } };
  assert.equal(st.attribution(phil, arrays), "Hesychios, from On Watchfulness and Holiness, in the Philokalia, text five");
  assert.equal(st.lookupIn(arrays, "works", "isaac").short_title, "Homilies");
  assert.equal(st.lookupIn(c, "sayings", "toString"), null, "no prototype keys");
});
