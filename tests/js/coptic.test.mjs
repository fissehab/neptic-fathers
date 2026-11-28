// The Coptic calendar suite (DESIGN §5.9, §6).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  toCoptic, fromCoptic, pascha, seasonsOn, feastsOn, calendarDay, isoDate, nayrouz, nativityInCoptic,
  gregorianToJdn, jdnToGregorian, julianToJdn, jdnToJulian, copticToJdn, jdnToCoptic,
  isCopticLeap, copticMonthLength, gregorianMonthLength, COPTIC_EPOCH_JDN, civil,
} from "../../app/js/core/coptic.js";

const fixture = JSON.parse(readFileSync(new URL("../fixtures/pascha_orthodox_1583_4099.json", import.meta.url), "utf8"));
const feasts = JSON.parse(readFileSync(new URL("../../content/feasts.json", import.meta.url), "utf8"));

const iso = (g) => isoDate(g);
const addDays = (date, n) => iso(jdnToGregorian(gregorianToJdn(...isoParts(date)) + n));
function isoParts(s) { const [y, m, d] = s.split("-").map(Number); return [y, m, d]; }

// --- JDN arithmetic -------------------------------------------------------

test("JDN anchors: Gregorian, Julian and the Coptic epoch", () => {
  assert.equal(gregorianToJdn(2000, 1, 1), 2451545);
  assert.equal(gregorianToJdn(1582, 10, 15), 2299161);
  assert.equal(julianToJdn(1582, 10, 4), 2299160);
  assert.equal(julianToJdn(284, 8, 29), COPTIC_EPOCH_JDN); // 1 Thout 1 AM = 29 August 284 (Julian)
  assert.deepEqual(jdnToCoptic(COPTIC_EPOCH_JDN), { year: 1, month: 1, day: 1 });
});

test("Gregorian and Julian JDN round trips, every day 1583-2200", () => {
  const a = gregorianToJdn(1583, 1, 1);
  const b = gregorianToJdn(2200, 12, 31);
  let prev = null;
  for (let j = a; j <= b; j++) {
    const g = jdnToGregorian(j);
    assert.equal(gregorianToJdn(g.year, g.month, g.day), j);
    const ju = jdnToJulian(j);
    assert.equal(julianToJdn(ju.year, ju.month, ju.day), j);
    if (prev) {
      // consecutive days are consecutive calendar dates
      const nextDay = prev.day < gregorianMonthLength(prev.year, prev.month)
        ? { year: prev.year, month: prev.month, day: prev.day + 1 }
        : prev.month < 12 ? { year: prev.year, month: prev.month + 1, day: 1 } : { year: prev.year + 1, month: 1, day: 1 };
      assert.deepEqual(g, nextDay);
    }
    prev = g;
  }
});

// --- Coptic conversion ----------------------------------------------------

test("Coptic round trips for every day 1900-2100", () => {
  const a = gregorianToJdn(1900, 1, 1);
  const b = gregorianToJdn(2100, 12, 31);
  let prev = jdnToCoptic(a - 1);
  for (let j = a; j <= b; j++) {
    const c = jdnToCoptic(j);
    assert.equal(copticToJdn(c.year, c.month, c.day), j);
    const g = jdnToGregorian(j);
    assert.deepEqual(fromCoptic(c.year, c.month, c.day), g);
    const t = toCoptic(g);
    assert.deepEqual([t.year, t.month, t.day], [c.year, c.month, c.day]);
    // the Coptic calendar advances one day at a time
    const len = copticMonthLength(prev.year, prev.month);
    const expected = prev.day < len ? { ...prev, day: prev.day + 1 }
      : prev.month < 13 ? { year: prev.year, month: prev.month + 1, day: 1 } : { year: prev.year + 1, month: 1, day: 1 };
    assert.deepEqual(c, expected);
    prev = c;
  }
});

