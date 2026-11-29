// The scheduler suite (DESIGN §5.10, §6). Synthetic content only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  dayFor, scheduleRange, todayDay, pinDay, nextMidnight, buildSnapshot, isPublishedOn,
  SCHEDULE_START, GAP_MARGIN, HOLY_WEEK_FALLBACK_THEMES,
} from "../../app/js/core/schedule.js";
import { calendarDay, pascha, isoDate, gregorianToJdn, jdnToGregorian, fromCoptic, jdnOf } from "../../app/js/core/coptic.js";
import { makeContent, RELEASE_COUNTS, synthFeast } from "./schedule_fixture.mjs";

const N_O = Object.values(RELEASE_COUNTS).reduce((a, b) => a + b, 0);
const G = N_O - GAP_MARGIN;
const iso = (g) => isoDate(g);
const shift = (date, n) => iso(jdnToGregorian(jdnOf(date) + n));

// Feasts on dates chosen to exercise every collision rule.
// 15 Paremhat = 24 March: always in Great Lent in these years.
// 27 Paremhat = 5/6 April: in Holy Week or on Pascha in some years.
// 22 Tobi = 30/31 January: before 29 February in years beginning 12 September.
// 25 Meshir = 4/5 March... realigned after 1 March.
const FEASTS = [
  synthFeast("lent-saint", 7, 15),
  synthFeast("april-saint", 7, 27),
  synthFeast("january-saint", 5, 22),
  synthFeast("january-rival", 5, 22), // same date: the first listed wins
  synthFeast("march-saint", 6, 25),
  { saint: "unverified-saint", status: "uncertain-identity", coptic: null, publish: false },
  { ...synthFeast("unbuilt-saint", 9, 1), publish: false }, // verified but its day is not published
];

const content = makeContent(RELEASE_COUNTS, { feasts: FEASTS });
const FROM = "2026-01-01";
const TO = "2060-12-31";
const run = scheduleRange(FROM, TO, content, null);
const contentNoFeasts = makeContent(RELEASE_COUNTS, {}); // what the time-zone child process uses
const ordinaryIds = new Set(content.days.filter((d) => d.kind === "ordinary").map((d) => d.id));
const dayById = new Map(content.days.map((d) => [d.id, d]));

test("every date 2026-2060 returns a published day", () => {
  assert.equal(run.length, jdnOf(TO) - jdnOf(FROM) + 1);
  for (const r of run) {
    assert.ok(r.dayId, r.date);
    assert.ok(dayById.has(r.dayId), r.dayId);
    assert.equal(dayById.get(r.dayId).status, "published");
  }
});

test("the minimum gap of N_o - 20 holds for every ordinary day", () => {
  const last = new Map();
  for (const r of run) {
    if (r.kind !== "ordinary") continue;
    const j = jdnOf(r.date);
    if (last.has(r.dayId)) assert.ok(j - last.get(r.dayId) >= G, `${r.dayId} repeated after ${j - last.get(r.dayId)} days on ${r.date}`);
    last.set(r.dayId, j);
    const unexpected = r.notes.filter((n) => !n.includes("unbuilt-saint"));
    assert.equal(unexpected.length, 0, `${r.date}: ${unexpected}`);
  }
});

test("no saying repeats within a cycle (sayings belong to one day)", () => {
  const sayingDay = new Map();
  for (const d of content.days) for (const s of d.sayings) {
    assert.ok(!sayingDay.has(s.id), `saying ${s.id} on two days`);
    sayingDay.set(s.id, d.id);
  }
  const last = new Map();
  for (const r of run) {
    for (const s of dayById.get(r.dayId).sayings) {
      const j = jdnOf(r.date);
      if (last.has(s.id)) {
        const gap = j - last.get(s.id);
        const min = r.kind === "ordinary" ? G : 300; // reserved days come once a year
        assert.ok(gap >= min, `saying ${s.id} after ${gap} days`);
      }
      last.set(s.id, j);
    }
  }
});

test("reserved days fall on their dates; Holy Week n = d - (P - 8)", () => {
  for (let y = 2026; y <= 2060; y++) {
    const P = jdnOf(pascha(y));
    const byDate = (j) => run[j - jdnOf(FROM)];
    assert.equal(byDate(P).dayId, "pascha");
    assert.equal(byDate(P).kind, "pascha");
    for (let n = 1; n <= 7; n++) {
      assert.equal(byDate(P - 8 + n).dayId, `holyweek-${n}`);
      assert.equal(byDate(P - 8 + n).holyWeek, n);
    }
  }
  const reserved = run.filter((r) => r.kind !== "ordinary");
  for (const r of reserved) assert.ok(!ordinaryIds.has(r.dayId));
});

