// core/citation.js in the binding format (work/reviews/CITATION_FORMAT.md):
// line 1 "<work> <section> · <book/volume>, p. N" (page only for printed copies),
// line 2 "tr. <surnames>" / "ed. <names>"; nothing appears twice. Synthetic records.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanLabel, credit, renderTemplate, surnames, editorsShort, translatorLine, roman, pageText } from "../../app/js/core/citation.js";

const S = (ref, page = { printed: 10, scheme: "printed" }) => ({ id: "x", work: "w", ref, excerpt: { text: "Synthetic.", page } });
const text = (parts) => parts.map((p) => p.text).join("");

test("templates: italics, placeholders, and an empty placeholder takes its separator", () => {
  const parts = renderTemplate("{title} {label} · *Philokalia* II, {pages}", { title: "A Synthetic Century", label: "27", pages: "p. 19" });
  assert.equal(text(parts), "A Synthetic Century 27 · Philokalia II, p. 19");
  assert.deepEqual(parts.filter((p) => p.i).map((p) => p.text), ["Philokalia"]);
  assert.equal(text(renderTemplate("*{title}*, {label}, {pages}", { title: "Synthetic Sayings", label: "Testius 21" })), "Synthetic Sayings, Testius 21");
  assert.equal(text(renderTemplate("{title} {label} · *Philokalia* I, {pages}", { title: "A Discourse", pages: "p. 9" })), "A Discourse · Philokalia I, p. 9");
  assert.equal(text(renderTemplate("*{title}* {label}", { title: "Synthetic Warfare", label: "I.26" })), "Synthetic Warfare I.26");
});

test("credit from a template: the saint is never repeated, line 2 is the credit field", () => {
  const work = { id: "w", book: "cassian", short_title: "Synthetic Conferences", citation: "*{title}* {label}" };
  const person = { id: "p", name_line: "Abba Testius", attribution_prefix: "As recounted by St Host" };
  const c = credit(S({ label: "2.4 (Abba Testius)" }, { pdf: 3, printed: 9, scheme: "ccel" }), { person, work, translation: { id: "t", credit: "tr. Testman" } });
  assert.equal(c.citation, "Synthetic Conferences 2.4");
  assert.equal(c.translator, "tr. Testman");
  assert.equal(c.line, "Abba Testius, as recounted by St Host, Synthetic Conferences 2.4");
  const other = credit(S({ label: "2.4 (Abba Other)" }, { scheme: "ccel" }), { person, work });
  assert.equal(other.citation, "Synthetic Conferences 2.4 (Abba Other)");
  // a label equal to the title is dropped (works cited by page alone)
  const disc = { id: "d", book: "philokalia", short_title: "A Discourse", citation: "{title} {label} · *Philokalia* I, {pages}" };
  assert.equal(credit(S({ label: "A Discourse" }), { work: disc }).citation, "A Discourse · Philokalia I, p. 10");
  // credit null: no translator named, no line 2
  assert.equal(translatorLine({ id: "t", credit: null, translator: "C.O.P.T." }), "");
});

test("fallback rules by book when a work has no template", () => {
  const ward = { id: "ward", book: "ward", title: "The Synthetic Sayings" };
  assert.equal(credit(S({ label: "Abba Testius 21", abba: "testius" }, { printed: 170, scheme: "printed" }), { work: ward }).citation,
    "Sayings of the Desert Fathers, Testius 21, p. 170");
  const uw = { id: "uw", book: "unseen_warfare", title: "Unseen Warfare" };
  assert.equal(credit(S({ part: 1, number: 26, label: "Part 1, ch. 26" }, { pdf: 99, scheme: "pdf-edition" }), { work: uw }).citation, "Unseen Warfare I.26");
  const pk = { id: "pk", book: "philokalia", title: "On Synthetic Watching: One Hundred Texts", short_title: "On Synthetic Watching" };
  const person = { id: "p", name_line: "St Testius of Nowhere" };
  assert.equal(credit(S({ volume: 2, label: "St Testius of Nowhere, On Synthetic Watching: One Hundred Texts, 15" }, { printed: 19, scheme: "printed" }), { work: pk, person }).citation,
    "On Synthetic Watching 15 · Philokalia II, p. 19");
});

test("edited works: the editors are on the name line, so line 2 does not repeat them", () => {
  const work = { id: "uw", book: "unseen_warfare", short_title: "Synthetic Warfare", citation: "*{title}* {label}" };
  for (const person of [
    { id: "e", kind: "editors", name_line: "St Alpha the First and St Beta the Second" },
    { id: "e", kind: "editors", name_line: "Synthetic Warfare", descriptor: "ed. St Alpha the First and St Beta the Second" },
  ]) {
    const c = credit(S({ label: "I.26" }, { pdf: 32, scheme: "pdf-edition" }), { person, work, translation: { id: "t", credit: "ed. Sts Alpha & Beta" } });
    assert.equal(c.who, "Edited by St Alpha the First and St Beta the Second");
    assert.equal(c.citation, "Synthetic Warfare I.26");
    assert.equal(c.translator, "");
  }
  assert.equal(editorsShort("St Alpha the First and St Beta the Second"), "Sts Alpha & Beta");
});

test("names, numerals and pages", () => {
  assert.equal(surnames("G. E. H. Testa, Philip Testb, Kallistos Testc"), "Testa, Testb & Testc");
  assert.equal(surnames("Benedicta Testward SLG"), "Testward");
  assert.equal(surnames("Holy Synthetic Monastery"), "Holy Synthetic Monastery");
  assert.equal(roman(4), "IV");
  assert.equal(pageText(S({}, { printed: 7, printed_end: 8, scheme: "printed" })), "pp. 7–8");
  assert.equal(pageText(S({}, { printed: 7, scheme: "mason" })), "");
  assert.equal(cleanLabel("On Synthetic Watching", { title: "On Synthetic Watching" }), null);
});

test("old-style labels are read in the short form the templates expect", async () => {
  const { legacyLabel } = await import("../../app/js/core/citation.js");
  assert.equal(legacyLabel("cassian", "Conference 19, ch. 14"), "19.14");
  assert.equal(legacyLabel("cassian", "Conference 1, ch. 17 (Abba Moses)"), "1.17 (Abba Moses)");
  assert.equal(legacyLabel("macarius", "Homily 32, §10"), "32.10");
  assert.equal(legacyLabel("isaiah_scetis", "Discourse 29"), "29");
  assert.equal(legacyLabel("unseen_warfare", "Part 2, ch. 5"), "II.5");
  assert.equal(legacyLabel("ward", "Abba Copres 2"), "Copres 2");
  assert.equal(legacyLabel("ladder", "Step 1, 12"), "Step 1.12");
  assert.equal(legacyLabel("ward", "Poemen 21"), "Poemen 21");
});
