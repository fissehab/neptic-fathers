// Addendum F: settings defaults. Sunset-to-sunrise evening theme from the time
// zone only, the device's text size on first run, one piece of guidance a day,
// and the reading-position LRU.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { sunTimes, eveningWindow, locate, zoneCount, FALLBACK } from "../../app/js/core/sun.js";
import * as settings from "../../app/js/store/settings.js";
import { osTextSize, checkOsTextSize } from "../../app/js/ui/theme.js";
import * as guide from "../../app/js/ui/guide.js";
import { savePosition, positionOf, LRU_SIZE } from "../../app/js/ui/readpos.js";

function memoryStorage() {
  const m = new Map();
  return {
    get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m,
  };
}
beforeEach(() => settings.setStorage(memoryStorage()));

const hm = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
const near = (actual, expected, label, tol = 12) => assert.ok(Math.abs(actual - hm(expected)) <= tol, `${label}: ${actual} vs ${expected}`);

// Published sunrise and sunset (timeanddate.com, 2026), local clock time; ±12 min
// covers the representative city and the approximation.
const CASES = [
  ["Europe/London", 5, 60, "04:43", "21:21"], ["Europe/London", 11, 0, "08:04", "15:54"],
  ["America/New_York", 5, -240, "05:25", "20:31"], ["America/New_York", 11, -300, "07:17", "16:32"],
  ["Australia/Sydney", 5, 600, "07:00", "16:54"], ["Australia/Sydney", 11, 660, "05:42", "20:05"],
  ["Africa/Addis_Ababa", 5, 180, "06:07", "18:47"], ["Africa/Addis_Ababa", 11, 180, "06:35", "18:10"],
  ["Africa/Cairo", 5, 180, "05:54", "19:59"], ["Africa/Cairo", 11, 120, "06:47", "16:59"],
  ["Atlantic/Reykjavik", 11, 0, "11:22", "15:30"],
];

for (const [zone, month, offset, rise, set] of CASES) {
  test(`sun times: ${zone} ${month === 5 ? "June" : "December"}`, () => {
    const { lat, lon, approx } = locate(zone, offset);
    assert.equal(approx, false);
    const t = sunTimes(2026, month, 21, lat, lon, offset);
    near(t.rise, rise, `${zone} sunrise`);
    near(t.set, set, `${zone} sunset`);
  });
}

test("the evening window: sunset to sunrise, clamped; Reykjavik's white night and polar day and night fall back to 19:00-06:00", () => {
  const london = eveningWindow(2026, 5, 21, "Europe/London", 60);
  near(london.set, "21:21", "London summer evening");
  near(london.rise, "04:43", "London summer morning");
  const sydneyWinter = eveningWindow(2026, 5, 21, "Australia/Sydney", 600);
  near(sydneyWinter.set, "16:54", "Sydney June evening");
  const reyWinter = eveningWindow(2026, 11, 21, "Atlantic/Reykjavik", 0);
  assert.equal(reyWinter.rise, 9 * 60 + 30, "a very late sunrise is clamped");
  near(reyWinter.set, "15:30", "Reykjavik December evening");
  const reySummer = eveningWindow(2026, 5, 21, "Atlantic/Reykjavik", 0);
  assert.deepEqual([reySummer.set, reySummer.rise, reySummer.fallback], [FALLBACK.set, FALLBACK.rise, true]);
  for (const month of [5, 11]) {
    assert.equal(sunTimes(2026, month, 21, 78.2, 15.6, 60), null, "polar day / night");
    const w = eveningWindow(2026, month, 21, "Arctic/Longyearbyen", month === 5 ? 120 : 60);
    assert.deepEqual([w.set, w.rise, w.fallback], [19 * 60, 6 * 60, true]);
  }
});

test("zones: a table of well over 120 zones; unknown zones use the offset and the hemisphere from the name", () => {
  assert.ok(zoneCount() >= 120, String(zoneCount()));
  assert.deepEqual(locate("Pacific/Nowhere", -600), { lat: 40, lon: -150, approx: true });
  assert.deepEqual(locate("Australia/Eucla", 525), { lat: -40, lon: 131.25, approx: true });
  assert.equal(locate("America/Argentina/Salta", -180).lat, -40);
  assert.equal(locate(null, 0).lon, 0);
});

