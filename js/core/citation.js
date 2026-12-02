const LOCATOR_WORDS = /\b(?:book|part|ch|chapter|homily|step|letter|discourse|conference|reflection|question|introduction|prologue|epilogue|saying)\b|[§¶]/i;
function norm(t) {
return String(t || "").toLowerCase().replace(/\s+/g, " ").trim();
}
function trimPunct(t) {
return String(t || "").replace(/[\s,:;.]+$/, "");
}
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
const m = /^(.*?)[\s,]+(\d+(?:\.\d+)*)$/.exec(rest);
if (m && m[1] && !LOCATOR_WORDS.test(m[1])) rest = m[2];
raw = rest;
break;
}
}
raw = stripAuthor(raw, names, kind);
return raw || null;
}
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
export function pageText(s) {
const page = (s.excerpt && s.excerpt.page) || {};
if ((page.scheme || "printed") !== "printed" || page.printed == null) return "";
const end = page.printed_end != null && page.printed_end !== page.printed ? page.printed_end : null;
return end != null ? `pp. ${page.printed}–${end}` : `p. ${page.printed}`;
}
const T = (text) => ({ text: String(text) });
const I = (text) => ({ text: String(text), i: true });
const num = (x) => (x == null || x === "" ? null : x);
export function nameForms(person) {
if (!person) return [];
const out = [person.name_line, ...(person.aliases || [])].filter(Boolean);
const bare = String(person.name_line || "").replace(/^(?:St|Saint|Abba|Fr|Pope|Amma)\s+/, "");
if (bare && bare !== person.name_line) out.push(bare);
return out;
}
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
const join = (title, section) => (section == null || section === "" ? [] : /^(?:\d|[IVXL]+\.\d)/.test(String(section)) ? [T(` ${section}`)] : [T(`, ${section}`)]);
function referenceParts(s, work, person) {
const ref = s.ref || {};
const book = work ? (work.book || work.id) : null;
const title = citeTitle(work, s);
const label = String(ref.label || "").trim();
switch (book) {
case "philokalia": {
const names = nameForms(person);
const sec = cleanLabel(label, work, names, ref.kind);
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
let m = /^(.*?),\s*(Part .+|\S+ Question)$/.exec(label) || /^(.*?)\s+(\d+(?:\.\d+)*)$/.exec(label);
if (m) return { parts: [I(m[1]), ...join(m[1], m[2])] };
return { parts: [I(label || title)] };
}
case "chryssavgis": {
const parts = [I("Reflections"), ...join("Reflections", num(ref.number))];
parts.push(T(" (in Chryssavgis, "), I("In the Heart of the Desert"), T(")"));
return { parts };
}
default:
if (/^shen_/.test(book || "")) return { parts: [I(title)] };
return { parts: [I(title), ...join(title, cleanLabel(label, work, nameForms(person), ref.kind))] };
}
}
const TR_SHORT = {
"philokalia-pswe": "Palmer, Sherrard & Ware", "isaac-htm-1984": "Holy Transfiguration Monastery",
"ladder-moore-1959": "Moore", "matthew-svs-2003": "Monastery of St Macarius", "ward-1975": "Ward",
"cassian-gibson-1894": "Gibson", "macarius-mason-1921": "Mason", "silouan-edmonds-1999": "Edmonds",
"chryssavgis-2003": "Chryssavgis", "arena-lazarus-2012": "Archimandrite Lazarus", "theophan-dockham-1995": "Dockham",
"mark-vivian-casiday-2009": "Vivian & Casiday", "isaiah-chryssavgis-penkett-2002": "Chryssavgis & Penkett",
"shenouda-spirit-copt-1998": "E. & R. Bassilious",
};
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
export function editorsShort(names) {
const people = String(names || "").split(/\s*,\s*|\s+and\s+|\s*&\s*/).map((x) => x.trim()).filter(Boolean);
const allSaints = people.length > 1 && people.every((p) => /^(?:St|Saint)\s/.test(p));
const short = people.map((p) => p.replace(/^(?:St|Saint)\s+/, "").split(/\s+/)[0]);
const list = short.length > 1 ? `${short.slice(0, -1).join(", ")} & ${short[short.length - 1]}` : short[0] || "";
return allSaints ? `Sts ${list}` : list;
}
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
export function isTemplate(t) {
return typeof t === "string" && /\{(?:title|label|pages)\}/.test(t);
}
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
export function credit(s, { person = null, host = null, work = null, translation = null } = {}) {
const a = attribution(person, { host, work, fallbackName: s.saint_name || String(s.speaker || s.saint || "") });
const page = pageText(s);
let parts, partsNoPage;
if (work && isTemplate(work.citation)) {
const title = work.short_title || work.title || "";
let label = legacyLabel(work.book || work.id, String((s.ref && s.ref.label) || "").trim());
if (label && [work.title, work.short_title].filter(Boolean).some((x) => norm(x) === norm(label))) label = "";
const tailName = /\s*\(([^)]+)\)$/.exec(label);
if (tailName && nameForms(person).some((n) => norm(n) === norm(tailName[1]))) label = label.slice(0, tailName.index).trim();
parts = renderTemplate(work.citation, { title, label, pages: page });
partsNoPage = renderTemplate(work.citation, { title, label, pages: "" });
} else {
const { parts: ref, volume } = referenceParts(s, work, person);
const book = work ? (work.book || work.id) : null;
const tail = book === "philokalia" ? [T(" · "), I("Philokalia"), T(volume ? ` ${roman(volume)}` : "")] : [];
parts = [...ref, ...tail, ...(page ? [T(`, ${page}`)] : [])];
partsNoPage = [...ref, ...tail];
}
const line1 = s.citation || text(parts);
const line1NoPage = s.citation || text(partsNoPage);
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
export function citation(s, work, { person = null } = {}) {
return credit(s, { person, work }).citation;
}
