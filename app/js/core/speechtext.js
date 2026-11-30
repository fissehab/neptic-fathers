// speechtext.js — turns a day or a saying into typed Listen segments.
//
// DESIGN §5.11. A segment is either
//   {kind: "speech", block, seg, role, display, spoken, para}
//   {kind: "pause", ms, after}
// Blocks: theme, s1, s2, s3 (s4, s5 on a five-saying day), context, meditation, question.
// `seg` numbers the speech segments inside a block from 0. Segment 0 of every
// block is its spoken lead ("The first saying. Abba Poemen, from …"); it has a
// `display` only where the screen shows a matching heading. The front end
// renders `display` as <span data-block data-seg> so the player can highlight
// the sentence being read. Recorded audio cues use the same (block, seg) pairs.
//
// Pause lengths here are at speed 1.0; providers scale them by 1 / rate.

import { SAYING_BLOCKS, ORDINALS, MAX_SAYINGS } from "./roles.js";

/** Every block a day can have, in order (a three-saying day has no s4, s5). */
export const BLOCKS = ["theme", ...SAYING_BLOCKS, "context", "meditation", "question"];

export const PAUSES = {
  afterTheme: 1000,
  afterLead: 400,
  betweenSayings: 1500,
  beforeNotes: 1500,
  betweenNotes: 1000,
};

// "The first saying" … "The fifth saying".
const ORDINAL_SAYING = ORDINALS.map((o) => `The ${o} saying`);

// --------------------------------------------------------------------------
// Context: the compiled content (days, sayings, saints, works, themes) and the
// pronunciation map. Collections may be maps keyed by id or arrays of records.

let shared = { content: null, pron: null };

export function configure({ content, pronunciations } = {}) {
  if (content !== undefined) shared.content = content;
  const p = pronunciations !== undefined ? pronunciations : content && content.pronunciations;
  if (p !== undefined) shared.pron = compilePronunciations(p);
}

function ctxOf(opts) {
  if (opts && opts.content) {
    const p = opts.pronunciations !== undefined ? opts.pronunciations : opts.content.pronunciations;
    return { content: opts.content, pron: p ? compilePronunciations(p) : shared.pron };
  }
  return shared;
}

/** A collection of the content: a map keyed by id, an array of records, or
 * a registry file's wrapper ({"works": [...]}). */
export function collection(content, name) {
  const c = content && content[name];
  if (c && !Array.isArray(c) && Array.isArray(c[name])) return c[name];
  return c || null;
}

/** The record `id` in content[name], whatever the collection's shape. */
export function lookupIn(content, name, id) {
  const c = collection(content, name);
  if (!c || id == null) return null;
  if (Array.isArray(c)) return c.find((r) => r && r.id === id) || null;
  return Object.prototype.hasOwnProperty.call(c, id) ? c[id] : null;
}

function each(content, name) {
  const c = collection(content, name);
  if (!c) return [];
  return Array.isArray(c) ? c : Object.values(c);
}

// --------------------------------------------------------------------------
// Numbers

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

export function numberToWords(n) {
  n = Math.floor(Number(n));
  if (!Number.isFinite(n)) return "";
  if (n < 0) return "minus " + numberToWords(-n);
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? "-" + ONES[n % 10] : "");
  if (n < 1000) {
    const r = n % 100;
    return ONES[Math.floor(n / 100)] + " hundred" + (r ? " " + numberToWords(r) : "");
  }
  if (n < 1000000) {
    const r = n % 1000;
    return numberToWords(Math.floor(n / 1000)) + " thousand" + (r ? " " + numberToWords(r) : "");
  }
  return String(n);
}

const ORD_IRREG = { one: "first", two: "second", three: "third", five: "fifth", eight: "eighth",
  nine: "ninth", twelve: "twelfth" };

export function ordinalWord(n) {
  const w = numberToWords(n);
  return w.replace(/([a-z]+)$/, (last) => {
    if (ORD_IRREG[last]) return ORD_IRREG[last];
    if (last.endsWith("y")) return last.slice(0, -1) + "ieth";
    return last + "th";
  });
}

const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6 };
const PREFIX_WORD = ["", "First", "Second", "Third", "Fourth"];

