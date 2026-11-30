// Writes the synthetic UI fixtures into tests/fixtures/ui/data/:
//   manifest.json, content.<h8>.json, search.<h8>.json
// Run: node tests/fixtures/ui/make_fixtures.mjs
//
// Everything here is synthetic. Saints are "Abba Alpha", "Amma Beta" and so on;
// saying texts say plainly that they are fixture text. The two Scripture
// quotations are read from vendor/scripture/ (public domain) at generation time.

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildAskIndex } from "../../../app/js/core/search.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..");
const out = join(here, "data");

function verse(file, code) {
  const line = readFileSync(join(root, "vendor", "scripture", file), "utf8").split("\n").find((l) => l.startsWith(code + " "));
  if (!line) throw new Error(`verse ${code} not found in ${file}`);
  return line.slice(code.length + 1).replace(/\[|\]/g, "").trim();
}
const ps = verse("brenton_lxx_vpl.txt", "PSA 50:19"); // traditional Ps 50:17
const psQuote = ps.slice(ps.indexOf("a broken and humbled heart")).replace(/\.$/, "");
const mt = verse("kjv_vpl.txt", "MAT 5:8").replace(/\.$/, "");

const saints = [
  { id: "abba-alpha", name_line: "Abba Alpha", descriptor: "Fixture desert · 4th c.", descriptor_short: "4th c.", era: "4th c.", tradition_bucket: "desert", kind: "father", modern: false },
  { id: "amma-beta", name_line: "Amma Beta", descriptor: "Fixture desert mother · 5th c.", descriptor_short: "5th c.", era: "5th c.", tradition_bucket: "desert", kind: "father", modern: false },
  { id: "gamma-elder", name_line: "St Gamma the Elder", descriptor: "Fixture Syriac voice · 7th c.", descriptor_short: "7th c.", era: "7th c.", tradition_bucket: "syriac", kind: "father", modern: false },
  { id: "delta-hermit", name_line: "St Delta the Hermit", descriptor: "Fixture Sinai voice · 7th c.", descriptor_short: "7th c.", era: "7th c.", tradition_bucket: "sinai", kind: "father", modern: false },
  { id: "epsilon-monk", name_line: "Abba Epsilon", descriptor: "Fixture Egyptian monk · 4th c.", descriptor_short: "4th c.", era: "4th c.", tradition_bucket: "desert", kind: "speaker", attribution_prefix: "As recounted by St Zeta the Recluse", modern: false },
  { id: "zeta-recluse", name_line: "St Zeta the Recluse", descriptor: "Fixture Russian bishop · †1890", descriptor_short: "†1890", era: "19th c.", tradition_bucket: "russian", kind: "father", modern: false },
  { id: "eta-athonite", name_line: "St Eta the Athonite", descriptor: "Fixture monk of Mount Athos · †1938", descriptor_short: "†1938", era: "20th c.", tradition_bucket: "athonite", kind: "father", modern: true },
  { id: "theta-coptic", name_line: "Fr Theta", descriptor: "Fixture Coptic monk · †2006", descriptor_short: "†2006", era: "20th c.", tradition_bucket: "coptic", kind: "father", modern: true },
  { id: "iota-pseudo", name_line: "Iota the Teacher", descriptor: "Fixture attributed homilies · 4th c.", descriptor_short: "4th c.", era: "4th c.", tradition_bucket: "desert", kind: "father", attribution_prefix: "Attributed to", modern: false },
].map((s) => ({
  honorific: null, aliases: [], identity_note: null, possibly_same: null, feast_core_allowed: true,
  attribution_prefix: null, ...s,
  life: `${s.name_line} is a synthetic figure used only by the interface fixtures. This short life stands in for the reviewed lives written for the app, so the saint page and the Lives list can be laid out and tested. It names no real person and quotes no book.`,
  works: [],
}));

