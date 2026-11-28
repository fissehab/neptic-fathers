// Offline search and Ask the Fathers (DESIGN §2.3, §3.7).
//
// Two indexes:
// - The Ask index, written by the build into search.<h8>.json as
//     {"version": 1, "ask": {"<folded term>": {"themes": [themeId],
//                                              "days": [[dayId, weight]],
//                                              "sayings": [[sayingId, weight]]}}}
//   Terms come from themes.json: labels, synonyms, everyday phrases and
//   opposites. Weights: a day whose day theme matches 3, whose primary theme
//   matches 2; a saying whose subtheme or theme matches 2, a teaching word 1.
//   buildAskIndex() below produces exactly that structure from the content
//   bundle, so the build can call it (or mirror it) and the app can fall
//   back to it when the search bundle is missing.
// - A full-text index over the Fathers' words and our notes, built in the
//   browser on first use from the content bundle (no extra download).
//
// ask() returns at most 3 days, then at most 6 sayings with at most 2 per
// Father. Nothing here generates text: results are IDs of reviewed records.

import { fold, tokens, stem, editDistance } from "./normalize.js";

export const ASK_LIMITS = Object.freeze({ days: 3, sayings: 6, perFather: 2 });

// Accept either an array of records or an {id: record} map.
export function asList(x) {
  if (!x) return [];
  if (Array.isArray(x)) return x;
  return Object.entries(x).map(([id, v]) => (v && typeof v === "object" && !v.id ? { id, ...v } : v));
}

function isLive(rec, withdrawn) {
  return rec && (rec.status == null || rec.status === "published") && !(withdrawn && withdrawn.has(rec.id));
}

function addPosting(map, id, w) {
  map.set(id, Math.max(map.get(id) || 0, w));
}

// ---------------------------------------------------------------- Ask index

