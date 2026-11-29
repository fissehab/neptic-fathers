// citation.js: the one set of attribution and citation rules, in the owner's
// binding format (work/reviews/CITATION_FORMAT.md): "as succinct as possible
// without duplication". Under the name line, two short lines:
//   line 1, the reference: <work short title> <section> · <book/volume>, p. <page>
//           (the page only where the owner's copy has printed pages)
//   line 2, the translation: "tr. <surnames>", or "ed. <names>" for an edited work
// Publisher and years appear only on the Credits page. The saint is never
// repeated in the citation; an "as recounted by" prefix stays on the name line.
//
// Used on screen (ui/format.js, ui/blocks.js), in copied and shared text, on
// cards and OG inputs (ui/share.js). tools/og_images.py has a Python twin;
// tests/py/test_og_images.py runs both over every saying.
//
// Pure: callers resolve the records (person, host, work, translation) and pass them in.

// Words that make a label a real locator ("Homily 3, 2"), not a title variant.
const LOCATOR_WORDS = /\b(?:book|part|ch|chapter|homily|step|letter|discourse|conference|reflection|question|introduction|prologue|epilogue|saying)\b|[§¶]/i;

function norm(t) {
  return String(t || "").toLowerCase().replace(/\s+/g, " ").trim();
}

function trimPunct(t) {
  return String(t || "").replace(/[\s,:;.]+$/, "");
}

/** Title forms a label may carry: full and short titles, and long word-prefixes of them. */
function titleNeedles(work) {
  const out = new Set();
  for (const t of [work && work.title, work && work.short_title]) {
    if (!t) continue;
    const words = String(t).trim().split(/\s+/);
    for (let n = words.length; n >= 1; n--) {
      const full = n === words.length;
      if (!full && (n < 3 || n / words.length < 0.6)) break;
      const cand = norm(trimPunct(words.slice(0, n).join(" ")));
      if (cand) out.add(cand);
    }
  }
  return [...out].sort((a, b) => b.length - a.length);
}

function escapeRe(t) {
  return String(t).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Remove the shown person's name written into a label: a leading
 * "<name>, " or "<name> " ("Abba Agathon 4" -> "saying 4"), and a trailing
 * "(<name>)" ("Conference 1, ch. 17 (Abba Moses)" -> "Conference 1, ch. 17").
 */
function stripAuthor(label, names, kind) {
  let out = label;
  for (const n of names) {
    if (!n) continue;
    const name = escapeRe(String(n).trim());
    out = out.replace(new RegExp(`\\s*\\(${name}\\)\\s*$`, "i"), "").trim();
    const lead = new RegExp(`^${name}(?:,\\s*|\\s+)(.+)$`, "i").exec(out);
    if (lead) {
      const rest = lead[1].trim();
      out = rest;
    }
  }
  return out;
}

/**
 * The reference part of ref.label, without the work title or the author.
 * Returns null when nothing but the title remains.
 */
export function cleanLabel(label, work, names = [], kind = null) {
  let raw = String(label || "").replace(/\s+/g, " ").trim();
  if (!raw) return null;
  if (work) {
    const low = raw.toLowerCase();
    for (const needle of titleNeedles(work)) {
      let i = low.indexOf(needle);
      let hit = -1;
      while (i !== -1) {
        const okBefore = i === 0 || /,\s*$/.test(raw.slice(0, i));
        const next = raw.charAt(i + needle.length);
        const okAfter = next === "" || /[\s,:;.)]/.test(next);
        if (okBefore && okAfter) { hit = i; break; }
        i = low.indexOf(needle, i + 1);
      }
      if (hit === -1) continue;
      let rest = raw.slice(hit + needle.length).replace(/^[\s,:;.\u2013\u2014-]+/, "").trim();
      if (!rest) return null;
      // "200 Texts, 84", "who had Written to Him: One Hundred Texts, 19",
      // "of the Son of God, 1.12": the rest of a title variant, then the number.
      const m = /^(.*?)[\s,]+(\d+(?:\.\d+)*)$/.exec(rest);
      if (m && m[1] && !LOCATOR_WORDS.test(m[1])) rest = m[2];
      raw = rest;
      break;
    }
  }
  raw = stripAuthor(raw, names, kind);
  return raw || null;
}