const translations = [
  { id: "fixture-desert-1975", work: "fixture-desert", translator: "A. Translator", translator_short: "A. Translator", publisher: "Fixture Press, Oxford", year: 1975, status: "copyrighted" },
  { id: "fixture-homilies-1984", work: "fixture-homilies", translator: "Fixture Monastery", translator_short: "Fixture Monastery", publisher: "Fixture Monastery Press, Boston", year: 1984, status: "copyrighted" },
  { id: "fixture-ladder-1959", work: "fixture-ladder", translator: "B. Translator", translator_short: "B. Translator", publisher: "Fixture House, London", year: 1959, status: "copyrighted" },
  { id: "fixture-conferences-1894", work: "fixture-conferences", translator: "C. Translator", translator_short: "C. Translator", publisher: "Fixture Library", year: 1894, status: "public-domain" },
  { id: "fixture-arena-2012", work: "fixture-arena", translator: "D. Translator", translator_short: "D. Translator", publisher: "Fixture Publications", year: 2012, status: "copyrighted", page_note: "Page numbers for this book count pages in the digital edition used for this app; printed editions differ, so use the chapter." },
];
const works = [
  { id: "fixture-desert", title: "Fixture Sayings of the Desert", short_title: "Fixture Sayings", translation: "fixture-desert-1975" },
  { id: "fixture-homilies", title: "Fixture Ascetical Homilies", short_title: "Fixture Homilies", translation: "fixture-homilies-1984" },
  { id: "fixture-ladder", title: "The Fixture Ladder", short_title: "Fixture Ladder", translation: "fixture-ladder-1959" },
  { id: "fixture-conferences", title: "Fixture Conferences", short_title: "Fixture Conferences", translation: "fixture-conferences-1894" },
  { id: "fixture-arena", title: "The Fixture Arena", short_title: "Fixture Arena", translation: "fixture-arena-2012" },
];

const themes = [
  { id: "humility", level: "primary", parent: null, label: "Humility", definition: "Fixture definition: seeing oneself truly before God.", synonyms: ["lowliness", "meekness"], phrases: ["pride", "feeling superior"], opposite: null },
  { id: "watchfulness", level: "primary", parent: null, label: "Watchfulness", definition: "Fixture definition: attention of the heart.", synonyms: ["nepsis", "attention", "vigilance"], phrases: ["staying alert"], opposite: null },
  { id: "prayer", level: "primary", parent: null, label: "Prayer", definition: "Fixture definition: converse with God.", synonyms: ["praying"], phrases: ["how to pray"], opposite: null },
  { id: "repentance", level: "primary", parent: null, label: "Repentance", definition: "Fixture definition: turning back to God.", synonyms: ["metanoia", "contrition"], phrases: ["i have sinned", "starting again"], opposite: null },
  { id: "love", level: "primary", parent: null, label: "Love", definition: "Fixture definition: love of God and neighbour.", synonyms: ["charity"], phrases: ["loving others"], opposite: null },
  { id: "not-judging", level: "day-theme", parent: "humility", label: "Not judging", definition: "Fixture: refusing to condemn a brother.", synonyms: ["condemning", "criticizing", "judging"], phrases: ["judging others", "gossip about others"], opposite: "self-reproach" },
  { id: "self-reproach", level: "day-theme", parent: "humility", label: "Self-reproach", definition: "Fixture: blaming oneself, not others.", synonyms: ["self-blame"], phrases: ["blaming myself"], opposite: "not-judging" },
  { id: "guarding-thoughts", level: "day-theme", parent: "watchfulness", label: "Guarding the thoughts", definition: "Fixture: keeping watch at the door of the mind.", synonyms: ["thoughts", "distraction", "logismoi"], phrases: ["intrusive thoughts", "my mind wanders"], opposite: null },
  { id: "jesus-prayer", level: "day-theme", parent: "prayer", label: "The Jesus Prayer", definition: "Fixture: the prayer of the name.", synonyms: ["prayer of the heart"], phrases: ["lord jesus christ"], opposite: null },
  { id: "prayer-dryness", level: "day-theme", parent: "prayer", label: "Prayer in dryness", definition: "Fixture: persevering when prayer feels empty.", synonyms: ["dryness", "acedia", "listlessness"], phrases: ["can't pray", "cannot pray", "dry prayer"], opposite: null },
  { id: "tears", level: "day-theme", parent: "repentance", label: "Tears of repentance", definition: "Fixture: compunction and mourning.", synonyms: ["compunction", "mourning"], phrases: ["sorrow for sin"], opposite: null },
  { id: "love-of-enemies", level: "day-theme", parent: "love", label: "Love of enemies", definition: "Fixture: blessing those who wrong us.", synonyms: ["anger", "resentment", "forgiveness"], phrases: ["someone hurt me"], opposite: null },
].map((t) => ({ senses: [], season_affinity: [], ...t }));

