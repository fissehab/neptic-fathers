// Coptic calendar engine (DESIGN §5.9).
//
// Pure ES module, no dependencies, no I/O. All arithmetic is done in Julian Day
// Numbers (JDN, integer, the day that begins at noon UT of that date; here used
// only as a serial day count for civil dates).
//
// Civil (Gregorian) dates are passed and returned as plain objects
// {year, month, day} with month 1-12. A JavaScript Date is also accepted as
// input; its LOCAL year/month/day are used (the app follows the device's civil
// day, DESIGN §5.10). Coptic dates are {year, month, day} with month 1-13
// (13 = Nasie / the Little Month) and year in Anno Martyrum (AM).

export const COPTIC_EPOCH_JDN = 1825030; // 1 Thout 1 AM

export const COPTIC_MONTHS = Object.freeze([
  'Thout', 'Paopi', 'Hathor', 'Koiahk', 'Tobi', 'Meshir', 'Paremhat',
  'Parmouti', 'Pashons', 'Paoni', 'Epip', 'Mesori', 'Nasie',
]);

/** The five seasons a day record may be tagged with (day schema `seasons`). */
export const TAGGABLE_SEASONS = Object.freeze([
  'nineveh', 'great-lent', 'paschal', 'apostles-fast', 'nativity-fast',
]);

const div = (a, b) => Math.floor(a / b);
const mod = (a, b) => ((a % b) + b) % b;

// ---------------------------------------------------------------------------
// Civil date helpers
// ---------------------------------------------------------------------------

