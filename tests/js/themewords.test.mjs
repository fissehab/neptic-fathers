// The day's theme words in the sayings (owner feature): whole words, case-insensitive,
// inflections and possessives, curly or straight apostrophes, never parts of words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { findThemeWords, themeMatcher, themeWordsFor } from "../../app/js/ui/themewords.js";

const words = (text, forms) => findThemeWords(text, forms).map(({ start, end }) => text.slice(start, end));

test("whole words, any case, never inside another word", () => {
  const forms = ["humility", "humble"];
  assert.deepEqual(words("Humility is the HUMBLE way; humbug is not.", forms), ["Humility", "HUMBLE"]);
  assert.deepEqual(words("unhumbled and humbleness", ["humble"]).includes("unhumbled"), false);
  assert.deepEqual(words("prideful pride pride’s", ["pride"]), ["pride", "pride’s"]);
});

test("inflections join through the stemmer; possessives and both apostrophes", () => {
  const forms = ["humble", "prayer"];
  assert.deepEqual(words("He was humbled and humbles himself, praying in prayers.", forms), ["humbled", "humbles", "praying", "prayers"]);
  assert.deepEqual(words("God’s mercy, God's love, gods", ["God"]), ["God’s", "God's"]);
  const m = themeMatcher(["self-reproach"]);
  assert.equal(m("self-reproach"), true);
  assert.equal(m("reproach"), false);
});

test("the offsets cover exactly the word, so the text is never altered", () => {
  const text = "“Be humble,” he said.";
  const [hit] = findThemeWords(text, ["humble"]);
  assert.equal(text.slice(hit.start, hit.end), "humble");
});

test("forms come from the day theme and the primary theme (single-word labels as a fallback)", () => {
  assert.deepEqual(themeWordsFor([{ highlight: ["meek", "meekness"] }, { label: "Humility", highlight: ["humility", "humble"] }]),
    ["meek", "meekness", "humility", "humble"]);
  assert.deepEqual(themeWordsFor([{ label: "Humility" }, { label: "The fear of God" }, null]), ["Humility"]);
});
