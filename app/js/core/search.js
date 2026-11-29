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
// Father and 2 per work, ranked by the index weight, then by what the passage
// says (query words in the text), ordinary days before feasts. A query that
// names a crisis sets `crisis` so the view can show a safety card first.
// Nothing here generates text: results are IDs of reviewed records.

import { fold, tokens, stem, editDistance } from "./normalize.js";

export const ASK_LIMITS = Object.freeze({ days: 3, sayings: 6, perFather: 2, perWork: 2 });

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
  const out = { version: 1, ask };
  // The crisis list travels with the index when the content carries it.
  if (Array.isArray(content.crisis_terms) && content.crisis_terms.length) out.crisis_terms = [...content.crisis_terms];
  if (typeof content.crisis_theme === "string") out.crisis_theme = content.crisis_theme;
  return out;
}

// ---------------------------------------------------------------- crisis safety

// Used when the content carries no `crisis_terms` (content/themes.json). Matched
// on the folded query by whole-word phrase containment.
export const BUILTIN_CRISIS_TERMS = Object.freeze([
  "suicide", "suicidal", "kill myself", "killing myself", "want to die", "wanna die", "wish i was dead",
  "wish i were dead", "end my life", "ending my life", "end it all", "take my life", "self harm", "selfharm",
  "harm myself", "hurt myself", "cut myself", "cutting myself", "no reason to live", "better off dead",
  "dont want to live", "do not want to live", "dont want to be alive",
]);
export const DEFAULT_CRISIS_THEME = "hope-against-despair";

/** {terms, theme} from the search index, the content bundle or the built-in list. */
export function crisisConfig(askIndex, content) {
  const src = [askIndex, content, content && content.themes_meta, content && !Array.isArray(content.themes) && content.themes];
  let terms = null, theme = null;
  for (const o of src) {
    if (!o || typeof o !== "object") continue;
    if (!terms && Array.isArray(o.crisis_terms) && o.crisis_terms.length) terms = o.crisis_terms;
    if (!theme && typeof o.crisis_theme === "string") theme = o.crisis_theme;
  }
  // A theme record may carry them too.
  for (const t of asList(content && content.themes)) {
    if (!terms && t && Array.isArray(t.crisis_terms) && t.crisis_terms.length) { terms = t.crisis_terms; theme = theme || t.id; }
  }
  const list = [...new Set([...(terms || []), ...BUILTIN_CRISIS_TERMS].map((x) => fold(x)).filter(Boolean))];
  return { terms: list, theme: theme || DEFAULT_CRISIS_THEME };
}

export function isCrisis(query, config) {
  const q = ` ${fold(query)} `;
  if (q.trim() === "") return false;
  return config.terms.some((t) => q.includes(` ${t} `));
}

// ---------------------------------------------------------------- query matching

// Everyday words that the theme registry may not list; each is tried as an
// extra index term only when the word itself matches nothing. Content
// synonyms always win: these only fill gaps.
const QUERY_ALIASES = Object.freeze({
  angry: ["anger"], mad: ["anger"], rage: ["anger"], furious: ["anger"], temper: ["anger"],
  envy: ["envy", "jealousy", "not envying"], envious: ["envy", "jealousy"], jealous: ["jealousy", "envy"],
  depression: ["despair", "dejection", "hope"], depressed: ["despair", "dejection"], hopeless: ["despair", "hope"],
  suicide: ["despair", "hope"], suicidal: ["despair", "hope"], die: ["despair", "remembrance of death"],
  sad: ["sadness", "dejection", "grief"], sadness: ["dejection", "grief"], unhappy: ["dejection"],
  grief: ["grief", "mourning", "inward grief"], grieving: ["grief", "mourning"], mourning: ["mourning", "grief"],
  lonely: ["loneliness", "solitude", "stillness"], alone: ["solitude"], loneliness: ["solitude"],
  tired: ["acedia", "weariness", "sloth"], weary: ["acedia", "weariness"], exhausted: ["acedia"],
  lazy: ["acedia", "sloth", "laziness"], laziness: ["acedia", "sloth"], bored: ["acedia"], boredom: ["acedia"],
  money: ["avarice", "greed", "possessions", "almsgiving", "poverty"], rich: ["avarice", "possessions"],
  greed: ["avarice"], greedy: ["avarice"],
  lust: ["chastity", "lust"], porn: ["chastity", "lust"], pornography: ["chastity"], sex: ["chastity"],
  sleep: ["vigil", "sleep"], sleepy: ["vigil"],
  logismoi: ["thoughts", "guarding the thoughts", "logismoi"], thoughts: ["thoughts"],
  god: ["love of god", "god"], afraid: ["fear"], scared: ["fear"], anxious: ["anxiety", "fear", "worry"],
  anxiety: ["fear", "worry"], worried: ["worry", "anxiety", "fear"],
  death: ["remembrance of death", "death"], dying: ["remembrance of death"],
  judging: ["not judging", "judging others"], judge: ["not judging"], judgmental: ["not judging"],
  distracted: ["attention in prayer", "distraction"], distraction: ["attention in prayer"],
  proud: ["pride"], vain: ["vainglory"], arrogant: ["pride"],
  forgive: ["forgiveness"], resentment: ["forgiveness", "remembrance of wrongs"], grudge: ["forgiveness"],
  humble: ["humility"], fear: ["fear"],
});

