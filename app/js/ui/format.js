// Display text: citations, dates, role labels, Scripture references.
// Citations follow the same rules as share.js and the cards (DESIGN §2.2):
// "Work, Reference, p. N"; editions without printed pages read
// "Work, ch. 33 · p. 245 of this edition"; "PDF" never appears on screen.

import * as cite from "../core/citation.js";

import { ROLE_TEXT, roleOrder, roleInfo } from "../core/roles.js";

// Role labels (core/roles.js). ROLES keeps the three-saying numerals for old callers;
// roleInfo(role, n) gives the numeral for a day of n sayings.
export const ROLES = Object.fromEntries(Object.keys(ROLE_TEXT).map((r) => [r, roleInfo(r, roleOrder(3).includes(r) ? 3 : 5)]));
export const ROLE_ORDER = roleOrder(3);
export { roleOrder, roleInfo };

export const SEASON_LABELS = {
  "great-lent": "Great Lent",
  nineveh: "Fast of Nineveh",
  "holy-week": "Holy Week",
  pascha: "Pascha",
  paschal: "Paschal season",
  "apostles-fast": "Apostles' Fast",
  "nativity-fast": "Nativity Fast",
};

// The resolved credit for a saying (core/citation.js): prefix, name,
// descriptor, citation and the one-line attribution.
export function credit(store, s) {
  const person = store.person(s);
  const host = s.speaker ? store.saint(s.saint) : null;
  return cite.credit(s, { person, host, work: store.work(s.work), translation: store.translations.get(s.translation) || null });
}

export function workTitle(store, s) {
  return cite.workTitle(store.work(s.work), s.work || "");
}

export function pageText(store, s) {
  return cite.pageText(s);
}

// "Work, Reference, page" under a saying. The work is left out when the
// heading's prefix already names it ("From Unseen Warfare, edited by").
export function citation(store, s) {
  return credit(store, s).citation;
}

// Number ranges take an en dash on screen: "9th-10th c." -> "9th–10th c.",
// "Conferences 1-2" -> "Conferences 1–2", "pp. 107-108" -> "pp. 107–108".
export function dashRanges(s) {
  return String(s == null ? "" : s).replace(/(\d)(st|nd|rd|th)?-(\d)/g, "$1$2–$3");
}

// Line 2 under a saying: "tr. Ward" (or "ed. …"); publisher and year are on Credits only.
export function translationCredit(store, s) {
  return credit(store, s).translator;
}

export function sayingSnapshot(store, s) {
  const c = credit(store, s);
  return { saint: c.who, reference: c.citation };
}

// "Abba Poemen's saying" for accessible names.
export function possessive(name) {
  return /s$/i.test(name) ? `${name}’` : `${name}’s`;
}

const WEEKDAY = { weekday: "long", day: "numeric", month: "long" };
export function longDate(d) {
  return new Intl.DateTimeFormat("en-GB", WEEKDAY).format(d);
}
export function shortDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return new Intl.DateTimeFormat("en-GB", sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" }).format(date);
}

