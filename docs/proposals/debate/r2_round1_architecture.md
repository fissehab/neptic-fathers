# Revision 2, Debate Round 1: Architect

This responds to 01, 02 and 04 (Revision 2). Item numbers refer to 04. Anything not mentioned here stands as written in 03 Revision 2.

## 1. Scheduler (items 8, 12, 24): final

**Gap and epoch:**
- **G = N_o − 20.** N_o is the number of ordinary days. Accepted from 04. With ~130 ordinary days, each returns about every 4 months and the schedule is close to a full pass.
- **Why the pool is never empty:** at most G distinct days were shown in the last G days, and N_o > G, so at least 20 days are always eligible.
- **One epoch: 2026-01-01.** 01's 11 Sep 2026 is rejected.

**Committed state, so new content never brings a day back early:**
- The build writes `content/schedule_state.json`, an append-only list of snapshots: `{effective_date, content_hash, roster: [{day_id, seasons, theme}], last_shown: {day_id: date}}`.
- `effective_date` is the deploy date (UTC) + 2 days, so no time zone is already on that date.
- At release k, the build takes snapshot k−1 and simulates it with that snapshot's roster up to `effective_date_k`. This replays exactly what readers saw. The resulting `last_shown` dates become snapshot k.
- `dayFor(d)` starts from the latest snapshot with `effective_date ≤ d`. It simulates forward with that snapshot's roster for dates before the next snapshot, and with the current content after it.
- **Effect on existing days:** they keep their last-shown dates, so they can never return sooner than G.
- **New days** enter with `last_shown = null`, which counts as oldest, so they appear from `effective_date` onward.
- **Withdrawn days** simply drop out.
- It is still a pure function of (date, committed content), the same in the app, the service worker and the tests. Today stays pinned in history, as before.

**How the reserved days interact with the gap:**
- **Feast, Holy Week and Pascha days** are reserved and exclusive. They sit outside the gap pool and never touch `last_shown`; their sayings appear once a year.
- **Collisions:** a feast that falls in Holy Week or on Pascha is skipped that year. Two feasts on one date: a fixed order picks one, and the other is skipped. Every skip is logged. A feast inside Great Lent wins over the season.
- **Seasons only choose among eligible days.** First season-tagged days, then ordinary days whose theme fits the season, then any eligible day. They never override G.
- **Trade-off, accepted:** with only about 20 days eligible at any moment, how well a season is served depends on the theme spread. The 2025–2035 table reports the season-fit share for each season. It is a report, not a gate.
- **Curation order:** feasts and Holy Week first, then season-tagged days, then ordinary days. Feast sets are capped at 20.
- **Tests:**
  - the minimum gap of N_o − 20 holds over 2026–2060;
  - replaying across two synthetic releases never shortens a gap;
  - every collision rule, including a feast in Great Lent;
  - feasts before and after 29 February in years that begin on 12 September.

## 2. Quotation ledger (items 4, 9, 10): final

**What it counts:**
- Rejected entries carry **no text**: only the locator, the offset hash and the reason code. So the ledger counts sayings plus commentary quotations, and nothing else.
- Commentary quotations are saying records with `use: "commentary"` and id `<day-id>-c1`. They are verified and ledgered, and have no URL.
- **Surfaces:** cards, share pages, OG images, share text and notifications must reuse spans already counted. A build test asserts this.

**Where the numbers come from:**
- **Body words** come only from `book_stats.json`. This settles the 12.8k vs 11.5k disagreement.
- Zosimas is also reported as a share of his section alone.

**Caps:**
- Copyrighted books: fail above 2%.
- Each Shenouda book has its own cap. *Thanksgiving* and *Discipleship* get at most 4 sayings each.
- Ward: at most 4 sayings per Abba (6 for Anthony and Poemen), never consecutive numbers.

**Own words (item 9):** for each day, our words (context, meditation and question) must be at least 1.5 × the **copyrighted** words quoted that day. Public-domain words are excluded.