const STOP = new Set(["the", "and", "can", "cant", "dont", "how", "why", "feel", "get", "keep", "about", "when",
  "what", "with", "for", "too", "much", "very", "really", "always", "never", "im", "ive", "just", "want", "help",
  "others", "other", "someone", "people", "myself", "during", "while", "from", "into", "your", "this", "that"]);
const PHRASE_STOP = new Set(["a", "an", "the", "of", "to", "my", "i", "in", "on", "at", "during", "while", "with", "is", "am", "be"]);

// Precomputed lookup structures for a given ask index (cached per object).
const prepared = new WeakMap();
function prepare(askIndex) {
  if (prepared.has(askIndex)) return prepared.get(askIndex);
  const single = [];
  const phrases = [];
  const byStem = new Map();
  for (const key of Object.keys(askIndex.ask || {})) {
    const words = key.split(" ");
    if (words.length === 1) {
      const st = stem(key);
      single.push({ key, stem: st });
      if (!byStem.has(st)) byStem.set(st, []);
      byStem.get(st).push(key);
    } else {
      const sig = words.filter((w) => !PHRASE_STOP.has(w));
      phrases.push({ key, stems: (sig.length ? sig : words).map(stem) });
    }
  }
  const p = { single, phrases, byStem };
  prepared.set(askIndex, p);
  return p;
}

// The phrase's stems appear in the query in order, with at most `gap` other
// words between two of them ("distracted during prayer" ~ "distracted in prayer").
function inOrder(hay, needle, gap = 2) {
  for (let start = 0; start < hay.length; start++) {
    if (hay[start] !== needle[0]) continue;
    let pos = start, ok = true;
    const used = [start];
    for (let j = 1; j < needle.length; j++) {
      let found = -1;
      for (let k = pos + 1; k <= Math.min(hay.length - 1, pos + 1 + gap); k++) if (hay[k] === needle[j]) { found = k; break; }
      if (found < 0) { ok = false; break; }
      used.push(found);
      pos = found;
    }
    if (ok) return used;
  }
  return null;
}