// --------------------------------------------------------------------------
// Scripture references. Spoken in LXX numbering only: the Hebrew number that the
// screen shows in brackets ("Ps 50:17 (51:17 Hebrew)") is dropped, and so is the
// translation tag (", RSV", ", Brenton LXX"); Listen names the translations on Credits.

const BOOKS = [
  // [spoken, names…]; `n` = needs a number prefix; `ps` = Psalms (chapter-only allowed)
  { s: "Genesis", names: ["Genesis", "Gen", "Gn"] },
  { s: "Exodus", names: ["Exodus", "Exod", "Ex"] },
  { s: "Leviticus", names: ["Leviticus", "Lev"] },
  { s: "Numbers", names: ["Numbers", "Num"] },
  { s: "Deuteronomy", names: ["Deuteronomy", "Deut", "Dt"] },
  { s: "Joshua", names: ["Joshua", "Josh"] },
  { s: "Judges", names: ["Judges", "Judg"] },
  { s: "Ruth", names: ["Ruth"] },
  { s: "Kingdoms", n: true, names: ["Kingdoms", "Kingd", "Kgdms", "Kgdm", "Reigns"] },
  { s: "Samuel", n: true, names: ["Samuel", "Sam", "Sm"] },
  { s: "Kings", n: true, names: ["Kings", "Kgs", "Kg"] },
  { s: "Chronicles", n: true, names: ["Chronicles", "Chron", "Chr"] },
  { s: "Paralipomenon", n: true, names: ["Paralipomenon", "Par"] },
  { s: "Esdras", n: true, names: ["Esdras", "Esd"] },
  { s: "Ezra", names: ["Ezra"] },
  { s: "Nehemiah", names: ["Nehemiah", "Neh"] },
  { s: "Tobit", names: ["Tobit", "Tob"] },
  { s: "Judith", names: ["Judith", "Jdt"] },
  { s: "Esther", names: ["Esther", "Esth"] },
  { s: "Job", names: ["Job"] },
  { s: "Psalm", ps: true, names: ["Psalms", "Psalm", "Pss", "Psa", "Ps"] },
  { s: "Proverbs", names: ["Proverbs", "Prov", "Prv"] },
  { s: "Ecclesiastes", names: ["Ecclesiastes", "Eccles", "Eccl", "Qoh"] },
  { s: "the Song of Songs", names: ["Song of Songs", "Song of Solomon", "Song", "Cant"] },
  { s: "Wisdom", names: ["Wisdom of Solomon", "Wisdom", "Wisd", "Wis"] },
  { s: "Sirach", names: ["Sirach", "Sir", "Ecclesiasticus", "Ecclus"] },
  { s: "Isaiah", names: ["Isaiah", "Isa"] },
  { s: "Jeremiah", names: ["Jeremiah", "Jer"] },
  { s: "Lamentations", names: ["Lamentations", "Lam"] },
  { s: "Baruch", names: ["Baruch", "Bar"] },
  { s: "Ezekiel", names: ["Ezekiel", "Ezek", "Ezk"] },
  { s: "Daniel", names: ["Daniel", "Dan"] },
  { s: "Hosea", names: ["Hosea", "Hos"] },
  { s: "Joel", names: ["Joel"] },
  { s: "Amos", names: ["Amos"] },
  { s: "Obadiah", names: ["Obadiah", "Obad"] },
  { s: "Jonah", names: ["Jonah", "Jon"] },
  { s: "Micah", names: ["Micah", "Mic"] },
  { s: "Nahum", names: ["Nahum", "Nah"] },
  { s: "Habakkuk", names: ["Habakkuk", "Hab"] },
  { s: "Zephaniah", names: ["Zephaniah", "Zeph"] },
  { s: "Haggai", names: ["Haggai", "Hag"] },
  { s: "Zechariah", names: ["Zechariah", "Zech"] },
  { s: "Malachi", names: ["Malachi", "Mal"] },
  { s: "Maccabees", n: true, names: ["Maccabees", "Macc"] },
  { s: "Matthew", names: ["Matthew", "Matt", "Mt"] },
  { s: "Mark", names: ["Mark", "Mk"] },
  { s: "Luke", names: ["Luke", "Lk"] },
  { s: "John", names: ["John", "Jn"] },
  { s: "Acts", names: ["Acts"] },
  { s: "Romans", names: ["Romans", "Rom"] },
  { s: "Corinthians", n: true, names: ["Corinthians", "Cor"] },
  { s: "Galatians", names: ["Galatians", "Gal"] },
  { s: "Ephesians", names: ["Ephesians", "Eph"] },
  { s: "Philippians", names: ["Philippians", "Phil", "Php"] },
  { s: "Colossians", names: ["Colossians", "Col"] },
  { s: "Thessalonians", n: true, names: ["Thessalonians", "Thess", "Thes"] },
  { s: "Timothy", n: true, names: ["Timothy", "Tim"] },
  { s: "Titus", names: ["Titus", "Tit"] },
  { s: "Philemon", names: ["Philemon", "Philem", "Phlm"] },
  { s: "Hebrews", names: ["Hebrews", "Heb"] },
  { s: "James", names: ["James", "Jas"] },
  { s: "Peter", n: true, names: ["Peter", "Pet"] },
  { s: "John", n: true, names: ["John", "Jn"], epistle: true },
  { s: "Jude", names: ["Jude"] },
  { s: "Revelation", names: ["Revelation", "Rev", "Apocalypse", "Apoc"] },
];

