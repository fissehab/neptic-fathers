// Synthetic content for the audio tests. None of these words come from the
// Fathers' books; the one Scripture verse is taken from vendor/scripture
// (Brenton, Ps 50:17), as BUILD_RULES allow.

export function makeContent() {
  const sayings = {
    "ward-poemen-021": {
      id: "ward-poemen-021", saint: "poemen", speaker: null, work: "ward", translation: "ward-1975",
      ref: { kind: "saying", number: 21, abba: "poemen", label: "Abba Poemen 21" },
      excerpt: { text: "This is a synthetic test sentence for the first slot. It has a second synthetic sentence.", page: { printed: 171, pdf: 205 } },
      day: "humility-07", audio: null,
    },
    "isaac-hom-064-12": {
      id: "isaac-hom-064-12", saint: "isaac-syrian", speaker: null, work: "isaac",
      ref: { kind: "homily", number: 64, paragraph: 12, label: "Homily 64" },
      excerpt: { text: "Synthetic words stand in for the second slot. Nothing here comes from a book.", page: { printed: 300 } },
      day: "humility-07", audio: null,
    },
    "unseen-warfare-1-13-p0060": {
      id: "unseen-warfare-1-13-p0060", saint: "unseen-warfare-editors", speaker: null, work: "unseen-warfare",
      ref: { kind: "chapter", part: 1, number: 13, label: "Part 1, ch. 13" },
      excerpt: { text: "A third synthetic sentence for testing. It ends here.", page: { pdf: 60, scheme: "pdf-edition" } },
      day: "humility-07", audio: null,
    },
    "cassian-conf-01-07": {
      id: "cassian-conf-01-07", saint: "cassian", speaker: "moses-cassian", work: "cassian",
      ref: { kind: "conference", number: 1, paragraph: 7, label: "Conf. I.7" },
      excerpt: { text: "Synthetic conference text for the feast slot. A second line follows.", page: { printed: 297 } },
      audio: null,
    },
    "brianchaninov-arena-33-p0245": {
      id: "brianchaninov-arena-33-p0245", saint: "ignatius-brianchaninov", work: "arena",
      ref: { kind: "chapter", number: 33, label: "ch. 33" },
      excerpt: { text: "Synthetic sentence about watchfulness and nepsis. Another one about the logismoi.", page: { pdf: 245 } },
      audio: null,
    },
    "climacus-ladder-25-03": {
      id: "climacus-ladder-25-03", saint: "john-climacus", work: "ladder",
      ref: { kind: "step", number: 25, paragraph: 3, label: "Step 25" },
      excerpt: { text: "A synthetic line for the third feast slot.", page: { pdf: 98 } },
      audio: null,
    },
  };
  const saints = {
    poemen: { id: "poemen", name_line: "Abba Poemen" },
    "isaac-syrian": { id: "isaac-syrian", name_line: "St Isaac the Syrian" },
    "unseen-warfare-editors": { id: "unseen-warfare-editors", name_line: "St Nicodemus and St Theophan", attribution_prefix: "From Unseen Warfare, edited by" },
    cassian: { id: "cassian", name_line: "St John Cassian" },
    "moses-cassian": { id: "moses-cassian", name_line: "Abba Moses", attribution_prefix: "As recounted by St John Cassian" },
    "ignatius-brianchaninov": { id: "ignatius-brianchaninov", name_line: "St Ignatius Brianchaninov" },
    "john-climacus": { id: "john-climacus", name_line: "St John Climacus" },
  };
  const days = {
    "humility-07": {
      id: "humility-07", status: "published", kind: "ordinary", title: "A Synthetic Test Title",
      theme: "humility", day_theme: "not-judging",
      sayings: [{ id: "ward-poemen-021", role: "core" }, { id: "isaac-hom-064-12", role: "deepening" }, { id: "unseen-warfare-1-13-p0060", role: "application" }],
      context_note: "A synthetic context note. It has two sentences.",
      meditation: {
        meanings: {},
        paragraphs: [
          "First synthetic paragraph naming Abba Poemen. The psalmist prays [[s1]].",
          "Second synthetic paragraph [[f1]]. It closes here.",
        ],
        scripture: [{ id: "s1", ref: "Ps 50:17", display_ref: "Ps 50:17 (51:17 Hebrew)", tr: "brenton", quote: "O Lord, thou shalt open my lips" }],
        fathers: [{ id: "f1", mode: "paraphrase", saint: "john-climacus", work: "ladder", ref: { kind: "step", number: 25, label: "Step 25" } }],
      },
      question: "What synthetic question will you carry today?",
      audio: { intro: null, notes: null },
    },
    "feast-moses": {
      id: "feast-moses", status: "published", kind: "feast", title: "A Synthetic Feast Title",
      theme: "watchfulness", feast_for: "moses-cassian",
      sayings: [{ id: "cassian-conf-01-07", role: "core" }, { id: "brianchaninov-arena-33-p0245", role: "deepening" }, { id: "climacus-ladder-25-03", role: "application" }],
      context_note: "Synthetic context.", meditation: { paragraphs: ["Synthetic meditation."] }, question: "A synthetic question?",
      audio: { intro: null, notes: null },
    },
  };
  const themes = { humility: { id: "humility", label: "Humility" }, watchfulness: { id: "watchfulness", label: "Watchfulness" } };
  return { days, sayings, saints, themes, works: {} };
}