// Which index terms a query matches, with a confidence multiplier.
export function matchTerms(query, askIndex) {
  const out = new Map();
  const q = fold(query);
  if (!q || !askIndex || !askIndex.ask) return out;
  const { single, phrases, byStem } = prepare(askIndex);
  const all = q.split(" ");
  const qStems = all.map(stem);
  const set = (key, m) => { if ((out.get(key) || 0) < m) out.set(key, m); };

  // Words inside a matched phrase are not matched again on their own, so
  // "can't pray" means dryness in prayer rather than prayer in general.
  const consumed = new Set();
  if (askIndex.ask[q]) { set(q, 1); all.forEach((_, i) => consumed.add(i)); }
  for (const p of phrases) {
    const used = inOrder(qStems, p.stems);
    if (used) {
      const exact = used.length === p.stems.length && used[used.length - 1] - used[0] === used.length - 1;
      set(p.key, q.includes(p.key) ? 1 : exact ? 0.95 : 0.85);
      for (const i of used) consumed.add(i);
    }
  }
  const sig = all.map((t, i) => [t, i]).filter(([t, i]) => !consumed.has(i) && t.length >= 3 && !STOP.has(t));
  for (const [tok] of sig) {
    const st = stem(tok);
    let hit = false;
    if (askIndex.ask[tok]) { set(tok, 1); hit = true; }
    for (const key of byStem.get(st) || []) { set(key, 0.9); hit = true; }
    if (!hit && tok.length >= 5) {
      for (const s of single) {
        if (s.key.length < 5) continue;
        const max = tok.length >= 8 ? 2 : 1;
        if (editDistance(tok, s.key, max) <= max) { set(s.key, 0.6); hit = true; }
      }
    }
    // Fill gaps with everyday aliases, never overriding the content's own terms.
    const aliases = QUERY_ALIASES[tok] || QUERY_ALIASES[st] || [];
    for (const al of aliases) {
      const k = fold(al);
      if (askIndex.ask[k]) set(k, hit ? 0.5 : 0.8);
      else if (!k.includes(" ")) for (const key of byStem.get(stem(k)) || []) set(key, hit ? 0.45 : 0.75);
    }
  }
  return out;
}

// ---------------------------------------------------------------- ranking helpers

// Deterministic, query-dependent jitter so that no book or ID range always wins a tie.
function jitter(q, id) {
  let h = 2166136261;
  const str = `${q}|${id}`;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 10007) / 10007;
}

const stemCache = new WeakMap();
function stemsOf(rec, fields) {
  let c = stemCache.get(rec);
  if (c) return c;
  const text = fields(rec).filter(Boolean).join(" ");
  c = new Set(tokens(text).map(stem));
  stemCache.set(rec, c);
  return c;
}
const sayingText = (s) => [s.excerpt && s.excerpt.text, s.teaching];
const dayText = (d) => [d.title, d.title, d.context_note, d.question, ...((d.meditation && d.meditation.paragraphs) || [])];
const DAY_KIND_FACTOR = { ordinary: 1, feast: 0.7, "holy-week": 0.7, pascha: 0.7 };