/** A work title without a leading "<author>, " ("Abba Zosimas, Reflections" -> "Reflections"). */
function titleWithoutAuthor(title, names) {
  for (const n of names) {
    if (!n) continue;
    const m = new RegExp(`^${escapeRe(String(n).trim())},\\s*(.+)$`, "i").exec(title);
    if (m) return m[1];
  }
  return title;
}

export function workTitle(work, fallback = "") {
  return (work && (work.short_title || work.title || work.name)) || fallback || "";
}

export function workFullTitle(work, fallback = "") {
  return (work && (work.title || work.short_title || work.name)) || fallback || "";
}

/** Editors of an editor-type work: the record's `editors`, else its name line, else "ed. …" in the descriptor. */
export function editorNames(person, work) {
  if (!person) return "";
  const ed = person.editors;
  if (Array.isArray(ed) && ed.length) return ed.length > 1 ? `${ed.slice(0, -1).join(", ")} and ${ed[ed.length - 1]}` : ed[0];
  if (typeof ed === "string" && ed.trim()) return ed.trim();
  const titles = [work && work.title, work && work.short_title].filter(Boolean).map(norm);
  const name = person.name_line || "";
  if (name && !titles.includes(norm(name))) return name;
  const m = /^\s*(?:ed\.|edited by|eds\.)\s*(.+)$/i.exec(person.descriptor || "");
  if (m) return m[1].trim();
  return name;
}

const isEditorDescriptor = (d) => /^\s*(?:ed\.|eds\.|edited by)/i.test(d || "");

/**
 * How a saying is attributed on the name line: { prefix, name, descriptor, descriptorShort, editors }.
 * prefix is null, "Attributed to", "As recounted by St John Cassian" or, for an
 * edited work, "Edited by" (the editors are then the name, and line 2 is not repeated).
 */
export function attribution(person, { host = null, work = null, fallbackName = "" } = {}) {
  if (person && person.kind === "editors") {
    return {
      prefix: "Edited by",
      name: editorNames(person, work),
      descriptor: isEditorDescriptor(person.descriptor) ? null : (person.descriptor || null),
      descriptorShort: person.descriptor_short || null,
      editors: true,
    };
  }
  let prefix = (person && person.attribution_prefix) || null;
  if (!prefix && host && person && host.id !== person.id && host.name_line) prefix = `As recounted by ${host.name_line}`;
  return {
    prefix,
    name: (person && person.name_line) || fallbackName || "",
    descriptor: (person && person.descriptor) || null,
    descriptorShort: (person && (person.descriptor_short || person.era)) || null,
    editors: false,
  };
}

/** "Abba Moses, as recounted by St John Cassian", "Attributed to St Macarius". */
export function personWithPrefix(prefix, name) {
  const p = String(prefix || "").trim();
  if (!p) return name;
  if (/\b(to|by)$/i.test(p)) return `${p} ${name}`;
  return `${name}, ${p.charAt(0).toLocaleLowerCase("en")}${p.slice(1)}`;
}

const ROMAN = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
export function roman(n) {
  let x = Number(n);
  if (!Number.isInteger(x) || x <= 0) return String(n);
  let out = "";
  for (const [v, r] of ROMAN) while (x >= v) { out += r; x -= v; }
  return out;
}

/** The page, only where the owner's copy has printed pages: "p. 19", "pp. 19–20", else "". */
export function pageText(s) {
  const page = (s.excerpt && s.excerpt.page) || {};
  if ((page.scheme || "printed") !== "printed" || page.printed == null) return "";
  const end = page.printed_end != null && page.printed_end !== page.printed ? page.printed_end : null;
  return end != null ? `pp. ${page.printed}–${end}` : `p. ${page.printed}`;
}

const T = (text) => ({ text: String(text) });
const I = (text) => ({ text: String(text), i: true });
const num = (x) => (x == null || x === "" ? null : x);

/** The person's name forms a label may begin with. */
export function nameForms(person) {
  if (!person) return [];
  const out = [person.name_line, ...(person.aliases || [])].filter(Boolean);
  const bare = String(person.name_line || "").replace(/^(?:St|Saint|Abba|Fr|Pope|Amma)\s+/, "");
  if (bare && bare !== person.name_line) out.push(bare);
  return out;
}

