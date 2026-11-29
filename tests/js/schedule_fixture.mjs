// Synthetic content for the scheduler tests. Ids and themes are made up; no
// text from any book appears here.

export const THEMES = ["humility", "repentance", "prayer", "watchfulness", "stillness", "love", "the-cross"];

// Sub-themes used as day_theme. Some of them are season themes (repentance, love,
// prayer, watchfulness), so the season-theme tier depends on day_theme, as in the
// real content.
export const DAY_THEMES = ["repentance", "inner-quiet", "love", "attention", "prayer", "obedience", "watchfulness", "tears", "patience", "silence", "humble-speech"];

export const SEASON_THEMES = {
  "great-lent": ["repentance"],
  nineveh: ["repentance"],
  paschal: ["love"],
  "apostles-fast": ["prayer"],
  "nativity-fast": ["watchfulness"],
};

/**
 * Build a content object.
 * counts: {untagged, "great-lent", paschal, "nativity-fast", "apostles-fast", nineveh}
 * opts: {reserved: true, feasts: [...], prefix: "d", withdrawn: [...]}
 */
export function makeContent(counts, opts = {}) {
  const prefix = opts.prefix ?? "d";
  const days = [];
  let n = 0;
  for (const [season, k] of Object.entries(counts)) {
    for (let i = 0; i < k; i++) {
      n++;
      const id = `${prefix}-${String(n).padStart(3, "0")}`;
      days.push({
        id, status: "published", kind: "ordinary",
        seasons: season === "untagged" ? [] : [season],
        theme: THEMES[n % THEMES.length], day_theme: DAY_THEMES[n % DAY_THEMES.length],
        sayings: [{ id: `${id}-s1` }, { id: `${id}-s2` }, { id: `${id}-s3` }],
      });
    }
  }
  if (opts.reserved !== false) {
    for (let i = 1; i <= 7; i++) {
      days.push({ id: `holyweek-${i}`, status: "published", kind: "holy-week", holy_week_position: i, seasons: [], theme: "the-cross",
        sayings: [{ id: `hw${i}-s1` }, { id: `hw${i}-s2` }, { id: `hw${i}-s3` }] });
    }
    days.push({ id: "pascha", status: "published", kind: "pascha", seasons: [], theme: "love",
      sayings: [{ id: "pa-s1" }, { id: "pa-s2" }, { id: "pa-s3" }] });
  }
  const feasts = opts.feasts ?? [];
  for (const f of feasts) {
    if (f.status === "verified" && f.publish !== false) {
      days.push({ id: `feast-${f.saint}`, status: "published", kind: "feast", feast_for: f.saint, seasons: [], theme: "humility",
        sayings: [{ id: `${f.saint}-s1` }, { id: `${f.saint}-s2` }, { id: `${f.saint}-s3` }] });
    }
  }
  return {
    days,
    feasts: feasts.map(({ publish, ...f }) => ({ feast_day: `feast-${f.saint}`, ...f })),
    seasons: SEASON_THEMES,
    withdrawn: opts.withdrawn ?? [],
  };
}

export const RELEASE_COUNTS = { untagged: 60, "great-lent": 30, paschal: 15, "nativity-fast": 12, "apostles-fast": 8, nineveh: 3 };

export function synthFeast(saint, month, day) {
  return { saint, status: "verified", coptic: { month, day } };
}