const dayPlan = [
  ["humility-01", "humility", "not-judging", "Not Judging Your Brother", ["abba-alpha", "gamma-elder", "theta-coptic"]],
  ["humility-02", "humility", "self-reproach", "The Way of Self-Reproach", ["amma-beta", "delta-hermit", "eta-athonite"]],
  ["humility-03", "humility", "not-judging", "Seeing Only Your Own Faults", ["epsilon-monk", "gamma-elder", "zeta-recluse"]],
  ["watchfulness-01", "watchfulness", "guarding-thoughts", "Keeping Watch at the Door", ["abba-alpha", "delta-hermit", "zeta-recluse"]],
  ["watchfulness-02", "watchfulness", "guarding-thoughts", "When the Mind Wanders", ["iota-pseudo", "gamma-elder", "theta-coptic"]],
  ["watchfulness-03", "watchfulness", "guarding-thoughts", "Attention in Small Things", ["amma-beta", "zeta-recluse", "eta-athonite"]],
  ["prayer-01", "prayer", "jesus-prayer", "Calling on the Name", ["delta-hermit", "gamma-elder", "eta-athonite"]],
  ["prayer-02", "prayer", "prayer-dryness", "Praying When Prayer Is Dry", ["abba-alpha", "zeta-recluse", "theta-coptic"]],
  ["prayer-03", "prayer", "jesus-prayer", "Prayer of the Heart", ["iota-pseudo", "delta-hermit", "eta-athonite"]],
  ["repentance-01", "repentance", "tears", "Tears That Wash", ["amma-beta", "gamma-elder", "zeta-recluse"]],
  ["repentance-02", "repentance", "tears", "Beginning Again Each Morning", ["epsilon-monk", "delta-hermit", "theta-coptic"]],
  ["feast-abba-alpha", "love", "love-of-enemies", "Blessing Those Who Wrong Us", ["abba-alpha", "amma-beta", "gamma-elder"]],
  // A five-saying day (DESIGN Addendum H). Not in the schedule roster, so Today and the schedule stay on the
  // three-saying days; it is reached by its /d/ link.
  ["love-01", "love", "love-of-enemies", "Five Voices on Loving the Enemy", ["gamma-elder", "delta-hermit", "zeta-recluse", "eta-athonite", "abba-alpha"]],
];
const FIVE_DAYS = new Set(["love-01"]);

const workFor = {
  "abba-alpha": "fixture-desert", "amma-beta": "fixture-desert", "gamma-elder": "fixture-homilies",
  "delta-hermit": "fixture-ladder", "epsilon-monk": "fixture-conferences", "zeta-recluse": "fixture-arena",
  "eta-athonite": "fixture-desert", "theta-coptic": "fixture-homilies", "iota-pseudo": "fixture-conferences",
};

const lengths = [1, 2, 3, 2, 4, 1, 3, 2, 2, 3, 1, 4, 1];
const ROLES3 = ["core", "deepening", "application"];
const ROLES5 = ["core", "deepening", "illumination", "application", "encouragement"];
const ordinals = ["first", "second", "third", "fourth", "fifth"];
function sayingText(dayIdx, pos, themeLabel) {
  const sentences = [
    `This is synthetic fixture text standing in for the ${ordinals[pos]} verified saying on ${themeLabel.toLowerCase()}.`,
    "It has no source in any book and exists only so that the layout can be tested.",
    "A real saying of the Fathers appears here once the content is built and verified.",
    "The sentence lengths vary on purpose, so that short and long sayings are both tried.",
    "Nothing in this paragraph should ever be shown to a reader of the published app.",
  ];
  const n = 1 + ((lengths[dayIdx] + pos) % 5);
  return sentences.slice(0, n).join(" ");
}