export function buildAskIndex(content) {
  const themes = asList(content.themes);
  const days = asList(content.days).filter((d) => isLive(d));
  const sayings = asList(content.sayings).filter((s) => isLive(s) && (s.use == null || s.use === "main"));
  const terms = new Map(); // term -> {themes:Set, days:Map, sayings:Map}

  const entry = (term) => {
    const key = fold(term);
    if (!key) return null;
    if (!terms.has(key)) terms.set(key, { themes: new Set(), days: new Map(), sayings: new Map() });
    return terms.get(key);
  };

  const byId = new Map(themes.map((t) => [t.id, t]));
  for (const t of themes) {
    const words = [t.label, t.id.replace(/-/g, " "), ...(t.synonyms || []), ...(t.phrases || [])];
    const opposite = t.opposite && byId.get(t.opposite);
    const attach = (e, factor) => {
      e.themes.add(t.id);
      for (const d of days) {
        if (d.day_theme === t.id) addPosting(e.days, d.id, 3 * factor);
        else if (d.theme === t.id) addPosting(e.days, d.id, 2 * factor);
      }
      for (const s of sayings) {
        const tagged = (s.subthemes || []).includes(t.id) || (s.themes || []).includes(t.id) ||
          (s.day_themes || []).includes(t.id);
        if (tagged) addPosting(e.sayings, s.id, 2 * factor);
      }
    };
    for (const w of words) {
      const e = entry(w);
      if (e) attach(e, 1);
    }
    // The opposite passion leads to the remedy at half weight ("pride" -> humility).
    if (opposite) {
      for (const w of [opposite.label, ...(opposite.synonyms || [])]) {
        const e = entry(w);
        if (e) attach(e, 0.5);
      }
    }
  }
  // Teaching words, weight 1, when the bundle carries them (the build does).
  for (const s of sayings) {
    if (!s.teaching) continue;
    for (const tok of new Set(tokens(s.teaching))) {
      if (tok.length < 4) continue;
      const e = entry(tok);
      addPosting(e.sayings, s.id, 1);
    }
  }

  const ask = {};
  for (const key of [...terms.keys()].sort()) {
    const e = terms.get(key);
    const sortPairs = (m) => [...m.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    ask[key] = { themes: [...e.themes].sort(), days: sortPairs(e.days), sayings: sortPairs(e.sayings) };
  }
  return { version: 1, ask };
}

// Precomputed lookup structures for a given ask index (cached per object).
const prepared = new WeakMap();
function prepare(askIndex) {
  if (prepared.has(askIndex)) return prepared.get(askIndex);
  const single = [];
  const phrases = [];
  for (const key of Object.keys(askIndex.ask || {})) {
    const words = key.split(" ");
    if (words.length === 1) single.push({ key, stem: stem(key) });
    else {
      const sig = words.filter((w) => !["a", "an", "the", "of", "to", "my", "i"].includes(w));
      phrases.push({ key, stems: (sig.length ? sig : words).map(stem) });
    }
  }
  const p = { single, phrases };
  prepared.set(askIndex, p);
  return p;
}

function containsSequence(hay, needle) {
  outer: for (let i = 0; i + needle.length <= hay.length; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

// Which index terms a query matches, with a confidence multiplier.
export function matchTerms(query, askIndex) {
  const out = new Map();
  const q = fold(query);
  if (!q || !askIndex || !askIndex.ask) return out;
  const { single, phrases } = prepare(askIndex);
  const all = q.split(" ");
  const qStems = all.map(stem);
  const set = (key, m) => { if ((out.get(key) || 0) < m) out.set(key, m); };

  // Words inside a matched phrase are not matched again on their own, so
  // "can't pray" means dryness in prayer rather than prayer in general.
  const consumed = new Set();
  const consume = (st) => { for (let i = 0; i < qStems.length; i++) if (st.includes(qStems[i])) consumed.add(i); };
  if (askIndex.ask[q]) { set(q, 1); consume(qStems); }
  for (const p of phrases) {
    if (containsSequence(qStems, p.stems)) {
      set(p.key, q.includes(p.key) ? 1 : 0.9);
      consume(p.stems);
    }
  }
  const sig = all.filter((t, i) => !consumed.has(i) && t.length >= 3 &&
    !["the", "and", "can", "cant", "dont", "how", "why", "feel", "get", "keep", "about"].includes(t));
  for (const tok of sig) {
    const st = stem(tok);
    for (const s of single) {
      if (s.key === tok) set(s.key, 1);
      else if (s.stem === st) set(s.key, 0.9);
      else if (tok.length >= 5 && s.key.length >= 5) {
        const max = tok.length >= 8 ? 2 : 1;
        if (editDistance(tok, s.key, max) <= max) set(s.key, 0.6);
      }
    }
  }
  return out;
}

// Ask the Fathers. `content` is the content bundle (arrays or maps), used to
// drop unpublished or withdrawn records and to group sayings by Father.
export function ask(query, { askIndex, content, withdrawn = new Set(), limits = ASK_LIMITS } = {}) {
  const result = { query: String(query || ""), matched: [], days: [], sayings: [] };
  const idx = askIndex && askIndex.ask ? askIndex : buildAskIndex(content || {});
  const terms = matchTerms(query, idx);
  if (!terms.size) return result;

  const dayMap = new Map(asList(content && content.days).map((d) => [d.id, d]));
  const sayMap = new Map(asList(content && content.sayings).map((s) => [s.id, s]));
  const themeMap = new Map(asList(content && content.themes).map((t) => [t.id, t]));
  const dayScore = new Map(), sayScore = new Map(), themeScore = new Map();
  // Several matched words for the same theme ("prayer", "praying") count once.
  const best = new Map();
  for (const [key, m] of terms) {
    const e = idx.ask[key];
    const sig = e.themes && e.themes.length ? e.themes.join(",") : `#${key}`;
    if (!best.has(sig) || best.get(sig)[1] < m) best.set(sig, [key, m]);
  }
  for (const [key, m] of best.values()) {
    const e = idx.ask[key];
    for (const t of e.themes || []) themeScore.set(t, (themeScore.get(t) || 0) + m);
    for (const [id, w] of e.days || []) dayScore.set(id, (dayScore.get(id) || 0) + w * m);
    for (const [id, w] of e.sayings || []) sayScore.set(id, (sayScore.get(id) || 0) + w * m);
  }
  const rank = (m) => [...m.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));

  for (const [id, score] of rank(dayScore)) {
    if (result.days.length >= limits.days) break;
    const d = dayMap.get(id);
    if (dayMap.size && !isLive(d, withdrawn)) continue;
    result.days.push({ id, score });
  }
  const perFather = new Map();
  for (const [id, score] of rank(sayScore)) {
    if (result.sayings.length >= limits.sayings) break;
    const s = sayMap.get(id);
    if (sayMap.size && (!isLive(s, withdrawn) || (s.use && s.use !== "main"))) continue;
    const father = s ? s.speaker || s.saint : id;
    const n = perFather.get(father) || 0;
    if (n >= limits.perFather) continue;
    perFather.set(father, n + 1);
    result.sayings.push({ id, score, father });
  }
  result.matched = rank(themeScore).map(([id]) => ({ id, label: (themeMap.get(id) || {}).label || id }));
  return result;
}

// ---------------------------------------------------------------- full text

const FIELD = { title: 3, name: 2, body: 1 };

function stripMarkers(s) {
  return String(s || "").replace(/\[\[[a-z]+\d+\]\]/g, " ");
}

export function createSearcher(content, { withdrawn = new Set() } = {}) {
  let built = null;

  function build() {
    const docs = [];
    const post = new Map(); // stem -> Map(docIndex -> weight)
    const add = (docIdx, text, w) => {
      for (const tok of tokens(text)) {
        const st = stem(tok);
        if (!post.has(st)) post.set(st, new Map());
        const m = post.get(st);
        m.set(docIdx, (m.get(docIdx) || 0) + w);
      }
    };
    const saints = new Map(asList(content.saints).map((s) => [s.id, s]));
    for (const s of asList(content.sayings)) {
      if (!isLive(s, withdrawn) || (s.use && s.use !== "main")) continue;
      const i = docs.push({ group: "fathers", kind: "saying", id: s.id }) - 1;
      add(i, s.excerpt && s.excerpt.text, FIELD.body);
      const who = saints.get(s.speaker || s.saint);
      if (who) add(i, who.name_line, FIELD.name);
    }
    for (const d of asList(content.days)) {
      if (!isLive(d, withdrawn)) continue;
      const i = docs.push({ group: "notes", kind: "day", id: d.id }) - 1;
      add(i, d.title, FIELD.title);
      add(i, d.context_note, FIELD.body);
      for (const p of (d.meditation && d.meditation.paragraphs) || []) add(i, stripMarkers(p), FIELD.body);
      add(i, d.question, FIELD.body);
    }
    for (const t of asList(content.themes)) {
      const i = docs.push({ group: "notes", kind: "theme", id: t.id }) - 1;
      add(i, t.label, FIELD.title);
      add(i, t.definition, FIELD.body);
    }
    for (const g of asList(content.glossary)) {
      const i = docs.push({ group: "notes", kind: "glossary", id: g.id || fold(g.term).replace(/ /g, "-") }) - 1;
      add(i, g.term, FIELD.title);
      add(i, g.definition, FIELD.body);
    }
    for (const s of asList(content.saints)) {
      if (!s.life) continue;
      const i = docs.push({ group: "notes", kind: "saint", id: s.id }) - 1;
      add(i, s.name_line, FIELD.title);
      add(i, s.life, FIELD.body);
    }
    const vocab = [...post.keys()].sort();
    built = { docs, post, vocab };
    return built;
  }

  function lookup(index, tok, isLast) {
    const st = stem(tok);
    const hits = new Map();
    const merge = (m, f) => { if (m) for (const [d, w] of m) hits.set(d, Math.max(hits.get(d) || 0, w * f)); };
    merge(index.post.get(st), 1);
    if (isLast && tok.length >= 2) {
      // Prefix match on the word being typed.
      let lo = 0, hi = index.vocab.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (index.vocab[mid] < tok) lo = mid + 1; else hi = mid; }
      for (let i = lo; i < index.vocab.length && index.vocab[i].startsWith(tok); i++) merge(index.post.get(index.vocab[i]), 0.8);
    }
    return hits;
  }

  return {
    search(query, { limit = 50 } = {}) {
      const out = { query: String(query || ""), fathers: [], notes: [] };
      const qt = tokens(query);
      if (!qt.length) return out;
      const index = built || build();
      const perTok = qt.map((t, i) => lookup(index, t, i === qt.length - 1));
      const score = new Map();
      // AND across the query words; if nothing has them all, rank by any.
      let candidates = [...perTok[0].keys()].filter((d) => perTok.every((m) => m.has(d)));
      if (!candidates.length) candidates = [...new Set(perTok.flatMap((m) => [...m.keys()]))];
      for (const d of candidates) {
        let s = 0, n = 0;
        for (const m of perTok) if (m.has(d)) { s += m.get(d); n++; }
        score.set(d, s * (n / perTok.length));
      }
      const ranked = [...score.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
      for (const [d, s] of ranked) {
        const doc = index.docs[d];
        const bucket = doc.group === "fathers" ? out.fathers : out.notes;
        if (bucket.length < limit) bucket.push({ kind: doc.kind, id: doc.id, score: s });
      }
      return out;
    },
  };
}
