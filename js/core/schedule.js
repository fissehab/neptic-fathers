import {
TAGGABLE_SEASONS, calendarDay, feastsOn, isoDate, jdnOf, jdnToGregorian, civil,
} from './coptic.js';
export const SCHEDULE_START = '2026-01-01';
export const GAP_MARGIN = 20;
export const HOLY_WEEK_FALLBACK_THEMES = Object.freeze(['the-cross', 'cross', 'humility', 'watchfulness']);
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
const withdrawnAt = new Map();
for (const w of asArray(content.withdrawn, 'withdrawn')) {
if (!w) continue;
const id = typeof w === 'string' ? w : w.id;
const date = typeof w === 'string' ? null : (w.date ?? w.effective_date ?? w.withdrawn);
if (!id) continue;
const j = date ? jdnOf(date) : jdnOf(SCHEDULE_START);
const prev = withdrawnAt.get(id);
withdrawnAt.set(id, prev === undefined ? j : Math.min(prev, j));
}
for (const d of days.values()) {
if (d.status === 'withdrawn' && !withdrawnAt.has(d.id)) withdrawnAt.set(d.id, -Infinity);
}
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
export function isPublishedOn(dayId, date, content) {
return reservedAvailable(prepare(content), dayId, jdnOf(date));
}
function reservedAvailable(p, id, jdn) {
const d = p.days.get(id);
if (!d || isWithdrawnOn(p, id, jdn)) return false;
return d.status === 'published' || (d.status === 'withdrawn' && Number.isFinite(p.withdrawnAt.get(id)));
}
function gapFor(n) {
return Math.max(1, n - GAP_MARGIN);
}
function snapshotsOf(state) {
const snaps = asArray(state && state.snapshots).filter((s) => s && s.effective_date);
return [...snaps].sort((a, b) => (a.effective_date < b.effective_date ? -1 : a.effective_date > b.effective_date ? 1 : 0));
}
function segmentsFor(p, state) {
const snaps = snapshotsOf(state);
if (snaps.length === 0) {
return [{
start: jdnOf(SCHEDULE_START),
G: gapFor(p.ordinary.length),
roster: p.ordinary,
lastShown: new Map(),
}];
}
return snaps.map((s, i) => {
const newest = i === snaps.length - 1;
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
const NO_STATE = {};
const replayCache = new WeakMap();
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
this.cursors = new Map();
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
reserved(jdn) {
const p = this.p;
const g = jdnToGregorian(jdn);
const cd = calendarDay(g);
const notes = [];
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
let reservedSlot = null;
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
export function dayFor(localDate, content, scheduleState) {
const jdn = jdnOf(localDate);
const r = replayFor(content, scheduleState).resultFor(jdn);
return { ...r, seasons: [...r.seasons], notes: [...r.notes] };
}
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
export function nextMidnight(now = new Date()) {
return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
}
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
if (history && res.dayId) await history.put({ date, day_id: res.dayId, replace: Boolean(rec && rec.day_id) });
return { ...res, pinned: false };
}
export async function pinDay(history, date, dayId) {
const iso = isoDate(date);
const rec = await history.get(iso);
if (rec && rec.day_id) return rec;
const fresh = { date: iso, day_id: dayId };
await history.put(fresh);
return fresh;
}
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
const frozen = { ...scheduleState, snapshots: [...snaps, { effective_date: '9999-12-31', G: 1, roster: [], last_shown: {} }] };
const replay = new Replay(p, frozen);
const lastShown = replay.lastShownBefore(jdnOf(eff), ids);
const prevLast = snaps[snaps.length - 1].last_shown || {};
const out = {};
for (const id of ids) {
const v = lastShown.get(id);
if (v != null) out[id] = isoDate(jdnToGregorian(v));
else out[id] = prevLast[id] ?? null;
}
return { effective_date: eff, content_hash: contentHash ?? null, G, roster, last_shown: out };
}