const sayings = [];
const days = [];
dayPlan.forEach(([id, theme, dayTheme, title, saintIds], dayIdx) => {
  const themeLabel = themes.find((t) => t.id === dayTheme).label;
  const ROLES = saintIds.length === 5 ? ROLES5 : ROLES3;
  const daySayings = saintIds.map((saint, pos) => {
    const work = workFor[saint];
    const speaker = saint === "epsilon-monk" ? "epsilon-monk" : null;
    const credited = speaker ? "zeta-recluse" : saint;
    const n = dayIdx * 3 + pos + 1;
    const sid = `fixture-${saint.split("-")[0]}-${String(n).padStart(3, "0")}`;
    const text = sayingText(dayIdx, pos, themeLabel);
    const scheme = work === "fixture-arena" ? "pdf-edition" : "printed";
    const ref = work === "fixture-arena"
      ? { kind: "chapter", volume: null, part: null, number: 10 + n, paragraph: null, label: `ch. ${10 + n}` }
      : work === "fixture-ladder"
        ? { kind: "step", volume: null, part: null, number: n % 30 + 1, paragraph: 3, label: `Step ${n % 30 + 1}` }
        : work === "fixture-homilies"
          ? { kind: "homily", volume: null, part: null, number: n + 2, paragraph: 4, label: `Homily ${n + 2}` }
          : work === "fixture-conferences"
            ? { kind: "conference", volume: null, part: null, number: 1 + (n % 9), paragraph: 2, label: `Conference ${1 + (n % 9)}, ch. 2` }
            : { kind: "saying", volume: null, part: null, number: n, paragraph: null, abba: saint, label: `${saints.find((s) => s.id === saint).name_line} ${n}` };
    const words = text.split(/\s+/).length;
    sayings.push({
      id: sid, status: "published", use: "main", saint: credited, speaker, work,
      translation: works.find((w) => w.id === work).translation, ref,
      excerpt: { text, ocr: false, ocr_corrections: [], page: { printed: scheme === "printed" ? 40 + n : null, printed_end: null, pdf: 50 + n, scheme } },
      source_note: null, roles: [ROLES[pos]], themes: [theme], subthemes: [dayTheme], day_themes: [dayTheme],
      review_flag: null, feast_eligible: true, audio: null,
      words, day: id, card: { square: words <= 45, portrait: words <= 70 },
    });
    return { id: sid, role: ROLES[pos] };
  });
  const totalWords = daySayings.reduce((a, s) => a + sayings.find((x) => x.id === s.id).words, 0);
  days.push({
    id, status: "published", kind: id.startsWith("feast-") ? "feast" : "ordinary", title, theme, day_theme: dayTheme,
    sayings: daySayings, feast_for: id.startsWith("feast-") ? "abba-alpha" : null, holy_week_position: null,
    seasons: id === "repentance-01" ? ["great-lent"] : [],
    context_note: `Fixture context note for ${title}. It places each of the three synthetic voices in one clause and explains a term, so that the layout of the context section can be checked. The real note is written in our own words and runs between sixty and one hundred and twenty words.`,
    meditation: {
      meanings: Object.fromEntries(daySayings.map((s) => [s.id, "Fixture meaning sentence."])),
      paragraphs: [
        `Fixture meditation for ${title}, first paragraph. It draws the line through the three synthetic voices and names each of them, as the real meditation will. The Psalm is quoted from the Brenton Septuagint: [[s1]]. The paragraph continues for a few sentences, to give the panel a realistic length on a phone.`,
        `Second fixture paragraph. It makes one connection to the Gospel, quoted from the King James Version: [[s2]]. It then closes the meditation and leads to the question below, without adding any opinion of its own.`,
      ],
      scripture: [
        { id: "s1", ref: "Ps 50:17", tr: "brenton", quote: psQuote, allusion_keywords: null, kjv_ref: "Ps 51:17" },
        { id: "s2", ref: "Matt 5:8", tr: "kjv", quote: mt, allusion_keywords: null },
      ],
      fathers: [],
    },
    question: `Fixture question for ${title.toLowerCase()}: where today can you practise this in one small, concrete act?`,
    audio: { intro: null, notes: null },
    words: totalWords + 150, theme_card: { portrait: totalWords <= 105 },
  });
});

