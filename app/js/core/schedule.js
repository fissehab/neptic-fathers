// Daily scheduler (DESIGN §5.10): which day of content is shown on a civil date.
//
// Pure ES module. `dayFor` is pure and deterministic: the same date, content and
// schedule state always give the same day, in the page and in the service worker.
// `todayDay` adds the pinned record (DESIGN §5.10 "Pinning") through an injected
// history store, so this module itself never touches IndexedDB.
//
// INPUTS
//   content = {
//     days:      array (or {id: day} map) of day records (DESIGN §4.3); only
//                id, status, kind, seasons, theme, day_theme, holy_week_position,
//                feast_for are read,
//     feasts:    feasts.json records (DESIGN §4.6), in their fixed precedence order,
//     seasons:   seasons.json: season id -> theme ids that fit it. Accepted shapes:
//                {"great-lent": ["repentance", ...]}, {"great-lent": {"themes": [...]}},
//                [{"id": "great-lent", "themes": [...]}] or {"seasons": [...]}.
//                The pseudo-season "holy-week" overrides HOLY_WEEK_FALLBACK_THEMES.
//     withdrawn: withdrawn.json: [{"id", "date"}] (date = deploy date, YYYY-MM-DD;
//                "effective_date" or "withdrawn" are accepted as the date key),
//                or {"withdrawn": [...]}.
//   }
//   scheduleState = schedule_state.json (DESIGN §4.7): {snapshots: [{effective_date,
//     content_hash, G, roster: [{day_id, seasons, theme, day_theme}], last_shown: {id: date|null}}]}
//
// RESULT of dayFor:
//   { date: 'YYYY-MM-DD', dayId: string|null,
//     kind: 'pascha' | 'holy-week' | 'feast' | 'ordinary' | 'none',
//     holyWeek: 1..7|null, feastFor: saint id|null, seasons: string[] (seasonsOn),
//     coptic: {year, month, day, monthName}, fallback: boolean, notes: string[] }
//   `fallback` is true when a reserved slot (Holy Week or Pascha) had no
//   published day and an ordinary day was chosen with the Holy Week themes.
//   `notes` logs every skip (feast on Pascha or in Holy Week, a second feast on
//   the same date, a gap that could not be kept, a missing reserved day).

import {
  TAGGABLE_SEASONS, calendarDay, feastsOn, isoDate, jdnOf, jdnToGregorian, civil,
} from './coptic.js';

export const SCHEDULE_START = '2026-01-01';
/** G = N_o - GAP_MARGIN (DESIGN §5.10). */
export const GAP_MARGIN = 20;
/** Used for a Holy Week or Pascha slot whose reserved day is missing or withdrawn. */
export const HOLY_WEEK_FALLBACK_THEMES = Object.freeze(['the-cross', 'cross', 'humility', 'watchfulness']);

// ---------------------------------------------------------------------------
// Content preparation (memoised per content object)
// ---------------------------------------------------------------------------

const preparedCache = new WeakMap();

function asArray(x, key) {
  if (!x) return [];
  if (Array.isArray(x)) return x;
  if (key && Array.isArray(x[key])) return x[key];
  if (typeof x === 'object') return Object.values(x);
  return [];
}

function seasonThemeMap(seasons) {
  const map = new Map();
  if (!seasons) return map;
  const add = (id, themes) => { if (id && Array.isArray(themes)) map.set(id, new Set(themes)); };
  const list = Array.isArray(seasons) ? seasons : Array.isArray(seasons.seasons) ? seasons.seasons : null;
  if (list) {
    for (const s of list) add(s.id, s.themes);
  } else {
    for (const [id, v] of Object.entries(seasons)) add(id, Array.isArray(v) ? v : v && v.themes);
  }
  return map;
}

