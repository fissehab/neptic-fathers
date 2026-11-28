# Debate Round 2: Architect's Final Positions

This covers only the points that are still open. Everything else stands as agreed in round 1.

## 1. Eight-word incipits vs the 12-word leak guard: no conflict, both stay

The two limits do different jobs:
- The incipit cap (8 words or fewer) is a content rule.
- The leak guard catches accidental copies of 12 or more words.

An 8-word incipit can never trip a 12-word guard, so the guard needs no exception list.

**Rules:**
- A CI lint checks the incipit cap and fails any incipit in `rejected_passages.md` longer than 8 words.
- Incipits are copyrighted words in a public file, so `copyright_budget.py` counts them toward each book's 2.0% cap.
- If a book would exceed the cap, its rejected entries fall back to locator only. The build applies this fallback automatically, and the report says when it happened.

## 2. `404.html` with `<base>` vs per-route shells: agreed, both

This matches 02's §3.
- Every enumerable route gets a real `index.html`, so a reload or a bookmark never returns a 404.
- Query routes are real pages: `/search/?q=` and `/ask/?q=`.
- `404.html` handles only unknown paths. It is the same shell, renders "This page isn't here", and never redirects silently.
- All shells use `<base href="/neptic-fathers/">` (so the CSP allows `base-uri 'self'`) and register `/neptic-fathers/sw.js`.
- I adopt 02's route list, including `/notebook/…`, `/explore/` and `/lives/`.

## 3. Storage names: one stem, `neptic-fathers`

I concede `neptic-` and drop `nf:` too, so that one stem covers everything. It is unambiguous on the shared `fissehab.github.io` origin:

| Store | Name |
|---|---|
| IndexedDB | `neptic-fathers` (stores: journal, favorites, history, paths) |
| localStorage | keys `neptic-fathers:theme`, `neptic-fathers:textSize`, `neptic-fathers:voice`… |
| Caches | `neptic-fathers-shell-<version>`, `neptic-fathers-data-<h8>`, `neptic-fathers-audio-v1` |

- **Erase all** and the service worker's `activate` cleanup touch only names that start with `neptic-fathers`.
- A test asserts that no other key or cache name is used.

## 4. Journal import merges: concede to 02

**Merge rules:**
- Merge by ID. Entries carry a UUID and an `updatedAt` timestamp.
- Identical content is de-duplicated.
- If the same ID has different text, both entries are kept and the imported one is labelled "(from backup)".
- Favorites and history are combined.
- For a path position, the copy with the later `updatedAt` wins.
- Nothing is ever overwritten silently.

**Safety:** the importer validates against `schema/backup.schema.json` and refuses unknown versions. It writes in a single IndexedDB transaction, so a failed import changes nothing.

## 5. Precache size with the reduced fonts

I withdraw my 1.1 MB raise and adopt 02's three subset faces, about 150 KB in total. Budgets are measured as transfer size, because the Cache API stores bodies decompressed:

| Item | Budget (transfer size) |
|---|---|
| Shell (HTML, CSS, JS) | ≤ 120 KB gz |
| Fonts | ≤ 150 KB |
| Data | ≤ 350 KB gz |
| Icons | ≤ 40 KB |
| **Total first install** | **≤ 700 KB, failing above 750 KB** |
| Stored on the device | ≤ 2.5 MB, reported |

If the fonts exceed their budget, Literata italic leaves the precache and loads lazily, with a synthetic italic offline. Cards never need it. `make check` enforces all of these limits.

## 6. Keeping today's lesson fixed: a pure function plus a history wrapper

```
lessonFor(localDate, content)          pure, stateless: precedence + rotation
todayLesson(localDate, content, db):
  rec = db.history.get(YYYY-MM-DD)
  if rec and rec.lesson_id exists and is not withdrawn → return rec
  pick = lessonFor(localDate, content)
  db.history.put({date, lesson_id: pick.id, reason: pick.reason, shownAt})
  return pick
```

- **The record is written when the lesson renders**, not on every computation.
- **`lessonFor` remains the only selection logic.** Tests, the calendar preview of future days and the proposed push worker call it directly.
- **The service worker reads the same `history` store directly** when it builds a periodic-sync notification. IndexedDB is available in workers, so the round-1 `neptic-state` cache mirror is dropped. If the store has no record for today, the worker uses `lessonFor` and writes the record.
- **A notification tap for a lesson** records that lesson as today's, if today has no record yet.
- **Known leftover case:** a stateless push server can name a different lesson from one already shown on the device, if the content changed that day. The tap then opens the named lesson, and Today keeps its record. This is recorded in DESIGN.md.
