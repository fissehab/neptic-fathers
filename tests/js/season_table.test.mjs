// Snapshot test for docs/season_table_2025_2035.md (DESIGN §3.8, §6).
// If content or the calendar changed on purpose: node tests/js/season_table.mjs --write
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderSeasonTable, loadRepoContent, TABLE_PATH } from "./season_table.mjs";
import { makeContent, RELEASE_COUNTS } from "./schedule_fixture.mjs";

test("docs/season_table_2025_2035.md matches the generated table", () => {
  const committed = readFileSync(TABLE_PATH, "utf8");
  const generated = renderSeasonTable(loadRepoContent());
  if (committed !== generated) {
    const a = committed.split("\n");
    const b = generated.split("\n");
    const i = a.findIndex((line, k) => line !== b[k]);
    assert.fail(`season table is stale at line ${i + 1}:\n  committed: ${a[i]}\n  generated: ${b[i]}\n` +
      "Regenerate with: node tests/js/season_table.mjs --write");
  }
});

test("the table covers every date 2025-2035 and its seasonal anchors", () => {
  const t = readFileSync(TABLE_PATH, "utf8");
  const dates = t.match(/^\| \d{4}-\d{2}-\d{2} \|/gm) || [];
  assert.equal(dates.length, 4017); // 2025-01-01 .. 2035-12-31
  assert.match(t, /\| 2026 \| 2026-02-02 – 2026-02-04 \| 2026-02-16 – 2026-04-04 \| 2026-04-05 \| \*\*2026-04-12\*\* \| 2026-05-31 \| 2026-06-01 – 2026-07-11 \|/);
  assert.match(t, /\| 2026-01-07 \| Wed \| 29 Koiahk 1742 \| \*\*Nativity\*\* \|/);
  assert.match(t, /\| 2028-01-07 \| Fri \| 28 Koiahk 1744 \| \*\*Nativity\*\* \|/);
});

test("the renderer schedules synthetic content deterministically", () => {
  const content = makeContent(RELEASE_COUNTS, {});
  const a = renderSeasonTable({ content, scheduleState: { snapshots: [] } });
  const b = renderSeasonTable({ content: makeContent(RELEASE_COUNTS, {}), scheduleState: { snapshots: [] } });
  assert.equal(a, b);
  assert.match(a, /\| 2026-01-01 \| Thu \| 23 Koiahk 1742 \| Nativity Fast \|  \| `d-106` \|/);
  assert.match(a, /\| 2026-04-12 \| Sun \| [^|]+ \| \*\*Pascha\*\* \|  \| `pascha` \|/);
  assert.match(a, /\| 2025-06-01 \| Sun \| [^|]+ \| [^|]* \|  \| — \|/); // before the schedule starts
});
