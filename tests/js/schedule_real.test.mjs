// The scheduler on the real content (content/ read from disk): season placement over
// whole years. Season-tagged days are preferred in their season and used out of season
// only as a last resort (no untagged day eligible). This test counts and reports the
// out-of-season placements per year, and checks that each one was a last resort.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { scheduleRange } from "../../app/js/core/schedule.js";
import { calendarDay, TAGGABLE_SEASONS, jdnOf } from "../../app/js/core/coptic.js";

const ROOT = fileURLToPath(new URL("../../content/", import.meta.url));
const read = (name, fallback) => (existsSync(ROOT + name) ? JSON.parse(readFileSync(ROOT + name, "utf8")) : fallback);
const days = readdirSync(ROOT + "days").filter((f) => f.endsWith(".json")).map((f) => read("days/" + f));
const content = {
  days,
  feasts: read("feasts.json", { feasts: [] }),
  seasons: read("seasons.json", { seasons: [] }),
  withdrawn: read("withdrawn.json", { withdrawn: [] }),
};
const state = read("schedule_state.json", { snapshots: [] });
const byId = new Map(days.map((d) => [d.id, d]));
const ordinary = days.filter((d) => d.kind === "ordinary" && d.status === "published");
const G = state.snapshots.length ? state.snapshots[state.snapshots.length - 1].G : ordinary.length - 20;

for (const year of [2027, 2028, 2029]) {
  test(`season placement in ${year}: out-of-season use of tagged days is a last resort`, () => {
    // Replay from the start so last-shown dates are real, then look at one year.
    const all = scheduleRange("2026-01-01", `${year}-12-31`, content, state);
    const last = new Map();
    let outOfSeason = 0;
    let inSeasonOrdinary = 0;
    let inSeasonTagged = 0;
    const examples = [];
    for (const r of all) {
      if (r.kind !== "ordinary") continue;
      const j = jdnOf(r.date);
      const d = byId.get(r.dayId);
      if (r.date.startsWith(String(year))) {
        const season = calendarDay(r.date).seasons.find((s) => TAGGABLE_SEASONS.includes(s));
        if (season) {
          inSeasonOrdinary++;
          if (d.seasons.includes(season)) inSeasonTagged++;
        }
        if (d.seasons.length > 0 && !(season && d.seasons.includes(season))) {
          outOfSeason++;
          if (examples.length < 5) examples.push(`${r.date} ${r.dayId} [${d.seasons.join(",")}]${season ? ` in ${season}` : ""}`);
          // Last resort: no untagged day was eligible under the gap.
          if (!season && !r.fallback) {
            const untaggedEligible = ordinary.filter((o) => o.seasons.length === 0 && (!last.has(o.id) || j - last.get(o.id) >= G));
            assert.equal(untaggedEligible.length, 0, `${r.date}: ${r.dayId} used out of season while ${untaggedEligible.length} untagged days were eligible`);
          }
        }
      }
      last.set(r.dayId, j);
    }
    const ordinaryInYear = all.filter((r) => r.kind === "ordinary" && r.date.startsWith(String(year))).length;
    console.log(`${year}: ${outOfSeason} of ${ordinaryInYear} ordinary placements are season-tagged days used out of their season` +
      `; in season, ${inSeasonTagged} of ${inSeasonOrdinary} days carried the season's tag` +
      (examples.length ? `\n  e.g. ${examples.join("\n       ")}` : ""));
    // With G = N - 20 every day returns about every 100-120 days, so a tagged day must also
    // be used outside its season; the out-of-season share must stay below the tagged share.
    const taggedShare = ordinary.filter((d) => d.seasons.length > 0).length / ordinary.length;
    console.log(`  (${Math.round(taggedShare * 100)}% of the ${ordinary.length} ordinary days are season-tagged; G = ${G})`);
    assert.ok(outOfSeason / ordinaryInYear < taggedShare, `out-of-season share ${outOfSeason}/${ordinaryInYear} is not below the tagged share`);
  });
}