const content = {
  version: 1,
  generated: "fixture",
  days, sayings, saints, works, translations, themes,
  feasts: [{ saint: "abba-alpha", status: "verified", coptic: { month: 3, day: 2 }, feast_day: "feast-abba-alpha" }],
  seasons: [{ id: "great-lent", label: "Great Lent", themes: ["repentance", "humility"] }],
  paths: [
    { id: "seven-days-humility", title: "Seven Days on Humility", intro: "A fixture path introduction in our own words. It explains how the path moves from not judging to self-reproach, and it runs to a realistic length so that the path page can be laid out and tested on narrow and wide screens.", days: ["humility-01", "humility-02", "humility-03", "repentance-01", "repentance-02"] },
    { id: "watchfulness-thoughts", title: "Watchfulness and the Thoughts", intro: "A second fixture path introduction, shorter than the first.", days: ["watchfulness-01", "watchfulness-02", "watchfulness-03"] },
  ],
  glossary: [
    { id: "nepsis", term: "nepsis", lang: "el-Latn", pronunciation: "NEP-sis", definition: "Fixture definition: watchfulness, the sober attention of the heart that the neptic Fathers teach. Our words, used here only to test the glossary layout." },
    { id: "hesychia", term: "hesychia", lang: "el-Latn", pronunciation: "hay-SEE-khee-ah", definition: "Fixture definition: stillness, inner quiet in which prayer is kept. Our words, used here only to test the glossary layout." },
    { id: "abba", term: "abba / amma", lang: null, pronunciation: "AH-bah / AH-mah", definition: "Fixture definition: father and mother, titles for elders of the desert. Our words, used only to test the glossary." },
  ],
  site_text: {},
  schedule_state: { snapshots: [{ effective_date: "2026-01-01", content_hash: null, G: 0, roster: days.filter((d) => !FIVE_DAYS.has(d.id)).map((d) => ({ day_id: d.id, seasons: d.seasons, theme: d.theme })), last_shown: Object.fromEntries(days.filter((d) => !FIVE_DAYS.has(d.id)).map((d) => [d.id, null])) }] },
};
for (const s of saints) s.works = [...new Set(sayings.filter((x) => (x.speaker || x.saint) === s.id).map((x) => x.work))];

const json = (o) => JSON.stringify(o);
const h8 = (s) => createHash("sha256").update(s).digest("hex").slice(0, 8);
const contentStr = json(content);
content.content_hash = createHash("sha256").update(contentStr).digest("hex");
const contentFinal = json(content);
const searchStr = json(buildAskIndex(content));
const contentFile = `content.${h8(contentFinal)}.json`;
const searchFile = `search.${h8(searchStr)}.json`;

mkdirSync(out, { recursive: true });
for (const f of readdirSync(out)) if (/^(content|search)\.[0-9a-f]{8}\.json$/.test(f)) rmSync(join(out, f));
writeFileSync(join(out, contentFile), contentFinal);
writeFileSync(join(out, searchFile), searchStr);
writeFileSync(join(out, "manifest.json"), JSON.stringify({
  version: "0.0.0-fixture",
  content_hash: content.content_hash,
  files: { content: contentFile, search: searchFile },
  withdrawn: [],
  days: days.length,
}, null, 2) + "\n");
console.log(`fixtures: ${days.length} days, ${sayings.length} sayings -> ${contentFile}, ${searchFile}`);