// Ask the Fathers. `content` is the content bundle (arrays or maps), used to
// drop unpublished or withdrawn records, to group sayings by Father and work,
// and to break ties by what the passage actually says.
export function ask(query, { askIndex, content, withdrawn = new Set(), limits = ASK_LIMITS } = {}) {
  const result = { query: String(query || ""), matched: [], days: [], sayings: [], crisis: false };
  const idx = askIndex && askIndex.ask ? askIndex : buildAskIndex(content || {});
  const crisis = crisisConfig(idx, content);
  const terms = matchTerms(query, idx);
  const themeMap = new Map(asList(content && content.themes).map((t) => [t.id, t]));
  if (isCrisis(query, crisis)) {
    result.crisis = true;
    // Passages of hope still follow the safety card.
    const t = themeMap.get(crisis.theme);
    for (const key of [t && t.label, crisis.theme.replace(/-/g, " "), "hope"]) {
      const k = fold(key);
      if (k && idx.ask[k]) { terms.set(k, Math.max(terms.get(k) || 0, 1.2)); break; }
    }
  }

  const dayMap = new Map(asList(content && content.days).map((d) => [d.id, d]));
  const sayMap = new Map(asList(content && content.sayings).map((s) => [s.id, s]));
  const dayScore = new Map(), sayScore = new Map(), themeScore = new Map();
  // Several matched words for the same theme ("prayer", "praying") count once.
  const best = new Map();
  for (const [key, m] of terms) {
    const e = idx.ask[key];
    if (!e) continue;
    const sig = e.themes && e.themes.length ? e.themes.join(",") : `#${key}`;
    if (!best.has(sig) || best.get(sig)[1] < m) best.set(sig, [key, m]);
  }
  for (const [key, m] of best.values()) {
    const e = idx.ask[key];
    for (const t of e.themes || []) themeScore.set(t, (themeScore.get(t) || 0) + m);
    for (const [id, w] of e.days || []) dayScore.set(id, (dayScore.get(id) || 0) + w * m);
    for (const [id, w] of e.sayings || []) sayScore.set(id, (sayScore.get(id) || 0) + w * m);
  }

  // Content relevance: the query's words and the matched terms' words in the text.
  const q = fold(query);
  const want = new Set();
  for (const t of tokens(query)) if (t.length >= 3 && !STOP.has(t)) want.add(stem(t));
  for (const key of best.keys()) for (const t of tokens(key.startsWith("#") ? key.slice(1) : "")) want.add(stem(t));
  for (const [key] of best.values()) for (const t of tokens(key)) if (t.length >= 3) want.add(stem(t));
  const matchedThemes = new Set(themeScore.keys());
  const relevance = (set) => { let n = 0; for (const w of want) if (set.has(w)) n++; return Math.min(n, 4); };

  const dayRank = [...dayScore.entries()].map(([id, sc]) => {
    const d = dayMap.get(id);
    const f = d ? (DAY_KIND_FACTOR[d.kind || "ordinary"] ?? 0.8) : 1;
    const rel = d ? relevance(stemsOf(d, dayText)) : 0;
    return [id, sc * f + 0.25 * rel + 0.05 * jitter(q, id)];
  }).sort((a, b) => b[1] - a[1]);
  for (const [id, score] of dayRank) {
    if (result.days.length >= limits.days) break;
    const d = dayMap.get(id);
    if (dayMap.size && !isLive(d, withdrawn)) continue;
    result.days.push({ id, score });
  }

  const sayRank = [...sayScore.entries()].map(([id, sc]) => {
    const s = sayMap.get(id);
    let rel = 0;
    if (s) {
      rel = relevance(stemsOf(s, sayingText));
      const tagged = [...(s.subthemes || []), ...(s.day_themes || [])].filter((t) => matchedThemes.has(t)).length;
      rel += Math.min(tagged, 2) * 0.5;
    }
    return [id, sc + 0.3 * rel + 0.05 * jitter(q, id)];
  }).sort((a, b) => b[1] - a[1]);
  const perFather = new Map(), perWork = new Map();
  const perWorkLimit = limits.perWork ?? 2;
  for (const [id, score] of sayRank) {
    if (result.sayings.length >= limits.sayings) break;
    const s = sayMap.get(id);
    if (sayMap.size && (!isLive(s, withdrawn) || (s.use && s.use !== "main"))) continue;
    const father = s ? s.speaker || s.saint : id;
    const work = s ? s.work : id;
    if ((perFather.get(father) || 0) >= limits.perFather) continue;
    if ((perWork.get(work) || 0) >= perWorkLimit) continue;
    perFather.set(father, (perFather.get(father) || 0) + 1);
    perWork.set(work, (perWork.get(work) || 0) + 1);
    result.sayings.push({ id, score, father, work });
  }
  result.matched = [...themeScore.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([id]) => ({ id, label: (themeMap.get(id) || {}).label || id }));

  // Nothing in the theme index: fall back to the Fathers' own words.
  if (!result.days.length && !result.sayings.length && content && want.size) {
    const hits = createSearcher(content, { withdrawn }).search(query, { limit: 40 }).fathers;
    for (const hit of hits) {
      if (result.sayings.length >= limits.sayings) break;
      const s = sayMap.get(hit.id);
      if (!s) continue;
      const father = s.speaker || s.saint;
      if ((perFather.get(father) || 0) >= limits.perFather || (perWork.get(s.work) || 0) >= perWorkLimit) continue;
      perFather.set(father, (perFather.get(father) || 0) + 1);
      perWork.set(s.work, (perWork.get(s.work) || 0) + 1);
      result.sayings.push({ id: s.id, score: hit.score, father, work: s.work, fulltext: true });
    }
  }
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
    if (!hits.size && tok.length >= 5 && st.length >= 4) {
      // A typo ("angre"): the nearest stems in the vocabulary, at lower weight.
      for (const v of index.vocab) {
        if (Math.abs(v.length - st.length) <= 1 && editDistance(st, v, 1) <= 1) merge(index.post.get(v), 0.6);
      }
    }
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