test("out of season, a season-tagged day is used only when no untagged day is eligible", () => {
  const last = new Map();
  const ordinary = content.days.filter((d) => d.kind === "ordinary");
  for (const r of run) {
    const j = jdnOf(r.date);
    if (r.kind === "ordinary") {
      const cd = calendarDay(r.date);
      const eligible = ordinary.filter((d) => !last.has(d.id) || j - last.get(d.id) >= G);
      const chosen = dayById.get(r.dayId);
      if (cd.seasons.length === 0) {
        if (chosen.seasons.length > 0) {
          assert.equal(eligible.filter((d) => d.seasons.length === 0).length, 0, `${r.date}: tagged ${r.dayId} while untagged were eligible`);
        }
      } else {
        const s = cd.seasons[0];
        if (!chosen.seasons.includes(s)) {
          assert.equal(eligible.filter((d) => d.seasons.includes(s)).length, 0, `${r.date}: ${s} day eligible but ${r.dayId} chosen`);
        }
      }
      // least recently shown among the tier: no eligible day of the same tier was shown longer ago
      last.set(r.dayId, j);
    }
  }
});

test("in season, days tagged with the season come first", () => {
  // Great Lent 2026 (16 Feb-4 Apr): the 30 Lent-tagged days are all used before any other day.
  const lent = run.filter((r) => r.date >= "2026-02-16" && r.date <= "2026-04-04" && r.kind === "ordinary");
  const tagged = lent.filter((r) => dayById.get(r.dayId).seasons.includes("great-lent"));
  assert.equal(new Set(tagged.map((r) => r.dayId)).size, 30);
  const firstOther = lent.findIndex((r) => !dayById.get(r.dayId).seasons.includes("great-lent"));
  assert.ok(firstOther === -1 || firstOther >= 30);
  // the next tier is days whose theme or day_theme fits the season (repentance)
  const fits = (d) => d.theme === "repentance" || d.day_theme === "repentance";
  const others = lent.slice(30).map((r) => dayById.get(r.dayId));
  assert.ok(others.filter(fits).length > 0);
  assert.ok(others.some((d) => d.theme !== "repentance" && d.day_theme === "repentance"), "day_theme alone qualifies a day");
  // a non-fitting day is chosen only when no eligible fitting day remains: every fitting
  // day shown in the rest of Lent comes before the first non-fitting one
  const firstNonFit = others.findIndex((d) => !fits(d));
  const lastFit = others.map(fits).lastIndexOf(true);
  if (firstNonFit !== -1 && lastFit !== -1) assert.ok(lastFit < firstNonFit, `fit ${lastFit} after non-fit ${firstNonFit}`);
});

test("a feast inside Great Lent wins over the season", () => {
  for (let y = 2026; y <= 2060; y++) {
    // 15 Paremhat of the Coptic year ending in Gregorian year y
    const g = fromCoptic(y - 284, 7, 15);
    const r = dayFor(g, content, null);
    assert.ok(calendarDay(g).seasons.includes("great-lent") || calendarDay(g).holyWeek, `${iso(g)} in Lent`);
    if (!calendarDay(g).holyWeek) {
      assert.equal(r.dayId, "feast-lent-saint");
      assert.equal(r.kind, "feast");
      assert.equal(r.feastFor, "lent-saint");
    }
  }
});

test("a feast in Holy Week or on Pascha is skipped that year and the skip is logged", () => {
  let skipped = 0;
  let kept = 0;
  for (let y = 2026; y <= 2060; y++) {
    const g = fromCoptic(y - 284, 7, 27);
    const cd = calendarDay(g);
    const r = dayFor(g, content, null);
    if (cd.holyWeek || cd.pascha) {
      skipped++;
      assert.notEqual(r.dayId, "feast-april-saint");
      assert.ok(r.notes.some((n) => n.includes("april-saint") && n.includes("skipped")), `${iso(g)} ${r.notes}`);
    } else {
      kept++;
      assert.equal(r.dayId, "feast-april-saint");
    }
  }
  assert.ok(skipped > 0 && kept > 0, `skipped ${skipped}, kept ${kept}`);
});

test("two feasts on one date: the first listed wins, the other is skipped and logged", () => {
  const r = dayFor("2027-01-30", content, null);
  assert.equal(r.dayId, "feast-january-saint");
  assert.ok(r.notes.some((n) => n.includes("january-rival") && n.includes("january-saint takes precedence")));
  assert.equal(run.filter((x) => x.dayId === "feast-january-rival").length, 0);
});