// ------------------------------------------------------------ Scripture books
// Canonical order, LXX names first (DESIGN §2.3, §3.6). abbr: forms used in refs.
export const BOOKS = [
  ["genesis", "Genesis", null, ["Gen", "Genesis"]], ["exodus", "Exodus", null, ["Ex", "Exod", "Exodus"]],
  ["leviticus", "Leviticus", null, ["Lev"]], ["numbers", "Numbers", null, ["Num"]], ["deuteronomy", "Deuteronomy", null, ["Deut", "Dt"]],
  ["joshua", "Joshua", null, ["Josh"]], ["judges", "Judges", null, ["Judg"]], ["ruth", "Ruth", null, ["Ruth"]],
  ["1-kingdoms", "1 Kingdoms", "1 Samuel", ["1 Kgdms", "1 Sam", "1 Kingdoms"]], ["2-kingdoms", "2 Kingdoms", "2 Samuel", ["2 Kgdms", "2 Sam", "2 Kingdoms"]],
  ["3-kingdoms", "3 Kingdoms", "1 Kings", ["3 Kgdms", "1 Kgs", "3 Kingdoms"]], ["4-kingdoms", "4 Kingdoms", "2 Kings", ["4 Kgdms", "2 Kgs", "4 Kingdoms"]],
  ["1-chronicles", "1 Chronicles", null, ["1 Chr"]], ["2-chronicles", "2 Chronicles", null, ["2 Chr"]], ["ezra", "1 Esdras", null, ["1 Esd"]],
  ["nehemiah", "2 Esdras (Ezra–Nehemiah)", null, ["2 Esd", "Ezra", "Neh"]], ["esther", "Esther", null, ["Esth"]], ["tobit", "Tobit", null, ["Tob"]],
  ["judith", "Judith", null, ["Jdt"]], ["1-maccabees", "1 Maccabees", null, ["1 Macc"]], ["2-maccabees", "2 Maccabees", null, ["2 Macc"]],
  ["psalms", "Psalms", null, ["Ps", "Psa", "Psalm", "Psalms"]], ["job", "Job", null, ["Job"]], ["proverbs", "Proverbs", null, ["Prov"]],
  ["ecclesiastes", "Ecclesiastes", null, ["Eccl", "Eccles"]], ["song", "Song of Songs", null, ["Song"]], ["wisdom", "Wisdom of Solomon", null, ["Wis"]],
  ["sirach", "Sirach", null, ["Sir"]], ["hosea", "Hosea", null, ["Hos"]], ["amos", "Amos", null, ["Amos"]], ["micah", "Micah", null, ["Mic"]],
  ["joel", "Joel", null, ["Joel"]], ["obadiah", "Obadiah", null, ["Obad"]], ["jonah", "Jonah", null, ["Jonah"]], ["nahum", "Nahum", null, ["Nah"]],
  ["habakkuk", "Habakkuk", null, ["Hab"]], ["zephaniah", "Zephaniah", null, ["Zeph"]], ["haggai", "Haggai", null, ["Hag"]],
  ["zechariah", "Zechariah", null, ["Zech"]], ["malachi", "Malachi", null, ["Mal"]], ["isaiah", "Isaiah", null, ["Isa"]],
  ["jeremiah", "Jeremiah", null, ["Jer"]], ["baruch", "Baruch", null, ["Bar"]], ["lamentations", "Lamentations", null, ["Lam"]],
  ["ezekiel", "Ezekiel", null, ["Ezek"]], ["daniel", "Daniel", null, ["Dan"]],
  ["matthew", "Matthew", null, ["Matt", "Mt", "Matthew"]], ["mark", "Mark", null, ["Mark", "Mk"]], ["luke", "Luke", null, ["Luke", "Lk"]],
  ["john", "John", null, ["John", "Jn"]], ["acts", "Acts", null, ["Acts"]], ["romans", "Romans", null, ["Rom"]],
  ["1-corinthians", "1 Corinthians", null, ["1 Cor"]], ["2-corinthians", "2 Corinthians", null, ["2 Cor"]], ["galatians", "Galatians", null, ["Gal"]],
  ["ephesians", "Ephesians", null, ["Eph"]], ["philippians", "Philippians", null, ["Phil"]], ["colossians", "Colossians", null, ["Col"]],
  ["1-thessalonians", "1 Thessalonians", null, ["1 Thess"]], ["2-thessalonians", "2 Thessalonians", null, ["2 Thess"]],
  ["1-timothy", "1 Timothy", null, ["1 Tim"]], ["2-timothy", "2 Timothy", null, ["2 Tim"]], ["titus", "Titus", null, ["Titus"]],
  ["philemon", "Philemon", null, ["Phlm"]], ["hebrews", "Hebrews", null, ["Heb"]], ["james", "James", null, ["Jas"]],
  ["1-peter", "1 Peter", null, ["1 Pet"]], ["2-peter", "2 Peter", null, ["2 Pet"]], ["1-john", "1 John", null, ["1 John"]],
  ["2-john", "2 John", null, ["2 John"]], ["3-john", "3 John", null, ["3 John"]], ["jude", "Jude", null, ["Jude"]], ["revelation", "Revelation", null, ["Rev"]],
].map(([slug, lxx, kjv, abbr], order) => ({ slug, lxx, kjv, abbr, order, name: kjv ? `${lxx} (${kjv})` : lxx }));

const ABBR = new Map();
for (const b of BOOKS) for (const a of b.abbr) ABBR.set(a.toLowerCase().replace(/\./g, ""), b);

// "Ps 50:17" -> {book, chapter: 50, verse: "17"}
export function parseRef(ref) {
  const m = /^\s*((?:[1-4]\s)?[A-Za-z]+)\.?\s+(\d+)(?::([\d\-–,]+))?/.exec(String(ref || ""));
  if (!m) return null;
  const book = ABBR.get(m[1].toLowerCase());
  return book ? { book, chapter: Number(m[2]), verse: m[3] || null } : null;
}

// Shown reference: the build's display_ref when present; Psalms add the Hebrew (RSV/KJV) number.
export function displayRef(item) {
  if (item.display_ref) return item.display_ref;
  const p = parseRef(item.ref);
  if (p && p.book.slug === "psalms" && item.kjv_ref) {
    const k = /(\d+(?::[\d\-–,]+)?)\s*$/.exec(item.kjv_ref);
    if (k) return `${item.ref} (${k[1]} Hebrew)`;
  }
  return item.ref;
}

export const TR_LABEL = { brenton: "Brenton LXX", rsv: "RSV", kjv: "KJV", lxx: "LXX" };
