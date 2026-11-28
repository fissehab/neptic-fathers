# Revision 2, Debate Round 2: Content Designer

This covers only the points still open after `r2_round1_uiux.md` and `r2_round1_architecture.md`.

## 1. Reading-time window: final 500–700 words (the architect's 1,300 rejected)

1,300 words cannot happen. The spec caps the meditation at about 300 words, and we cap the other parts too. That makes the largest possible day 655 words:

| Part | Words |
|---|---|
| Sayings | 210 |
| Context | 120 |
| Meditation | 300 |
| Question | 25 |
| **Total** | **655** |

A day with more words would mean longer quotations, which the copyright ledger forbids, or our own text running past the spec.

I raise my lower bound from 450 to **500**, which also matches the architect's wish for a fuller day. The lint enforces a window of **500–700 words**.

At the calm Listen rate of about 120 words a minute, with pauses of 2–3 seconds between sayings, that is about 4½–6 minutes. The question and journal invite reflection, which brings the whole reading to the spec's 5–10 minutes. DESIGN.md records this arithmetic.

## 2. Chryssavgis's translations of Desert sayings: I concede

I accept the architect's single rule. Fathers quoted in any secondary book (Chryssavgis, Shenouda, Matthew the Poor, *The Arena*, *Unseen Warfare*) are never main sayings. Use the primary book instead, or paraphrase with "as quoted in …".

From Chryssavgis, only Abba Zosimas's *Reflections* in his translation may be quoted: at most 4 sayings, credited "Abba Zosimas, *Reflections* n, tr. J. Chryssavgis".

The 4 freed quota places go to Macarius (Mason, public domain), which rises from 36 to 40.

## 3. ID grammar: I concede to the architect's table

There is one grammar, kept in `works.json`:
- Sayings: `ward-poemen-021`, `isaac-hom-064-12`, `climacus-ladder-25-03`, `cassian-conf-01-04`, `macarius-hom-15-20`, `hesychios-watchfulness-005`, `silouan-p0301`, `matthew-prayer-p0199`, `shenouda-rep-p0123` (and `-spirit`, `-wars`, `-disc`, `-thanks`, `-faith`), `zosimas-refl-07`, `brianchaninov-arena-33-p0245`, `unseen-warfare-1-13-p0060`.
- Days: `humility-07`, `feast-<saint-id>`, `holyweek-1` to `holyweek-7`, `pascha`.

My `sdf-` and `holy-week-n` forms are withdrawn.

## 4. A day recurring in later cycles: final

A day is a fixed unit.
- **What recurs:** each cycle repeats the whole day under the same id, with the same three sayings in the same order.
- **What may change:** only the context note, meditation and question, and only through re-review. Every change is logged in `commentary_review.md`.
- **No re-forming:** sets are never re-formed between cycles, and a saying never moves to another day.
- **Withdrawn sayings:** if a saying is withdrawn, its day is withdrawn and leaves a tombstone page. The other two sayings return to the reserve and may later form a new day with a **new id**.
- **Growth:** later releases add new days only. They do not reshuffle the existing ones.

## 5. Descriptor fields in `saints.json`: accepted

Content writes `descriptor` and `descriptor_short` for every Father, following 02's table: "Desert of Egypt · 5th c." / "5th c.". The other fields stay as the architect listed them.

Two refinements:
- Every descriptor states only facts that are not in dispute.
- The **"Russian and Athonite, 18th–19th c."** bucket is kept separate from "modern", because Brianchaninov, Theophan and Nicodemus are canonized saints. I reject the architect's labelling of Brianchaninov as modern.
  - **Not "modern":** the one-modern-a-day and never-core limits do not apply to him, so *The Arena* may supply a core saying.
  - **Still applies:** the 70% own-words rule and the secondary-quotation rule, as the architect proposed.

## 6. *Unseen Warfare*, PDF 377–720: I concede, and add a finding

I checked the text.
- **PDF 377 onward is an appended Bible**, a modern translation that uses "Yahweh": 1 Chronicles 28 at PDF 377, 2 Corinthians 11 at PDF 400, Luke 22 at PDF 500, Psalm 127 at PDF 700. It is editorial and excluded entirely.
- **Part Two, *The Path to Paradise*, is almost entirely absent from the owner's copy.** It has a title page (PDF 374) and only about 2 pages of Chapter 27 (PDF 375–376). The final summary must report this as missing, alongside Isaac's missing printed pp. 185–196.

The book's usable body is therefore about 95k words, with a cap of about 1,900 words. Its quota of 15 sayings at roughly 60 words each (about 900 words) fits easily. All the earlier care rules still apply:
- the `catholic-origin` review flag
- never the core saying, and never a feast core
- at most one a day