test("feasts before and after 29 February in years beginning on 12 September", () => {
  // AM 1744 begins 12 Sep 2027: 22 Tobi moves from 30 to 31 January; 25 Meshir realigns.
  assert.equal(dayFor("2027-01-30", content, null).dayId, "feast-january-saint");
  assert.notEqual(dayFor("2028-01-30", content, null).dayId, "feast-january-saint");
  assert.equal(dayFor("2028-01-31", content, null).dayId, "feast-january-saint");
  assert.equal(iso(fromCoptic(1743, 6, 25)), "2027-03-04");
  assert.equal(iso(fromCoptic(1744, 6, 25)), "2028-03-04");
  assert.equal(dayFor("2027-03-04", content, null).dayId, "feast-march-saint");
  assert.equal(dayFor("2028-03-04", content, null).dayId, "feast-march-saint");
  assert.equal(run.filter((x) => x.dayId === "feast-march-saint").length, 2060 - 2026 + 1);
});

test("verified feasts without a published day and unverified feasts never override", () => {
  assert.equal(run.filter((x) => x.dayId === "feast-unbuilt-saint" || x.dayId === "feast-unverified-saint").length, 0);
  const g = fromCoptic(1743, 9, 1);
  const r = dayFor(g, content, null);
  assert.equal(r.kind, calendarDay(g).pascha ? "pascha" : calendarDay(g).holyWeek ? "holy-week" : "ordinary");
  assert.ok(r.notes.some((n) => n.includes("unbuilt-saint")));
});

test("dayFor is deterministic and agrees with scheduleRange; Date inputs use local Y/M/D", () => {
  for (const d of ["2026-01-01", "2031-07-04", "2045-12-25", "2060-12-31"]) {
    const a = dayFor(d, content, null);
    const fresh = makeContent(RELEASE_COUNTS, { feasts: FEASTS }); // new object: no memo shared
    const b = dayFor(d, fresh, null);
    assert.deepEqual(a, b);
    assert.deepEqual(a, run[jdnOf(d) - jdnOf(FROM)]);
  }
  const [y, m, dd] = [2031, 7, 4];
  assert.deepEqual(dayFor(new Date(y, m - 1, dd, 23, 59, 59), content, null), dayFor("2031-07-04", content, null));
  assert.deepEqual(dayFor({ year: y, month: m, day: dd }, content, null), dayFor("2031-07-04", content, null));
});

test("the schedule starts on 2026-01-01 with every day new; earlier dates have no ordinary day", () => {
  assert.equal(SCHEDULE_START, "2026-01-01");
  // 1-6 January is the Nativity Fast: its tagged days (d-106..d-117) come first, ties in ID order;
  // from 7 January, the Nativity (out of season), untagged days, again in ID order.
  assert.deepEqual(run.slice(0, 6).map((r) => r.dayId), ["d-106", "d-107", "d-108", "d-109", "d-110", "d-111"]);
  assert.deepEqual(run.slice(6, 9).map((r) => r.dayId), ["d-001", "d-002", "d-003"]);
  const before = dayFor("2025-12-31", content, null);
  assert.equal(before.dayId, null);
  assert.equal(before.kind, "none");
  const p2025 = dayFor(pascha(2025), content, null); // reserved days exist by rule
  assert.equal(p2025.dayId, "pascha");
});

// --- releases ----------------------------------------------------------------

function release2() {
  const counts = { ...RELEASE_COUNTS, untagged: RELEASE_COUNTS.untagged + 25 };
  return makeContent(counts, { feasts: FEASTS });
}

test("a replay across two synthetic releases never shortens a gap and keeps the past", () => {
  const s1 = buildSnapshot("2026-01-01", content, { snapshots: [] }, "hash-1");
  assert.equal(s1.effective_date, "2026-01-01");
  assert.equal(s1.G, G);
  assert.ok(Object.values(s1.last_shown).every((v) => v === null));
  const state1 = { snapshots: [s1] };

  const content2 = release2();
  const eff2 = "2026-08-17";
  const s2 = buildSnapshot(eff2, content2, state1, "hash-2");
  assert.equal(s2.G, N_O + 25 - GAP_MARGIN);
  assert.equal(s2.last_shown["d-129"], null); // a new day enters with null
  const state2 = { snapshots: [s1, s2] };

  // Dates before the new snapshot reproduce exactly what readers saw with release 1.
  const before1 = scheduleRange("2026-01-01", shift(eff2, -1), content, state1);
  const before2 = scheduleRange("2026-01-01", shift(eff2, -1), content2, state2);
  assert.deepEqual(before2.map((r) => r.dayId), before1.map((r) => r.dayId));

  // last_shown written into s2 matches the replay of release 1.
  const lastSeen = {};
  for (const r of before1) if (r.kind === "ordinary") lastSeen[r.dayId] = r.date;
  for (const [id, v] of Object.entries(s2.last_shown)) assert.equal(v, lastSeen[id] ?? null, id);

  // Across the boundary and after it, every repeat respects the G in force at the time.
  const all = scheduleRange("2026-01-01", "2040-12-31", content2, state2);
  const last = new Map();
  for (const r of all) {
    if (r.kind !== "ordinary") continue;
    const j = jdnOf(r.date);
    const g = r.date < eff2 ? s1.G : s2.G;
    if (last.has(r.dayId)) assert.ok(j - last.get(r.dayId) >= g, `${r.dayId} on ${r.date}`);
    last.set(r.dayId, j);
  }
  // new days are actually scheduled after the release
  assert.ok(all.some((r) => r.dayId === "d-129" && r.date >= eff2));
  assert.throws(() => buildSnapshot("2026-08-01", content2, state2), RangeError);
});