const BOOK_BY_NAME = new Map();
const NUMBERED_BY_NAME = new Map();
for (const b of BOOKS) {
  for (const name of b.names) {
    if (b.n) NUMBERED_BY_NAME.set(name, b);
    else if (!BOOK_BY_NAME.has(name)) BOOK_BY_NAME.set(name, b);
  }
}
const ALL_NAMES = [...new Set(BOOKS.flatMap((b) => b.names))]
  .sort((a, b) => b.length - a.length)
  .map((n) => n.replace(/ /g, "\\s+"));

const L = "\\p{L}\\p{N}";
const REF_RE = new RegExp(
  `(?<pre>^|[^${L}])` +
  `(?:(?<num>[1-4]|IV|I{1,3})\\s*)?` +
  `(?<book>${ALL_NAMES.join("|")})\\.?(?:\\s*\\([^()\\d]*\\d?[^()\\d]*\\))?\\s+` +
  `(?<ch>\\d{1,3})` +
  `(?::(?<v>\\d{1,3})[a-c]?` +
    `(?:\\s*[-–—]\\s*(?:(?<ch2>\\d{1,3}):)?(?<v2>\\d{1,3})[a-c]?)?` +
    `(?<more>(?:\\s*,\\s*\\d{1,3}[a-c]?(?:\\s*[-–]\\s*\\d{1,3}[a-c]?)?(?![:\\d]))*)` +
  `)?` +
  `(?![${L}:])` +
  // a bracketed alternative numbering or translation tag right after the ref
  `(?<alt>\\s*[(\\[][^()\\[\\]]*?(?:KJV|RSV|LXX|Brenton|Hebrew|MT|Masoretic|\\d\\s*Samuel|\\d\\s*Kings|Chronicles)[^()\\[\\]]*[)\\]])?` +
  `(?<tr>\\s*,\\s*(?:Brenton\\s+LXX|Brenton|RSV|KJV|LXX)(?![${L}]))?`,
  "gu");

function verseList(v, v2, more) {
  const items = [];
  items.push(v2 ? { a: +v, b: +v2 } : { a: +v });
  if (more) {
    for (const part of more.split(",")) {
      const t = part.trim();
      if (!t) continue;
      const m = t.match(/^(\d{1,3})[a-c]?(?:\s*[-–]\s*(\d{1,3})[a-c]?)?$/);
      if (m) items.push(m[2] ? { a: +m[1], b: +m[2] } : { a: +m[1] });
    }
  }
  return items;
}

function speakVerses(items) {
  const plural = items.length > 1 || items[0].b != null;
  const words = items.map((it) => (it.b != null
    ? `${numberToWords(it.a)} to ${numberToWords(it.b)}`
    : numberToWords(it.a)));
  const joined = words.length > 1 ? words.slice(0, -1).join(", ") + " and " + words[words.length - 1] : words[0];
  return `${plural ? "verses" : "verse"} ${joined}`;
}

