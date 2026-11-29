// The day's theme words, highlighted inside the Fathers' sayings on screen.
// Words come from themes.json `highlight` (word forms) of the day theme and the
// primary theme. Matching is whole-word and case-insensitive, accepts curly or
// straight apostrophes, and joins simple inflections through the search stemmer
// ("humbled" for "humble"), never parts of words ("humbug").
// Only the text inside the saying's blockquote is touched: words are wrapped in
// <em class="nf-theme-word">, text nodes are split but never changed, and the
// Listen sentence spans (data-seg) stay as they are. Copied and shared text,
// cards, OG images, static pages and Listen use the plain text.

import { fold, stem } from "../core/normalize.js";

// A word: letters and marks, with inner apostrophes or hyphens ("God’s", "self-will").
const WORD = /[\p{L}\p{M}]+(?:['’\-][\p{L}\p{M}]+)*/gu;

/** The highlight forms of the day: the day theme's and the primary theme's. */
export function themeWordsFor(themes) {
  const out = [];
  for (const t of themes) {
    if (!t) continue;
    if (Array.isArray(t.highlight) && t.highlight.length) out.push(...t.highlight);
    else if (t.label && !/\s/.test(t.label.trim())) out.push(t.label.trim());
  }
  return [...new Set(out.map((x) => String(x).trim()).filter(Boolean))];
}

/** A predicate for one word, from the forms. */
export function themeMatcher(forms) {
  const exact = new Set();
  const stems = new Set();
  for (const f of forms || []) {
    const k = fold(f);
    if (!k) continue;
    exact.add(k);
    if (!k.includes(" ") && k.length >= 4) stems.add(stem(k));
  }
  return (word) => {
    // A possessive is the word itself: "God’s" -> "God", "humility’s" -> "humility".
    const k = fold(String(word).replace(/['’]s$/i, ""));
    if (!k) return false;
    if (exact.has(k)) return true;
    return k.length >= 4 && stems.has(stem(k));
  };
}

/** [{start, end}] of the theme words in a string. */
export function findThemeWords(text, forms) {
  const match = typeof forms === "function" ? forms : themeMatcher(forms);
  const out = [];
  for (const m of String(text).matchAll(WORD)) {
    if (match(m[0])) out.push({ start: m.index, end: m.index + m[0].length });
  }
  return out;
}

/** Wrap the theme words under `root` in <em class="nf-theme-word">. Returns how many. */
export function markThemeWords(root, forms) {
  if (!root || !forms || !forms.length) return 0;
  const match = themeMatcher(forms);
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  const nodes = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!(n.parentElement && n.parentElement.closest("em.nf-theme-word, cite, .saint-name"))) nodes.push(n);
  }
  let count = 0;
  for (const node of nodes) {
    const text = node.nodeValue;
    const hits = findThemeWords(text, match);
    if (!hits.length) continue;
    const frag = doc.createDocumentFragment();
    let last = 0;
    for (const { start, end } of hits) {
      if (start > last) frag.append(text.slice(last, start));
      const em = doc.createElement("em");
      em.className = "nf-theme-word";
      em.textContent = text.slice(start, end);
      frag.append(em);
      last = end;
      count++;
    }
    if (last < text.length) frag.append(text.slice(last));
    node.replaceWith(frag);
  }
  return count;
}