// --- withdrawal ------------------------------------------------------------------

test("a withdrawn ordinary day is excluded from its deploy date on, and kept before it", () => {
  const W = "2027-03-01";
  const victim = run.find((r) => r.kind === "ordinary" && r.date >= "2027-03-10").dayId;
  const c2 = makeContent(RELEASE_COUNTS, { feasts: FEASTS, withdrawn: [{ id: victim, date: W }] });
  c2.days.find((d) => d.id === victim).status = "withdrawn";
  const r2 = scheduleRange(FROM, "2035-12-31", c2, null);
  const r1 = run.slice(0, r2.length);
  const cut = jdnOf(W) - jdnOf(FROM);
  assert.deepEqual(r2.slice(0, cut).map((r) => r.dayId), r1.slice(0, cut).map((r) => r.dayId));
  assert.ok(r1.slice(0, cut).some((r) => r.dayId === victim), "it was shown before the withdrawal");
  assert.ok(!r2.slice(cut).some((r) => r.dayId === victim));
  assert.equal(isPublishedOn(victim, shift(W, -1), c2), true);
  assert.equal(isPublishedOn(victim, W, c2), false);
  // the gap still holds for everyone else
  const last = new Map();
  for (const r of r2) {
    if (r.kind !== "ordinary") continue;
    const j = jdnOf(r.date);
    if (last.has(r.dayId)) assert.ok(j - last.get(r.dayId) >= G);
    last.set(r.dayId, j);
  }
});

test("a withdrawn feast day loses its override", () => {
  const c2 = makeContent(RELEASE_COUNTS, { feasts: FEASTS, withdrawn: [{ id: "feast-march-saint", date: "2027-06-01" }] });
  c2.days.find((d) => d.id === "feast-march-saint").status = "withdrawn";
  assert.equal(dayFor("2027-03-04", c2, null).dayId, "feast-march-saint");
  const r = dayFor("2028-03-04", c2, null);
  assert.equal(r.kind, "ordinary");
  assert.ok(r.notes.some((n) => n.includes("march-saint")));
});

test("a withdrawn Holy Week or Pascha day falls back to step 3 with the Holy Week themes", () => {
  const c2 = makeContent(RELEASE_COUNTS, { feasts: FEASTS,
    withdrawn: [{ id: "holyweek-5", date: "2027-01-01" }, { id: "pascha", date: "2027-01-01" }] });
  for (const id of ["holyweek-5", "pascha"]) c2.days.find((d) => d.id === id).status = "withdrawn";
  const P = jdnOf(pascha(2027));
  const hw5 = dayFor(jdnToGregorian(P - 3), c2, null);
  assert.equal(hw5.kind, "ordinary");
  assert.equal(hw5.fallback, true);
  assert.ok(HOLY_WEEK_FALLBACK_THEMES.includes(c2.days.find((d) => d.id === hw5.dayId).theme));
  const pa = dayFor(jdnToGregorian(P), c2, null);
  assert.equal(pa.kind, "ordinary");
  assert.equal(pa.fallback, true);
  // 2026 is before the withdrawal: unchanged
  assert.equal(dayFor(pascha(2026), c2, null).dayId, "pascha");
  // seasons.json may override the fallback themes
  const c3 = { ...c2, seasons: { ...c2.seasons, "holy-week": ["stillness"] } };
  const hw5b = dayFor(jdnToGregorian(P - 3), c3, null);
  assert.equal(c3.days.find((d) => d.id === hw5b.dayId).theme, "stillness");
});

// --- pinning ---------------------------------------------------------------------