export function spokenReference(match) {
  const g = match.groups || match;
  const bookName = g.book.replace(/\s+/g, " ");
  let book;
  let prefix = "";
  if (g.num) {
    book = NUMBERED_BY_NAME.get(bookName);
    if (!book) return null; // "2 Matthew": not a reference
    const n = ROMAN[g.num] || Number(g.num);
    prefix = PREFIX_WORD[n] ? PREFIX_WORD[n] + " " : "";
  } else {
    book = BOOK_BY_NAME.get(bookName);
    if (!book) return null; // numbered book without its number
  }
  const ch = Number(g.ch);
  if (!g.v && !book.ps) return null; // "Mark 5" alone stays as written
  if (book.ps) {
    let out = `Psalm ${numberToWords(ch)}`;
    if (g.v) {
      if (g.ch2) out += `, verse ${numberToWords(g.v)}, to Psalm ${numberToWords(g.ch2)}, verse ${numberToWords(g.v2)}`;
      else out += ", " + speakVerses(verseList(g.v, g.v2, g.more));
    }
    return out;
  }
  let out = `${prefix}${book.s}, chapter ${numberToWords(ch)}`;
  if (g.ch2) out += `, verse ${numberToWords(g.v)}, to chapter ${numberToWords(g.ch2)}, verse ${numberToWords(g.v2)}`;
  else out += ", " + speakVerses(verseList(g.v, g.v2, g.more));
  return out;
}

export function expandScriptureRefs(text) {
  return String(text).replace(REF_RE, (...args) => {
    const groups = args[args.length - 1];
    const whole = args[0];
    const spoken = spokenReference({ groups });
    if (spoken == null) return whole;
    return groups.pre + spoken;
  });
}

// --------------------------------------------------------------------------
// Page numbers are never read.