/** Normalise a Date (local Y/M/D), an ISO string 'YYYY-MM-DD', or {year, month, day}. */
export function civil(date) {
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

export function isGregorianLeap(y) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function gregorianMonthLength(y, m) {
  return [31, isGregorianLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}

/** 'YYYY-MM-DD' for a civil date. */
export function isoDate(date) {
  const g = civil(date);
  const p = (n, w) => String(n).padStart(w, '0');
  return `${p(g.year, 4)}-${p(g.month, 2)}-${p(g.day, 2)}`;
}

// ---------------------------------------------------------------------------
// JDN conversions (Fliegel & Van Flandern 1968 for Gregorian; the analogous
// formulae for the Julian calendar)
// ---------------------------------------------------------------------------

export function gregorianToJdn(year, month, day) {
  const a = month <= 2 ? -1 : 0; // the formula's truncated (M - 14) / 12
  return div(1461 * (year + 4800 + a), 4)
    + div(367 * (month - 2 - 12 * a), 12)
    - div(3 * div(year + 4900 + a, 100), 4)
    + day - 32075;
}

export function jdnToGregorian(jdn) {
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

export function julianToJdn(year, month, day) {
  const a = div(14 - month, 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return day + div(153 * m + 2, 5) + 365 * y + div(y, 4) - 32083;
}

export function jdnToJulian(jdn) {
  const c = jdn + 32082;
  const d = div(4 * c + 3, 1461);
  const e = c - div(1461 * d, 4);
  const m = div(5 * e + 2, 153);
  const day = e - div(153 * m + 2, 5) + 1;
  const month = m + 3 - 12 * div(m, 10);
  const year = d - 4800 + div(m, 10);
  return { year, month, day };
}

/** JDN of a civil date (Date, ISO string or {year, month, day}). */
export function jdnOf(date) {
  const g = civil(date);
  return gregorianToJdn(g.year, g.month, g.day);
}

// ---------------------------------------------------------------------------
// Coptic calendar
// ---------------------------------------------------------------------------

/** A Coptic year AM has 6 Nasie days when AM mod 4 = 3, otherwise 5. */
export function isCopticLeap(am) {
  return mod(am, 4) === 3;
}

export function copticMonthLength(am, month) {
  if (month < 1 || month > 13) throw new RangeError(`Coptic month ${month}`);
  if (month < 13) return 30;
  return isCopticLeap(am) ? 6 : 5;
}

export function copticToJdn(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    throw new TypeError('Coptic year, month and day must be integers');
  }
  if (day < 1 || day > copticMonthLength(year, month)) {
    throw new RangeError(`Invalid Coptic date ${day} ${COPTIC_MONTHS[month - 1] ?? month} ${year}`);
  }
  return 1825029 + 365 * (year - 1) + div(year, 4) + 30 * (month - 1) + day;
}

export function jdnToCoptic(jdn) {
  const year = div(4 * (jdn - COPTIC_EPOCH_JDN) + 1463, 1461);
  const startOfYear = copticToJdn(year, 1, 1);
  const month = div(jdn - startOfYear, 30) + 1;
  const day = jdn - startOfYear - 30 * (month - 1) + 1;
  return { year, month, day };
}

/** Civil date → Coptic {year, month, day, monthName}. */
export function toCoptic(date) {
  const c = jdnToCoptic(jdnOf(date));
  return { ...c, monthName: COPTIC_MONTHS[c.month - 1] };
}

/** Coptic date → civil (Gregorian) {year, month, day}. */
export function fromCoptic(year, month, day) {
  return jdnToGregorian(copticToJdn(year, month, day));
}

/** The Gregorian date of Nayrouz (1 Thout) of Coptic year AM. */
export function nayrouz(am) {
  return fromCoptic(am, 1, 1);
}

// ---------------------------------------------------------------------------
// Pascha: the Alexandrian computus on the Julian calendar (Meeus), via JDN
// ---------------------------------------------------------------------------

/** Julian-calendar date of Pascha for (Julian-numbered) year Y. */
export function paschaJulian(year) {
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

/** JDN of Pascha in Gregorian year Y (the feast always falls in March-May of the same year). */
export function paschaJdn(year) {
  let j = paschaCache.get(year);
  if (j === undefined) {
    const p = paschaJulian(year);
    j = julianToJdn(p.year, p.month, p.day);
    paschaCache.set(year, j);
  }
  return j;
}

/** Gregorian date of Coptic (= Eastern Orthodox) Pascha in year Y. */
export function pascha(year) {
  if (!Number.isInteger(year)) throw new TypeError('year must be an integer');
  return jdnToGregorian(paschaJdn(year));
}

// ---------------------------------------------------------------------------
// Seasons
// ---------------------------------------------------------------------------

/**
 * Everything the calendar knows about a civil date, computed by rule.
 * {
 *   date: 'YYYY-MM-DD', jdn, coptic: {year, month, day, monthName},
 *   seasons: string[]          // taggable seasons active (TAGGABLE_SEASONS), at most one
 *   holyWeek: 1..7 | null      // 1 = Palm Sunday (P-7) ... 7 = Holy Saturday (P-1)
 *   pascha: boolean, pentecost: boolean (P+49), nativity: boolean (7 January),
 *   paschaDate: 'YYYY-MM-DD'   // Pascha of that Gregorian year
 * }
 */
export function calendarDay(date) {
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
    // Apostles' Fast: P+50 to 4 Epip (Abib); the feast of the Apostles is 5 Epip.
    // Coptic year AM runs from September of Gregorian year Y-1 to September of Y,
    // so the Epip that falls in the summer of Gregorian year Y belongs to AM = Y - 284.
    const endJdn = copticToJdn(g.year - 284, 11, 4);
    if (P + 50 > endJdn) {
      throw new Error(`Apostles' Fast would be empty in ${g.year}`);
    }
    if (jdn <= endJdn) seasons.push('apostles-fast');
  }
  // Nativity Fast: 25 November to 6 January (Gregorian, fixed); Nativity 7 January.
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

/**
 * Seasons on a civil date: the taggable seasons (TAGGABLE_SEASONS) plus
 * 'holy-week' (P-7..P-1) and 'pascha' (P) where they apply.
 */
export function seasonsOn(date) {
  const cd = calendarDay(date);
  const out = [...cd.seasons];
  if (cd.holyWeek) out.push('holy-week');
  if (cd.pascha) out.push('pascha');
  return out;
}

/** Nativity Fast bounds in Coptic terms for the Coptic year AM (DESIGN §5.9). */
export function nativityInCoptic(am) {
  // Nativity is kept on 7 January (Gregorian). The Coptic date follows from the conversion:
  // 29 Koiahk normally, 28 Koiahk in years beginning on 12 September (AM ≡ 0 mod 4).
  const g = fromCoptic(am, 4, 1); // 1 Koiahk AM is in December of Gregorian year Y-1
  const nativity = jdnToCoptic(gregorianToJdn(g.year + 1, 1, 7));
  const fastStart = jdnToCoptic(gregorianToJdn(g.year, 11, 25));
  const fastEnd = jdnToCoptic(gregorianToJdn(g.year + 1, 1, 6));
  return { fastStart, fastEnd, nativity };
}

// ---------------------------------------------------------------------------
// Feasts
// ---------------------------------------------------------------------------

/**
 * Verified feasts (feasts.json records) whose Coptic date falls on this civil
 * date, in the order of the input array (the fixed precedence order).
 * A feast on 6 Nasie exists only in Coptic leap years; it is returned only then.
 */
export function feastsOn(date, feasts) {
  if (!Array.isArray(feasts) || feasts.length === 0) return [];
  const c = jdnToCoptic(jdnOf(date));
  return feasts.filter((f) => f && f.status === 'verified' && f.coptic
    && f.coptic.month === c.month && f.coptic.day === c.day);
}