// A five-saying day (DESIGN Addendum H): core, deepening, illumination,
// application, encouragement. Synthetic words only.
export const FIVE_DAY = "patience-03";
export const FIVE_IDS = ["ward-sisoes-010", "mark-law-020", "climacus-ladder-07-05", "isaac-hom-021-03", "silouan-writings-p0101"];

export function addFiveDay(content) {
  const recs = [
    ["ward-sisoes-010", "sisoes", "ward", { kind: "saying", number: 10, abba: "sisoes", label: "Abba Sisoes 10" }],
    ["mark-law-020", "mark-monk", "mark-law", { kind: "chapter", number: 20, label: "20" }],
    ["climacus-ladder-07-05", "john-climacus", "ladder", { kind: "step", number: 7, paragraph: 5, label: "Step 7" }],
    ["isaac-hom-021-03", "isaac-syrian", "isaac", { kind: "homily", number: 21, paragraph: 3, label: "Homily 21" }],
    ["silouan-writings-p0101", "silouan", "silouan", { kind: "chapter", number: 4, label: "ch. 4" }],
  ];
  const ord = ["first", "second", "third", "fourth", "fifth"];
  recs.forEach(([id, saint, work, ref], i) => {
    content.sayings[id] = { id, saint, speaker: null, work, ref, day: FIVE_DAY, audio: null,
      excerpt: { text: `A synthetic sentence for the ${ord[i]} of five slots. It has a second sentence.`, page: { pdf: 10 + i } } };
  });
  Object.assign(content.saints, {
    sisoes: { id: "sisoes", name_line: "Abba Sisoes" },
    "mark-monk": { id: "mark-monk", name_line: "St Mark the Monk" },
    silouan: { id: "silouan", name_line: "St Silouan the Athonite" },
  });
  const roles = ["core", "deepening", "illumination", "application", "encouragement"];
  content.days[FIVE_DAY] = {
    id: FIVE_DAY, status: "published", kind: "ordinary", title: "A Synthetic Five-Saying Title",
    theme: "humility", day_theme: "not-judging",
    sayings: FIVE_IDS.map((id, i) => ({ id, role: roles[i] })),
    context_note: "A synthetic context note for five sayings.",
    meditation: { meanings: {}, paragraphs: ["First synthetic paragraph.", "Second synthetic paragraph.", "Third synthetic paragraph."],
      scripture: [], fathers: [] },
    question: "What synthetic question will the five voices leave you with?",
    audio: { intro: null, notes: null },
  };
  return content;
}