const PAGE_PATTERNS = [
  /\s*[·•|]\s*(?:PDF\s+)?pp?\.\s*\d+(?:\s*[-–]\s*\d+)?(?:\s+of\s+(?:this|the\s+owner['’]s)\s+(?:edition|copy))?(?:\s*\((?:PDF|pdf|CCEL edition|Mason)\))?/g,
  /(^|[^\p{L}])(?:,\s*|\s*)\(?(?:PDF\s+)?pp?\.\s*\d+(?:\s*[-–]\s*\d+)?(?:\s+of\s+(?:this|the\s+owner['’]s)\s+(?:edition|copy))?(?:\s*\((?:PDF|pdf|CCEL edition|Mason)\))?\)?/gu,
  /(^|[^\p{L}])(?:,\s*|\s*)pages?\s+\d+(?:\s*[-–]\s*\d+)?(?:\s+of\s+(?:this|the\s+owner['’]s)\s+(?:edition|copy))?/giu,
];

export function stripPageNumbers(text) {
  let t = String(text);
  t = t.replace(PAGE_PATTERNS[0], "");
  for (const re of PAGE_PATTERNS.slice(1)) t = t.replace(re, "$1");
  return t.replace(/\(\s*\)/g, "").replace(/\s+([,.;:])/g, "$1").replace(/\s{2,}/g, " ").trim();
}

// --------------------------------------------------------------------------
// Pronunciations

export function compilePronunciations(source) {
  if (!source) return null;
  if (source.__compiled) return source;
  let entries = [];
  if (Array.isArray(source)) entries = source;
  else if (Array.isArray(source.entries)) entries = source.entries;
  else if (typeof source === "object") {
    entries = Object.entries(source).map(([term, v]) => (typeof v === "string" ? { term, spoken: v } : { term, ...v }));
  }
  const map = new Map();
  const cs = new Map();
  for (const e of entries) {
    if (!e || !e.term || !e.spoken) continue;
    const forms = [e.term, ...(e.forms || [])];
    for (const f of forms) {
      if (e.case_sensitive) cs.set(f, e.spoken);
      else map.set(f.toLowerCase(), e.spoken);
    }
  }
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  const build = (keys, flags) => (keys.length
    ? new RegExp(`(^|[^${L}])(${keys.sort((a, b) => b.length - a.length).map(esc).join("|")})(?![${L}])`, flags)
    : null);
  return {
    __compiled: true,
    size: map.size + cs.size,
    ci: build([...map.keys()], "giu"),
    cs: build([...cs.keys()], "gu"),
    map, csMap: cs,
  };
}

export function applyPronunciations(text, pron) {
  if (!pron) return text;
  let t = text;
  if (pron.cs) t = t.replace(pron.cs, (m, pre, w) => pre + (pron.csMap.get(w.replace(/\s+/g, " ")) || w));
  if (pron.ci) t = t.replace(pron.ci, (m, pre, w) => pre + (pron.map.get(w.replace(/\s+/g, " ").toLowerCase()) || w));
  return t;
}

// --------------------------------------------------------------------------
// From display text to spoken text

const REGNAL = { II: "the Second", III: "the Third", IV: "the Fourth", VI: "the Sixth" };

export function speakable(text, pron = shared.pron) {
  let t = String(text == null ? "" : text);
  t = t.replace(/[✠✥❧☙⁂]/g, " ");
  t = expandScriptureRefs(t);
  t = stripPageNumbers(t);
  t = t.replace(/\[(\p{Ll}[^\[\]]*)\]/gu, "$1"); // translators' italics brackets
  t = t.replace(/\bH\.\s?H\.(?=\s)/g, "His Holiness");
  t = t.replace(/(^|[^\p{L}])Sts\.?(?=\s+\p{Lu})/gu, "$1Saints");
  t = t.replace(/(^|[^\p{L}])St\.?(?=\s+\p{Lu})/gu, "$1Saint");
  t = t.replace(/(^|[^\p{L}])Fr\.?(?=\s+\p{Lu})/gu, "$1Father");
  t = t.replace(/(^|[^\p{L}])Abp\.?(?=\s+\p{Lu})/gu, "$1Archbishop");
  t = t.replace(/\b(Shenouda|Kyrillos|Cyril|Tawadros)\s+(II|III|IV|VI)\b/g, (m, n, r) => `${n} ${REGNAL[r]}`);
  t = t.replace(/(^|[^\p{L}])cf\.\s*/giu, "$1compare ");
  t = t.replace(/(^|[^\p{L}])e\.\s?g\.,?\s*/giu, "$1for example, ");
  t = t.replace(/(^|[^\p{L}])i\.\s?e\.,?\s*/giu, "$1that is, ");
  t = t.replace(/(^|[^\p{L}])viz\.\s*/giu, "$1namely ");
  t = t.replace(/(^|[^\p{L}])ch\.\s*(?=\d)/gu, "$1chapter ");
  t = t.replace(/(^|[^\p{L}])vol\.\s*(?=\d)/gu, "$1volume ");
  t = t.replace(/\s*&\s*/g, " and ");
  t = t.replace(/\s+·\s+/g, ", ");
  t = applyPronunciations(t, pron);
  return t.replace(/\s{2,}/g, " ").trim();
}

// --------------------------------------------------------------------------
// Sentences

const ABBREV = new Set([
  "St", "Sts", "Fr", "Mr", "Mrs", "Dr", "Abp", "Bp", "cf", "Cf", "ch", "chs", "vol", "vols", "p", "pp",
  "vv", "v", "viz", "ed", "eds", "tr", "no", "No", "ca", "c", "Ps", "Pss", "Gen", "Ex", "Exod", "Lev", "Num",
  "Deut", "Josh", "Judg", "Kgdms", "Sam", "Kgs", "Chr", "Neh", "Tob", "Jdt", "Esth", "Prov", "Eccl",
  "Eccles", "Wis", "Wisd", "Sir", "Isa", "Jer", "Lam", "Bar", "Ezek", "Dan", "Hos", "Obad", "Mic", "Nah",
  "Hab", "Zeph", "Hag", "Zech", "Mal", "Macc", "Matt", "Mt", "Mk", "Lk", "Jn", "Rom", "Cor", "Gal", "Eph",
  "Phil", "Col", "Thess", "Tim", "Tit", "Philem", "Heb", "Jas", "Pet", "Rev", "Apoc", "e.g", "i.e",
]);

/** Splits one paragraph into sentences; joining them with spaces gives back
 * the paragraph with its whitespace normalised. */
export function sentences(text) {
  const src = String(text == null ? "" : text).replace(/\s+/g, " ").trim();
  if (!src) return [];
  const out = [];
  const re = /[.!?…]+["'”’»)\]]*(?=\s+)/g;
  let start = 0;
  let m;
  while ((m = re.exec(src))) {
    const end = m.index + m[0].length;
    const after = src.slice(end).replace(/^\s+/, "");
    if (!after) break;
    const before = src.slice(start, m.index);
    const lastWord = (before.match(/([\p{L}.]+)$/u) || [""])[0];
    const punct = m[0];
    if (punct[0] === "." && punct.length === 1) {
      const bare = lastWord.replace(/^\.+/, "");
      if (ABBREV.has(bare) || /^\p{Lu}$/u.test(bare)) continue;
    }
    if (!/^[\p{Lu}\p{N}"'“‘«(\[]/u.test(after)) continue;
    out.push(src.slice(start, end).trim());
    start = end;
  }
  const rest = src.slice(start).trim();
  if (rest) out.push(rest);
  return out;
}

function paragraphs(text) {
  return String(text == null ? "" : text).split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}

// --------------------------------------------------------------------------
// Attribution

const WORK_TITLES = [
  [/^ward|desert-?fathers|apophthegmata/, "the Sayings of the Desert Fathers"],
  [/^isaac/, "the Ascetical Homilies"],
  [/ladder|climacus/, "The Ladder of Divine Ascent"],
  [/^cassian/, "the Conferences"],
  [/^macarius/, "the Fifty Spiritual Homilies"],
  [/^silouan/, "his writings, edited by Archimandrite Sophrony"],
  [/^matthew|matta/, "Orthodox Prayer Life"],
  [/^zosimas/, "the Reflections of Abba Zosimas"],
  [/^chryssavgis/, "In the Heart of the Desert"],
  [/shen(?:ouda)?[-_]?rep/, "The Life of Repentance and Purity"],
  [/shen(?:ouda)?[-_]?spirit/, "The Spiritual Man"],
  [/shen(?:ouda)?[-_]?wars/, "Diabolic Wars"],
  [/shen(?:ouda)?[-_]?disc/, "Discipleship"],
  [/shen(?:ouda)?[-_]?thanks/, "The Life of Thanksgiving"],
  [/shen(?:ouda)?[-_]?faith/, "The Life of Faith"],
  [/arena|brianchaninov/, "The Arena"],
  [/philokalia/, "the Philokalia"],
];

export const UNSEEN_WARFARE_CREDIT = "From Unseen Warfare, edited by Saint Nicodemus and Saint Theophan";

function isUnseenWarfare(saying) {
  const w = String(saying.work || "");
  const s = String(saying.saint || "");
  return /unseen[-_]?warfare/.test(w) || /^unseen[-_]?warfare/.test(s) || /^unseen-warfare-/.test(String(saying.id || ""));
}

function workTitle(saying, content) {
  const work = lookupIn(content, "works", saying.work);
  if (work) {
    const t = work.spoken || work.title || work.short_title;
    if (t) {
      const inPhilokalia = (work.collection === "philokalia" || work.book === "philokalia") && !/philokalia/i.test(t);
      return inPhilokalia ? `${t}, in the Philokalia` : t;
    }
  }
  const key = String(saying.work || saying.id || "").toLowerCase();
  for (const [re, title] of WORK_TITLES) if (re.test(key)) return title;
  return null;
}

function titleCaseId(id) {
  return String(id || "").split(/[-_]/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
}

function personName(id, content) {
  const saint = lookupIn(content, "saints", id);
  if (saint) return { name: saint.name_spoken || saint.name_line || titleCaseId(id), saint };
  return { name: titleCaseId(id), saint: null };
}

function spokenRef(ref) {
  if (!ref) return "";
  const n = (x) => (x == null || x === "" ? null : Number(x));
  const num = n(ref.number);
  const para = n(ref.paragraph);
  const part = n(ref.part);
  switch (ref.kind) {
    case "saying":
      return num != null ? `saying ${numberToWords(num)}` : "";
    case "homily":
      return num != null ? `homily ${numberToWords(num)}` : "";
    case "step":
      return num != null ? `step ${numberToWords(num)}` : "";
    case "conference":
      return num != null ? `conference ${numberToWords(num)}${para != null ? `, chapter ${numberToWords(para)}` : ""}` : "";
    case "chapter":
      if (num == null) return "";
      return `${part != null ? `part ${numberToWords(part)}, ` : ""}chapter ${numberToWords(num)}`;
    case "text":
      return num != null ? `text ${numberToWords(num)}` : "";
    case "page":
    default:
      return "";
  }
}

/** The spoken attribution of a saying, e.g. "Abba Poemen, from the Sayings
 * of the Desert Fathers, saying twenty-one". Page numbers are never read. */
export function attribution(saying, content = shared.content) {
  const ref = spokenRef(saying.ref);
  if (isUnseenWarfare(saying)) return [UNSEEN_WARFARE_CREDIT, ref].filter(Boolean).join(", ");
  const who = personName(saying.speaker || saying.saint, content);
  const prefix = who.saint && who.saint.attribution_prefix;
  let name = who.name;
  if (prefix) {
    if (/\b(?:to|by)$/i.test(prefix.trim())) name = `${prefix.trim()} ${name}`;
    else name = `${name}, ${prefix.trim()[0].toLowerCase()}${prefix.trim().slice(1)}`;
  }
  const title = workTitle(saying, content);
  return [name, title ? `from ${title}` : null, ref].filter(Boolean).join(", ");
}

// --------------------------------------------------------------------------
// Meditation markers: [[s1]] (Scripture) and [[f1]] (another Father).

const TR_LABEL = { brenton: "Brenton LXX", rsv: "RSV", kjv: "KJV", lxx: "LXX" };

function markerText(key, day, content) {
  const med = day.meditation || {};
  const s = (med.scripture || []).find((x) => x.id === key);
  if (s) {
    const ref = s.display_ref || s.ref;
    const tr = TR_LABEL[String(s.tr || "").toLowerCase()] || s.tr || "";
    if (s.quote) return `“${s.quote}” (${ref}${tr ? `, ${tr}` : ""})`;
    return `(cf. ${ref})`;
  }
  const f = (med.fathers || []).find((x) => x.id === key);
  if (f) {
    if (f.mode === "quote" && f.saying) {
      const rec = lookupIn(content, "sayings", f.saying);
      if (rec && rec.excerpt && rec.excerpt.text) {
        const who = personName(rec.speaker || rec.saint, content).name;
        return `“${rec.excerpt.text}” (${who})`;
      }
    }
    const who = f.saint ? personName(f.saint, content).name : "";
    const label = f.ref && f.ref.label ? f.ref.label : "";
    const inner = [who, label].filter(Boolean).join(", ");
    return inner ? `(${inner})` : "";
  }
  return "";
}

function renderMarkers(text, day, content) {
  return String(text).replace(/\[\[([a-z]\d+)\]\]/g, (m, key) => markerText(key, day, content))
    .replace(/\s+([,.;:!?])/g, "$1").replace(/\s{2,}/g, " ");
}

// --------------------------------------------------------------------------
// Segment building

class Builder {
  constructor(pron) {
    this.pron = pron;
    this.out = [];
    this.counts = {};
  }

  speech(block, role, display, spokenSource, para = 0) {
    const spoken = speakable(spokenSource != null ? spokenSource : display, this.pron);
    if (!spoken) return;
    const seg = this.counts[block] = (this.counts[block] == null ? 0 : this.counts[block] + 1);
    this.out.push({ kind: "speech", block, seg, role, display: display == null ? null : display, spoken, para });
  }

  text(block, text, startPara = 0) {
    paragraphs(text).forEach((p, i) => {
      for (const s of sentences(p)) this.speech(block, "text", s, null, startPara + i);
    });
  }

  pause(ms, after) {
    if (!this.out.length) return;
    const last = this.out[this.out.length - 1];
    if (last.kind === "pause") { last.ms = Math.max(last.ms, ms); return; }
    this.out.push({ kind: "pause", ms, after });
  }

  done() {
    while (this.out.length && this.out[this.out.length - 1].kind === "pause") this.out.pop();
    this.out.forEach((s, i) => { s.index = i; });
    return this.out;
  }
}

function themeLabel(day, content) {
  const t = lookupIn(content, "themes", day.theme);
  return (t && t.label) || titleCaseId(day.theme);
}

/** The day that holds a saying (the build's back-link, else a search). */
export function dayOfSaying(sayingId, content = shared.content) {
  const saying = lookupIn(content, "sayings", sayingId);
  const back = saying && saying.day;
  if (back) {
    const id = typeof back === "string" ? back : back.id;
    const d = lookupIn(content, "days", id);
    if (d) return d;
  }
  for (const d of each(content, "days")) {
    if ((d.sayings || []).some((s) => (s.id || s) === sayingId)) return d;
  }
  return null;
}

export function blockOfSaying(sayingId, content = shared.content) {
  const day = dayOfSaying(sayingId, content);
  if (!day) return "s1";
  const i = (day.sayings || []).findIndex((s) => (s.id || s) === sayingId);
  return SAYING_BLOCKS[i] || "s1";
}

function addSaying(b, saying, block, lead, content) {
  b.speech(block, "lead", null, lead);
  b.pause(PAUSES.afterLead, block);
  b.text(block, saying.excerpt && saying.excerpt.text);
}

/**
 * segments(target, mode[, {content, pronunciations}])
 *   target: {kind: "day" | "saying", id, today?}
 *   mode:   "sayings" | "full"   (ignored for a saying)
 */
export function segments(target, mode = "sayings", opts) {
  const { content, pron } = ctxOf(opts);
  if (!content) throw new Error("speechtext: no content configured");
  if (!target || !target.id) throw new Error("speechtext: target needs an id");
  const b = new Builder(pron);

  if (target.kind === "saying") {
    const saying = lookupIn(content, "sayings", target.id);
    if (!saying) throw new Error(`speechtext: unknown saying ${target.id}`);
    const block = blockOfSaying(saying.id, content);
    addSaying(b, saying, block, attribution(saying, content) + ".", content);
    return b.done();
  }

  const day = lookupIn(content, "days", target.id);
  if (!day) throw new Error(`speechtext: unknown day ${target.id}`);
  const label = themeLabel(day, content);
  b.speech("theme", "lead", label, `${target.today === false ? "The theme" : "Today's theme"}: ${label}.`);
  if (day.title) b.speech("theme", "text", day.title, /[.!?]$/.test(day.title) ? day.title : day.title + ".");
  b.pause(PAUSES.afterTheme, "theme");

  const daySayings = (day.sayings || []).slice(0, MAX_SAYINGS);
  daySayings.forEach((ref, i) => {
    const id = ref.id || ref;
    const saying = lookupIn(content, "sayings", id);
    if (!saying) throw new Error(`speechtext: day ${day.id} names unknown saying ${id}`);
    const block = SAYING_BLOCKS[i];
    let ordinal = ORDINAL_SAYING[i];
    if (i === 0 && day.kind === "feast" && day.feast_for) {
      ordinal += `, on the feast of ${personName(day.feast_for, content).name}`;
    }
    addSaying(b, saying, block, `${ordinal}. ${attribution(saying, content)}.`, content);
    b.pause(i < daySayings.length - 1 ? PAUSES.betweenSayings : PAUSES.beforeNotes, block);
  });

  if (mode === "full") {
    if (day.context_note) {
      b.speech("context", "lead", "Context", "Context.");
      b.text("context", day.context_note);
      b.pause(PAUSES.betweenNotes, "context");
    }
    const paras = (day.meditation && day.meditation.paragraphs) || [];
    if (paras.length) {
      b.speech("meditation", "lead", "For Meditation", "For Meditation, written for this app.");
      paras.forEach((p, i) => b.text("meditation", renderMarkers(p, day, content), i));
      b.pause(PAUSES.betweenNotes, "meditation");
    }
    if (day.question) {
      b.speech("question", "lead", "For today", "For today:");
      b.speech("question", "text", day.question);
    }
  }
  return b.done();
}

/** Display units per block, for rendering <span data-block data-seg>. */
export function displayUnits(target, mode = "full", opts) {
  const units = {};
  for (const s of segments(target, mode, opts)) {
    if (s.kind !== "speech" || s.display == null) continue;
    (units[s.block] = units[s.block] || []).push({ seg: s.seg, role: s.role, para: s.para, text: s.display });
  }
  return units;
}

/** Index of the first segment of each block, in order. */
export function blockStarts(segs) {
  const starts = [];
  let last = null;
  segs.forEach((s, i) => {
    if (s.kind === "speech" && s.block !== last) { starts.push({ block: s.block, index: i }); last = s.block; }
  });
  return starts;
}