test("Coptic leap years: 6 Nasie exactly when AM mod 4 = 3", () => {
  for (let am = 1616; am <= 1817; am++) {
    const len = copticToJdn(am + 1, 1, 1) - copticToJdn(am, 1, 1);
    assert.equal(len, isCopticLeap(am) ? 366 : 365, `AM ${am}`);
    assert.equal(isCopticLeap(am), am % 4 === 3);
    if (isCopticLeap(am)) {
      assert.equal(copticMonthLength(am, 13), 6);
      assert.doesNotThrow(() => fromCoptic(am, 13, 6));
    } else {
      assert.equal(copticMonthLength(am, 13), 5);
      assert.throws(() => fromCoptic(am, 13, 6), RangeError);
    }
  }
  assert.throws(() => fromCoptic(1740, 1, 31), RangeError);
  assert.throws(() => fromCoptic(1740, 14, 1), RangeError);
});

test("Nasie anchors: 2023-09-11 = 6 Nasie 1739, 2023-09-12 = 1 Thout 1740", () => {
  const a = toCoptic("2023-09-11");
  assert.deepEqual([a.year, a.month, a.day, a.monthName], [1739, 13, 6, "Nasie"]);
  const b = toCoptic("2023-09-12");
  assert.deepEqual([b.year, b.month, b.day, b.monthName], [1740, 1, 1, "Thout"]);
  assert.equal(iso(fromCoptic(1740, 7, 27)), "2024-04-05"); // 27 Paremhat (Baramhat) 1740
  assert.equal(iso(fromCoptic(1742, 1, 1)), "2025-09-11");
});

test("Nayrouz 1900-2100: 11 September, or 12 September after a Coptic leap year", () => {
  for (let y = 1900; y <= 2100; y++) {
    const am = y - 283;
    const g = nayrouz(am);
    assert.equal(g.year, y);
    assert.equal(g.month, 9);
    const expected = y < 2100 ? (isCopticLeap(am - 1) ? 12 : 11) : (isCopticLeap(am - 1) ? 13 : 12);
    assert.equal(g.day, expected, `Nayrouz ${y}`);
  }
});

test("years beginning on 12 September: dates to 28 February fall a day later, then realign", () => {
  // AM 1744 begins 12 Sep 2027 (AM 1743 is a leap year).
  assert.equal(iso(nayrouz(1744)), "2027-09-12");
  assert.equal(iso(fromCoptic(1744, 5, 22)), "2028-01-31"); // 22 Tobi: usually 30 January
  assert.equal(iso(fromCoptic(1743, 5, 22)), "2027-01-30");
  assert.equal(iso(fromCoptic(1744, 6, 22)), "2028-03-01"); // from 1 March realigned
  assert.equal(iso(fromCoptic(1744, 6, 20)), "2028-02-28"); // usually 21 Meshir
  assert.equal(iso(fromCoptic(1743, 6, 21)), "2027-02-28");
  assert.equal(iso(fromCoptic(1743, 6, 22)), "2027-03-01");
  assert.equal(iso(fromCoptic(1744, 7, 15)), "2028-03-24");
  assert.equal(iso(fromCoptic(1743, 7, 15)), "2027-03-24");
});

test("civil() accepts Date (local Y/M/D), ISO strings and objects; rejects bad dates", () => {
  assert.deepEqual(civil(new Date(2026, 0, 7, 23, 59)), { year: 2026, month: 1, day: 7 });
  assert.deepEqual(civil("2028-02-29"), { year: 2028, month: 2, day: 29 });
  assert.throws(() => civil("2027-02-29"), RangeError);
  assert.throws(() => civil("7 Jan 2026"), RangeError);
  assert.throws(() => civil(new Date(NaN)), RangeError);
});

// --- Pascha ---------------------------------------------------------------

test("Pascha 1583-4099 matches the dateutil EASTER_ORTHODOX fixture", () => {
  assert.equal(fixture.first_year, 1583);
  assert.equal(fixture.last_year, 4099);
  assert.equal(fixture.dates.length, 4099 - 1583 + 1);
  fixture.dates.forEach((expected, i) => {
    const y = 1583 + i;
    assert.equal(iso(pascha(y)), expected, `Pascha ${y}`);
  });
});

