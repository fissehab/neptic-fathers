# Debate Round 2: Critic

Item numbers refer to `04_critic.md`.

## 1. Resolved

These items are settled:
- 1-3, 5, 8-12, 14-18, 20-24 and 26-36.
- The schema, URLs, precedence, pinned today, date rules, leak guard and gh guard.
- Storage, offline voices, tap-safe share and the 404 shell.

The Isaac gap is printed pp. 185-196. My earlier figure of ~186-197 was off by one.

## 2. Checks requested by the lead

**Nativity Fast: stated correctly.** I recomputed the Coptic year that starts on 12 September (AM ≡ 0 mod 4, e.g. 1740):
- 15 Hatour is day 75, which falls on 25 Nov.
- 28 Koiahk is day 118, which falls on 7 Jan.

So in those years Nativity is 28 Koiahk and the fast runs 15 Hatour-27 Koiahk. In other years they are 29 Koiahk and 16 Hatour-28 Koiahk. The pinned tests match.

Two points remain open:
1. The ruling "always 7 Jan" still has no citation.
2. Architecture says "other feasts move by one day in such years". That is true only from 1 Thout to Gregorian 29 Feb (~22 Amshir); later dates realign. The JDN engine is already right. Fix the sentence and add a test with a feast after March.

**2% cap vs 174 lessons: consistent, but the Ladder is at its limit.**

| Book | Body words (est.) | 2% cap | Plan @65 w | Use |
|---|---|---|---|---|
| Philokalia | ~570-600k (665k minus intros/notes) | ~11,500 | 6,500 | ~1.1% |
| Isaac | ~160k (PDF 119-488 = 174k, minus heads/notes) | ~3,200 | 2,350 | ~1.5% |
| Ladder | ~80-84k (86k file, no front matter) | ~1,600-1,680 | 1,600 | **95-100%** |
| Matthew | ~108k (PDF 19-288) | ~2,160 | 900 | ~0.8% |

- **Risk:** a 75-word average, or any Ladder quotation in a commentary, breaks the Ladder cap.
- **Recommendations:**
  - Keep Ladder excerpts to an average of 60 words or less.
  - Paraphrase the Ladder in commentaries rather than quoting it.
  - Run `copyright_budget.py` after every curation batch.
  - If the measured Ladder body is under 82k words, drop to 22 Ladder lessons.
  - Record that the Ladder will sit permanently above the 1.5% warning line.

**Synaxarium source: still not named (item 37, high).** 01 defers it to "the calendar team", and 03 is silent.
- **Recommendations:**
  - DESIGN.md names one published Coptic Orthodox Synaxarium now, for example the copticchurch.net Synaxarium.
  - SOURCES.md records its URL and access date.
  - `saint_feast_days.md` cites the entry for each saint; a saint with no entry gets `null`.
- **Expected result:** only a few feasts. From memory, still to be confirmed against the source:
  - Antony: 22 Tobi.
  - Macarius the Great: 27 Baramhat (not for the Metaphrastis texts).
  - Arsenios: 13 Bashans.
  - Moses the Black: 24 Paoni (not for Cassian's Abba Moses).
- DESIGN.md should state that feasts will change only a few days a year.

## 3. New contradictions between the responses

1. **Routes (high).** Architecture uses `/journal/` and `/favorites/` and has no `/ask/`. UI uses `/notebook/journal/`, `/notebook/`, `/ask/`, `/explore/`, `/lives/` and `/paths/`. **Recommendation:** use the UI's list, which is more complete, as a single `routes.json` that both the build and the router read.
2. **Fonts (medium).** Architecture raised the budget to 220 KB for three families. UI cut to ~150 KB (EB Garamond, subset Literata, `system-ui`). **Recommendation:** take UI's plan, with a 150 KB font budget and a 1.0 MB precache.
3. **Cache prefix (low).** Architecture uses `neptic-`, UI uses `neptic-fathers-`. **Recommendation:** use `neptic-fathers-` everywhere.
4. **Field name (low).** 01 renames `quoted_in` to `speaker`; 03's schema still says `quoted_in`. **Recommendation:** use `speaker` and freeze it.
5. **Philimon attribution resolved badly (medium).** 01 makes Philimon the "host author", but *A Discourse on Abba Philimon* is an anonymous work about him. **Recommendation:** host = "anonymous, *A Discourse on Abba Philimon*"; speaker = Philimon, or Arsenios where he is quoted; neither used on a feast day.
6. **Psalm-map heuristic unsafe (medium).** The rule "k = Brenton count − KJV count" assumes the two texts break verses in the same places, and they don't: Brenton 33:17 already contains part of KJV 34:17. A wrong k gives a wrong displayed verse number that still passes verification. **Recommendations:**
   - Align every verse by shared content words, not just verse 1.
   - Hand-check psalms where alignment confidence is low.
   - Fail a quotation that does not fall inside its mapped verse.

## 4. Still open from item 38 (medium)

Add these to the DESIGN.md task list:
- The `SOURCES.md` format and the copyright decision on Moore's 1959 translation (treat it as copyrighted).
- A note that `favorites.md` is absent.
- README install steps.
- The cue format for `AUDIO_UPGRADE.md`.
- A table of seasons for 2025-2035 in `docs/`.
