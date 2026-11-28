// Child process for the per-time-zone scheduler test. Run with TZ set.
// Prints, for a set of instants, the local civil date, the day dayFor gives,
// and the properties of nextMidnight, as JSON.
import { todayDay, nextMidnight } from "../../app/js/core/schedule.js";
import { isoDate } from "../../app/js/core/coptic.js";
import { makeContent, RELEASE_COUNTS } from "./schedule_fixture.mjs";

const dstDays = JSON.parse(process.argv[2] || "[]");
const content = makeContent(RELEASE_COUNTS, {});

// Instants spread over the year, plus every hour of each DST-change day (local).
const instants = [];
for (const s of ["2026-01-01T00:30:00Z", "2026-01-01T13:59:00Z", "2026-03-15T10:00:00Z", "2026-06-30T23:59:59Z",
  "2026-07-01T00:00:00Z", "2026-10-10T11:11:00Z", "2026-12-31T10:00:00Z", "2026-12-31T23:30:00Z"]) {
  instants.push(new Date(s));
}
for (const d of dstDays) {
  const [y, m, dd] = d.split("-").map(Number);
  for (let h = 0; h < 24; h += 1) instants.push(new Date(y, m - 1, dd, h, 15));
}

const rows = [];
for (const instant of instants) {
  const t = await todayDay({ now: instant, content, scheduleState: null });
  const nm = nextMidnight(instant);
  rows.push({
    instant: instant.toISOString(),
    instantMs: instant.getTime(),
    localDate: isoDate(instant),
    dayId: t.dayId,
    nextMidnightMs: nm.getTime(),
    nextLocalDate: isoDate(nm),
    nextHour: nm.getHours(),
    beforeNextLocalDate: isoDate(new Date(nm.getTime() - 1)),
  });
}
process.stdout.write(JSON.stringify({ tz: process.env.TZ, rows }));