function prepare(content) {
  if (!content || typeof content !== 'object') throw new TypeError('content is required');
  let p = preparedCache.get(content);
  if (p) return p;
  const days = new Map();
  for (const d of asArray(content.days)) if (d && d.id) days.set(d.id, d);

  const withdrawnAt = new Map(); // id -> JDN from which it is excluded
  for (const w of asArray(content.withdrawn, 'withdrawn')) {
    if (!w) continue;
    const id = typeof w === 'string' ? w : w.id;
    const date = typeof w === 'string' ? null : (w.date ?? w.effective_date ?? w.withdrawn);
    if (!id) continue;
    // A withdrawal without a date is treated as effective from the schedule start.
    const j = date ? jdnOf(date) : jdnOf(SCHEDULE_START);
    const prev = withdrawnAt.get(id);
    withdrawnAt.set(id, prev === undefined ? j : Math.min(prev, j));
  }
  // A day whose own status is "withdrawn" but which has no withdrawn.json entry
  // is excluded on every date.
  for (const d of days.values()) {
    if (d.status === 'withdrawn' && !withdrawnAt.has(d.id)) withdrawnAt.set(d.id, -Infinity);
  }

  // Ordinary roster of the current content: published days, plus withdrawn days
  // that have a dated withdrawal (they stay in replays for dates before it).
  const ordinary = [];
  for (const d of days.values()) {
    const datedWithdrawal = d.status === 'withdrawn' && Number.isFinite(withdrawnAt.get(d.id));
    if (d.kind === 'ordinary' && (d.status === 'published' || datedWithdrawal)) {
      ordinary.push({ day_id: d.id, seasons: Array.isArray(d.seasons) ? [...d.seasons] : [],
        theme: d.theme ?? null, day_theme: d.day_theme ?? null });
    }
  }
  ordinary.sort((a, b) => (a.day_id < b.day_id ? -1 : a.day_id > b.day_id ? 1 : 0));

  const feasts = asArray(content.feasts, 'feasts').filter((f) => f && f.status === 'verified' && f.coptic);
  p = { days, withdrawnAt, ordinary, feasts, seasonThemes: seasonThemeMap(content.seasons) };
  preparedCache.set(content, p);
  return p;
}

function isWithdrawnOn(p, id, jdn) {
  const w = p.withdrawnAt.get(id);
  return w !== undefined && jdn >= w;
}

/** Is this day id published and not withdrawn on the given civil date? */
export function isPublishedOn(dayId, date, content) {
  return reservedAvailable(prepare(content), dayId, jdnOf(date));
}

function reservedAvailable(p, id, jdn) {
  const d = p.days.get(id);
  if (!d || isWithdrawnOn(p, id, jdn)) return false;
  return d.status === 'published' || (d.status === 'withdrawn' && Number.isFinite(p.withdrawnAt.get(id)));
}

// ---------------------------------------------------------------------------
// Snapshots and segments
// ---------------------------------------------------------------------------

function gapFor(n) {
  return Math.max(1, n - GAP_MARGIN);
}

function snapshotsOf(state) {
  const snaps = asArray(state && state.snapshots).filter((s) => s && s.effective_date);
  return [...snaps].sort((a, b) => (a.effective_date < b.effective_date ? -1 : a.effective_date > b.effective_date ? 1 : 0));
}

/**
 * Build the replay segments. Segment k starts at snapshot k's effective date and
 * uses that snapshot's roster and G, except the newest, which uses the current
 * content's published ordinary days (new ones entering with last_shown = null).
 * Without any snapshot a virtual one starts on SCHEDULE_START with every day null.
 */
function segmentsFor(p, state) {
  const snaps = snapshotsOf(state);
  if (snaps.length === 0) {
    return [{
      start: jdnOf(SCHEDULE_START),
      // Withdrawn days with a dated withdrawal stay in the count, so that a later
      // withdrawal never changes the gap used for dates before it.
      G: gapFor(p.ordinary.length),
      roster: p.ordinary,
      lastShown: new Map(),
    }];
  }
  return snaps.map((s, i) => {
    const newest = i === snaps.length - 1;
    // Older segments replay their stored roster. Snapshots written before day_theme was
    // stored fall back to the day record's day_theme (unchanged for an existing day).
    const roster = newest ? p.ordinary : asArray(s.roster).map((r) => ({
      day_id: r.day_id, seasons: Array.isArray(r.seasons) ? r.seasons : [], theme: r.theme ?? null,
      day_theme: r.day_theme !== undefined ? r.day_theme : (p.days.get(r.day_id)?.day_theme ?? null),
    }));
    const lastShown = new Map();
    for (const [id, v] of Object.entries(s.last_shown || {})) lastShown.set(id, v == null ? null : jdnOf(v));
    const G = Number.isInteger(s.G) && s.G > 0 ? s.G : gapFor(roster.length);
    return { start: jdnOf(s.effective_date), G, roster, lastShown };
  });
}