test("auto theme: evening from the cached window, dark systems stay dark, boundaries follow the sun", () => {
  const s = { theme: "auto", eveningTheme: "sepia" };
  const win = { set: hm("16:30"), rise: hm("07:50") };
  assert.equal(settings.resolveTheme(s, new Date(2026, 11, 1, 16, 29), false, win), "light");
  assert.equal(settings.resolveTheme(s, new Date(2026, 11, 1, 16, 30), false, win), "sepia");
  assert.equal(settings.resolveTheme(s, new Date(2026, 11, 2, 7, 49), false, win), "sepia");
  assert.equal(settings.resolveTheme(s, new Date(2026, 11, 2, 7, 50), false, win), "light");
  assert.equal(settings.resolveTheme(s, new Date(2026, 11, 1, 12, 0), true, win), "dark");
  assert.equal(settings.resolveTheme(s, new Date(2026, 11, 1, 20, 0), true, win), "dark");
  assert.equal(settings.resolveTheme({ ...s, eveningTheme: "off" }, new Date(2026, 11, 1, 20, 0), false, win), "light");
  assert.deepEqual(settings.nextBoundary(new Date(2026, 11, 1, 12, 0), win), new Date(2026, 11, 1, 16, 30));
  assert.deepEqual(settings.nextBoundary(new Date(2026, 11, 1, 18, 0), win), new Date(2026, 11, 2, 7, 50));
  assert.deepEqual(settings.nextBoundary(new Date(2026, 11, 1, 5, 0), win), new Date(2026, 11, 1, 7, 50));
  // no window, or a broken one: 19:00-06:00
  assert.equal(settings.isEvening(new Date(2026, 11, 1, 19, 0)), true);
  assert.equal(settings.isEvening(new Date(2026, 11, 1, 18, 59), { set: 5, rise: 900 }), false);
});

test("the device's text size, first run only, never over an explicit choice", () => {
  assert.equal(osTextSize(16), null);
  assert.equal(osTextSize(18), 112.5);
  assert.equal(osTextSize(20), 125);
  assert.equal(osTextSize(24), 125);
  // a large browser default: 125 %, sizes made absolute
  assert.equal(checkOsTextSize(() => ({ rem: 20, body: 20 })), 125);
  assert.equal(settings.get("textSize"), 125);
  assert.equal(settings.readRaw("osText"), true);
  // checked once: a later, different reading changes nothing
  assert.equal(checkOsTextSize(() => ({ rem: 18, body: 18 })), null);
  assert.equal(settings.get("textSize"), 125);
  // iOS Dynamic Type (17 px is the default body size there)
  settings.setStorage(memoryStorage());
  assert.equal(checkOsTextSize(() => ({ rem: 16, body: 19.5 })), 112.5);
  assert.equal(settings.readRaw("osText"), null, "the rem is 16 px, so percentages stay");
  // the default size: nothing changes
  settings.setStorage(memoryStorage());
  assert.equal(checkOsTextSize(() => ({ rem: 16, body: 16 })), null);
  assert.equal(settings.get("textSize"), 100);
  // an explicit choice is never overridden
  settings.setStorage(memoryStorage());
  settings.set("textSize", 87.5);
  assert.equal(checkOsTextSize(() => ({ rem: 22, body: 22 })), null);
  assert.equal(settings.get("textSize"), 87.5);
});

test("a quieter first week: one piece of guidance a day, each once, the rest queued", () => {
  const day1 = new Date(2026, 10, 28, 9), day1late = new Date(2026, 10, 28, 21), day2 = new Date(2026, 10, 29, 9), day3 = new Date(2026, 10, 30, 9);
  assert.equal(guide.claim("intro", day1), true);
  assert.equal(guide.claim("intro", day1late), true, "it may re-render the same day");
  assert.equal(guide.claim("offline", day1late), false, "queued: one a day");
  assert.equal(guide.claim("install", day1late), false);
  assert.equal(guide.claim("offline", day2), true);
  assert.equal(guide.claim("install", day2), false);
  assert.equal(guide.claim("intro", day2), false, "shown once, ever");
  assert.equal(guide.claim("install", day3), true);
  assert.equal(guide.wasShown("install"), true);
});

test("reading position: per day, the last 10 days, nothing for a day never read", () => {
  assert.equal(positionOf("humility-01"), null);
  savePosition("humility-01", 812.4);
  assert.equal(positionOf("humility-01"), 812);
  for (let i = 0; i < LRU_SIZE; i++) savePosition(`d-${i}`, i * 10);
  assert.equal(positionOf("humility-01"), null, "dropped from the LRU after 10 newer days");
  assert.equal(positionOf("d-9"), 90);
  assert.equal(settings.readRaw("readpos").length, LRU_SIZE);
  savePosition("d-0", 5);
  assert.deepEqual(settings.readRaw("readpos")[0], ["d-0", 5]);
});
