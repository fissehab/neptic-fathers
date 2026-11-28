# Proposal 01: Product and Content Design

**Revision 2, after the spec change (2026-11-28).** This replaces Revision 1, which proposed one saying per lesson.

The following decisions from the Round 1 and Round 2 debates still hold:
- verbatim checking, with no elisions
- page maps (Isaac from page footers, with printed pp. 185-196 missing; Matthew = PDF + 2; Ladder = PDF page; Philokalia `[Vn] p` markers)
- the Psalm display "Ps 50:17 (51:17 KJV)"
- the architect's field names
- frozen ids that are never renamed, with a tombstone page if withdrawn
- the leak guard
- `rejected_passages.md` limited to an 8-word incipit
- attribution cautions
- the opening-word lint and a blind Reviewer
- the order of precedence for the daily lesson

This revision is grounded in `work/text/*` for all 14 books and in `SOURCES.md`.

## 1. What the books give us

| Book | Kind of unit | How a saying is cited | Status |
|---|---|---|---|
| Philokalia vols 1-4 (Palmer/Sherrard/Ware) | numbered texts in each author's work | author, work, text no.; vol. and printed page | © |
| Isaac, *Ascetical Homilies* (HTM) | Homily, paragraph | Homily 64.12; printed page (footer map); `ocr` flag for PDF pages 301-488 | © |
| Climacus, *Ladder* (Moore) | Step, paragraph | Step 25.3; PDF page of the owner's copy | © (conservative) |
| **Ward, *Sayings of the Desert Fathers*** (alphabetical) | numbered sayings under each Abba or Amma (Anthony 1-38, Poemen, Syncletica…) | **Abba Poemen 21**; printed page (Ward body page = PDF − 34 (PDF 35 = p. 1), to be confirmed by the page map) | © |
| **Cassian, *Conferences*** (Gibson, NPNF) | Conference, chapter; each conference is given in the voice of a named Abba | Conf. I.4 (Abba Moses); page of the owner's CCEL copy | **PD** |
| **Macarius, *Fifty Spiritual Homilies*** (Mason) | Homily, numbered section | Hom. XV.20; printed page | **PD**; Pseudo-Macarius |
| **Silouan** (Sophrony/Edmonds) | Part II, "The Writings of Staretz Silouan", 20 chapters (pp. 263-500) | St Silouan, "On Humility", p. 301 | © |
| Matthew the Poor, *Orthodox Prayer Life* | chapter, section | ch. 10; printed page = PDF + 2 | © |
| **Pope Shenouda III**: *Repentance*, *Spiritual Man*, *Diabolic Wars*, *Discipleship*, *Thanksgiving* | chapters | book, chapter, page | © |
| **Chryssavgis, *In the Heart of the Desert*** | modern study, plus his translation of Abba Zosimas' *Reflections* | Abba Zosimas, *Reflections* n, tr. Chryssavgis, p. | © |

Missing works: only the Coptic Synaxarium. Feast dates come from published Coptic sources, as the calendar team decides.

## 2. Content model

The content now has two record types. A **saying** is one verified excerpt. A **day** is one theme with three ordered saying ids. A saying belongs to exactly one day in a cycle. Accepted sayings that are not yet placed form a *reserve* for later releases.

### 2.1 Saying (`content/sayings/<id>.json`)

```jsonc
{
  "id": "poemen-sayings-21",                 // frozen; URL /s/<id>/
  "saint": "poemen",                         // credited Father (saints.json)
  "speaker": null,                           // e.g. "moses-abba" when host author recounts (Cassian Conferences)
  "work": "ward-sayings", "translation": "ward-1975",
  "ref": {"kind": "saying", "volume": null, "number": 21, "paragraph": null,
          "label": "Abba Poemen 21"},
  "excerpt": {"text": "…", "words": 46,
              "page": {"printed": 171, "printed_end": 171, "pdf": 205},
              "ocr": false, "ocr_corrections": []},
  "teaching": "One sentence, our words: what the Father teaches here.",  // internal, drives grouping
  "roles": ["core", "application"],          // positions the Curator judges it fit for
  "themes": ["humility"], "subthemes": ["not-judging"], "day_themes": ["not-judging"],
  "era": "early", "tradition": "egyptian-desert", "modern": false,
  "scores": { "standalone": {"curator": 5, "reviewer": 5, "curator_why": "…", "reviewer_why": "…"},
              "complete": {…}, "edifying": {…}, "central": {…}, "memorable": {…}, "undistorted": {…} },
  "review": {"selection": {"curator": "accept", "reviewer": "accept", "reason": "…", "date": "…"}},
  "card_ok": true,                            // computed; never truncated
  "audio": {"file": null},
  "day": "humility-not-judging-2"            // back-link set by the build
}
```

