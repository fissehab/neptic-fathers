# Revision 2, Debate Round 2: Architect

This covers only the points that are still open.

## 1. Reading-time window: concede

I adopt content's arithmetic. A day runs **450–700 words**, made of:

| Part | Words |
|---|---|
| Sayings | 90–210 |
| Context | 60–120 |
| Meditation | **200–300** |
| Question | 10–25 |

`lint_days.py` enforces the word ranges, not a time.

The own-words rule (at least 1.5 × the copyrighted words) still applies on top. A day with 210 copyrighted words therefore needs at least 315 words of our own. The lint reports both checks side by side, so curation sees the conflict early.

## 2. Chryssavgis translations: concede, with two automated checks

Accepted: **at most 8 Chryssavgis sayings, at most 4 of them Zosimas.** Each must be:
- absent from every primary book;
- set off as a quotation in his text;
- confirmed against the page by the Reviewer;
- never a feast core.

Each carries a `source_note`.

**Automated checks:**
- `verify_quotes.py` also runs an 8-word shingle search across the other 16 corpora and fails the saying on any hit. This catches only identical wording, so different translations of one saying still need the Reviewer's check against Ward's Abba index.
- The ledger reports a Chryssavgis row and a Zosimas-section row.

## 3. ID grammar: concede to content's table

There is one grammar. The regex `^[a-z0-9]+(-[a-z0-9]+)+$`, at most 40 characters, three-digit zero padding and the `-b`/`-c` suffixes are unchanged.

**Content's table, as adopted:**
- `sdf-poemen-021`, `ladder-s25-003`, `isaac-h064-012`, `phil1-hesychios-watch-005`, `conf-01-007`, `mac-h15-020`
- `silouan-p301`, `mtp-p199`, `shen-<rep|spm|dw|disc|thx>-p<nnn>`, `chry-p<nnn>`
- days: `<primary-theme>-<nn>`, `feast-<saint-id>`, **`holy-week-<n>`**, `pascha`

**Added for books 15–17:**
- `shen-faith-p<nnn>`
- `arena-c<nn>-p<nnn>` (chapter plus PDF page)
- `uw<part>-c<nn>-p<nnn>`, e.g. `uw1-c13-p060`

My `ward-`, `holyweek-` and `cassian-conf-` forms are withdrawn. The schema and `works.json` carry these patterns per work, and the build rejects any ID that does not match its work's pattern.

## 4. Journal for recurring days: accept the UI model

- **Storage:** the IndexedDB `journal` store keeps each entry under a UUID, with a unique compound index on `[day_id, local_date]` and an index on `day_id` for "Earlier reflections on this day".
- **Favorites:** stored as `{kind: "day" | "saying", id}`, one per item.
- **History:** one row per local date.
- **Backup:** export and import still merge by UUID. Two entries with the same `[day_id, local_date]` are both kept, the imported one labelled "(from backup)".

## 5. Descriptor fields: accept

- **New fields in `saints.json`:** `descriptor` (at most 48 characters) and `descriptor_short` (at most 12), written by content.
- **Check:** every credited Father, and every speaker, needs both fields, or the schema check fails.
- **Display only:** the `tradition` enum stays for balance checks and is never displayed.
- **Listen** reads the name line only.

## 6. A day withdrawn after review

**Withdrawal takes effect on the deploy date,** not the snapshot's effective date. `withdrawn.json` is part of content, and `dayFor` excludes withdrawn IDs for every date from that deploy onward. Replays of older snapshots still include the day, because they reproduce what readers actually saw.

**If today's pinned day is withdrawn,** it is recomputed: the scheduler skips the day and the next eligible one is shown. Its tombstone pages stay at `/d/<id>/` and `/s/<id>/`.

**Effect on the gap:** removing a day changes nobody else's `last_shown`. G is recomputed from the current N_o, so the guarantee is "every showing is at least the N_o − 20 in force at that time". Tests cover this.

**The day's two other sayings** return to the reserve. A recomposed day gets a new ID and enters with `last_shown = null`.

**A withdrawn feast day:** `feasts.json` moves that saint to `no-qualifying-set` until a new feast day passes review. Meanwhile there is no override on the feast.

**A withdrawn Holy Week or Pascha day blocks the next release:** the build gate requires all 7 Holy Week days plus Pascha. Between releases the slot falls back to step 3 of the scheduler, using the Holy Week theme list (the Cross, humility, watchfulness).
