// Text normalisation shared by search and Ask.
//
// normalize() mirrors tools/normalize.py (DESIGN §5.4) step for step, so the
// same string gives the same result in Python and in the browser:
//   1. NFKC
//   2. curly quotes become straight; every dash becomes "-"
//   3. a line-end "letter-\nletter" is joined
//   4. soft hyphens and zero-width characters removed; NBSP becomes a space;
//      whitespace collapses
//   5. spaces before ; : ? ! are closed up
//   6. case and punctuation are kept
// comparisonKey() additionally drops intra-word hyphens (step 3, key only).
// fold(), tokens() and stem() are search helpers on top of normalize().

const SINGLE_QUOTES = /[‘’‚‛′ʼ]/g;
const DOUBLE_QUOTES = /[“”„‟″]/g;
const DASHES = /[‐‑‒–—―−﹘﹣－]/g;
const INVISIBLE = /[­​‌‍⁠﻿]/g;
const NBSP = /[   ]/g;
const LINE_END_HYPHEN = /(\p{L})-[ \t]*\r?\n\s*(\p{L})/gu;
const INTRA_WORD_HYPHEN = /(\p{L})-(?=\p{L})/gu;

export function normalize(text) {
  if (text == null) return "";
  let s = String(text).normalize("NFKC");
  s = s.replace(SINGLE_QUOTES, "'").replace(DOUBLE_QUOTES, '"').replace(DASHES, "-");
  s = s.replace(LINE_END_HYPHEN, "$1$2");
  s = s.replace(INVISIBLE, "").replace(NBSP, " ");
  s = s.replace(/\s+/g, " ").trim();
  s = s.replace(/ +([;:?!])/g, "$1");
  return s;
}

export function comparisonKey(text) {
  return normalize(text).replace(INTRA_WORD_HYPHEN, "$1");
}

// Lower case, accents removed, apostrophes dropped ("can't" -> "cant"),
// other punctuation turned into spaces.
export function fold(text) {
  return comparisonKey(text)
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .replace(/['`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export const STOPWORDS = new Set((
  "a an and are as at be but by for from had has have he her his i if in into is it its me my " +
  "of on or our she so than that the their them then there these they this those to was we were " +
  "what when which who will with you your am do does did not no"
).split(" "));

export function tokens(text, { keepStopwords = false } = {}) {
  const f = fold(text);
  if (!f) return [];
  const out = f.split(" ");
  return keepStopwords ? out : out.filter((t) => !STOPWORDS.has(t));
}

// Everyday forms the suffix rules cannot join ("angry" and "anger").
const IRREGULAR = new Map(Object.entries({
  angry: "anger", angrier: "anger", angrily: "anger", angered: "anger", angering: "anger",
  hungry: "hunger", hungered: "hunger", greed: "greed", greedy: "greed", greedily: "greed", need: "need", seed: "seed",
  envious: "envy", envied: "envy", envying: "envy", jealous: "jealousy",
  proud: "pride", afraid: "fear", fearful: "fear", lazy: "lazy", lazily: "lazy",
  lonely: "lonely", loneliness: "lonely", alone: "lonely",
  died: "die", dying: "die", dead: "death", humble: "humble", humbly: "humble", humbled: "humble",
  forgave: "forgive", forgiven: "forgive", forgiving: "forgive", forgiveness: "forgive",
  sadder: "sad", saddened: "sad", sadness: "sad",
  tired: "tire", tiredness: "tire", weary: "weary", weariness: "weary",
  depressed: "depression", depressing: "depression",
}));

// "-er" words that are not agent nouns: never cut ("ladder" is not "lad").
const KEEP_ER = new Set(("anger hunger ladder letter danger finger wonder order power water murder mother father " +
  "brother sister other under never ever after together matter master monster prayer").split(" "));

// A light English stemmer: enough to join "praying"/"prayers"/"prayed",
// "judging"/"judgement" and "laziness"/"lazy", never so aggressive that
// unrelated words collide.
export function stem(word) {
  let w = word;
  const irregular = IRREGULAR.has(w);
  if (irregular) w = IRREGULAR.get(w);
  if (w.length <= 3) return w;
  if (w === "prayer" || w === "prayers") return "pray";
  const rules = irregular ? [] : [
    ["fulness", "ful"], ["iveness", "ive"], ["ousness", "ous"], ["ements", "e"], ["ement", "e"],
    ["ments", ""], ["ment", ""], ["iness", "y"], ["ness", ""], ["ities", "ity"], ["ings", ""], ["ing", ""],
    ["ied", "y"], ["ies", "y"], ["edly", ""], ["ed", ""], ["ers", ""], ["er", ""], ["ly", ""],
    ["es", ""], ["s", ""],
  ];
  for (const [suf, rep] of rules) {
    if (w.endsWith(suf) && w.length - suf.length + rep.length >= 3) {
      if (suf === "s" && (w.endsWith("ss") || w.endsWith("us") || w.endsWith("is"))) continue;
      if (suf === "es" && !/(sses|shes|ches|xes|zes)$/.test(w)) continue;
      if ((suf === "er" || suf === "ers") && KEEP_ER.has(suf === "ers" ? w.slice(0, -1) : w)) break;
      if (suf === "ly" && w.length <= 6) break;
      w = w.slice(0, w.length - suf.length) + rep;
      break;
    }
  }
  // "judg" / "judge", "humbl" / "humble": drop a trailing e and undouble.
  if (w.length > 3 && w.endsWith("e")) w = w.slice(0, -1);
  if (w.length > 3 && /([bdfgklmnprt])\1$/.test(w)) w = w.slice(0, -1);
  return w;
}

// Damerau-Levenshtein distance with an early exit above `max`.
export function editDistance(a, b, max = 2) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const n = a.length, m = b.length;
  let prev2 = null, prev = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, prev2[j - 2] + 1);
      }
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[m];
}