Ids are derived from the locator and never contain a theme:
- `isaac-h64-12`
- `climacus-s25-3`
- `hesychios-watchfulness-5`
- `cassian-conf01-04`
- `macarius-hom15-20`
- `silouan-p301`
- `shenouda-repentance-p123`
- `zosimas-reflections-7`

A Father quotation used inside a meditation is also a saying record, with `use: "commentary"`. It must not be a main saying anywhere in the same cycle.

### 2.2 Day (`content/days/<id>.json`)

```jsonc
{
  "id": "humility-not-judging-2",            // frozen at creation; URL /d/<id>/
  "title": "Not Judging Your Brother",       // our words, never in quotation marks
  "theme": "humility", "day_theme": "not-judging",
  "sayings": [ {"id": "moses-sayings-2",  "role": "core"},
               {"id": "isaac-h64-12",     "role": "deepening"},
               {"id": "shenouda-spiritualman-p88", "role": "application"} ],
  "feast_saint": null,                       // set only on feast-day sets: that saint's saying is sayings[0]
  "seasons": ["great-lent"],                 // pool tags (section 9)
  "context_note": "60-120 words: one line placing each Father, and what the day is about.",
  "meditation": {"paragraphs": ["…", "…"], "words": 240,
                 "scripture": [{"id": "s1", "ref": "Ps 50:17", "tr": "LXX-Brenton", "quote": "…",
                                "allusion_keywords": [], "verified": true}],
                 "fathers": [{"id": "f1", "saying": "…", "mode": "quote|paraphrase", "anchor": "sha…"}]},
  "question": "…",
  "coherence": {"score": 4, "why": "…",
                "sub": {"same_teaching": 5, "agreement": 5, "progression": 4, "voices": 5, "fit": 4},
                "curator": "accept", "reviewer": "accept", "reviewer_why": "…"},
  "review": {"theology": {"verdict": "accept", "notes": "…", "date": "…"}, "priest": "awaiting"},
  "theme_card_ok": false,                    // computed: all three fit on one card
  "audio": {"file": null}
}
```

**URLs.** A day is `/d/<day-id>/` and a saying is `/s/<saying-id>/`. These replace `/l/` and `/q/` and keep the same rules: real files, trailing slash, and an OG page for each. Browse routes keep the round-1 scheme.

## 3. Day themes

The ten primary themes in the spec stay as the top level. Under them sit **day themes**: narrow teachings, each able to carry 2-4 genuinely distinct days. A second day on the same day theme must take a different angle and get a different title.

The table gives the target number of days per primary theme, with the target for each day theme in brackets.

| Primary (days) | Day themes (target days) |
|---|---|
| Asceticism (12) | fasting (3), vigil and night prayer (2), renunciation and detachment (3), poverty (2), labour and the cell (2) |
| Purity of heart (12) | guarding the senses (2), chastity (3), single-mindedness (2), dispassion (2), "the pure in heart shall see God" (3) |
| Humility (18) | self-reproach (3), not judging (3), obedience and cutting off self-will (3), humility before God (3), hidden virtue and fleeing praise (3), meekness (3) |
| Repentance (18) | daily new beginning (3), tears and mourning (4), remembrance of death (3), openness of thoughts and confession (2), hope against despair (4), return of the prodigal (2) |
| Prayer (20) | the Jesus Prayer (4), attention in prayer (3), pure prayer (2), unceasing prayer (3), dryness and acedia in prayer (3), psalmody (2), prayer for the world (3) |
| Watchfulness (16) | guarding the thoughts (4), the stages of a thought (2), nepsis/attentiveness (3), discernment (3), remembrance of God (2), keeping the cell (2) |
| Passions & virtues (22) | anger and meekness (3), vainglory (2), pride (3), avarice (2), listlessness (3), dejection (2), remembrance of wrongs (3), talkativeness and silence (2), patience (2) |
| Spiritual warfare (12) | the use of temptations (3), courage and perseverance (3), the enemy's tactics (3), "keep thy mind in hell and despair not" (2), faith in battle (1) |
| Stillness (10) | hesychia (3), silence (3), solitude (2), freedom from cares (2) |
| Love (16) | love of God (3), love of neighbour (3), love of enemies (3), mercy for all creation (3), forgiveness (2), thanksgiving (2) |
| *Paschal* (6) | joy of the Resurrection (3), thanksgiving and praise (3) |

