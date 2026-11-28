# Debate Round 1: Content Designer

A reply to 02 (UI/UX), 03 (Architecture), 04 (Critic) and the "OCR + page numbers" facts in `work/CONTEXT.md`. Item numbers refer to 04. Where this reply differs from 01, it replaces 01.

## 1. Facts I correct in 01

- **Isaac pages.** I was wrong to use a fixed offset (04 #1). Printed pages come from `work/page_map_raw.json`, which reads each page's footer. In the body, that gives PDF 119 = p. 3. The OCR text is `StIsaac_merged.txt`.
  - **Missing pages:** printed pp. 185-196 are missing from the owner's PDF. That is the end of Homily 38 and all of Homily 39. No lesson may come from them, and the final summary reports the gap next to the missing Sayings and Synaxarium.
  - **OCR limit:** every excerpt from PDF pages 301-488 carries `ocr: true` and must be checked by the Reviewer against the page image. At most half of Isaac's lessons may come from OCR pages. I accept 04 #2 in full.
- **Matthew the Poor.** printed = pdf + 2, verified across 190 pages. No change.
- **Ladder.** The page is the PDF page of the owner's copy. The reader sees "Step 25.3 · p. 98 in this edition (pdf)", and Step plus paragraph stays the primary reference.
- **Scripture source.** It is `vendor/scripture/*_vpl.txt`, pinned by sha256 (04 #5). Brackets marking KJV italics are stripped before matching.

## 2. Accepted

- **Schema (04 #11).** One frozen `lesson.schema.json`. It merges 03's double scoring with 01's theme hierarchy, `quoted_in` and season tags.
  - Fields: `curator_scores` and `reviewer_scores`, each with six criteria `{score, why}`, plus each agent's verdict and reason. Both sets must be ≥4 on every criterion.
  - The `slug` field is dropped from URLs (section 3.6). An optional `title`, in our own words, is kept and is never shown in quotation marks (04 #38).
- **No elisions (04 #10).** Only contiguous spans. 01's `elisions` field is removed.
- **Selection lint and blind review (04 #22)**, as the critic specifies, including the owner's sample audit if acceptance falls outside 25-85%.
- **Attribution (04 #23, #25):**
  - Antony: "attributed to", never on his feast, with no exceptions, at most 2 lessons.
  - Evagrios: no "St", no feast, at most 4 lessons, practical texts only.
  - Makarios and *The Three Methods of Prayer*: "attributed to", with Metaphrastis named as paraphraser for Makarios, never on the feast.
  - Matthew the Poor: "modern Coptic monastic father", no feast, practical teaching on prayer only.
- **Commentary safeguards (04 #24, #8)**, all of them:
  - a one-sentence statement of the Father's meaning before drafting
  - the banned framings
  - reviewers read every cited verse in full; each reference carries a quote or `allusion_keywords`
  - an anchor hash for each paraphrase of another Father
  - "awaiting priest" status in `commentary_review.md`
- **Order of precedence for the daily lesson (04 #13, #16):**
  Pascha and Holy Week, then feast, then season, then rotation. Pools pick `dayNumber mod |pool|`; today's lesson is fixed in history once shown; the rotation is append-only.
- **Season pools.** Great Lent rises to at least 30 lessons; the other pool targets from 01 are unchanged.
- **Saint lives** are 120-200 words.
- **Theme display (04 #15).** The ten primary themes, plus a "Passions & remedies" view built from the passion↔virtue pairs.
- **Jesus Prayer teachings** come from verified lessons and count against the same caps.

## 3. Revised positions

### 3.1 Copyright caps: one rule, stored in `translations.json`

I adopt 04 #9 and reject both 01's figures (too loose) and 03's 1%. At 1%, the Ladder would allow about 800 words, or 11 lessons, which defeats the spec's requirement to balance saints and works.

| Rule | Copyrighted translations |
|---|---|
| Excerpt length | aim for 40-80 words; warn above 80; **fail above 100** |
| Per-book total | warn at 1.5%; **fail above 2.0%** of the book's body words (introductions, notes and indexes excluded) |
| What counts | main excerpts, Father quotations in commentary (≤40 words each), and every copy in the public repo |
| Spacing | at least 1,500 source words between excerpts from one book; at most 3 per Step, Homily or chapter |
| Balance | our own words (context plus meditation) at least 2.5× the excerpt |

DESIGN.md records this as a self-imposed fair-dealing policy, not legal advice. The 100-word limit also ends the conflict over cards: a portrait card holds about 95-100 words at 44 px. Anything that does not fit gets `card_ok: false` and is never truncated.

### 3.2 Release size: 174 lessons (minimum to launch: 120)

| Book | Lessons | ~words at a 65-word average | % of body words |
|---|---|---|---|
| Philokalia (≥22 authors, ≤12 each) | 100 | 6,500 | ~1.0% |
| Isaac (≤18 from OCR pages, none from pp. 185-196) | 36 | 2,350 | ~1.4% |
| Ladder (≥18 Steps) | 24 | 1,600 | ~1.9% |
| Matthew the Poor | 14 | 900 | ~0.8% |

My reasoning from 01 still holds: about 350 candidates at about 50% yield, with every lesson reviewed by two scorers plus a theological reviewer. The Ladder falls from 30 to 24 to fit under the 2% cap. Lessons rotate about twice a year, and season and feast pools take roughly 100 days. Each of the ten primary themes gets 14-22 lessons. If yield is low, we ship with 120 or more and never lower the bar of 4 or more on every criterion.

### 3.3 Psalm numbering display

I accept 04 #6 and reject 03's "Hebrew numbering" label, which is wrong: 51:17 is the KJV number.

- **Display:** traditional LXX numbering, with superscriptions not counted, and the KJV number in brackets: "Ps 50:17 (51:17 KJV)".
- **Stored per reference:**
  - `display_ref`, the LXX number we show
  - `vpl_key`, the file numbering, which counts superscriptions (e.g. PSA 50:19)
  - `kjv_key`
  - a canonical key for the browse-by-Scripture index
- **`psalm_map.json`** is generated by aligning the two files verse by verse, with unit tests on 04's pairs: 50:17, 33:14, 22:1 → 23:1, Ps 9 → KJV 9-10, 113 → KJV 114-115, 146-147 → KJV 147.
- **Other books:** the same scheme covers other books whose numbering differs, such as Malachi, Joel, Jeremiah and 1-4 Kingdoms, displayed as "1 Kingdoms (1 Samuel)".
- **Speech:** text-to-speech reads only the displayed LXX number.

### 3.4 What `rejected_passages.md` may contain

I accept 04 #31. The repo is public, and rejected text is book text that the app does not otherwise publish. Each entry has:

- a candidate id and the full locator: book, volume, work, reference, printed page, PDF page and the OCR flag
- an **incipit of at most 8 words** followed by "…"
- the word count and the source anchor hash
- curator and reviewer scores with their one-line reasons
- the rejection reason, from a fixed code list (fragmentary, transitional, dangling referent, out of context, not central, over budget, OCR doubt, attribution) plus a free-text note

The full text of each candidate stays in `work/candidates/`, which is gitignored. `selected_passages.md` and `commentary_review.md` may print accepted excerpts in full, because those words are already published and counted once in the budget.

I support 04's pre-push guard and the .gitignore additions.

### 3.5 Desert Fathers via Cassian, Philimon and the Ladder

I accept the critic's attribution rule and refine 01 as follows:

- **Who is credited:** `saint_id` is always the **host author**, and the speaker goes in `quoted_in` (renamed `speaker`). For example: "Abba Moses, as recounted by St John Cassian, *On the Holy Fathers of Sketis*, Philokalia vol. 1, p. 98".
  - For *A Discourse on Abba Philimon*, the Philokalia presents the discourse under Philimon's name. Philimon is therefore the host, and Arsenios, quoted inside it, is the speaker.
  - Ladder anecdotes follow the same pattern, e.g. "St Antony, as recounted by St John Climacus".
- **What qualifies:** only complete direct speech that stands without its narrative frame, verified word for word. No "he said to us" lead-ins.
- **Limits:** at most 8 lessons. They count against the host book's budget, are never shown on a feast day, and Moses is not equated with St Moses the Black.
- **The Explore view** lists them under "Desert Fathers (as recounted)", so readers can still browse them.

### 3.6 URL scheme

I accept 03 and 04 #12. 02's `/lesson/<slug>` is rejected, because slugs get renamed and a renamed slug breaks the promise of stable URLs.

- **Lessons and quotes:** `/neptic-fathers/l/<id>/` and `/neptic-fathers/q/<id>/`, as real files with a trailing slash.
- **ID pattern:** `<saint-short>-<work-short>-<ref>`, for example `hesychios-watch-005`, `climacus-s25-03` or `isaac-h64-02`. IDs are readable, never reused and never renamed. A withdrawn lesson leaves a tombstone page.
- **Quote ids:**
  - the main excerpt reuses the lesson id
  - a Father quotation inside a commentary gets `<lesson-id>-c1`
- **Browse routes** (`/saint/<id>/`, `/work/<id>/`, `/theme/<id>/`, `/path/<id>/`) use the ids from the content files, which follow the same never-rename rule. They get pre-built `index.html` files as 04 #36 requires.

## 4. Rejected or deferred

- **03's 1% cap and its 110-word fail line:** replaced by 3.1.
- **02's wireframe quote "Be at peace with your own soul":** it must be replaced by verified text from the owner's copy (04 #3).
- **01's "next lesson in season pool" and "unless the owner approves" for Antony:** withdrawn.
- **Feast dates:** none are assigned here. The calendar team must pick and cite one Coptic Synaxarium source (04 #37). Isaac and Climacus stay `null` unless that source lists them clearly.