test("Pascha anchors and invariants", () => {
  assert.equal(iso(pascha(2023)), "2023-04-16");
  assert.equal(iso(pascha(2024)), "2024-05-05");
  assert.equal(iso(pascha(2025)), "2025-04-20");
  assert.equal(iso(pascha(2026)), "2026-04-12");
  assert.equal(iso(pascha(2027)), "2027-05-02");
  for (let y = 1583; y <= 4099; y++) {
    const p = pascha(y);
    const dow = (gregorianToJdn(p.year, p.month, p.day) + 1) % 7; // 0 = Sunday
    assert.equal(dow, 0, `Pascha ${y} is a Sunday`);
  }
  for (let y = 1900; y <= 2099; y++) {
    const s = iso(pascha(y));
    assert.ok(s >= `${y}-04-04` && s <= `${y}-05-08`, `Pascha ${y} in 4 April-8 May`);
  }
});

// --- Seasons --------------------------------------------------------------

test("Nineveh: Monday P-69 to Wednesday P-67 (2026 begins 2 February)", () => {
  assert.deepEqual(seasonsOn("2026-02-01"), []);
  assert.deepEqual(seasonsOn("2026-02-02"), ["nineveh"]);
  assert.deepEqual(seasonsOn("2026-02-04"), ["nineveh"]);
  assert.deepEqual(seasonsOn("2026-02-05"), []);
  for (let y = 1900; y <= 2100; y++) {
    const P = gregorianToJdn(...isoParts(iso(pascha(y))));
    const mon = jdnToGregorian(P - 69);
    assert.equal((P - 69 + 1) % 7, 1, "Nineveh starts on a Monday");
    assert.ok(seasonsOn(mon).includes("nineveh"));
    assert.ok(seasonsOn(jdnToGregorian(P - 67)).includes("nineveh"));
    assert.ok(!seasonsOn(jdnToGregorian(P - 66)).includes("nineveh"));
    assert.ok(!seasonsOn(jdnToGregorian(P - 70)).includes("nineveh"));
  }
});

test("Great Lent: Monday P-55 to Saturday P-8 (2026 begins 16 February)", () => {
  assert.deepEqual(seasonsOn("2026-02-15"), []);
  assert.deepEqual(seasonsOn("2026-02-16"), ["great-lent"]);
  assert.deepEqual(seasonsOn("2026-04-04"), ["great-lent"]); // Lazarus Saturday, P-8
  assert.deepEqual(seasonsOn("2026-04-05"), ["holy-week"]); // Palm Sunday
  for (let y = 1900; y <= 2100; y++) {
    const P = gregorianToJdn(...isoParts(iso(pascha(y))));
    let n = 0;
    for (let j = P - 70; j <= P; j++) if (seasonsOn(jdnToGregorian(j)).includes("great-lent")) n++;
    assert.equal(n, 48, `Lent ${y} has 48 days before Holy Week`);
    assert.equal((P - 55 + 1) % 7, 1, "Lent starts on a Monday");
  }
});

test("Holy Week P-7..P-1 numbered 1..7, Pascha on P", () => {
  for (const y of [2025, 2026, 2027, 2038]) {
    const P = gregorianToJdn(...isoParts(iso(pascha(y))));
    for (let n = 1; n <= 7; n++) {
      const cd = calendarDay(jdnToGregorian(P - 8 + n));
      assert.equal(cd.holyWeek, n);
      assert.ok(seasonsOn(jdnToGregorian(P - 8 + n)).includes("holy-week"));
      assert.ok(!cd.seasons.includes("great-lent"));
    }
    const cd = calendarDay(jdnToGregorian(P));
    assert.equal(cd.pascha, true);
    assert.deepEqual(seasonsOn(jdnToGregorian(P)), ["pascha"]);
    assert.equal(calendarDay(jdnToGregorian(P - 8)).holyWeek, null);
  }
  assert.equal(calendarDay("2026-04-05").holyWeek, 1);
  assert.equal(calendarDay("2026-04-11").holyWeek, 7);
});