// Work titles as the format table writes them, by book (works.json `book`).
// A work may override with `cite_title`.
const BOOK_TITLES = {
  ward: "Sayings of the Desert Fathers", ladder: "The Ladder", isaac: "Ascetical Homilies", cassian: "Conferences",
  macarius: "Fifty Spiritual Homilies", silouan: "St Silouan the Athonite", theophan_spiritual_life: "The Spiritual Life",
  arena: "The Arena", unseen_warfare: "Unseen Warfare", isaiah_scetis: "Ascetic Discourses", matthew: "Orthodox Prayer Life",
};

function citeTitle(work, s) {
  if (work && work.cite_title) return work.cite_title;
  const book = work && (work.book || work.id);
  if (BOOK_TITLES[book]) return BOOK_TITLES[book];
  return workTitle(work, s.work_title || String(s.work || ""));
}

// A number ("27", "1.10", "I.26") follows the title after a space; a named section after ", ".
const join = (title, section) => (section == null || section === "" ? [] : /^(?:\d|[IVXL]+\.\d)/.test(String(section)) ? [T(` ${section}`)] : [T(`, ${section}`)]);

/**
 * Line 1 as parts [{text, i}] (i: set in italics), without the page.
 * book: works.json `book`, or "philokalia" for any work printed in it.
 */
function referenceParts(s, work, person) {
  const ref = s.ref || {};
  const book = work ? (work.book || work.id) : null;
  const title = citeTitle(work, s);
  const label = String(ref.label || "").trim();
  switch (book) {
    case "philokalia": {
      const names = nameForms(person);
      const sec = cleanLabel(label, work, names, ref.kind);
      // The text's own title is not the book, so it is set in roman; the book is italic.
      return { parts: [T(work.short_title || work.title), ...join(title, sec)], volume: ref.volume };
    }
    case "ward": {
      let sec = label.replace(/^(?:Abba|Amma|St|Saint)\s+/, "");
      const first = String(ref.abba || "").split("-")[0];
      if (first && !sec.toLowerCase().includes(first.toLowerCase())) sec = `${first.charAt(0).toUpperCase()}${first.slice(1)}, ${sec}`;
      return { parts: [I(title), ...join(title, sec || null)] };
    }
    case "ladder": {
      const m = /^Step\s+(\d+)[.,]\s*(\d+)$/.exec(label);
      const sec = m ? `Step ${m[1]}.${m[2]}` : (label || (num(ref.number) != null ? `Step ${ref.number}${num(ref.paragraph) != null ? `.${ref.paragraph}` : ""}` : null));
      return { parts: [I(title), ...join(title, sec)] };
    }
    case "isaac":
    case "isaiah_scetis":
      return { parts: [I(title), ...join(title, num(ref.number))] };
    case "cassian": {
      const sec = num(ref.number) != null ? `${ref.number}${num(ref.paragraph) != null ? `.${ref.paragraph}` : ""}` : label;
      const parts = [I(title), ...join(title, sec)];
      // The speaker, unless the name line already shows him.
      const who = /\(([^)]+)\)\s*$/.exec(label);
      if (who && !(person && nameForms(person).some((n) => n.toLowerCase() === who[1].toLowerCase()))) parts.push(T(` (${who[1]})`));
      return { parts };
    }
    case "macarius":
      return { parts: [I(title), ...join(title, num(ref.number) != null ? `${ref.number}${num(ref.paragraph) != null ? `.${ref.paragraph}` : ""}` : label)] };
    case "theophan_spiritual_life":
      return { parts: [I(title), ...join(title, num(ref.number) != null ? `Letter ${ref.number}` : label)] };
    case "arena":
      return { parts: [I(title), ...join(title, label || null)] };
    case "unseen_warfare":
      return { parts: [I(title), ...join(title, num(ref.part) != null && num(ref.number) != null ? `${roman(ref.part)}.${ref.number}` : label)] };
    case "mark_counsels": {
      // The treatise inside the collection is the title: "On the Spiritual Law 102".
      let m = /^(.*?),\s*(Part .+|\S+ Question)$/.exec(label) || /^(.*?)\s+(\d+(?:\.\d+)*)$/.exec(label);
      if (m) return { parts: [I(m[1]), ...join(m[1], m[2])] };
      return { parts: [I(label || title)] };
    }
    case "chryssavgis": {
      // "Reflections 4 (in Chryssavgis, In the Heart of the Desert)"
      const parts = [I("Reflections"), ...join("Reflections", num(ref.number))];
      parts.push(T(" (in Chryssavgis, "), I("In the Heart of the Desert"), T(")"));
      return { parts };
    }
    default:
      if (/^shen_/.test(book || "")) return { parts: [I(title)] };
      return { parts: [I(title), ...join(title, cleanLabel(label, work, nameForms(person), ref.kind))] };
  }
}