That makes about 162 slots, trimmed to the release target by yield. No primary theme may exceed 14% of the days. Gluttony is folded into fasting. The "Passions & remedies" browse view keeps the passion↔virtue pairs.

## 4. Supply, release size and the yearly cycle

### 4.1 How many good sayings exist

These estimates assume sayings pass ≥4 on every criterion, run 25-100 words, and stay within the copyright caps (section 5).

| Source | Plausible yield | Allowed by caps | Release 1 quota |
|---|---|---|---|
| Philokalia (≥22 authors) | 500+ | ~210 (2% ≈ 12.8k words at ~60) | **185** |
| Isaac | 150 | ~56 | **45** (≤22 OCR) |
| Ladder | 150 | ~28 | **26** |
| Ward *Sayings* | 250 | ~42 (short, avg ≤45 words) | **43** |
| Cassian *Conferences* (PD) | ~120 | no © cap | **40** (+≤5 from Philokalia vol. 1) |
| Macarius *Homilies* (PD) | ~80 | no © cap | **40** |
| Silouan | ~90 | ~50 | **30** |
| Shenouda III (5 books) | ~70 | ~80 | **25** |
| Matthew the Poor | ~40 | ~37 | **12** |
| Zosimas (in Chryssavgis) | ~10 | ~15 | **4** |
| **Total** | | **ceiling ≈ 650-700** | **450** |

**Consequence.** Under the copyright caps and the balance rules, these 14 books support at most about 215-230 full-quality days. That falls short of the 365 distinct days (1,095 sayings) a full year would need. The final summary must say so.

### 4.2 Release 1

The target is **150 days** (450 sayings). The minimum to launch is **100 days** (300 sayings), provided every season pool and every verified feast is covered.

**Cost.** Each saying needs a whole-chapter read and two independent scorings of 6 criteria each. At about 50% yield, 450 sayings means roughly 900 candidates. On top of that come about 180 proposed sets, each needing a coherence score from two judges, then 150 meditations of 150-300 words, a theological review and Scripture verification. 150 days is the most that can be reviewed honestly in one build. Release 2 can grow toward about 220 days from the reserve and the remaining headroom under the caps.

### 4.3 How the year cycles

- **Exactly one day per saying.** No saying is in two days, so a saying recurs only when its day recurs.
- **Feast-day sets:** about 15-25. Each is shown only on its saint's date and is excluded from ordinary rotation, so its sayings appear exactly once a year. If Holy Week displaces the feast, they are not shown that year.
- **Rotation of all other days:** no day is shown again until every eligible day has been shown. In a season, unseen season-tagged days come first.
  - The schedule is computed deterministically by simulation from a fixed epoch, 1 Thout AM 1743 (11 Sep 2026); the architect owns the algorithm.
  - With about 130 ordinary days, a day returns roughly every 4-5 months.

**Assumption to record in DESIGN.md and report to the owner.** The spec says to build fewer days and cycle through them when there are not enough sayings for 365. I therefore read "never twice in the same year" as "never twice within one pass of the cycle". A strict calendar-year reading cannot be met with fewer than 365 days.

## 5. Excerpt length and copyright caps (three sayings a day)

This keeps the single rule from the debate, adjusted for three sayings:

- **Per saying:** aim for 25-70 words, warn above 80, **fail above 100**.
- **Per day:** the three sayings together **≤210 words**. Reading the whole day then takes 4-6 minutes, plus reflection.
- **Per copyrighted book:** warn at 1.5%, **fail above 2.0%** of the book's body words. This counts main sayings, commentary quotations and every copy in the repo, and is reported per book in `docs/copyright_report.md`.
  - The five Shenouda books are each capped separately. Within the Shenouda quota, at most 4 sayings come from *Discipleship* and at most 5 from *Thanksgiving*.
  - Chryssavgis is capped on the whole book. Only Zosimas text counts toward his quota.
- **Spacing:** at least 1,500 source words between excerpts. At most 3 per Step, Homily or chapter. In Ward, **never two consecutive numbered sayings of the same Abba**, and at most 4 sayings per Abba (Anthony and Poemen at most 6).
- **Public domain (Cassian, Macarius):** no percentage cap, and up to 120 words per saying when a teaching truly needs it. The per-day limit of 210 words still applies. PD texts carry extra weight for the Desert voice, but balance still limits them (section 6).
- **Own words (revised).** The round-2 rule of 2.5× is no longer workable with three sayings: 180 quoted words would need 450 of our own, while the spec caps the meditation at 300. The rule becomes **own words ≥1.5× the copyrighted words quoted that day**, where own words are the context note, meditation and question. A typical day of 180 quoted words needs 270 of our own (context 60 + meditation 200 + question 15 ≈ 275). The budget checker enforces this per day.

## 6. Balance across Fathers, eras and traditions

**Per-Father cap.** No single Father exceeds **10% of the sayings** (≤45). Cassian is counted across the Conferences and the Philokalia together, Macarius across Mason's homilies and the Philokalia paraphrase, and Isaac caps at 45.

**Eras and traditions buckets:**

| Bucket | Sources | Approximate share |
|---|---|---|
| Egyptian desert, 4th-5th c. | Ward, Cassian, Macarius, Philokalia vol. 1 desert authors, Zosimas | 36% |
| Syriac | Isaac; Ephrem in Ward | 10% |
| Sinai and Palestine | Climacus, Hesychios, Philotheos, Neilos, Theodoros | 13% |
| Byzantine neptic, 7th-14th c. | Maximos to Palamas | 26% |
| Modern, 19th-20th c. | Silouan, Matthew the Poor, Shenouda III | ≤15% |

**Hard rules for each day:**
- three different Fathers
- at least two different buckets, with three buckets on at least 50% of days
- at most one modern saying
- no two sayings from the same book
- Shenouda III and Matthew the Poor never on the same day

## 7. Modern authors

**Labels** (a life page for each states the facts neutrally):

| Author | Label | Feast |
|---|---|---|
| H.H. Pope Shenouda III (1923-2012) | "117th Pope of Alexandria" | none |
| Fr Matthew the Poor (Matta El-Meskeen, 1919-2006) | "Coptic monk of St Macarius Monastery" | none |
| St Silouan the Athonite (1866-1938) | saint, canonized 1987 | only if the Coptic source lists him |

**Silouan.** Only Silouan's own words count. In practice that means Part II, plus statements in Part I that are clearly marked as his. Sophrony's own text is never a main saying.

**Chryssavgis.** His own prose is never quoted. His translation of Zosimas may be used, at most 4 sayings, labelled "Abba Zosimas, *Reflections* n, tr. J. Chryssavgis".

**Position in a day.** A modern saying never takes the **core** position. It is preferred as the **application**, where a modern voice helps the reader carry the teaching into today.

**Limits.** At most 15% of sayings are modern, and the Theological Reviewer checks each for sensitivity.