**Reading time:** corrected to 550–1,300 words. My earlier 450 was wrong.

**Report file:** `docs/quotation_totals.md` (01's `copyright_report.md` is dropped).

## 3. Saints registry and canonical IDs (item 13): accepted

`content/saints.json` holds one record per person:
- `id`, `display`, `honorific`
- `aliases` (Ward, Greek and Coptic forms, e.g. Poemen / Pimen / Anba Bimen)
- `era`, `tradition_bucket`, `modern`
- `church_status`
- `feast_core_allowed`
- `identity_note`

**Separations and mergers:**
- `isaac-kellia` ≠ `isaac-syrian`.
- Ward's Cassian → `john-cassian`, one Father, counted as one.
- `moses-black` (Ward) ≠ `moses-cassian`. The latter has an uncertain identity and `feast_core_allowed: false`.
- `macarius-great` (Ward) ≠ `pseudo-macarius` (Mason and the Philokalia paraphrase).
- `evagrios` has no "St" and no feast.

**How the IDs are used:**
- **Distinct Fathers** are checked by canonical ID (the speaker if set, otherwise the host author).
- **Per-Father caps** count by canonical ID across books, for example Cassian across Gibson and the Philokalia. Per-book ledgers stay separate.
- **`era`, `tradition` and `modern`** are derived from the registry, not stored on each saying as in 01.
- **Feasts:** `feasts.json` is keyed by canonical ID. Each entry records both Synaxarium URLs, the Coptic date, and evidence of identity (place, era, the Synaxarium wording). A similar name alone never qualifies. The calendar reads only `feasts.json`.
- **SOURCES.md** gains its "Calendar sources" section, including the citation for the Nativity on 7 January, before any feast set is built (item 2).

## 4. The ambiguous-sense check (item 11): accepted

- **Themes:** `themes.json` lists `senses` for each ambiguous term:
  - fear (of God / passion)
  - tears (compunction / self-pity)
  - anger (righteous / passion)
  - flight (from people / from temptation)
  - watch (nepsis / eschatological)
  - hell (Silouan's "keep thy mind" / despair)
  - silence (virtue / sullen)
- **Sayings:** each saying stores `teaching` plus a `senses` map, for example `{"fear": "fear-of-god"}`.
- **`lint_days.py`:**
  - finds ambiguous terms in each of the three excerpts and requires every saying that uses one to declare its sense;
  - fails a day whose sayings declare different senses of the same term;
  - requires `no_distortion` to name the term and say what each Father means by it.
- The low-overlap "keyword-only" flag from 03 stays as a second screen.

## 5. One frozen ID format (item 7): final

Regex `^[a-z0-9]+(-[a-z0-9]+)+$`, at most 40 characters, never derived from a date, never renamed.

**Sayings:** `<work-key>-<ref>`, zero-padded, with a `-b` suffix for a second saying on the same reference or page.

| Book | Example |
|---|---|
| Philokalia | `hesychios-watchfulness-005` |
| Isaac | `isaac-hom-064-12` |
| Ladder | `climacus-ladder-25-03` |
| Ward | `ward-poemen-021` |
| Cassian | `cassian-conf-01-04` |
| Macarius | `macarius-hom-15-20` |
| Silouan | `silouan-p0301` |
| Matthew the Poor | `matthew-prayer-p0199` |
| Shenouda | `shenouda-rep-p0123` (`-spirit`, `-wars`, `-disc`, `-thanks`) |
| Zosimas | `zosimas-refl-07` |

Work keys live in `works.json`.

**Days:** `<primary-theme>-<nn>` (`humility-07`), `feast-<saint-id>`, `holyweek-1` to `holyweek-7`, `pascha`. 01's `humility-not-judging-2` is rejected, because day themes may be renamed.

**`/today/`:** a non-shareable route that resolves to the pinned day. Share and copy always use `/d/<id>/`.

## 6. Card and OG floors (item 5): concede

- **All cards keep a 44 px floor.** Below it the card is disabled.
- **Theme card:** **portrait only**, using 02's geometry (72 px margins, 56→44 px, attributions at 28 px, page numbers in the footer). I drop the square theme card, which would almost never fit.
- **Saying OG images:** the whole saying at 44 px or more; otherwise saint plus theme only.
- **Withdrawn:** 03's rule that sent curation back for "shorter companions". Selection is never bent toward card fit.
- **Build-computed fields,** never stored: `card: {square, portrait}` per saying and `theme_card: {portrait}` per day. These replace 01's `card_ok` and `theme_card_ok`.

## 7. Chryssavgis (items 1, 6): final

- **Editorial ranges in `books.toml`:** PDF 68–84, the unnumbered plates with junk captions. PDF 66–67 are confirmed as pp. 42–43.
- **His own prose is never quoted.**
- **Zosimas:** at most 4 sayings, credited "Abba Zosimas, *Reflections* n, tr. J. Chryssavgis".
- **Other Fathers quoted in Chryssavgis are not main sayings.** I side with 01 against 04, so that one rule covers every secondary quotation (Shenouda, Matthew, Chryssavgis): prefer our primary books, or paraphrase with "as quoted in …".

## 8. Modern authors (items 14, 15): accepted

`lint_excerpts.py` applies these to every `modern` saying:
- at least 70% of the excerpt is the author's own words; text in quotation marks or marked by Scripture references ("(Luke 9:58)") is at most 30%;
- the excerpt never begins with quoted words;
- the Reviewer confirms the words are the author's own.

**Display names and feasts:**
- "Pope Shenouda III (117th Pope of Alexandria, †2012)", with no "St" and no feast; 8 Baramhat is not used.
- Matthew the Poor: no feast.
- St Silouan: no Coptic feast unless both Synaxarium sources list him.

**Day rules:**
- at most one modern saying per day, never in the core position;
- Shenouda III and Matthew the Poor never on the same day.

## 9. Budget re-estimate: final

Per day, three sayings plus notes plus the search share come to about 2.2 KB gzipped.

| Days | Data (gzipped) | Precache (data + shell 130 + fonts 150 + icons 40) |
|---|---|---|
| 150 | ≈ 370 KB | ≈ 690 KB |
| 220 | ≈ 525 KB | ≈ 845 KB |

**The budget becomes a formula,** so growth to release 2 needs no renegotiation:
- data ≤ 50 KB + 2.5 KB × days (gzipped);
- precache ≤ 320 KB + the data budget;
- device storage ≤ 3 MB.

Pages hosting at 220 days is about 7 MB of HTML plus about 880 OG images (about 70 MB).

## 10. Other conflicts with 01 and 02

- **01 "no two sayings from the same book":** replaced by "no two from the same Father (canonical ID)" and "at most 2 Philokalia sayings per day". The five Shenouda books count as one author.
- **01 coherence:** I adopt its five sub-scores (same_teaching, agreement, progression, voices, fit), each scored by both curator and reviewer with reasons; the score is the minimum. They are kept alongside my `agreement`, `roles` and `no_distortion` text fields.
- **02 "a later cycle may reuse a saying in another day":** rejected. One saying, one day.
- **02's pauses** (1.0 s after the theme, 1.5 s between sayings, scaled by 1/speed): adopted over my 0.8/1.5 s. Timers are cancelled on stop and on navigation.
- **Pronunciations:** reference expansion adds "Abba Poemen, saying twenty-one" and "Conference one, chapter seven".
- **Notifications (item 19):** the theme plus the shortest saying in full if it is 250 characters or less; otherwise the theme and the three names.
- **Withdrawal (item 20):** a correction keeps the ID and re-verifies. A substantive withdrawal tombstones the saying and its day; the other two sayings return to the reserve, and any new day gets a new ID.
- **Journal (02, item 21):** entries are keyed to the day ID and the local date, with earlier entries for the same day listed underneath.

## 11. Addendum: books 15–18

I checked these against `work/text/`. All three usable books are **copyrighted** and capped in the ledger at 2% of body words (from `book_stats.json`).

| Book (key) | Page cited | Detected scheme | Editorial ranges and rules |
|---|---|---|---|
| Shenouda III, *The Life of Faith* (`shenouda_faith`) | printed | printed = PDF (139 footers detected, PDF 2–150) | Clean. Counts as the same author as the other five Shenouda books (one Father, at most one modern saying a day). Separate book cap: about 34.5k words, so roughly 690 words, at most 8 sayings. ID `shenouda-faith-p0045` |
| St Ignatius Brianchaninov, *The Arena* (`brianchaninov_arena`) | **PDF page of the owner's copy** ("Chapter 33, p. N (PDF)") | **No folios anywhere.** This is an ebook conversion. The index cites printed pages ("p. 255"), but the owner's PDF does not show them, so we cannot use them. Like the Ladder, we cite the chapter (primary) plus the PDF page | 137 near-empty pages are chapter-title or blank pages. Ingest treats them as structure, needing no OCR, and checks that each one is followed by a "CHAPTER n" heading. Editorial: front matter, foreword and introduction (PDF 1–44), endnotes (about PDF 515–528), subject and Scripture indexes (PDF 529–619). **Superscript footnote callouts** ("Lord.”¹³") are stripped *before* NFKC, otherwise NFKC turns ¹³ into "13" inside the text. A modern author (19th c., canonized 1988). The 70% own-words rule applies, because he quotes Isaac and the Ladder constantly; quoted Fathers fall under the secondary-quotation rule. No Coptic feast unless both Synaxarium sources list him. ID `brianchaninov-arena-33-p0245` (chapter plus PDF page) |
| *Unseen Warfare*, ed. St Nicodemus the Hagiorite and St Theophan the Recluse (`unseen_warfare`) | **PDF page** ("Part One, ch. 13, p. N (PDF)") | **No folios.** Cite part and chapter (primary) plus the PDF page | 124 near-empty pages are section breaks, needing no OCR. Usable text: Part One, *The Spiritual Combat* (PDF 8–373), and Part Two, *The Path to Paradise* (PDF 374–376). **PDF 377–720 is an appended Scripture text in a modern translation** (book and chapter headings, inline verse numbers). It is declared editorial, so it can never match or be cited. The table of contents (PDF 3–7) is editorial too. Registry: one canonical voice, `unseen-warfare-editors`, credited exactly as the owner specifies; `feast_core_allowed: false`; tradition "post-Byzantine". Because the source is Catholic in origin, every saying carries `review_flag: "catholic-origin"`, and the Reviewer must confirm in writing that it is clearly Orthodox teaching. ID `unseen-warfare-1-13-p0060` |

**Indicative 2% capacity:**
- *The Arena*: about 100k body words, so about 2,000 words.
- *Unseen Warfare*: the body is Parts One and Two only, about 95k words once the appendix is excluded, so about 1,900 words.
- *The Life of Faith*: about 690 words.

These figures are recomputed by `book_stats.json` once the editorial ranges are applied. The ledger report gains three rows, and the leak guard's corpus grows to 17 books.

**The excluded book (`barsanuphius_letters_sample`):**
- `books.toml` gives it `excluded = true` with the reason "ebook sample: ads and generated filler; contains none of the Letters".
- `ingest.py` refuses it explicitly: it writes no corpus file and exits non-zero if asked to ingest it.
- It has no `translations.json` or `works.json` entry. `verify_quotes.py` and the schema reject any work key that points to it.
- SOURCES.md keeps its row marked NOT USABLE, and the final summary reports it.