function memoryHistory() {
  const rows = new Map();
  return {
    rows,
    async get(date) { return rows.get(date) ?? null; },
    async put(row) {
      if (rows.has(row.date) && !row.replace) return rows.get(row.date);
      const r = { date: row.date, day_id: row.day_id };
      rows.set(row.date, r);
      return r;
    },
  };
}

test("todayDay pins the first render; later opens read it back even if content changes", async () => {
  const h = memoryHistory();
  const now = new Date(2026, 5, 10, 8, 30);
  const first = await todayDay({ now, content, scheduleState: null, history: h });
  assert.equal(first.pinned, false);
  assert.equal(h.rows.get("2026-06-10").day_id, first.dayId);
  // a deploy later that day adds days, which changes the computed day
  const c2 = release2();
  const c2day = dayFor("2026-06-10", c2, null).dayId;
  const again = await todayDay({ now: new Date(2026, 5, 10, 21, 0), content: c2, scheduleState: null, history: h });
  assert.equal(again.pinned, true);
  assert.equal(again.dayId, first.dayId);
  assert.ok(c2day === first.dayId || again.notes.some((n) => n.includes("pinned")));
});

test("a pinned day that is withdrawn is recomputed and re-pinned", async () => {
  const h = memoryHistory();
  const now = new Date(2026, 5, 10, 8, 30);
  const first = await todayDay({ now, content, scheduleState: null, history: h });
  const c2 = makeContent(RELEASE_COUNTS, { feasts: FEASTS, withdrawn: [{ id: first.dayId, date: "2026-06-10" }] });
  c2.days.find((d) => d.id === first.dayId).status = "withdrawn";
  const again = await todayDay({ now, content: c2, scheduleState: null, history: h });
  assert.equal(again.pinned, false);
  assert.notEqual(again.dayId, first.dayId);
  assert.equal(h.rows.get("2026-06-10").day_id, again.dayId);
});

test("pinDay records a notification's day only when no record exists", async () => {
  const h = memoryHistory();
  assert.deepEqual(await pinDay(h, "2026-06-11", "d-010"), { date: "2026-06-11", day_id: "d-010" });
  assert.deepEqual(await pinDay(h, "2026-06-11", "d-020"), { date: "2026-06-11", day_id: "d-010" });
  const t = await todayDay({ now: new Date(2026, 5, 11, 7), content, scheduleState: null, history: h });
  assert.equal(t.dayId, "d-010");
  assert.equal(t.pinned, true);
});

test("todayDay without a history store just computes", async () => {
  const t = await todayDay({ now: new Date(2026, 0, 1, 12), content, scheduleState: null });
  assert.equal(t.dayId, "d-106");
});

// --- time zones ------------------------------------------------------------------

test("nextMidnight is the start of the next local civil day", () => {
  const n = nextMidnight(new Date(2026, 11, 31, 23, 59, 59));
  assert.deepEqual([n.getFullYear(), n.getMonth(), n.getDate(), n.getHours(), n.getMinutes()], [2027, 0, 1, 0, 0]);
});

const TZ_SCRIPT = fileURLToPath(new URL("./schedule_tz_child.mjs", import.meta.url));
const ZONES = {
  "Pacific/Kiritimati": [],
  "America/Adak": ["2026-03-08", "2026-11-01"],
  "America/Santiago": ["2026-04-04", "2026-04-05", "2026-09-05", "2026-09-06"],
  "Asia/Kolkata": [],
};

for (const [tz, dstDays] of Object.entries(ZONES)) {
  test(`per-time-zone process: ${tz}`, () => {
    const res = spawnSync(process.execPath, [TZ_SCRIPT, JSON.stringify(dstDays)], {
      env: { ...process.env, TZ: tz }, encoding: "utf8",
    });
    assert.equal(res.status, 0, res.stderr);
    const out = JSON.parse(res.stdout);
    assert.equal(out.tz, tz);
    // the same local Y/M/D gives the same day in every zone (pure function of the date)
    for (const row of out.rows) {
      assert.equal(row.dayId, dayFor(row.localDate, contentNoFeasts, null).dayId, `${tz} ${row.localDate}`);
      assert.equal(row.nextLocalDate, shift(row.localDate, 1), `${tz} next midnight after ${row.instant}`);
      assert.ok(row.nextMidnightMs > row.instantMs);
      assert.equal(row.beforeNextLocalDate, row.localDate, `${tz}: the instant before next midnight is still today`);
      assert.ok(row.nextHour === 0 || row.nextHour === 1, `${tz}: ${row.nextHour}`); // 1 only when midnight is skipped
    }
    assert.ok(out.rows.length >= 8);
  });
}