**Secondary quotations.** Fathers quoted inside a modern or secondary book (Shenouda quoting Isaac, Matthew's "Sayings of the Fathers" sections, the sayings Chryssavgis cites) are **never** main sayings attributed to the original Father. If the same text exists in a primary book we own, we use that. Otherwise the commentary may paraphrase it with the citation "as quoted in …".

## 8. Desert Fathers through Ward

Ward is now the primary Desert source, and Ammas are included: Syncletica, Theodora, Sarah. Rules:

- **Citation:** "Abba Poemen 21, *The Sayings of the Desert Fathers*, tr. Benedicta Ward (Mowbray 1975), p. 171".
- **What is quoted:** the excerpt may start inside the saying, at the words spoken, so the "Abba X said," frame is optional, because the attribution line already names the speaker. The excerpt must still be contiguous and verbatim. Narrative sayings qualify only if the whole story fits within 100 words and stands alone.
- **Ward's own material:** her biographical notes and introduction are editorial. They are never quoted or closely paraphrased.
- **Attribution:** Ward warns that some names are confused, for example the two Macarii. We credit the Abba Ward names. The Pseudo-Macarian homilies are never merged with Ward's Macarius: the homilies are "attributed to St Macarius" and are never the core of his feast day. Feast-day cores for Desert saints come from Ward.
- **Cassian's Abbas** keep the debate rule. Cassian is the credited author and the Abba is the `speaker`: "Abba Moses, in St John Cassian, *Conferences* I.4". They are not used on feast days, because Ward supplies Moses the Black.

## 9. How sets are formed and scored, without keyword matching

1. **Read, then summarise.** The Curator reads whole works. For each accepted saying it writes a one-sentence `teaching` and assigns `day_themes` and `roles` *by meaning*. Text search may be used only to locate a passage already read, never to find candidates.
2. **Group from the summaries.** For each day theme, the Curator works from the teaching statements:
   - It picks the clearest and most central **core**.
   - It then picks a **deepening** that answers why, or shows the inner cause or the further degree.
   - Last comes an **application**: a concrete practice or a personal counsel.
   - Sets are drafted from the summaries and then checked against the full texts.
3. **Score coherence, 1-5 for each:**
   - **same teaching:** all three are about the day theme in its main sense, not through a shared word
   - **agreement:** no tension between them, and no saying changes meaning beside its neighbours
   - **progression:** core → deepening → application really builds
   - **voices:** three Fathers, and the buckets as in section 6
   - **fit:** comparable tone, ≤210 words, unhurried
   
   The coherence `score` is the lowest of the five. Only sets with **≥4** are kept, by both Curator and Reviewer.
4. **Independent review.** The Reviewer re-reads each saying in context from its page range, then reads the set as a whole. It scores blind to the Curator's scores and records reasons.
   - A set is rejected if any pairing distorts a Father. Examples: Silouan's "keep thy mind in hell" used to illustrate despair, or a saying on righteous anger paired with one forbidding all anger.
   - A rejected set's sayings return to the pool.
5. **Logging.** `selected_passages.md` lists the accepted days, with their sets, scores and reasons. `rejected_passages.md` lists rejected sayings (incipit only) and rejected sets (ids and reasons).

## 10. "For Meditation" for three sayings

- **Length:** 150-300 words in 1-2 paragraphs, visibly labelled as written for this app.
- **Paragraph 1** draws the line through the three sayings: how the deepening opens the core and how the application lands it. Each Father is named. One Father's view is never attributed to another, and real differences of emphasis are not smoothed over.
- **Paragraph 2** gives one or two connections: a Psalm (preferred), the Gospels or Epistles, an Old Testament figure, or another Father quoted verbatim from my books or paraphrased with a locator and anchor. It then turns toward the day.
- **The practical question** closes the meditation. It is stored separately so Listen and notifications can use it.
- **Unchanged from the debate:** Scripture is verified against the VPL files (LXX display numbering), each reference carries `allusion_keywords`, and the banned framings still apply. A one-sentence "what these Fathers mean together" is written before drafting.
- **Theological Reviewer:** checks the meditation against all three sayings in context and every verse cited. Every meditation is marked "awaiting priest" in `commentary_review.md`.
- **Context note:** 60-120 words. It gives one clause placing each Father (era, place, work) and states the theme. Any term a saying needs is explained here.

## 11. Feast days and seasons

**Feast days.** For each quoted saint with a verified Coptic date, we build **one dedicated feast-day set**. That saint's most characteristic saying is the core (`sayings[0]`), on a fitting theme: Arsenius → silence and flight, Moses the Black → not judging, Anthony → perseverance in temptation.

**Feast-day exclusions:**
- attributed works (the "Antony" text in the Philokalia, Pseudo-Macarius)
- speakers recounted by Cassian
- Evagrios
- modern authors without a Synaxarium entry

When two saints share a day, a fixed order decides. Assigning dates is the calendar team's job.

**Season pools** (distinct days):

| Pool | Days |
|---|---|
| Great Lent | **≥30** |
| Holy Week | 7, one fixed day each from Palm Sunday to Holy Saturday |
| Paschal | ≥15 (joy, love, thanksgiving; no penitential gloom) |
| Nativity Fast | ≥12 |
| Apostles' Fast | ≥8 |
| Nineveh | uses the Lenten pool |

Beyond each pool, the season draws on ordinary days whose primary themes fit it. For Lent these are repentance, prayer, watchfulness, asceticism and humility.

**Precedence:** Pascha and Holy Week, then feast, then season, then rotation.

## 12. Reading paths (made of days)

Each path has an introduction of 80-150 words in our own words, an ordered list of day ids and a "continue" position. Paths reuse reviewed days. Opening a path never alters the calendar cycle.

| Path | Days | Status |
|---|---|---|
| Seven Days on Humility | 7 humility days | required |
| Beginning the Ladder | 10 days, each with a Ladder saying, ordered by Step (1 → 30) | required |
| Watchfulness and the Thoughts | 10 | required |
| Lenten Path of Repentance | 14, from the Lenten pool | required |
| The Jesus Prayer | 7 | if yield allows |
| Stillness | 7 | if yield allows |

Jesus Prayer mode shows about 12 verified short sayings on the Prayer, which may also appear in days.

## 13. "Ask the Fathers" index

`themes.json` gives every day theme and subtheme its `synonyms`, everyday `phrases` and `opposite` virtue, with about 450 entries. Examples: "can't pray" → dryness in prayer, listlessness; "snapped at my kids" → anger and meekness; "hopeless" → hope against despair; "jealous", "judging people" → not judging, love of neighbour.

At build time, `ask_index.json` maps each term to weighted **days** (day theme 3, primary 2) and **sayings** (subtheme 2, words in the teaching statement 1).

Results show:
- up to 3 days
- then up to 6 single sayings, at most 2 per Father, as real reviewed text only
- the remedy theme as a chip
- the fixed note that the app does not replace a spiritual father or confession

## 14. Glossary and lives

**Glossary.** About 45 terms, 30-60 words each, in our own words, each with a pronunciation entry:
- the round-1 terms
- *abba/amma*, *accidie* (Ward's spelling, cross-referenced to acedia)
- the places Scetis, Nitria, Kellia and the Thebaid
- *staretz*, *metanoia*, *synaxis*

The build fails if a term is used nowhere.

**Lives.** Every credited Father gets a life, about 75 in all:
- 120-200 words for major Fathers
- 60-100 words for the Abbas and Ammas from Ward, written from general knowledge and not from Ward's notes
- speakers recounted by Cassian get a short note on the host's page

Lives state uncertain dates as uncertain, show a feast only when it is verified, and are checked by the Theological Reviewer.

## 15. Saints by book (summary)

| Book | Fathers |
|---|---|
| Philokalia | Isaiah, Evagrios (no "St"), Cassian, Mark, Hesychios, Neilos, Diadochos, John of Karpathos, "Antony" (attributed), Theodoros, Maximos, Thalassios, John of Damaskos, Philimon, Theognostos, Philotheos, Ilias, Peter of Damaskos, Makarios (paraphrase), Symeon the New Theologian, Nikitas, Theoliptos, Nikiphoros, Gregory of Sinai, Gregory Palamas |
| Ward | about 130 Abbas and Ammas; release 1 aims for ≥25 of them (Anthony, Arsenius, Agathon, Ammonas, John the Dwarf, Macarius, Moses, Poemen, Pambo, Sisoes, Syncletica, Theodora, Sarah, Isidore, Joseph of Panephysis, Daniel, Epiphanius, Ephrem…) |
| Single-author books | Isaac; Climacus; Cassian (Conferences, with their Abbas as speakers); Macarius (attributed); Silouan; Matthew the Poor; Shenouda III |
| Chryssavgis | Zosimas only |