// Short translator names (format table); a translation may set `cite_short`.
const TR_SHORT = {
  "philokalia-pswe": "Palmer, Sherrard & Ware", "isaac-htm-1984": "Holy Transfiguration Monastery",
  "ladder-moore-1959": "Moore", "matthew-svs-2003": "Monastery of St Macarius", "ward-1975": "Ward",
  "cassian-gibson-1894": "Gibson", "macarius-mason-1921": "Mason", "silouan-edmonds-1999": "Edmonds",
  "chryssavgis-2003": "Chryssavgis", "arena-lazarus-2012": "Archimandrite Lazarus", "theophan-dockham-1995": "Dockham",
  "mark-vivian-casiday-2009": "Vivian & Casiday", "isaiah-chryssavgis-penkett-2002": "Chryssavgis & Penkett",
  "shenouda-spirit-copt-1998": "E. & R. Bassilious",
};

/** "Palmer, Sherrard & Ware" from "G. E. H. Palmer, Philip Sherrard, Kallistos Ware". */
export function surnames(translator) {
  const people = String(translator || "").replace(/\([^)]*\)/g, " ").split(/\s*,\s*|\s+and\s+|\s*&\s*/).map((x) => x.trim()).filter(Boolean);
  if (!people.length) return "";
  const last = people.map((p) => {
    if (/\b(?:Monastery|Brotherhood|Press|Society)\b/.test(p) || /^[A-Z.]+$/.test(p)) return p;
    const words = p.split(/\s+/).filter((w) => !/^(?:SLG|OSB|SJ|Fr\.?|Dr\.?)$/.test(w));
    return words[words.length - 1];
  });
  return last.length > 1 ? `${last.slice(0, -1).join(", ")} & ${last[last.length - 1]}` : last[0];
}

/** "Sts Nicodemus & Theophan" from "St Nicodemus the Hagiorite and St Theophan the Recluse". */
export function editorsShort(names) {
  const people = String(names || "").split(/\s*,\s*|\s+and\s+|\s*&\s*/).map((x) => x.trim()).filter(Boolean);
  const allSaints = people.length > 1 && people.every((p) => /^(?:St|Saint)\s/.test(p));
  const short = people.map((p) => p.replace(/^(?:St|Saint)\s+/, "").split(/\s+/)[0]);
  const list = short.length > 1 ? `${short.slice(0, -1).join(", ")} & ${short[short.length - 1]}` : short[0] || "";
  return allSaints ? `Sts ${list}` : list;
}

/**
 * Line 2: "tr. Ward", or "ed. Sts Nicodemus & Theophan"; "" when no one is named.
 * translations[].credit carries it exactly (content contract v2); null means
 * "no translator named". Older records are shortened from `translator`.
 */
export function translatorLine(translation, person = null, work = null) {
  if (translation && Object.prototype.hasOwnProperty.call(translation, "credit")) {
    const c = translation.credit;
    if (c == null || c === "") return "";
    if (/^(?:tr|ed)\. /.test(c)) return c;
  }
  if (person && person.kind === "editors") return `ed. ${editorsShort(editorNames(person, work))}`;
  if (!translation) return "";
  const who = translation.cite_short || TR_SHORT[translation.id] || surnames(translation.translator);
  return who ? `tr. ${who}` : "";
}

/** Is works[].citation a line-1 template ("*{title}*, {label}, {pages}")? */
export function isTemplate(t) {
  return typeof t === "string" && /\{(?:title|label|pages)\}/.test(t);
}

// Old-style labels, from records written before the v2 contract, in the short
// form the templates expect ("Conference 19, ch. 14" -> "19.14").
export function legacyLabel(book, label) {
  let m;
  if (book === "cassian" && (m = /^Conference\s+(\d+),\s*ch\.\s*(\d+)(.*)$/.exec(label))) return `${m[1]}.${m[2]}${m[3]}`;
  if (book === "macarius" && (m = /^Homily\s+(\d+),\s*§\s*(\d+)$/.exec(label))) return `${m[1]}.${m[2]}`;
  if (book === "isaiah_scetis" && (m = /^Discourse\s+(\d+)$/.exec(label))) return m[1];
  if (book === "isaac" && (m = /^Homily\s+(\d+)(?:,.*)?$/.exec(label))) return m[1];
  if (book === "unseen_warfare" && (m = /^Part\s+(\d+),\s*ch\.\s*(\d+)$/.exec(label))) return `${roman(Number(m[1]))}.${m[2]}`;
  if (book === "ward" && (m = /^(?:Abba|Amma)\s+(.+)$/.exec(label))) return m[1];
  if (book === "ladder" && (m = /^Step\s+(\d+),\s*(\d+)$/.exec(label))) return `Step ${m[1]}.${m[2]}`;
  return label;
}