// ---------------------------------------------------------------------------
// Replay engine (memoised per content x state)
// ---------------------------------------------------------------------------

const NO_STATE = {};
const replayCache = new WeakMap(); // content -> WeakMap(state -> Replay)

function replayFor(content, state) {
  const key = state && typeof state === 'object' ? state : NO_STATE;
  let byState = replayCache.get(content);
  if (!byState) { byState = new WeakMap(); replayCache.set(content, byState); }
  let r = byState.get(key);
  if (!r) { r = new Replay(prepare(content), state); byState.set(key, r); }
  return r;
}

function cmpId(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

class Replay {
  constructor(p, state) {
    this.p = p;
    this.segments = segmentsFor(p, state);
    this.cursors = new Map(); // segment index -> {next: jdn, last: Map, results: Map}
  }

  segmentIndex(jdn) {
    let k = -1;
    for (let i = 0; i < this.segments.length; i++) if (this.segments[i].start <= jdn) k = i;
    return k;
  }

  resultFor(jdn) {
    const k = this.segmentIndex(jdn);
    if (k < 0) return this.beforeStart(jdn);
    const seg = this.segments[k];
    let cur = this.cursors.get(k);
    if (!cur) {
      cur = { next: seg.start, last: new Map(seg.lastShown), results: new Map() };
      this.cursors.set(k, cur);
    }
    while (cur.next <= jdn) {
      cur.results.set(cur.next, this.step(seg, cur.last, cur.next));
      cur.next += 1;
    }
    return cur.results.get(jdn);
  }

  /** Dates before the schedule starts: reserved days by rule, no ordinary day. */
  beforeStart(jdn) {
    const res = this.reserved(jdn);
    if (res.result) return res.result;
    return this.base(jdn, res.cd, { dayId: null, kind: 'none', notes: [...res.notes, 'before schedule start'] });
  }

  base(jdn, cd, fields) {
    return {
      date: cd.date,
      dayId: null,
      kind: 'none',
      holyWeek: cd.holyWeek,
      feastFor: null,
      seasons: [...cd.seasons, ...(cd.holyWeek ? ['holy-week'] : []), ...(cd.pascha ? ['pascha'] : [])],
      coptic: cd.coptic,
      fallback: false,
      notes: [],
      ...fields,
    };
  }

  /** Steps 1 and 2: Pascha, Holy Week, feasts. */
  reserved(jdn) {
    const p = this.p;
    const g = jdnToGregorian(jdn);
    const cd = calendarDay(g);
    const notes = [];

    // Feasts first, so that a feast skipped for Pascha or Holy Week is always logged.
    let chosen = null;
    for (const f of feastsOn(g, p.feasts)) {
      const dayId = f.feast_day || `feast-${f.saint}`;
      if (!reservedAvailable(p, dayId, jdn)) {
        notes.push(`feast of ${f.saint}: no published day ${dayId}`);
      } else if (cd.pascha || cd.holyWeek) {
        notes.push(`feast of ${f.saint} skipped: falls on ${cd.pascha ? 'Pascha' : 'Holy Week'}`);
      } else if (chosen) {
        notes.push(`feast of ${f.saint} skipped: ${chosen.saint} takes precedence on this date`);
      } else {
        chosen = { saint: f.saint, dayId };
      }
    }

    let reservedSlot = null; // 'pascha' | 'holy-week' when the slot is reserved but its day is missing
    if (cd.pascha || cd.holyWeek) {
      const id = cd.pascha ? 'pascha' : `holyweek-${cd.holyWeek}`;
      if (reservedAvailable(p, id, jdn)) {
        return { cd, notes, result: this.base(jdn, cd, { dayId: id, kind: cd.pascha ? 'pascha' : 'holy-week', notes }) };
      }
      reservedSlot = cd.pascha ? 'pascha' : 'holy-week';
      notes.push(`${id} missing or withdrawn: ordinary day with the Holy Week themes`);
    } else if (chosen) {
      return { cd, notes, result: this.base(jdn, cd, { dayId: chosen.dayId, kind: 'feast', feastFor: chosen.saint, notes }) };
    }
    return { cd, notes, reservedSlot, result: null };
  }

  /** One date of the replay: reserved day, or step 3, ordinary selection. */
  step(seg, last, jdn) {
    const res = this.reserved(jdn);
    if (res.result) return res.result;
    const { cd, notes, reservedSlot } = res;
    const p = this.p;
    const G = seg.G;

    const live = seg.roster.filter((r) => !isWithdrawnOn(p, r.day_id, jdn));
    if (live.length === 0) {
      return this.base(jdn, cd, { notes: [...notes, 'no ordinary day available'] });
    }
    const lastOf = (r) => { const v = last.get(r.day_id); return v == null ? -Infinity : v; };
    let eligible = live.filter((r) => lastOf(r) === -Infinity || jdn - lastOf(r) >= G);
    if (eligible.length === 0) {
      notes.push(`no day eligible under G=${G}: least recently shown used`);
      eligible = live;
    }

    const tagged = (r) => r.seasons && r.seasons.length > 0;
    const themeIn = (set) => (r) => Boolean(set && ((r.theme && set.has(r.theme)) || (r.day_theme && set.has(r.day_theme))));
    let tiers;
    if (reservedSlot) {
      const hw = p.seasonThemes.get('holy-week') || new Set(HOLY_WEEK_FALLBACK_THEMES);
      tiers = [themeIn(hw), (r) => !tagged(r), () => true];
    } else {
      const season = cd.seasons.find((s) => TAGGABLE_SEASONS.includes(s));
      if (season) {
        tiers = [
          (r) => r.seasons.includes(season),
          themeIn(p.seasonThemes.get(season)),
          (r) => !tagged(r),
          () => true,
        ];
      } else {
        // Out of season: untagged days first; a season-tagged day only as a last resort.
        tiers = [(r) => !tagged(r), () => true];
      }
    }

    let pick = null;
    for (const t of tiers) {
      for (const r of eligible) {
        if (!t(r)) continue;
        if (!pick || lastOf(r) < lastOf(pick) || (lastOf(r) === lastOf(pick) && cmpId(r.day_id, pick.day_id) < 0)) pick = r;
      }
      if (pick) break;
    }
    last.set(pick.day_id, jdn);
    return this.base(jdn, cd, {
      dayId: pick.day_id, kind: 'ordinary', fallback: Boolean(reservedSlot), notes,
    });
  }

  /** last_shown (JDN or null) for every id in `ids` after replaying all dates < jdn. */
  lastShownBefore(jdn, ids) {
    const k = this.segmentIndex(jdn - 1);
    const out = new Map(ids.map((id) => [id, null]));
    if (k < 0) return out;
    this.resultFor(jdn - 1);
    const cur = this.cursors.get(k);
    for (const id of ids) {
      if (cur.last.has(id)) out.set(id, cur.last.get(id));
    }
    return out;
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * The day shown on a local civil date. `localDate` is a Date (its local Y/M/D),
 * an ISO date string or {year, month, day}.
 */
export function dayFor(localDate, content, scheduleState) {
  const jdn = jdnOf(localDate);
  const r = replayFor(content, scheduleState).resultFor(jdn);
  return { ...r, seasons: [...r.seasons], notes: [...r.notes] };
}

/** dayFor for every date from `from` to `to` inclusive (one replay). */
export function scheduleRange(from, to, content, scheduleState) {
  const a = jdnOf(from);
  const b = jdnOf(to);
  const replay = replayFor(content, scheduleState);
  const out = [];
  for (let j = a; j <= b; j++) {
    const r = replay.resultFor(j);
    out.push({ ...r, seasons: [...r.seasons], notes: [...r.notes] });
  }
  return out;
}

/** Local midnight that starts the next civil day (DESIGN §5.10). */
export function nextMidnight(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
}

/**
 * Today's day for the reader, pinned on first render (DESIGN §5.10).
 * `history` is the front end's history store (app/js/store/history.js `adapter`):
 * {get(date) -> {date, day_id}|null, put({date, day_id, replace})}, both may be async. A pinned day that has since been
 * withdrawn is recomputed and re-pinned.
 */
export async function todayDay({ now = new Date(), content, scheduleState, history } = {}) {
  const date = isoDate(now);
  let rec = null;
  if (history) {
    rec = await history.get(date);
    if (rec && rec.day_id && isPublishedOn(rec.day_id, date, content)) {
      const computed = dayFor(date, content, scheduleState);
      if (computed.dayId === rec.day_id) return { ...computed, pinned: true };
      const d = prepare(content).days.get(rec.day_id);
      return {
        ...computed,
        dayId: rec.day_id,
        kind: d ? d.kind : computed.kind,
        feastFor: d && d.kind === 'feast' ? d.feast_for ?? null : null,
        fallback: false,
        pinned: true,
        notes: [...computed.notes, 'pinned record differs from the computed day'],
      };
    }
  }
  const res = dayFor(date, content, scheduleState);
  // `replace` re-pins a date whose pinned day has been withdrawn since.
  if (history && res.dayId) await history.put({ date, day_id: res.dayId, replace: Boolean(rec && rec.day_id) });
  return { ...res, pinned: false };
}

/**
 * Record a day for a date only if no record exists yet (a notification tap,
 * DESIGN §5.10). Returns the record now stored for that date.
 */
export async function pinDay(history, date, dayId) {
  const iso = isoDate(date);
  const rec = await history.get(iso);
  if (rec && rec.day_id) return rec;
  const fresh = { date: iso, day_id: dayId };
  await history.put(fresh);
  return fresh;
}

/**
 * The snapshot a release appends to schedule_state.json (DESIGN §5.10 "Release
 * snapshots"): the previous schedule is replayed with its own rosters up to the
 * day before `effectiveDate`, and the resulting last_shown dates are written for
 * the current roster. The first snapshot always starts on SCHEDULE_START with
 * every day null.
 */
export function buildSnapshot(effectiveDate, content, scheduleState, contentHash) {
  const p = prepare(content);
  const live = p.ordinary.filter((r) => p.days.get(r.day_id).status === 'published');
  const ids = live.map((r) => r.day_id);
  const roster = live.map((r) => ({ day_id: r.day_id, seasons: [...r.seasons], theme: r.theme, day_theme: r.day_theme ?? null }));
  const G = gapFor(ids.length);
  const snaps = snapshotsOf(scheduleState);
  if (snaps.length === 0) {
    return {
      effective_date: SCHEDULE_START, content_hash: contentHash ?? null, G, roster,
      last_shown: Object.fromEntries(ids.map((id) => [id, null])),
    };
  }
  const eff = isoDate(civil(effectiveDate));
  if (eff <= snaps[snaps.length - 1].effective_date) {
    throw new RangeError(`effective_date ${eff} must be after the newest snapshot (${snaps[snaps.length - 1].effective_date})`);
  }
  // Replay with the previous content's view: the newest existing segment's roster is
  // the roster stored in that snapshot, not the current content.
  const frozen = { ...scheduleState, snapshots: [...snaps, { effective_date: '9999-12-31', G: 1, roster: [], last_shown: {} }] };
  const replay = new Replay(p, frozen);
  const lastShown = replay.lastShownBefore(jdnOf(eff), ids);
  // Days shown in earlier segments (not replayed here) keep their stored dates.
  const prevLast = snaps[snaps.length - 1].last_shown || {};
  const out = {};
  for (const id of ids) {
    const v = lastShown.get(id);
    if (v != null) out[id] = isoDate(jdnToGregorian(v));
    else out[id] = prevLast[id] ?? null;
  }
  return { effective_date: eff, content_hash: contentHash ?? null, G, roster, last_shown: out };
}

