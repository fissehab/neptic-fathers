(function () {
"use strict";
const NFCoptic = (function () {
const COPTIC_EPOCH_JDN = 1825030;
const COPTIC_MONTHS = Object.freeze([
'Thout', 'Paopi', 'Hathor', 'Koiahk', 'Tobi', 'Meshir', 'Paremhat',
'Parmouti', 'Pashons', 'Paoni', 'Epip', 'Mesori', 'Nasie',
]);
const TAGGABLE_SEASONS = Object.freeze([
'nineveh', 'great-lent', 'paschal', 'apostles-fast', 'nativity-fast',
]);
const div = (a, b) => Math.floor(a / b);
const mod = (a, b) => ((a % b) + b) % b;
function civil(date) {
if (date instanceof Date) {
if (Number.isNaN(date.getTime())) throw new RangeError('Invalid Date');
return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
}
if (typeof date === 'string') {
const m = /^(-?\d{4,})-(\d{2})-(\d{2})$/.exec(date);
if (!m) throw new RangeError(`Not an ISO date: ${date}`);
return checkGregorian({ year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) });
}
if (date && Number.isInteger(date.year) && Number.isInteger(date.month) && Number.isInteger(date.day)) {
return checkGregorian({ year: date.year, month: date.month, day: date.day });
}
throw new TypeError('Expected a Date, an ISO date string or {year, month, day}');
}
function checkGregorian(g) {
if (g.month < 1 || g.month > 12 || g.day < 1 || g.day > gregorianMonthLength(g.year, g.month)) {
throw new RangeError(`Invalid Gregorian date ${g.year}-${g.month}-${g.day}`);
}
return g;
}
function isGregorianLeap(y) {
return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}
function gregorianMonthLength(y, m) {
return [31, isGregorianLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}
function isoDate(date) {
const g = civil(date);
const p = (n, w) => String(n).padStart(w, '0');
return `${p(g.year, 4)}-${p(g.month, 2)}-${p(g.day, 2)}`;
}
function gregorianToJdn(year, month, day) {
const a = month <= 2 ? -1 : 0;
return div(1461 * (year + 4800 + a), 4)
+ div(367 * (month - 2 - 12 * a), 12)
- div(3 * div(year + 4900 + a, 100), 4)
+ day - 32075;
}
function jdnToGregorian(jdn) {
let l = jdn + 68569;
const n = div(4 * l, 146097);
l -= div(146097 * n + 3, 4);
const i = div(4000 * (l + 1), 1461001);
l = l - div(1461 * i, 4) + 31;
const j = div(80 * l, 2447);
const day = l - div(2447 * j, 80);
l = div(j, 11);
const month = j + 2 - 12 * l;
const year = 100 * (n - 49) + i + l;
return { year, month, day };
}
function julianToJdn(year, month, day) {
const a = div(14 - month, 12);
const y = year + 4800 - a;
const m = month + 12 * a - 3;
return day + div(153 * m + 2, 5) + 365 * y + div(y, 4) - 32083;
}
function jdnToJulian(jdn) {
const c = jdn + 32082;
const d = div(4 * c + 3, 1461);
const e = c - div(1461 * d, 4);
const m = div(5 * e + 2, 153);
const day = e - div(153 * m + 2, 5) + 1;
const month = m + 3 - 12 * div(m, 10);
const year = d - 4800 + div(m, 10);
return { year, month, day };
}
function jdnOf(date) {
const g = civil(date);
return gregorianToJdn(g.year, g.month, g.day);
}
function isCopticLeap(am) {
return mod(am, 4) === 3;
}
function copticMonthLength(am, month) {
if (month < 1 || month > 13) throw new RangeError(`Coptic month ${month}`);
if (month < 13) return 30;
return isCopticLeap(am) ? 6 : 5;
}
function copticToJdn(year, month, day) {
if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
throw new TypeError('Coptic year, month and day must be integers');
}
if (day < 1 || day > copticMonthLength(year, month)) {
throw new RangeError(`Invalid Coptic date ${day} ${COPTIC_MONTHS[month - 1] ?? month} ${year}`);
}
return 1825029 + 365 * (year - 1) + div(year, 4) + 30 * (month - 1) + day;
}
function jdnToCoptic(jdn) {
const year = div(4 * (jdn - COPTIC_EPOCH_JDN) + 1463, 1461);
const startOfYear = copticToJdn(year, 1, 1);
const month = div(jdn - startOfYear, 30) + 1;
const day = jdn - startOfYear - 30 * (month - 1) + 1;
return { year, month, day };
}
function toCoptic(date) {
const c = jdnToCoptic(jdnOf(date));
return { ...c, monthName: COPTIC_MONTHS[c.month - 1] };
}
function fromCoptic(year, month, day) {
return jdnToGregorian(copticToJdn(year, month, day));
}
function nayrouz(am) {
return fromCoptic(am, 1, 1);
}
function paschaJulian(year) {
const a = mod(year, 4);
const b = mod(year, 7);
const c = mod(year, 19);
const d = mod(19 * c + 15, 30);
const e = mod(2 * a + 4 * b - d + 34, 7);
const month = div(d + e + 114, 31);
const day = mod(d + e + 114, 31) + 1;
return { year, month, day };
}
const paschaCache = new Map();
function paschaJdn(year) {
let j = paschaCache.get(year);
if (j === undefined) {
const p = paschaJulian(year);
j = julianToJdn(p.year, p.month, p.day);
paschaCache.set(year, j);
}
return j;
}
function pascha(year) {
if (!Number.isInteger(year)) throw new TypeError('year must be an integer');
return jdnToGregorian(paschaJdn(year));
}
function calendarDay(date) {
const g = civil(date);
const jdn = gregorianToJdn(g.year, g.month, g.day);
const P = paschaJdn(g.year);
const off = jdn - P;
const seasons = [];
let holyWeek = null;
if (off >= -69 && off <= -67) seasons.push('nineveh');
if (off >= -55 && off <= -8) seasons.push('great-lent');
if (off >= -7 && off <= -1) holyWeek = off + 8;
if (off >= 1 && off <= 49) seasons.push('paschal');
if (off >= 50) {
const endJdn = copticToJdn(g.year - 284, 11, 4);
if (P + 50 > endJdn) {
throw new Error(`Apostles' Fast would be empty in ${g.year}`);
}
if (jdn <= endJdn) seasons.push('apostles-fast');
}
if ((g.month === 11 && g.day >= 25) || g.month === 12 || (g.month === 1 && g.day <= 6)) {
seasons.push('nativity-fast');
}
const c = jdnToCoptic(jdn);
return {
date: isoDate(g),
jdn,
coptic: { ...c, monthName: COPTIC_MONTHS[c.month - 1] },
seasons,
holyWeek,
pascha: off === 0,
pentecost: off === 49,
nativity: g.month === 1 && g.day === 7,
paschaDate: isoDate(jdnToGregorian(P)),
};
}
function seasonsOn(date) {
const cd = calendarDay(date);
const out = [...cd.seasons];
if (cd.holyWeek) out.push('holy-week');
if (cd.pascha) out.push('pascha');
return out;
}
function nativityInCoptic(am) {
const g = fromCoptic(am, 4, 1);
const nativity = jdnToCoptic(gregorianToJdn(g.year + 1, 1, 7));
const fastStart = jdnToCoptic(gregorianToJdn(g.year, 11, 25));
const fastEnd = jdnToCoptic(gregorianToJdn(g.year + 1, 1, 6));
return { fastStart, fastEnd, nativity };
}
function feastsOn(date, feasts) {
if (!Array.isArray(feasts) || feasts.length === 0) return [];
const c = jdnToCoptic(jdnOf(date));
return feasts.filter((f) => f && f.status === 'verified' && f.coptic
&& f.coptic.month === c.month && f.coptic.day === c.day);
}
return { COPTIC_EPOCH_JDN, COPTIC_MONTHS, TAGGABLE_SEASONS, civil, isGregorianLeap, gregorianMonthLength, isoDate, gregorianToJdn, jdnToGregorian, julianToJdn, jdnToJulian, jdnOf, isCopticLeap, copticMonthLength, copticToJdn, jdnToCoptic, toCoptic, fromCoptic, nayrouz, paschaJulian, paschaJdn, pascha, calendarDay, seasonsOn, nativityInCoptic, feastsOn };
})();
const NFCore = (function ({ TAGGABLE_SEASONS, calendarDay, feastsOn, isoDate, jdnOf, jdnToGregorian, civil }) {
const SCHEDULE_START = '2026-01-01';
const GAP_MARGIN = 20;
const HOLY_WEEK_FALLBACK_THEMES = Object.freeze(['the-cross', 'cross', 'humility', 'watchfulness']);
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
function isPublishedOn(dayId, date, content) {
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
function dayFor(localDate, content, scheduleState) {
const jdn = jdnOf(localDate);
const r = replayFor(content, scheduleState).resultFor(jdn);
return { ...r, seasons: [...r.seasons], notes: [...r.notes] };
}
function scheduleRange(from, to, content, scheduleState) {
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
function nextMidnight(now = new Date()) {
return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
}
async function todayDay({ now = new Date(), content, scheduleState, history } = {}) {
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
async function pinDay(history, date, dayId) {
const iso = isoDate(date);
const rec = await history.get(iso);
if (rec && rec.day_id) return rec;
const fresh = { date: iso, day_id: dayId };
await history.put(fresh);
return fresh;
}
function buildSnapshot(effectiveDate, content, scheduleState, contentHash) {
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
return { SCHEDULE_START, GAP_MARGIN, HOLY_WEEK_FALLBACK_THEMES, isPublishedOn, dayFor, scheduleRange, nextMidnight, todayDay, pinDay, buildSnapshot };
})(NFCoptic);
self.NFCore = NFCore;
})();