/**
 * Render a works[].citation template into parts. {title} = short title,
 * {label} = ref.label, {pages} = "p. N" / "pp. N–M"; *…* marks italics. An
 * empty placeholder takes the ", " or " " before it along (no page for a
 * digital copy; no page at all for Listen).
 */
export function renderTemplate(template, { title = "", label = "", pages = "" } = {}) {
  const values = { title, label, pages };
  let t = String(template);
  for (const k of ["label", "pages", "title"]) {
    if (!values[k]) t = t.replace(new RegExp(`(?:,\\s*|\\s+)?(\\*?)\\{${k}\\}(\\*?)`, "g"), (m, a, b) => (a && b ? "" : a + b));
  }
  t = t.replace(/\{(title|label|pages)\}/g, (m, k) => values[k]);
  const parts = [];
  const re = /\*([^*]+)\*/g;
  let last = 0, m;
  while ((m = re.exec(t))) {
    if (m.index > last) parts.push(T(t.slice(last, m.index)));
    parts.push(I(m[1]));
    last = m.index + m[0].length;
  }
  if (last < t.length) parts.push(T(t.slice(last)));
  return parts.filter((p) => p.text !== "");
}

const text = (parts) => parts.map((p) => p.text).join("");

/**
 * Everything a credit needs, from resolved records:
 * { prefix, name, descriptor, descriptorShort, who, parts, citation (line 1),
 *   citationNoPage, translator (line 2), line, lineNoPage }
 * parts: line 1 as [{text, i}], with the page.
 */
export function credit(s, { person = null, host = null, work = null, translation = null } = {}) {
  const a = attribution(person, { host, work, fallbackName: s.saint_name || String(s.speaker || s.saint || "") });
  const page = pageText(s);
  let parts, partsNoPage;
  if (work && isTemplate(work.citation)) {
    const title = work.short_title || work.title || "";
    let label = legacyLabel(work.book || work.id, String((s.ref && s.ref.label) || "").trim());
    if (label && [work.title, work.short_title].filter(Boolean).some((x) => norm(x) === norm(label))) label = "";
    // The saint is not repeated in the citation: "2.4 (Abba Moses)" under "Abba Moses, as recounted by …".
    const tailName = /\s*\(([^)]+)\)$/.exec(label);
    if (tailName && nameForms(person).some((n) => norm(n) === norm(tailName[1]))) label = label.slice(0, tailName.index).trim();
    parts = renderTemplate(work.citation, { title, label, pages: page });
    partsNoPage = renderTemplate(work.citation, { title, label, pages: "" });
  } else {
    // Records without a template: the same format from rules by book.
    const { parts: ref, volume } = referenceParts(s, work, person);
    const book = work ? (work.book || work.id) : null;
    const tail = book === "philokalia" ? [T(" · "), I("Philokalia"), T(volume ? ` ${roman(volume)}` : "")] : [];
    parts = [...ref, ...tail, ...(page ? [T(`, ${page}`)] : [])];
    partsNoPage = [...ref, ...tail];
  }
  const line1 = s.citation || text(parts);
  const line1NoPage = s.citation || text(partsNoPage);
  // An edited work names its editors on the name line, so line 2 would repeat them.
  const translator = a.editors ? "" : translatorLine(translation, person, work);
  const who = personWithPrefix(a.prefix, a.name);
  return {
    ...a,
    parts: s.citation ? [T(s.citation)] : parts,
    citation: line1,
    citationNoPage: line1NoPage,
    translator,
    who,
    line: `${who}, ${line1}`,
    lineNoPage: `${who}, ${line1NoPage}`,
  };
}

/** Line 1 alone ("Work, Reference, page"), from resolved records. */
export function citation(s, work, { person = null } = {}) {
  return credit(s, { person, work }).citation;
}
