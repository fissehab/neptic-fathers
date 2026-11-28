# Revision 2, Debate Round 2: Critic

Item numbers refer to `04_critic.md` (Revision 2). Every claim below was checked against `work/text`.

## 1. Resolved

Items 1, 3-5, 10-15, 17-24, 26 and 27 are resolved. `.gitignore` now lists `site/`, `.cache/` and `*.pdf`.

## 2. Open or badly resolved, with my final ruling

**#2 Calendar sources (high).** `SOURCES.md` still cites a "Calendar sources" section that does not exist.
- **Ruling:** write that section before any feast set is built. It needs both Synaxarium URLs, the dates they were accessed, and the citation for Nativity on 7 January.

**#7 IDs (high, badly resolved).** The proposals still use three ID formats:

| Proposal | Example IDs |
|---|---|
| 01 | `sdf-poemen-021`, `isaac-h064-012`, `holy-week-1`, `p123` |
| 03 | `ward-poemen-021`, `isaac-hom-064-12`, `holyweek-1`, `p0301` |
| 02 | `climacus-s25-03` |

- **Ruling:** adopt 03's format (`works.json` keys, its regex, 4-digit pages, `holyweek-n`) and freeze it in the schema now.

**#6 Chryssavgis (high).** 01 allows 8 sayings (at most 4 of them Zosimas); 03 allows Zosimas only.
- **Ruling:** adopt 01. CONTEXT.md allows the Fathers he quotes, and he is their translator, not a second-hand quoter like Shenouda.
- Every one of these conditions must hold:
  - the saying is not found in any of our primary books;
  - it is set off as a quotation in his book;
  - it is checked against the page;
  - it is never a feast core.

**#9 Reading time (medium).** 01 says 450-700 words; 03 still says 550-1,300. 01's arithmetic is right: the content caps allow at most about 655 words.
- **Ruling:** 450-700 words, with a meditation of at least 200 words. DESIGN.md should note that listening takes about 4-6 minutes and reflection fills the rest.

**#8 Seasons vs gap (medium, new).** 01 keeps season-tagged days in circulation all year. Under 03 a season can only choose among the roughly 20 days that are eligible at any moment. So a Lent day shown in December is unavailable at Lent.
- **Ruling:** outside its season, a tagged day is picked only when no untagged day is eligible. G is unchanged. The 2025-2035 table reports how well each season fits.

**#16 OCR in Ward, Chryssavgis and Mason (medium).** No proposal addresses this.
- **Ruling:** check that saying numbers run in sequence, compare every declared correction with the page image, and hand-check excerpts that cross margin references.

**#25 Service worker and app on different content (low).** Not addressed.
- **Ruling:** the service worker's `dayFor` reads the same `content_hash` and snapshot as the page. A test covers the first day after an update.

## 3. New books, checked against the files

**Unseen Warfare (high).**

*The "appendix" at PDF 377-720 is not part of the book.*
- It is unordered chapters of a modern Bible (1 Chronicles 28, 2 Corinthians 11-12, Psalm 127). The style ("Yahweh", contractions) looks like the World English Bible. It is filler.

*03's part map is wrong.*
- Part One runs from PDF 8 (ch. 1) to about 267.
- Part Two, *The Path to Paradise*, runs from PDF 268 (ch. 1) to 376 (ch. 27).
- PDF 370 and 374 are repeated section pages.

*Body size and cap.*
- The body is about 83k words, so the cap is about 1,670 words.
- 01's figure of about 170k included the filler.

*Ruling on pages.* Exclude PDF 3-7 and 377-720, then recompute `book_stats.json`.

*Catholic traces.*
- The body still speaks of "pardonable / mortal sin" and to "merit a crown".
- The title page reads "of Lorenzo Scupoli … from the edited text of St Nicodemus and St Theophan", but the body never mentions either editor.

*Ruling on use.*
- Add a lint that fails *mortal/venial/pardonable sin*, *merit* used as a verb, and imaginative-meditation steps.
- Never the core saying, and at most one per day.
- Never on the same day as *The Arena*. Ware's foreword notes Brianchaninov's sharp criticism of Western devotion, so pairing the two risks a self-contradicting set.
- The translation has typos ("an never-ending", "advise"). Reject those excerpts; never correct the text.

**The Arena (high).**

*Citation.* There are no printed pages, so cite chapter plus PDF page. All three proposals agree.

*03's editorial ranges are wrong.* The book's actual layout:

| PDF pages | Content |
|---|---|
| 21-39 | Foreword and introduction |
| 40-44 | Brianchaninov's own introduction |
| 45-436 | Body |
| 437-443 | Glossary |
| 444-448 | Biography |
| **449-528** | Notes (03 says about 515) |
| 529-619 | Indexes |

*Ruling.*
- Editorial ranges are PDF 1-39 and 437-619. PDF 40-44 is quotable.
- Strip the 412 superscript callouts before NFKC normalisation, and test it on "Lord.”¹³".
- The body is about 90k words, so the cap is about 1,800 words. Twenty sayings at 65 words is about 1,300, which fits.
- The 70% own-words rule applies, because he quotes Isaac and the Ladder throughout.

**What counts as "modern" (medium, contradiction).** 01 exempts Brianchaninov and Theophan from the modern rules; 03 calls Brianchaninov modern.
- **Ruling:** the modern limits (at most one per day, never the core) apply only to 20th-century authors.
- Brianchaninov goes in the "Russian/Athonite 18th-19th c." group. He may be the core and keeps the 70% rule.

**Synaxarium.** Ignatius, Theophan and Nicodemus are Chalcedonian Russian/Greek saints. I expect neither Coptic source to list them; check both when writing #2.
- **Ruling:** feast `null`, with "not in the Coptic Synaxarium" recorded.

**Life of Faith (low).** 34.5k words, so the cap is about 690 words. 03 allows 8 sayings; 01 allows 4.
- **Ruling:** at most 4.

**Barsanuphius sample.** Excluded, as both proposals agree. Resolved.