test("Paschal season P+1..P+49 ending on Pentecost; Apostles' Fast from P+50 to 4 Epip", () => {
  // 2026: Pascha 12 April, Pentecost 31 May, Apostles' Fast 1 June-11 July, feast 12 July.
  assert.deepEqual(seasonsOn("2026-04-13"), ["paschal"]);
  assert.deepEqual(seasonsOn("2026-05-31"), ["paschal"]);
  assert.equal(calendarDay("2026-05-31").pentecost, true);
  assert.deepEqual(seasonsOn("2026-06-01"), ["apostles-fast"]);
  assert.deepEqual(seasonsOn("2026-07-11"), ["apostles-fast"]);
  assert.deepEqual(seasonsOn("2026-07-12"), []);
  assert.deepEqual([toCoptic("2026-07-12").month, toCoptic("2026-07-12").day], [11, 5]);
  // 2024 (late Pascha): Pentecost 23 June, fast 24 June-11 July.
  assert.equal(calendarDay("2024-06-23").pentecost, true);
  assert.deepEqual(seasonsOn("2024-06-24"), ["apostles-fast"]);
  assert.deepEqual(seasonsOn("2024-07-11"), ["apostles-fast"]);
  assert.deepEqual(seasonsOn("2024-07-12"), []);
  for (let y = 1583; y <= 4099; y++) {
    // never empty (asserted inside calendarDay as well) and always ends on 4 Epip
    const P = gregorianToJdn(...isoParts(iso(pascha(y))));
    const cd = calendarDay(jdnToGregorian(P + 50));
    assert.ok(cd.seasons.includes("apostles-fast"), `Apostles' Fast ${y}`);
  }
  for (let y = 1900; y <= 2099; y++) {
    assert.ok(seasonsOn(`${y}-07-11`).includes("apostles-fast"));
    assert.ok(!seasonsOn(`${y}-07-12`).includes("apostles-fast"));
  }
});

test("Nativity Fast 25 November-6 January; Nativity 7 January = 29 (or 28) Koiahk", () => {
  assert.deepEqual(seasonsOn("2023-11-24"), []);
  assert.deepEqual(seasonsOn("2023-11-25"), ["nativity-fast"]);
  assert.deepEqual(seasonsOn("2024-01-06"), ["nativity-fast"]);
  assert.deepEqual(seasonsOn("2024-01-07"), []);
  assert.equal(calendarDay("2024-01-07").nativity, true);
  assert.deepEqual(seasonsOn("2024-01-08"), []);
  // Coptic terms (DESIGN §5.9): normal years 16 Hathor-28 Koiahk, Nativity 29 Koiahk;
  // years beginning 12 September: 15 Hathor-27 Koiahk, Nativity 28 Koiahk.
  for (let am = 1617; am <= 1816; am++) {
    const n = nativityInCoptic(am);
    if (am % 4 === 0) {
      assert.deepEqual([n.fastStart.month, n.fastStart.day], [3, 15], `AM ${am}`);
      assert.deepEqual([n.fastEnd.month, n.fastEnd.day], [4, 27]);
      assert.deepEqual([n.nativity.month, n.nativity.day], [4, 28]);
    } else {
      assert.deepEqual([n.fastStart.month, n.fastStart.day], [3, 16], `AM ${am}`);
      assert.deepEqual([n.fastEnd.month, n.fastEnd.day], [4, 28]);
      assert.deepEqual([n.nativity.month, n.nativity.day], [4, 29]);
    }
  }
  const t = toCoptic("2024-01-07"); // AM 1740 began 12 September 2023
  assert.deepEqual([t.year, t.month, t.day], [1740, 4, 28]);
  const u = toCoptic("2025-01-07");
  assert.deepEqual([u.year, u.month, u.day], [1741, 4, 29]);
});

