// Multi-release replay (DESIGN §5.10 "Release snapshots"). Synthetic content only.
//
// Three releases on top of the base snapshot: one adds days (some season-tagged, some
// whose day_theme alone fits a season), one withdraws days and adds others, one adds
// days again. At every release the dates already shown must replay exactly, and no
// ordinary day may return sooner than the gap G in force on the date it returns.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSnapshot, scheduleRange, GAP_MARGIN } from "../../app/js/core/schedule.js";
import { isoDate, jdnOf, jdnToGregorian } from "../../app/js/core/coptic.js";
import { makeContent, RELEASE_COUNTS, synthFeast } from "./schedule_fixture.mjs";

const shift = (date, n) => isoDate(jdnToGregorian(jdnOf(date) + n));
const FEASTS = [synthFeast("lent-saint", 7, 15), synthFeast("january-saint", 5, 22)];

/** Release content: the base days plus `extra` new days per season, minus `withdrawn`. */
function releaseContent(extra, withdrawn = []) {
  const base = makeContent(RELEASE_COUNTS, { feasts: FEASTS });
  const more = makeContent(extra, { reserved: false, prefix: "n" });
  // New days get distinct ids per release batch, so give each batch its own prefix.
  const days = [...base.days, ...more.days];
  for (const w of withdrawn) {
    const d = days.find((x) => x.id === w.id);
    d.status = "withdrawn";
  }
  return { ...base, days, withdrawn };
}

function check(name, releases) {
  test(name, () => {
    let state = { snapshots: [] };
    const snaps = [];
    let prevContent = null;
    for (const rel of releases) {
      const s = buildSnapshot(rel.eff, rel.content, state, `hash-${rel.eff}`);
      // The roster stores day_theme, so the replay of this segment is self-contained.
      for (const r of s.roster) assert.ok("day_theme" in r, `${r.day_id}: roster lacks day_theme`);
      const next = { snapshots: [...state.snapshots, s] };
      if (prevContent) {
        // What readers saw under the previous release is replayed exactly.
        const end = shift(rel.eff, -1);
        const seen = scheduleRange("2026-01-01", end, prevContent, state).map((r) => r.dayId);
        const replay = scheduleRange("2026-01-01", end, rel.content, next).map((r) => r.dayId);
        const diff = seen.findIndex((d, i) => d !== replay[i]);
        assert.equal(diff, -1, `release ${rel.eff}: ${diff === -1 ? "" : shift("2026-01-01", diff)} changed`);
      }
      state = next;
      snaps.push(s);
      prevContent = rel.content;
    }
    // Gap: every repeat respects the G in force on the date the day returns.
    const final = releases[releases.length - 1].content;
    const all = scheduleRange("2026-01-01", "2032-12-31", final, state);
    const gOn = (date) => { let g = snaps[0].G; for (const s of snaps) if (s.effective_date <= date) g = s.G; return g; };
    const last = new Map();
    let minGap = Infinity;
    for (const r of all) {
      if (r.kind !== "ordinary") continue;
      const j = jdnOf(r.date);
      if (last.has(r.dayId)) {
        const gap = j - last.get(r.dayId);
        minGap = Math.min(minGap, gap);
        assert.ok(gap >= gOn(r.date), `${r.dayId} returned after ${gap} days on ${r.date} (G ${gOn(r.date)})`);
      }
      last.set(r.dayId, j);
      // A withdrawn day never appears on or after its withdrawal.
      for (const w of final.withdrawn) assert.ok(!(r.dayId === w.id && r.date >= w.date), `${w.id} shown on ${r.date}`);
    }
    assert.ok(minGap >= Math.min(...snaps.map((s) => s.G)));
  });
}

const BASE = makeContent(RELEASE_COUNTS, { feasts: FEASTS });
const N0 = BASE.days.filter((d) => d.kind === "ordinary").length;

check("releases that add days keep the past and the gap", [
  { eff: "2026-01-01", content: BASE },
  { eff: "2027-01-20", content: releaseContent({ untagged: 4, "great-lent": 6 }) }, // just before Lent 2027
  { eff: "2028-02-10", content: releaseContent({ untagged: 10, "great-lent": 6, paschal: 4 }) },
]);

check("releases that withdraw days and add others keep the past and the gap", [
  { eff: "2026-01-01", content: BASE },
  { eff: "2026-11-30", content: releaseContent({ untagged: 3, "nativity-fast": 4 }) },
  { eff: "2027-03-15", content: releaseContent({ untagged: 3, "nativity-fast": 4 }, [
    { id: "d-002", date: "2027-03-15" }, { id: "d-070", date: "2027-03-15" }, { id: "d-095", date: "2027-03-15" },
  ]) },
  { eff: "2027-09-01", content: releaseContent({ untagged: 8, "nativity-fast": 4, "apostles-fast": 2 }, [
    { id: "d-002", date: "2027-03-15" }, { id: "d-070", date: "2027-03-15" }, { id: "d-095", date: "2027-03-15" },
    { id: "n-003", date: "2027-09-01" },
  ]) },
]);

test("a snapshot written without day_theme (legacy) replays with the day records' day_theme", () => {
  const s1 = buildSnapshot("2026-01-01", BASE, { snapshots: [] }, "h1");
  const legacy = { ...s1, roster: s1.roster.map(({ day_theme, ...r }) => r) };
  const c2 = releaseContent({ untagged: 4, "great-lent": 6 });
  const eff = "2027-01-20";
  const a = { snapshots: [s1, buildSnapshot(eff, c2, { snapshots: [s1] }, "h2")] };
  const b = { snapshots: [legacy, buildSnapshot(eff, c2, { snapshots: [legacy] }, "h2")] };
  assert.deepEqual(b.snapshots[1].last_shown, a.snapshots[1].last_shown);
  const ra = scheduleRange("2026-01-01", "2028-12-31", c2, a).map((r) => r.dayId);
  const rb = scheduleRange("2026-01-01", "2028-12-31", c2, b).map((r) => r.dayId);
  assert.deepEqual(rb, ra);
  assert.equal(a.snapshots[1].G, N0 + 10 - GAP_MARGIN);
});
