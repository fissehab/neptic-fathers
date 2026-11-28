# Debate Round 2: Content Designer

This covers only the points that are still open after `round1_uiux.md` and `round1_architecture.md`.

## 1. ID format: final

An id is derived from the native locator. It never contains a theme, because themes may change and ids may not. So I reject 03's `isaac-h64-humility-1`.

Pattern: `<saint>-<work-locator>` (regex `^[a-z]+(-[a-z0-9]+)+$`). A `-b` suffix is added only if two excerpts start in the same numbered text.

| Book | Example | Meaning |
|---|---|---|
| Philokalia | `hesychios-watchfulness-5` | saint, work short name, text number |
| Ladder | `climacus-s25-3` | Step 25, paragraph 3 |
| Isaac | `isaac-h64-12` | Homily 64, paragraph 12 |
| Matthew the Poor | `matthew-c10-p199` | chapter 10, printed page (he has no paragraph numbers) |

Ids are assigned once and frozen, even if the locator is later corrected. A commentary quote gets `<lesson-id>-c1`.

## 2. Schema field names: I concede to 03 where the fields are equivalent

I adopt these field names from 03:

- `saint`, `work`, `translation`
- `ref{kind, number, label}`
- `excerpt{text, page{printed, printed_end, pdf}, ocr_corrections}`
- `context_note`
- `meditation{paragraphs, scripture[], fathers[]}`
- `question`
- `seasons`
- `audio{quote, full}`

These additions are still required:

- **`ref.volume` and `ref.paragraph`.** Needed for the Philokalia, Ladder and Isaac citations.
- **`excerpt.ocr`** (bool).
- **`speaker`.** This replaces 01's `quoted_in`, for an Abba as recounted.
- **Themes.** `themes` stays a flat array, and its **first element is the primary theme**. A separate `subthemes[]` holds the passion and virtue ids.
- **Scores.** Each criterion becomes `{curator, reviewer, curator_why, reviewer_why}`. The spec wants a justification from each judge, and 03 has only one `why`.
- **Review.** `review{selection:{curator, reviewer, reason, date}, theology:{verdict, notes, date}, priest:"awaiting"}`.
- **Scripture `ref`.** It uses traditional LXX numbering, `"Ps 50:17"`; 03's example `50:19` is the file number and should be corrected. It also carries `allusion_keywords`, and the verifier derives the file and KJV numbers from `psalm_map.json`.
- **Optional `title`.** Our own words, never shown in quotation marks.

## 3. Reading paths: final

Six paths, built only from lessons that have passed review:

| Path | Lessons | Release gate |
|---|---|---|
| Seven Days on Humility | 7 | required |
| Beginning the Ladder | 10 | required |
| Watchfulness and the Thoughts | 10 | required |
| Lenten Path of Repentance | 14 | required |
| The Jesus Prayer | 7 | ships if its lessons pass; also feeds prayer mode |
| Stillness | 7 | ships if its lessons pass |

## 4. Great Lent pool: settled at 30 or more

- Holy Week has its own pool of 7 or more lessons, mapped one to each day by position, Palm Sunday to Holy Saturday.
- The Fast of Nineveh reuses the Lenten pool.
- The Paschal pool is 15 or more, the Nativity Fast 12 or more, and the Apostles' Fast 8 or more.

## 5. The 2.5× own-words rule: accepted, and defined precisely

"Our own words" means the context note plus the meditation plus the question. Titles do not count. With the meditation capped at 250 words, this pushes excerpts toward 80 words or fewer. The budget checker enforces it per lesson.

## 6. Glossary and lives: scope

- **Glossary.** About 40 terms, 30–60 words each, in our own words, each with a pronunciation entry. A build check fails if a term appears in no lesson, commentary or prayer-mode text. In-page anchors use `/glossary/#term`.
- **Lives.**
  - Every saint with at least one lesson gets 120–200 words.
  - Each speaker as recounted (Abba Moses, Serapion, Apollos, Arsenios) gets a short note of 80 words or fewer, attached to the host saint's page and not given a feast.
  - Lives are written from general historical knowledge. They do not paraphrase the translators' introductions, they state uncertain dates as uncertain, and they show a feast only when the calendar team has verified it.
  - The Theological Reviewer checks the lives as well.