test("no two taggable seasons overlap, 1900-2100", () => {
  for (let j = gregorianToJdn(1900, 1, 1); j <= gregorianToJdn(2100, 12, 31); j++) {
    const s = calendarDay(jdnToGregorian(j)).seasons;
    assert.ok(s.length <= 1, `${iso(jdnToGregorian(j))}: ${s}`);
  }
});

// --- Feasts ---------------------------------------------------------------

test("feasts.json: verified records carry a Coptic date and evidence from both sites", () => {
  assert.ok(Array.isArray(feasts));
  const seen = new Set();
  for (const f of feasts) {
    assert.match(f.saint, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.ok(!seen.has(f.saint), `duplicate ${f.saint}`);
    seen.add(f.saint);
    assert.ok(["verified", "not-in-synaxarium", "sources-disagree", "uncertain-identity", "no-qualifying-set"].includes(f.status));
    if (f.status === "verified") {
      assert.ok(f.coptic && f.coptic.month >= 1 && f.coptic.month <= 13 && f.coptic.day >= 1);
      assert.ok(f.coptic.day <= (f.coptic.month === 13 ? 6 : 30));
      const sources = new Set(f.evidence.map((e) => e.source));
      assert.ok(sources.has("copticchurch.net") && sources.has("st-takla.org"), f.saint);
      for (const e of f.evidence) { assert.match(e.url, /^https:\/\//); assert.match(e.accessed, /^\d{4}-\d{2}-\d{2}$/); }
      assert.equal(f.feast_day, `feast-${f.saint}`);
      assert.ok(f.identity.length > 40);
    } else {
      assert.equal(f.coptic, null, f.saint);
      if (f.status !== "no-qualifying-set") assert.equal(f.feast_day, null);
    }
  }
  // Never feast cores under DESIGN §3.9
  for (const id of ["evagrios", "matthew-poor", "shenouda-iii"]) {
    const f = feasts.find((x) => x.saint === id);
    if (f) assert.notEqual(f.status, "verified", id);
  }
});

test("feastsOn maps verified feasts through the Coptic calendar, including the 12-September shift", () => {
  const antony = feasts.find((f) => f.saint === "antony-great");
  assert.deepEqual(antony.coptic, { month: 5, day: 22 });
  assert.deepEqual(feastsOn("2027-01-30", feasts).map((f) => f.saint), ["antony-great"]);
  assert.deepEqual(feastsOn("2028-01-30", feasts).map((f) => f.saint), []); // AM 1744: one day later
  assert.deepEqual(feastsOn("2028-01-31", feasts).map((f) => f.saint), ["antony-great"]);
  assert.deepEqual(feastsOn("2027-03-24", feasts).map((f) => f.saint), ["sarah"]); // after 1 March: realigned
  assert.deepEqual(feastsOn("2028-03-24", feasts).map((f) => f.saint), ["sarah"]);
  // Synthetic 6 Nasie feast: only in Coptic leap years
  const synthetic = [{ saint: "test-nasie", status: "verified", coptic: { month: 13, day: 6 } },
    { saint: "test-unverified", status: "uncertain-identity", coptic: null }];
  assert.deepEqual(feastsOn("2023-09-11", synthetic).map((f) => f.saint), ["test-nasie"]); // 6 Nasie 1739
  assert.deepEqual(feastsOn("2024-09-11", synthetic), []); // 1 Thout 1741 (1740 has 5 Nasie days)
  assert.deepEqual(feastsOn("2026-01-01", null), []);
});

test("no two verified feasts share a Coptic date", () => {
  const keys = feasts.filter((f) => f.status === "verified").map((f) => `${f.coptic.month}-${f.coptic.day}`);
  assert.equal(new Set(keys).size, keys.length);
});

test("addDays helper sanity", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});
