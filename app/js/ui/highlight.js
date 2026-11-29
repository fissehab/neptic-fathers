// Marks the words of a query inside rendered text (Search and Ask results).
// Matching is by search stem, so "praying" marks "prayer" and "prayed".
// Text only: words are wrapped in <mark class="hit">; nothing is parsed as HTML.

import { tokens, stem, fold } from "../core/normalize.js";

const STOP = new Set(["the", "and", "can", "cant", "dont", "how", "why", "feel", "get", "keep", "about"]);

export function queryStems(query) {
  return new Set(tokens(query).filter((t) => t.length >= 3 && !STOP.has(t)).map(stem));
}

const WORD = /[\p{L}\p{N}’']+/gu;

/** Wrap matching words under `root` in <mark class="hit">. Returns the number marked. */
export function markMatches(root, stems) {
  if (!root || !stems || !stems.size) return 0;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement && n.parentElement.closest("mark, script, style, button") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const nodes = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
  let count = 0;
  for (const node of nodes) {
    const text = node.nodeValue;
    let last = 0, frag = null;
    for (const m of text.matchAll(WORD)) {
      const f = fold(m[0]);
      if (!f || !stems.has(stem(f))) continue;
      frag = frag || document.createDocumentFragment();
      frag.append(text.slice(last, m.index));
      const mark = document.createElement("mark");
      mark.className = "hit";
      mark.textContent = m[0];
      frag.append(mark);
      last = m.index + m[0].length;
      count++;
    }
    if (frag) {
      frag.append(text.slice(last));
      node.replaceWith(frag);
    }
  }
  return count;
}
