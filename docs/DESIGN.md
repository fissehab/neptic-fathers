# The Neptic Fathers: Design (Revision 2)

**The Neptic Fathers: Daily Wisdom on Watchfulness and Purity of Heart.** This document is the single source of truth for Phase 3.

**Status:** Revision 2, 2026-11-28. It replaces the single-quote design (Revision 1) completely.

**What it rests on:**
- the owner's updated spec (`./instructions`);
- `work/CONTEXT.md`, including SPEC CHANGE and MORE BOOKS;
- `SOURCES.md`;
- the Revision 2 proposals (`docs/proposals/01–04`) and the debate files `docs/proposals/debate/r2_*`;
- the lead's final rulings.

**When documents disagree,** this one wins. There is one open question, for the owner only: the push server (section 10).

---

## 1. Product summary

- **What it is:** an installable, offline-capable PWA.
- **The daily lesson:**
  - **one theme** and **three short sayings** from three different Fathers, ordered core teaching → deepening → practical application;
  - a context note and a "For Meditation" commentary drawing the three together, both in our own words;
  - one practical question.
  - A day is 500–700 words: about 4½–6 minutes of listening, plus reflection.
- **Sources:** every saying is verified word for word against the owner's books in `source_books/` (17 usable books) and cited with saint, work, reference, translation and page. Scripture in the commentary is verified against Brenton (LXX) and the KJV.
- **Further reading:** browse by theme, saint, work and Scripture; search; Ask the Fathers; favorites of days or single sayings; history; journal; reading paths; glossary; lives; Listen; sharing with day and saying pages; quote cards and a theme card; a background Coptic calendar (feasts, seasons, Pascha); an optional morning reminder.
- **Hosting:** `https://fissehab.github.io/neptic-fathers/`, repo `fissehab/neptic-fathers`, served from `gh-pages`. It installs exactly like LexiMaster.
- **Principles:**
  - The Fathers' words are never altered, cut or invented.
  - Our words are always visibly ours.
  - No account, no tracking, no third-party requests.
  - No streaks, points, badges, totals or "missed day" messages. The only record is a quiet private history.
  - WCAG 2.2 AA.

---

## 2. Screens and navigation

The wireframes, type and colour tokens, icon and responsive rules are those of `docs/proposals/02_ui_ux.md` (Revision 2), as amended by `r2_round1_uiux.md` and `r2_round2_uiux.md`. The decisions below are binding.

### 2.1 Tabs and routes

**Tabs:**

| Tab | Holds |
|---|---|
| Today | today's day |
| Explore | Themes (first), Saints, Works, Scripture; search; paths; lives; glossary |
| Ask | Ask the Fathers |
| Notebook | Favorites, Journal, History |

**Settings, About and Credits** open from the gear button.

**Layout by width:**
- below 720 px: a bottom tab bar;
- from 720 px: an 84 px rail;
- from 1100 px: a 220 px rail with a list-and-detail split.

**`app/routes.json`** is the single route list, read by both the build (which writes one real `index.html` per enumerable route) and the router. Every URL ends in `/`, and nothing is hash-only.

| Kind | Routes |
|---|---|
| Content, pre-rendered with OG tags | `/d/<day-id>/`, `/s/<saying-id>/` |
| Alias | `/today/`: renders the pinned day, carries `noindex` and site-level OG tags, and is **never** shared. Copy and Share always produce `/d/<id>/` |
| Browse | `/theme/<id>/`, `/saint/<id>/`, `/work/<id>/`, `/scripture/<book>/`, `/path/<id>/` |
| Tab roots | `/` (Today), `/explore/`, `/ask/`, `/notebook/` |
| Pages | `/favorites/`, `/journal/`, `/history/`, `/glossary/`, `/lives/`, `/paths/`, `/search/`, `/settings/`, `/about/`, `/credits/` |
| Queries | `/search/?q=`, `/ask/?q=` |
| Fallback | `404.html` (the same shell: "This page isn't here") |

**Further route rules:**
- Back always reaches Today, even after a standalone launch on a deep link.
- The manifest `shortcuts` are Today (`./today/`) and Journal. `start_url` is `./`.

### 2.2 Today, day and saying views

**Today and `/d/<id>/`, from top to bottom:**
1. The date and season or feast line ("Feast of St …").
2. A label with the primary theme (linking to the theme page), then the day **title** as h1.
3. "Three voices: …", hidden below 360 px.
4. Day actions: [Listen ▾ Full lesson / Sayings only] [♡ Save day] [↗ Share day].
5. The three sayings, each in full:
   - a muted role label (**I · THE TEACHING**, **II · GOING DEEPER**, **III · IN PRACTICE**; on a feast, "I · THE TEACHING · on his feast");
   - an optional muted attribution prefix ("Attributed to", "As recounted by St John Cassian", "From Unseen Warfare, edited by");
   - the saint name line in accent small caps and a muted descriptor line;
   - the saying, in EB Garamond, 21 px on phones and 24 px from 720 px, with a 3 px oxblood rule;
   - the citation;
   - per-saying icons [▷ this saying] [♡] [↗]. Below 360 px or at 150% text size or more they collapse into one **⋯ Saying options** button.
6. Sayings are separated by space and a gilt "· ✠ ·" ornament, never boxes.
7. Below the sayings:
   - a fleuron;
   - CONTEXT;
   - the FOR MEDITATION panel, labelled "Written for this app as an aid to reflection";
   - FOR TODAY, the question;
   - "Reflect in your journal";
   - [Make a theme card], shown only when it fits;
   - "More on <theme>", "About these Fathers", "Yesterday's day" (read from history).

**On `/d/<id>/`** the date line becomes "A day on <theme>". When a day is opened from a path, a footer reads "Part of: <path> (3 of 7) [Continue]".

**`/s/<id>/`, the saying view:**
- The saying in full, its citation, and [Listen] [Save] [Share] [Image].
- "One of three voices on <theme>", with the other two linked.
- [Read the whole day and its meditation].
- The meditation is never shown on this page.

**Layout test (e2e):** at 320×568 and 100% text size, saying I starts within the first 600 CSS px.

**Citations without printed pages** (*The Arena*, *Unseen Warfare*): on screen and on cards, "ch. 33 · p. 245 of this edition". "PDF" never appears on screen. The Work page and Credits explain this once. Audit documents keep "PDF p. N".

### 2.3 Other screens

**Theme page:** the theme's days (each shown as its title and three Fathers), then all its sayings in full.

**Saint page:** descriptor, life, works, sayings, each with "in: <day> ›".

**Work page:** translation, publisher, year, status, "Please buy the book", sayings in reference order.

**Scripture:** books in canonical order, LXX names first, Psalms in LXX numbering with the KJV number in brackets. Each verse lists the days whose meditation cites it.

**Search:** offline. Results are grouped "In the Fathers' words", then "In the notes".

**Ask:**
- An input and common chips; a "Matched: …" line shows which themes matched.
- At most 3 **days** first, then at most **6 sayings**, at most 2 per Father.
- Always visible: "These are passages from the Fathers, not advice. This app does not replace a spiritual father or confession."

**Notebook:**
- **Favorites:** chips [All] [Days] [Sayings]. Saving a day does not save its sayings, and the reverse.
- **History:** one plain row per date, with no totals.
- **Journal:** see below.

**Journal:**
- There is one entry per occurrence, keyed to `{day_id, local date}`. A returning day opens an empty box, with "Earlier reflections on this day" collapsed below it. It never shows a count and never says "you missed".
- **Autosave** after 800 ms.
- **Fixed warning:** "Your journal stays only on this device and is never uploaded. It is lost if you clear this website's data in your browser, uninstall the app, or change devices. Use Export to keep a copy."
- A Safari-tab hint suggests installing first.
- **Export and import** are as in section 5.15.

**Settings:**
- Theme: Auto, Light, Sepia or Dark.
- The evening theme (Sepia, 19:00–06:00, on by default when the theme is Auto; never lighter than a dark system).
- Text size in 5 steps (87.5–150%).
- Voice and speed (0.9× default), and the default Listen mode.
- Morning reminder.
- Export, Import, Erase all.
- Version.

**About:**
- *Nepsis* and who the neptic Fathers are.
- "The Fathers span the Eastern Orthodox and Coptic traditions."
- "The 'For Meditation' notes are written for this app as aids to reflection; only the quoted sayings are the words of the Fathers."
- Privacy.

**Credits:**
- All 17 translations, with publisher, year and status, plus "Please buy the full books".
- Brenton LXX and the KJV (Crown patent in the UK).
- *Unseen Warfare*'s history in one neutral sentence, naming Scupoli.
- Font licences.

### 2.4 Design carried over

**Fonts:** self-hosted, **150 KB hard budget**:
- EB Garamond Regular for the Fathers' words and cards;
- Literata roman (400–600) and Literata italic for body, commentary and Scripture;
- `system-ui` for controls.

**Colour tokens:** Light, Sepia and Dark (02 §5). Text pairs are at least 4.5:1 and UI boundaries at least 3:1.

**Icon:** the oil-lamp flame over an open book, on oxblood.

**Five signals separate the Fathers from us:**
1. typeface;
2. the saying rule against the tinted meditation panel;
3. the label;
4. a fleuron;
5. markup: each saying is a `<figure><blockquote>` with a `<figcaption>`; the commentary is an `<aside>` with a heading.

**Accessibility:**
- Targets at least 44 px; a 2 px focus ring.
- One `aria-live` region.
- Role labels are read inside the heading: "Saying 1 of 3, the teaching".
- Reduced motion honoured; a skip link.
- Greek terms wrapped in `<i lang="el-Latn">`.
- axe-core in CI.

---

## 3. Content plan

### 3.1 Sources and page maps (17 usable books)

**How page numbers are found:** they are detected per page from footers and running heads and must keep rising. The offsets below are checks, never the method.

**Editorial ranges** (introductions, notes, indexes, plates, filler) are declared in `tools/books.toml` and can never match a saying.

| # | Book (key) | Status | Page cited | Map | Editorial ranges and special rules |
|---|---|---|---|---|---|
| 1 | Philokalia vols 1–4, Palmer/Sherrard/Ware (`philokalia`) | © | vol. and printed page | inline `[Vn] p` markers | introductions and notes; "holybooks.com" boilerplate |
| 2 | Isaac, *Ascetical Homilies*, HTM 1984 (`isaac`) | © | printed | PDF 119–300: PDF − 116; PDF 301 = p. 197; PDF 302–488: PDF − 104 | printed pp. 185–196 **missing** from the owner's copy (end of Homily 37, the start of Homily 38 at p. 187, all of Homily 39); PDF 301–488 are OCR text, and each such excerpt is checked against the page image |
| 3 | Climacus, *Ladder*, Moore 1959 (`ladder`) | © (conservative) | "p. N of this edition" | PDF page (no print pagination) | footnote bodies and callouts |
| 4 | Matthew the Poor, *Orthodox Prayer Life*, SVS 2003 (`matthew`) | © | printed | PDF + 2 | ABBYY OCR; its "Sayings of the Fathers" sections are never main sayings |
| 5 | Ward, *Sayings of the Desert Fathers*, 1975 (`ward`) | © | printed | PDF − 34 (PDF 36–291) | introduction, Ward's notes, index. ABBYY OCR: 49 letter-spaced runs. Saying numbers must run in sequence per Abba |
| 6 | Cassian, *Conferences*, Gibson, NPNF 1894, CCEL (`cassian`) | **PD** | "p. N (CCEL edition)" | CCEL footer = PDF − 20 | footnote blocks, chapter headings. The speaking abbot goes in `speaker` |
| 7 | *Fifty Spiritual Homilies*, Mason 1921 (`macarius`) | **PD** | "p. N (Mason)" | header = PDF − 56 (PDF 58–372) | index. Spaces before `; : ? !` closed up; margin Scripture refs and callouts stripped. Excerpts crossing a stripped margin ref are hand-checked |
| 8 | *Saint Silouan the Athonite*, SVS 1999 (`silouan`) | © | printed | PDF − 10 | only Silouan's words: Part II (from p. 263), or direct speech in Part I. Sophrony's narration is editorial |
| 9 | Chryssavgis, *In the Heart of the Desert*, 2003 (`chryssavgis`) | © | printed | PDF − 24 (PDF 26–67); PDF − 40 (PDF 85–203) | **PDF 68–84 picture plates excluded.** His own prose is excluded. 120 stray glyphs; "°" callouts stripped; every declared correction checked against the page image |
| 10 | Shenouda III, *The Life of Repentance and Purity* (`shen_rep`) | © | printed | = PDF | — |
| 11 | Shenouda III, *The Spiritual Man* (`shen_spirit`) | © | printed | PDF − 2 | ✥ ornaments stripped |
| 12 | Shenouda III, *Diabolic Wars* (`shen_wars`) | © | printed | = PDF | — |
| 13 | Shenouda III, *Discipleship* (`shen_disc`) | © | printed | = PDF | — |
| 14 | Shenouda III, *The Life of Thanksgiving* (`shen_thanks`) | © | printed | = PDF | translator not stated |
| 15 | Shenouda III, *The Life of Faith* (`shen_faith`) | © | printed | = PDF | — |
| 16 | Brianchaninov, *The Arena*, tr. Lazarus Moore, HTP 2012 (`arena`) | © | "ch. N · p. N of this edition" | PDF page (no folios) | **PDF 1–39 and 437–619 excluded** (front matter, foreword, glossary, biography, notes, indexes). PDF 40–44, his own introduction, is quotable. About 137 near-empty pages are chapter-title pages. All superscript callouts (412 in the body) are stripped **before** NFKC |
| 17 | *Unseen Warfare*, ed. St Nicodemus and St Theophan, Orthodox Publishing 2020 (`unseen_warfare`) | © | "Part n, ch. N · p. N of this edition" | PDF page (no folios) | **PDF 3–7 (contents) and 377–720 (an unrelated modern Bible text) excluded.** Part One, *The Spiritual Combat*: PDF 8–266. Part Two, *The Path to Paradise*: PDF 267–376, chapters 1–27. Near-empty pages are section breaks |
| — | *Letters of Barsanuphius and John*, "sample" (`barsanuphius_letters_sample`) | — | — | — | **Excluded.** `ingest.py` refuses it with a non-zero exit; no work or translation entry exists |

**Not in the folder:** the Coptic Synaxarium. Feast dates come from published Coptic sources (section 3.9). There is no `favorites.md`, so there is no owner priority list.

**Text for curation to add to SOURCES.md** (book 17). I checked the owner's copy:

> *Unseen Warfare* (Orthodox Publishing, 2020), owner's copy: Part One, "The Spiritual Combat", runs PDF 8–266 (about 60,000 words). Part Two, "The Path to Paradise", runs PDF 267–376 (about 23,000 words): chapters 1–27, ending with a doxology at PDF 376. Everything from PDF 377 to 720 is unrelated filler (chapters of a modern Bible translation) and is excluded, as is the contents list at PDF 3–7. Part Two is therefore much shorter than Part One, and the owner's copy may lack material that printed editions include after chapter 27. Curation uses only PDF 8–376. The edition names no translator.

*Note to the lead.* The debate said Part Two is "mostly missing". The file shows a complete 27-chapter Part Two (PDF 267–376) that closes with a doxology. The text above states what is verifiable and records the possible gap. If the owner's printed reference shows more chapters, curation adds that note.

### 3.2 Copyright rule and the quotation ledger

This is a self-imposed fair-dealing policy, not legal advice. The limits live in `content/translations.json` only, and are enforced by `tools/quote_ledger.py` in `make check` and after every curation batch.

**Length limits:**

| Rule | Copyrighted | Public domain (Cassian, Mason) |
|---|---|---|
| Per saying | target 40–80 words; warn above 80; **fail above 100** | **fail above 120** |
| Per day | the three sayings together 90–210 words | same |
| Per book | warn at 1.5%; **fail above 2.0%** of body words (`book_stats.json`, editorial ranges excluded) | no cap; reported |
| Spacing | at least 1,500 source words between spans from one book; at most 3 per chapter, step, homily or conference; no long runs | — |
| Ward | at most 4 sayings per Abba (6 for Anthony and Poemen); never consecutive numbers | — |
| Ladder | average 60 words or fewer; 22–26 sayings; never quoted in commentary (paraphrase only) | — |
| Small books | *Life of Faith*, *Thanksgiving* and *Discipleship*: at most 4 sayings each; all Shenouda books share one author quota of 25 | — |

**What the ledger counts:**
- Each book's quoted words are the **union of verified source spans**, so a span is counted once.
- Spans come from sayings and from commentary quotations (records with `use: "commentary"`, which have no URL).
- **Rejected candidates carry no text,** so they count nothing.
- **Other surfaces** (cards, the theme card, `/d/` and `/s/` pages, OG images, share text, notifications) may only reuse counted spans. A build test asserts this.
- Zosimas is also reported as a share of his section.

**Own words:** each day's own words (context, meditation and question) must be at least **1.5 × the copyrighted words** quoted that day. Public-domain words are excluded.

**Report:** `docs/quotation_totals.md`, one row per book: body words, sayings, saying words, commentary words, union, %, headroom, status, largest span.

### 3.3 Composing a day

**Length (`lint_days.py`):** a day is **500–700 words**:

| Part | Words |
|---|---|
| Sayings | 90–210 (each saying ≤100; PD ≤120) |
| Context | 60–120 |
| Meditation | 200–300, in 1–2 paragraphs |
| Question | 10–25 |

The caps allow at most 655 words. At about 120 words a minute, with pauses, listening takes about 4½–6 minutes; the question and journal invite the rest of the spec's 5–10 minutes.

**Hard rules for each day:**
- **Three different Fathers** by canonical ID (`speaker` if set, otherwise `saint`). No two sayings from the same author; the six Shenouda books are one author.
- **At most 2 Philokalia sayings.**
- **Era buckets:** at least 2 different buckets; 3 buckets on at least 50% of days.
- **20th-century "modern" authors** (Shenouda III, Matthew the Poor, Silouan): at most one per day; never the core (preferred as the application).
- **Shenouda III and Matthew the Poor** never on the same day.
- **`moses-cassian` and `moses-black`** never on the same day.
- ***Unseen Warfare*:** at most one per day; never the core; never on the same day as *The Arena*.
- **Feast days:** the feast saint's saying is first.

**Order of the three:**
1. **core:** the clearest statement of the teaching;
2. **deepening:** why, the inner cause, or a further degree;
3. **application:** a concrete practice or personal counsel.

**Sets are formed from meaning, never from keywords:**
- The Curator reads whole works and writes each saying's one-sentence `teaching`, its `senses` and the `roles` it fits.
- Sets are drafted from the teaching statements, then checked against the full texts.
- Text search may only locate a passage already read.

**Coherence:** both judges score five sub-scores 1–5, each with a reason:
- **same_teaching:** all three are about the day theme in its main sense, not through a shared word;
- **agreement:** no tension, and no saying changes meaning beside its neighbours;
- **progression:** core → deepening → application really builds;
- **voices:** three Fathers, with the buckets above;
- **fit:** comparable tone, within the word window.

Each judge's score is the minimum of the five. **Both must be at least 4.** The day also records:
- `agreement`: one sentence on what the three teach together;
- `roles`: why each saying holds its position;
- `no_distortion`: what each Father means by any shared term.

**Ambiguous senses:**
- `themes.json` lists the senses of each ambiguous term:

  | Term | Senses kept apart |
  |---|---|
  | fear | of God / passion |
  | tears | compunction / self-pity |
  | anger | righteous / passion |
  | flight | from people / from temptation |
  | watch | nepsis / eschatological |
  | silence | virtue / sullen |
  | hell | Silouan's "keep thy mind in hell" / despair |
  | hatred | of one's own will / of a neighbour |
  | self-love | philautia / proper care |
  | world | creation / the passions |
  | body | adversary / temple |
  | knowledge | gnosis / learning |
  | desire | divine eros / lust |
  | judging | discernment / condemning |
  | obedience | to an elder / to one's thoughts |

- Every saying that uses such a term declares its sense.
- **The lint fails any day that mixes senses of one term.**
- A low-overlap keyword-only screen and a boilerplate-reason screen flag days for the Reviewer.

**Days are fixed units:**
- A day recurs in later cycles with the same ID and the same three sayings in the same order.
- Only the context, meditation and question may change, and only through re-review, logged in `commentary_review.md`.
- Each saying belongs to exactly one day, permanently.

### 3.4 Selection and two-stage review

**Curator:**
- Reads whole chapters, steps, homilies and Abba sections.
- Separates the Father's own teaching from editorial material.
- Scores the six criteria 1–5, each with a reason: standalone, complete, edifying, central, memorable, undistorted.
- Groups the sayings into days and scores coherence.

**Selection lint** (`lint_excerpts.py`). It flags excerpts that:
- open with And, But, For, So, Thus, This, Such, He, They or It;
- contain transitional phrases ("as we said", "the following", "let us now", "concerning this");
- end with ":".

**Overriding** the lint needs a written reason.

**Reviewer:**
- Scores blind, without seeing the Curator's scores.
- Re-reads each saying from its page range, then each set as a whole with all three sources in context.
- Rejects weak, fragmentary, transitional, out-of-context or poorly matched items, with a reason code.
- **Codes for sayings:** fragmentary, transitional, dangling referent, out of context, not central, over budget, OCR doubt, attribution, secondary quotation, Catholic usage, typo in source.
- **Codes for sets:** keyword-only, meaning-changed, weak progression, voices, mixed senses.

Only sayings and sets that **both** accept, with every score at least 4, enter the app.

**Audit trigger:** if the acceptance rate falls outside 25–85%, the owner audits a 10% sample.

**OCR and declared corrections:**
- Each declared OCR correction is a single token and is checked against the page image.
- Applies to Isaac PDF 301–488, Ward, Chryssavgis and Matthew.
- Typos in the source are never corrected. Such excerpts are rejected.

**Attribution and secondary quotations:**
- **Secondary quotations are never main sayings.** This covers Fathers quoted inside Shenouda, Matthew the Poor, Chryssavgis's own prose, *The Arena* and *Unseen Warfare*. Use our primary book for the same saying, or paraphrase in commentary "as quoted in …".
- **The one exception is Chryssavgis's own translations of Desert sayings.** Up to **8** sayings, at most **4 from Abba Zosimas**, and only when all of the following hold:
  - the saying is absent from every primary book (an automated 8-word shingle search plus the Reviewer's check against Ward's Abba index);
  - it is set off as a quotation in his text;
  - it is checked against the page;
  - it is never a feast core.

  Credit: "Abba X, as translated in J. Chryssavgis, *In the Heart of the Desert*, p. N", or "Abba Zosimas, *Reflections* n, tr. J. Chryssavgis". Each carries a `source_note`.
- **The 70% own-words rule.** At least 70% of the excerpt must be the author's own sentences; quoted text and Scripture together are at most 30%, and the excerpt never begins with quoted words. It applies to:
  - every 20th-century "modern" saying;
  - *The Arena* and *Unseen Warfare*.
- ***Unseen Warfare* specifics:**
  - **Catholic-terms lint** (rejects): "mortal sin", "venial sin", "pardonable sin", "merit" used as a verb, and steps of imaginative meditation (e.g. "imagine/picture yourself…", "place yourself in the scene").
  - Every saying carries `review_flag: "catholic-origin"`. The Theological Reviewer confirms in writing that it is clearly Orthodox teaching.
  - Credit: "*Unseen Warfare*, ed. St Nicodemus the Hagiorite and St Theophan the Recluse (based on L. Scupoli)". Never "St Theophan says".
  - At most 15 sayings.
- **Other attributions:**
  - The Philokalia's "On the Character of Men" is "attributed to St Antony the Great": at most 2 sayings, never on his feast.
  - Evagrios: no "St", no feast, at most 4 sayings.
  - Pseudo-Macarius (Mason and the Philokalia paraphrase) is "Attributed to St Macarius the Egyptian" and never a feast core.
  - *The Three Methods of Prayer* is "attributed to St Symeon the New Theologian".
  - Cassian's abbots are speakers, never feast cores.

**Honorifics** follow the title each Father's own Church gives him:

| Father | Name line and descriptor | Notes |
|---|---|---|
| Pope Shenouda III | "Pope Shenouda III" / "117th Pope of Alexandria · †2012" | "H.H." kept in citations as published; no "St"; no feast (8 Baramhat is not used) |
| Matthew the Poor | "Fr Matthew the Poor" / "Coptic monk of St Macarius Monastery · †2006" | no feast |
| St Silouan | "St Silouan the Athonite" | 20th-century "modern"; a feast only if both Coptic sources list him (none expected) |
| St Sophrony | never on a saying's name line | "St Sophrony" if paraphrased in a meditation |
| St Ignatius Brianchaninov, St Theophan, St Nicodemus | canonized 18th–19th-century saints | **not** "modern"; *The Arena* may be a core; feasts only if both Coptic sources list them (none expected) |

### 3.5 Release size, quotas, balance

**Target: 150 days in total, reserved days included. Launch minimum: 100 days.**

| Group | Target | Launch minimum |
|---|---|---|
| Feast days (reserved) | at most 20 | every verified feast saint has a day or `no-qualifying-set` |
| Holy Week (reserved) | 7 | 7 |
| Pascha (reserved) | 1 | 1 |
| Ordinary | about 122 (G ≈ 102) | 72 or more |
| … tagged Great Lent | 30 or more | 20 or more |
| … Paschal | 15 or more | 10 or more |
| … Nativity Fast | 12 or more | 8 or more |
| … Apostles' Fast | 8 or more | 6 or more |
| … Nineveh | 3 (may overlap Lent) | 3 |

**Curation order:** feast, Holy Week and Pascha days first; then season pools; then ordinary days. The ≥4 bar and the coherence floor are never relaxed.

**Release 1 saying quotas (450):**

| Book | Sayings |
|---|---|
| Philokalia | 150 |
| Isaac (at most 22 from OCR pages) | 45 |
| Ward (at least 25 Abbas and Ammas) | 43 |
| Cassian | 40 |
| Macarius | 36 |
| Silouan | 30 |
| Ladder | 26 |
| Shenouda III, six books | 25 |
| *The Arena* | 20 |
| *Unseen Warfare* | 15 |
| Matthew the Poor | 12 |
| Chryssavgis translations | 8 |

**Balance:**
- **Modern share:** 67 sayings (14.9%), within the 15% cap.
- **Per Father:** at most 10% of sayings (45) by canonical ID, across books.
- **Per primary theme:** at most 14% of days.

**Era buckets** (`saints.json` `tradition_bucket`, used for checks only):

| Bucket | Share |
|---|---|
| Egyptian desert | ~35% |
| Syriac | ~10% |
| Sinai and Palestine | ~12% |
| Byzantine neptic | ~21% |
| Russian and Athonite, 18th–19th c. | ~8% |
| Modern, 20th c. | ≤15% |

**The final summary reports:**
- the number of days built;
- the reserve size;
- each book's headroom;
- and the sentence: "N days built; each ordinary day returns about every N_o − 20 days (2–3 times a calendar year); feast, Holy Week and Pascha days once a year."

### 3.6 Meditation and context

**Context note:** 60–120 words. One clause places each Father; terms are explained.

**Writing the meditation:**
- First a one-sentence `meaning` for **each** saying, then the joint `agreement` sentence.
- **Paragraph 1** draws the line through the three, naming each Father. It never attributes one Father's view to another and never smooths over a difference.
- **Paragraph 2** makes one or two connections: a Psalm (preferred), the Gospels or Epistles, an Old Testament figure, or another Father, either quoted verbatim (a ledgered commentary record, at most 40 words, never the Ladder) or paraphrased with a locator and an anchor hash.
- It ends with the question.

**Forbidden:** psychological, self-help, juridical-penal, Pelagian and universalist framings; moralizing; our own opinions.

**Scripture:**
- Old Testament from Brenton, New Testament from the KJV, always naming the translation.
- Every reference carries a `quote` or `allusion_keywords`.
- Psalms are shown "Ps 50:17 (51:17 KJV)"; LXX names come first ("1 Kingdoms (1 Samuel)").

**Theological Reviewer:**
- Gets all three sayings in their full contexts and every cited verse in full.
- Rejects anything inaccurate, speculative, contrary to Orthodox teaching, not truly connected, or stating a Father's view with no support in his saying.
- `docs/commentary_review.md` holds every day with its references and its theological verdict. No priest's review is required (owner decision 2026-11-30).

### 3.7 Themes, Ask index, glossary, lives, paths

**Themes:**
- The ten primary themes of the spec.
- Under them, **day themes** (about 60, per 01 Revision 2 §3), each able to carry 2–4 distinct days. A *Paschal* family covers joy and thanksgiving.
- The "Passions & remedies" browse view uses the opposite pairs.

**Ask the Fathers:**
- Synonyms, everyday phrases (about 450 entries) and opposites live in `themes.json`.
- The build writes term → weighted **days** (day theme 3, primary theme 2) and **sayings** (subtheme 2, teaching words 1).
- Matching is fuzzy and offline.

**Glossary:**
- About 47 terms, 30–60 words each, our words, each with a pronunciation.
- Includes *abba/amma*, *accidie*, Scetis, Nitria, Kellia, *staretz*, *metanoia*, *synaxis*, *prelest* and *self-distrust*.
- The build fails if a term is used nowhere.

**Lives** (about 80):
- 120–200 words for major Fathers; 60–100 words for Ward's Abbas and Ammas.
- Short notes for speakers.
- Lives are added for Brianchaninov, Theophan and Nicodemus.
- Written from general knowledge, never from translators' notes. Uncertain dates are stated as uncertain. Checked by the Theological Reviewer.

**Paths** (each an 80–150-word introduction, ordered day IDs and a continue position):

| Path | Days | Gate |
|---|---|---|
| Seven Days on Humility | 7 | required |
| Beginning the Ladder | 10 (each with a Ladder saying, ordered by Step) | required |
| Watchfulness and the Thoughts | 10 | required |
| Lenten Path of Repentance | 14 | required |
| The Jesus Prayer | 7 | if yield allows |
| Stillness | 7 | if yield allows |

Opening a path never alters the calendar cycle.

### 3.8 Review documents

- **`docs/selected_passages.md`:** every day with its three sayings in full, both score sets, the coherence record, the days-built headline, the distributions and the ledger summary.
- **`docs/rejected_passages.md`:** rejected sayings as **locator only** (book, reference, printed and PDF page, span hash, word count, both judges' scores and reasons, reason code), with **no text**. Rejected sets list their saying IDs and reasons.
- **`docs/commentary_review.md`** (section 3.6).
- **`docs/saint_feast_days.md`** (section 3.9).
- **`docs/quotation_totals.md`** (section 3.2).
- **`docs/season_table_2025_2035.md`:** seasons and the scheduled day for every date, snapshot-tested.

### 3.9 Feast days

**Sources:** the Coptic Synaxarium published by copticchurch.net, cross-checked with St-Takla.org's Synaxarium.

**What qualifies:**
- A feast counts only when both sources list the same person, shown by evidence of identity (place, era, the Synaxarium wording), on the same Coptic date. A similar name alone never qualifies.
- Absent, disagreeing or uncertain → no feast.
- **Order of work:** the calendar stream writes SOURCES.md "Calendar sources" (both URLs, access dates, and the citation for the Nativity being kept on 7 January) **before any feast set is built**.

**Never feast cores:**
- speakers;
- attributed works;
- Evagrios;
- Matthew the Poor and Pope Shenouda III;
- *Unseen Warfare*;
- Chryssavgis translations.

Silouan, Brianchaninov, Theophan and Nicodemus get a feast only if both Coptic sources list them; none is expected.

**Feast sets:** each verified feast saint gets one exclusive feast day, with that saint's characteristic saying first on a fitting theme. If no coherent set exists, `feasts.json` records `no-qualifying-set` with a reason, and that feast has no override.

---

## 4. Frozen schemas

The schemas are in `schema/*.schema.json` (JSON Schema 2020-12), frozen before the first content file is written. One file per record:
- `content/sayings/<id>.json`
- `content/days/<id>.json`

**Registries:**
- `content/saints.json`, `works.json` (with per-work ID patterns), `translations.json`
- `themes.json`, `feasts.json`, `seasons.json`, `paths.json`, `glossary.json`, `pronunciations.json`, `site_text.json`
- `withdrawn.json`

**Generated:** `book_stats.json`, `verification.json`, `ledger.json`, `schedule_state.json`.

### 4.1 IDs (frozen)

**Rules:**
- Regex `^[a-z0-9]+(-[a-z0-9]+)+$`, at most 40 characters.
- Never derived from a date; never renamed or reused.
- A correction keeps the ID.
- A second saying on the same reference or page takes a `-b` or `-c` suffix.
- Commentary quotations: `<day-id>-c1`.
- `works.json` carries each work's pattern. The build rejects any ID that does not match its work's pattern.

**Saying patterns:**

| Work | Pattern | Example |
|---|---|---|
| Philokalia work | `<author>-<work>-<nnn>`, or `-p<nnnn>` for unnumbered prose | `hesychios-watchfulness-005` |
| Isaac | `isaac-hom-<nnn>-<nn>` | `isaac-hom-064-12` |
| Ladder | `climacus-ladder-<nn>-<nn>` | `climacus-ladder-25-03` |
| Ward | `ward-<abba>-<nnn>` | `ward-poemen-021`, `ward-syncletica-005` |
| Cassian | `cassian-conf-<nn>-<nn>` | `cassian-conf-01-04` |
| Macarius | `macarius-hom-<nn>-<nn>` | `macarius-hom-15-20` |
| Silouan | `silouan-p<nnnn>` | `silouan-p0301` |
| Matthew the Poor | `matthew-prayer-p<nnnn>` | `matthew-prayer-p0199` |
| Chryssavgis | `chryssavgis-<abba>-p<nnnn>`; Zosimas `zosimas-refl-<nn>` | `chryssavgis-sisoes-p0071`, `zosimas-refl-07` |
| Shenouda | `shenouda-<rep\|spirit\|wars\|disc\|thanks\|faith>-p<nnnn>` | `shenouda-rep-p0123` |
| *The Arena* | `brianchaninov-arena-<nn>-p<nnnn>` (chapter, PDF page) | `brianchaninov-arena-33-p0245` |
| *Unseen Warfare* | `unseen-warfare-<part>-<nn>-p<nnnn>` | `unseen-warfare-1-13-p0060` |

**Days:** `<primary-theme>-<nn>` (`humility-07`), `feast-<saint-id>`, `holyweek-1` to `holyweek-7`, `pascha`.

### 4.2 Saying

```jsonc
{
  "id": "ward-poemen-021",
  "status": "published",                       // published | withdrawn
  "use": "main",                               // main | commentary (commentary: id "<day-id>-cN", no URL)
  "saint": "poemen",                           // canonical id of the credited author or host (saints.json)
  "speaker": null,                             // canonical id when a host recounts (Cassian's abbots, Silouan in Part I)
  "work": "ward", "translation": "ward-1975",
  "ref": {"kind": "saying", "volume": null, "part": null, "number": 21, "paragraph": null,
          "abba": "poemen", "label": "Abba Poemen 21"},
                                               // kinds: text | homily | step | saying | conference | chapter | page
  "excerpt": {
    "text": "…",                               // one contiguous span, exact words of the owner's copy
    "ocr": false,
    "ocr_corrections": [],                     // [{"source", "excerpt", "pdf_page"}], one token each
    "page": {"printed": 171, "printed_end": 171, "pdf": 205, "scheme": "printed"}
                                               // scheme: printed | pdf-edition | ccel | mason
  },
  "source_note": null,                         // Chryssavgis translations: his own source locator
  "teaching": "One sentence, our words.",      // internal
  "senses": {"fear": "fear-of-god"},           // required for every ambiguous term used
  "roles": ["core", "application"],            // positions judged fit
  "themes": ["humility"], "subthemes": ["not-judging"], "day_themes": ["not-judging"],
  "review_flag": null,                         // "catholic-origin" for Unseen Warfare
  "feast_eligible": true,                      // false for speakers, attributed works, modern authors, UW, Chryssavgis
  "scores": {"standalone": {"curator": 5, "reviewer": 5, "curator_why": "…", "reviewer_why": "…"},
             "complete": {}, "edifying": {}, "central": {}, "memorable": {}, "undistorted": {}},
  "review": {"curator": "accept", "reviewer": "accept", "reason": "…", "lint_override": null, "date": "…"},
  "audio": null                                // {src, sha256, duration, voice, cues: [{seg, t}]}
}
```

The build computes, and never stores: `words`, `day` (back-link), `card: {square, portrait}`, `og_image`, display citation.

### 4.3 Day

```jsonc
{
  "id": "humility-07",
  "status": "published",
  "kind": "ordinary",                          // ordinary | feast | holy-week | pascha
  "title": "Not Judging Your Brother",         // our words; never in quotation marks
  "theme": "humility", "day_theme": "not-judging",
  "sayings": [{"id": "ward-moses-002", "role": "core"},
              {"id": "isaac-hom-064-12", "role": "deepening"},
              {"id": "shenouda-spirit-p0088", "role": "application"}],
  "feast_for": null,                           // canonical saint id; sayings[0] must be that saint's
  "holy_week_position": null,                  // 1 (Palm Sunday) .. 7 (Holy Saturday)
  "seasons": ["great-lent"],                   // great-lent | nineveh | paschal | nativity-fast | apostles-fast
  "context_note": "…",                         // 60-120 words
  "meditation": {
    "meanings": {"ward-moses-002": "…", "isaac-hom-064-12": "…", "shenouda-spirit-p0088": "…"},
    "paragraphs": ["… [[s1]] …", "…"],         // 200-300 words
    "scripture": [{"id": "s1", "ref": "Ps 50:17", "tr": "brenton", "quote": "…", "allusion_keywords": null}],
    "fathers": [{"id": "f1", "mode": "quote", "saying": "humility-07-c1", "anchor_sha": null},
                {"id": "f2", "mode": "paraphrase", "saint": "john-climacus", "work": "ladder",
                 "ref": {"kind": "step", "number": 25, "paragraph": 3, "label": "Step 25"},
                 "page": {"pdf": 98}, "anchor_sha": "…"}]
  },
  "question": "…?",                            // 10-25 words
  "coherence": {
    "agreement": "…", "roles": {"core": "…", "deepening": "…", "application": "…"}, "no_distortion": "…",
    "curator":  {"same_teaching": 5, "agreement": 5, "progression": 4, "voices": 5, "fit": 4, "why": {"…": "…"}},
    "reviewer": {"same_teaching": 5, "agreement": 4, "progression": 4, "voices": 5, "fit": 5, "why": {"…": "…"}}
  },
  "review": {"selection": {"curator": "accept", "reviewer": "accept", "reason": "…", "date": "…"},
             "theology": {"verdict": "accept", "notes": "…", "date": "…"}},
  "audio": {"intro": null, "notes": null}      // recorded theme intro; context + meditation + question
}
```

Computed by the build: `words`, `own_words`, `copyrighted_words`, `theme_card: {portrait}`, `og_image`.

### 4.4 Saint (`saints.json`)

```jsonc
{
  "id": "isaac-syrian",
  "kind": "father",                            // father | speaker | editors | anonymous
  "name_line": "St Isaac the Syrian",
  "descriptor": "Syriac · 7th c.",             // at most 48 chars, undisputed facts only
  "descriptor_short": "7th c.",                // at most 12 chars
  "attribution_prefix": null,                  // "Attributed to" | "As recounted by St John Cassian" | "From Unseen Warfare, edited by"
  "honorific": "St", "aliases": ["Isaac of Nineveh"],
  "identity_note": "Not Abba Isaac of Kellia (isaac-kellia).",
  "possibly_same": null,                       // e.g. moses-cassian → "moses-black"
  "era": "7th c.", "tradition_bucket": "syriac",
  "modern": false,                             // true only for 20th-c.: shenouda-iii, matthew-poor, silouan
  "feast_core_allowed": true,
  "life": "…", "works": ["isaac"]
}
```

### 4.5 Theme (`themes.json`)

```jsonc
{
  "id": "not-judging", "level": "day-theme", "parent": "humility",
  "label": "Not judging", "definition": "One line, our words.",
  "synonyms": ["condemning", "criticizing"], "phrases": ["judging people", "gossip about others"],
  "opposite": "self-reproach",
  "senses": [{"term": "judging", "senses": [{"id": "judging-discernment", "label": "discernment"},
                                            {"id": "judging-condemning", "label": "condemning"}]}],
  "season_affinity": ["great-lent"]
}
```

### 4.6 Feast (`feasts.json`)

```jsonc
{
  "saint": "arsenius-great",
  "status": "verified",                        // verified | not-in-synaxarium | sources-disagree | uncertain-identity | no-qualifying-set
  "coptic": {"month": 9, "day": 13},           // null unless verified
  "evidence": [{"source": "copticchurch.net", "url": "…", "accessed": "2026-12-01", "wording": "…"},
               {"source": "st-takla.org", "url": "…", "accessed": "2026-12-01", "wording": "…"}],
  "identity": "Place and era match: …",
  "feast_day": "feast-arsenius-great",         // null with status no-qualifying-set
  "note": "…"
}
```

The example shows the shape only. No date may be entered before both sources are checked.

### 4.7 Schedule state (`schedule_state.json`, generated, append-only)

```jsonc
{"snapshots": [
  {"effective_date": "2026-01-01", "content_hash": "…", "G": 102,
   "roster": [{"day_id": "humility-07", "seasons": ["great-lent"], "theme": "humility"}],
   "last_shown": {"humility-07": null}}
]}
```

---

## 5. Architecture

### 5.1 Stack

- **Front end:** vanilla ES modules; no framework, bundler or runtime dependency.
- **Build tooling:** Python 3.12 (`tools/`). Playwright (Chromium) for icons, OG images and the card-fit precheck.
- **Tests:** `node --test` (Node 22); pytest; Playwright e2e in Chromium and WebKit.
- **Output:** the build writes `site/`, which is gitignored and deployed to `gh-pages`. This differs from LexiMaster, because `docs/` holds review documents.

### 5.2 Repository layout

```
app/        index.html routes.json manifest.template.json sw.template.js
            css/ fonts/ templates/(share.html og.html icon.html)
            js/core/  coptic.js schedule.js refs.js psalms.js speechtext.js cardlayout.js search.js normalize.js
            js/audio/ AudioPlayer.js SpeechProvider.js RecordedProvider.js
            js/ui/    router.js views/* share.js card.js player.js journal.js
            js/store/ db.js settings.js journal.js favorites.js history.js backup.js
content/    sayings/ days/ + registries and generated files (section 4)
schema/     *.schema.json (saying, day, saint, theme, feast, schedule_state, backup, ...)
vendor/scripture/  brenton_lxx_vpl.txt kjv_vpl.txt psalm_map.json README.md (sha256 pinned)
tools/      books.toml ingest.py normalize.py verify_quotes.py scripture.py verify_scripture.py psalm_map.py
            quote_ledger.py lint_excerpts.py lint_days.py leak_guard.py schedule_snapshot.py reports.py
            build_site.py og_images.py gh_owner.sh deploy.sh
.githooks/pre-push   .github/workflows/ci.yml   Makefile   requirements-*.txt   package.json
tests/py/ tests/js/ tests/e2e/ tests/fixtures/ (synthetic or public domain only)
docs/       DESIGN.md, review documents, AUDIO_UPGRADE.md, season_table_2025_2035.md, psalm_map_review.md, test_matrix.md
guide/      install guide          SOURCES.md  README.md
```

`.gitignore` excludes `source_books/`, `/work/`, `site/`, `.cache/`, `*.pdf`, `*.epub`, `node_modules/`, `.venv/` and `__pycache__/`.

### 5.3 Build (`make site`)

1. **Validate** every record against its schema and every ID against its work pattern. Run the integrity, ledger and lint checks.
2. **Compile `site/data/`:**
   - `content.<h8>.json`: days, sayings and registries, display fields only. Scores, reasons and review records are never shipped.
   - `search.<h8>.json`: the inverted index plus the Ask index.
   - `manifest.json`: version, hashes, `withdrawn[]`, `content_hash`. Fetched `no-store`.
3. **Write pages:**
   - a shell per route in `routes.json`;
   - a pre-rendered `/d/` and `/s/` page per published ID;
   - a tombstone per withdrawn ID;
   - `404.html`.
4. **Generate assets:** web manifest, service worker, icons and OG images (incremental; `OG=0` skips them). Stamp the CSP into each page. Run the card-fit precheck.
5. **Measure the budgets** (section 7). Any failure fails the build.

**Web manifest** (LexiMaster's pattern):
- `id` `/neptic-fathers/`; name "The Neptic Fathers"; short name "Neptic Fathers".
- `start_url` and `scope` `./`; `display: standalone`.
- Icons 192 and 512, plus maskable 512.
- Shortcuts: Today (`./today/`), Prayer, Journal.

**Every `<head>` also carries:** apple-touch-icon 180, `apple-mobile-web-app-capable`, `mobile-web-app-capable`, the app title and `theme-color`.

### 5.4 Ingestion (`tools/ingest.py`, local)

**What it writes:** `work/corpus/<book>.json`, holding the pages `{pdf, printed, text}` and a normalised string with an offset map back to the pages. `book_stats.json` (body word counts) comes from the same run.

**How it reads each book:**
- **Page maps:** per section 3.1. The ingester fails if a detected page number breaks the sequence or disagrees with the declared ranges.
- **Missing pages:** Isaac pp. 185–196 are marked missing.
- **Near-empty pages** in *The Arena* and *Unseen Warfare* are treated as structure, not OCR failures.
- **Refused:** `barsanuphius_letters_sample`, which exits non-zero.

**Stripped before matching:**
- running heads and footers, page separators, `[Vn] p` markers;
- holybooks boilerplate;
- footnote bodies, and numeric, asterisk or "°" callouts where declared;
- **superscript digits, removed before NFKC** (*The Arena*);
- margin Scripture refs (Mason), ✥ and other ornaments.

**Normalisation** (`normalize.py`; `app/js/core/normalize.js` mirrors it for search). The same function is applied to source and excerpt:
1. NFKC.
2. Curly quotes become straight; all dashes become `-`.
3. A line-end `letter-\nletter` is joined, and intra-word hyphens are dropped from the comparison key.
4. Soft hyphens and zero-width characters are removed; NBSP becomes a space; whitespace collapses.
5. Spaces before `; : ? !` are closed up (Mason).
6. Case and punctuation are kept.

### 5.5 Quote verification (local: `make verify-quotes`)

For every saying, main or commentary:
1. Apply the declared single-token corrections.
2. Look for an exact substring in the book's normalised string. Several hits pass only if the recorded page selects exactly one.
3. Map the hit to its PDF and printed pages and compare them with `excerpt.page`.
4. Fail on: ellipses, brackets, a start or end mid-word, a hit in an editorial range, Isaac's missing pages, or the Barsanuphius key.
5. Check each paraphrase `anchor_sha`.
6. For Chryssavgis translations: run the 8-word shingle search across the other 16 corpora; any hit fails.
7. On failure, print the nearest `difflib` window as a diagnosis only.

**Output:** `content/verification.json`, one entry per span:

```
{id, sha256(normalised excerpt), book_sha256, pdf_page, printed_page, src_start, src_end, verifier_sha256}
```

The offsets are numbers, never text.

**On CI,** which has no books, `make check` fails if an excerpt changed after verification, lacks an entry, or was verified by an older version of the tool.

### 5.6 Scripture verification and the Psalm map (CI)

**Source:** `vendor/scripture/*_vpl.txt` (eBible.org `eng-Brenton` and `eng-kjv`, VPL format `BOOK C:V text`, SIL codes), pinned by sha256. `[italic]` brackets are stripped before matching.

**Rules:**
- Old Testament quotations use `tr: brenton`; New Testament quotations use `tr: kjv`.
- Every reference must exist.
- A `quote` must be a contiguous substring of its mapped verse range. Partial verses, a capitalised first letter and dropped trailing punctuation are allowed.
- `allusion_keywords` must be found in the verse.
- Undeclared quotation marks, or reference-like strings, in a meditation fail.
- `refs.js` and its Python twin must agree on a shared fixture.

**Psalm map** (`tools/psalm_map.py` → `vendor/scripture/psalm_map.json`). Three layers: file numbering → traditional LXX numbering (displayed) → KJV.

1. **Alignment:** every Brenton file verse is aligned to KJV verses by shared content words, with a monotone dynamic-programming pass allowing 1:1, 1:2, 2:1 and 1:0.
2. **Superscriptions:** file verses that align to no KJV body text are superscriptions. Traditional LXX number = file number minus the superscription verses.
3. **Psalm pairing,** entered by hand:

   | LXX | KJV |
   |---|---|
   | 9 | 9–10 |
   | 113 | 114–115 |
   | 114–115 | 116 |
   | 116–145 | 117–146 |
   | 146–147 | 147 |
   | 151 | none |

4. **Confidence:** low-confidence steps go to `docs/psalm_map_review.md`. Each psalm must carry `"confirmed": true` before release.
5. **Verification:** "Ps 50:17" resolves to file 50:19, and the quote must sit inside that file verse, or it fails.
6. **Other books** with numbering differences (Jeremiah 25–51, Malachi 3/4, Joel 2/3, Esther, Daniel, 1–4 Kingdoms) use the same tool, and any cited verse there is hand-checked.

**Tests:**
- 50:17 → file 50:19 → KJV 51:17
- 33:14 → KJV 34:14
- 22:1 → KJV 23:1
- 9:22 → KJV 10:1
- 113:9 → KJV 115:1
- 146 and 147 → KJV 147
- 151 has no KJV mapping
- every file verse maps exactly once
- every psalm is confirmed

### 5.7 Ledger and lints (CI)

**`quote_ledger.py`:**
- Implements section 3.2, using the union of `[src_start, src_end)` spans per book.
- Applies per-saying, per-day and per-book limits, the Ward and Ladder rules and the small-book caps.
- Checks the own-words ratio per day.
- Asserts that every surface reuses counted spans only.
- Writes `ledger.json` and `docs/quotation_totals.md`.

**`lint_excerpts.py`:**
- the opening-word and transitional-phrase lint;
- the 70% own-words rule for modern authors, *The Arena* and *Unseen Warfare*;
- no excerpt starting with quoted words;
- the Catholic-terms lint for *Unseen Warfare*;
- no Father text in fixtures, mocks or docs samples unless it is in `verification.json`;
- the glossary-use check.

**`lint_days.py`:**
- the word window (500–700) and the part ranges;
- the three-distinct-Fathers check by canonical ID;
- the Philokalia limit (≤2 per day), the buckets and the modern rules;
- the Shenouda/Matthew, `moses-*` and *Unseen Warfare*/*Arena* exclusions;
- the roles;
- coherence ≥4 from both judges;
- senses consistency;
- the keyword-only and boilerplate screens;
- each saying in exactly one day;
- feast and Holy Week structure;
- the feast gate (section 5.10).

### 5.8 Leak guard

`tools/leak_guard.py` stops book text from leaking into the public repo or the site:
1. Hashes every 12-word shingle of the 17 corpora into a 64-bit set.
2. Scans every tracked file, the outgoing commits and `site/`.
3. Passes a shingle only inside spans recorded in `verification.json`.

**Where it runs:**
- **Pre-push hook** (`.githooks/pre-push`, installed by `make hooks`). It fails if:
  - the guard finds a leak;
  - `git log --all -- source_books work '*.pdf' '*.epub'` returns anything;
  - `user.email` is not `users.noreply.github.com`;
  - the gh login is not `fissehab`.
- **`deploy.sh`** runs the guard over `site/`.
- **CI** runs a reduced form: no PDF or EPUB files, rejected entries without text, and verification freshness.

### 5.9 Coptic calendar engine (`app/js/core/coptic.js`)

All arithmetic is in Julian Day Numbers.

**Conversion:**
- Coptic epoch: JDN 1825030.
- `jdn = 1825029 + 365(y−1) + floor(y/4) + 30(m−1) + d`.
- Nasie has 5 days, or 6 when `AM mod 4 = 3`.
- Fliegel–Van Flandern formulae for Gregorian and Julian.
- In years beginning on 12 September (AM ≡ 0 mod 4), Coptic dates up to Gregorian 28 February fall one day later than usual; from 1 March they realign.

**Pascha:** the Alexandrian Julian computus (Meeus), converted through JDN.

**Seasons,** as offsets from Pascha (P) or fixed dates:

| Season or day | Rule |
|---|---|
| Nineveh | Mon P−69 to Wed P−67 |
| Great Lent | Mon P−55 to Sat P−8 |
| Holy Week | P−7 to P−1 |
| Pascha | P |
| Paschal season | P+1 to P+49 |
| Apostles' Fast | P+50 to 4 Abib (feast 5 Abib = 12 July; never empty; asserted) |
| Nativity Fast | 25 November to 6 January, Nativity on 7 January, every year |

**Nativity in Coptic terms:** normally the fast is 16 Hatour to 28 Koiahk and Nativity is 29 Koiahk. In years beginning on 12 September, the fast is 15 Hatour to 27 Koiahk and Nativity is 28 Koiahk.

**6 Nasie:** a saint whose feast falls on 6 Nasie has it only in leap years, and is flagged.

**API:** `toCoptic`, `fromCoptic`, `pascha`, `seasonsOn`, `feastsOn`.

**Tests:**
- round trips 1900–2100;
- Nayrouz 1900–2100;
- Pascha 1583–4099 against `dateutil` EASTER_ORTHODOX (a committed fixture);
- anchors:
  - Pascha 2023-04-16, 2024-05-05, 2025-04-20, 2026-04-12 and 2027-05-02;
  - Lent 2026 begins 2026-02-16; Nineveh 2026 begins 2026-02-02;
  - Nativity Fast boundaries 2023-11-24/25 and 2024-01-06/07/08;
  - 2023-09-11 = 6 Nasie 1739 and 2023-09-12 = 1 Thout 1740;
  - 27 Baramhat 1740 = 2024-04-05.

### 5.10 Scheduler (`app/js/core/schedule.js`)

**The day:**
- The local civil date; day number = the JDN of the local Y/M/D.
- Next midnight is `new Date(y, m, d+1)`; dates are compared by Y/M/D.
- Re-checks on `visibilitychange`, `focus` and `pageshow`.
- Civil days, not the liturgical evening.

**`dayFor(localDate, content, schedule_state)`:** pure and deterministic. It starts from the latest snapshot with `effective_date ≤ date`, replays with that snapshot's roster until the next snapshot, and with the current content after the newest one. For each date d:

1. **Pascha** → `pascha`. **Holy Week** → `holyweek-n`, where n = d − (P − 8).
2. **A verified feast** → `feast-<saint>`. If it falls on Pascha or in Holy Week, it is skipped that year. If two feasts share a date, a fixed order picks one and the other is skipped. Every skip is logged. A feast inside a season wins over the season.
3. **Ordinary selection.** Eligible days are those whose `last_shown` is null or at least **G = N_o − 20** days ago. N_o is the current number of published ordinary days.
   - **In season:**
     - first eligible days tagged with that season;
     - then eligible days whose theme fits the season (`seasons.json`);
     - then any eligible day.
   - **Out of season:** eligible **untagged** days first. A season-tagged day is chosen only when no untagged day is eligible.
   - Ties go to the least recently shown, then to ID order.

**Why the pool is never empty:** N_o > G, so at least 20 days are always eligible. Every showing respects the G in force at that time.

**Release snapshots:**
- `tools/schedule_snapshot.py` appends a snapshot at each release.
- `effective_date` is the deploy date (UTC) + 2 days.
- The build replays snapshot k−1 with *its* roster up to that date, then writes the resulting `last_shown` dates.
- Existing days can never return early. New days enter with `last_shown = null`.
- The first snapshot starts on **2026-01-01**, with every day null.

**Pinning:**
- `todayDay()` stores `{date, day_id}` in IndexedDB history on first render.
- Later opens that day read it back, and so does "Yesterday".
- A notification tap for a day, when no record exists yet, records that day.

**Withdrawal:**
- A withdrawn ID is excluded for every date from its deploy date on. Replays of older snapshots keep it, because they reproduce what readers saw.
- A pinned day that is withdrawn is recomputed.
- Other days' `last_shown` dates are unaffected.
- The withdrawn day's other two sayings return to the reserve. A recomposed day gets a new ID.
- A withdrawn feast day sets `no-qualifying-set` until a replacement passes review.
- A withdrawn Holy Week or Pascha day blocks the next release (build gate). Until then, the slot falls back to step 3 with the Holy Week themes: the Cross, humility, watchfulness.
- A correction keeps the ID.

**Feast gate:** each verified feast saint needs a published `feast-<saint>` day whose `sayings[0]` is that saint's, or `no-qualifying-set` with a reason.

**Service worker:** it uses the same module, `content_hash` and snapshot as the page.

### 5.11 Audio

```
AudioPlayer.play(target, mode)   target: {kind: "day" | "saying", id};  mode: "sayings" | "full" (ignored for a saying)
  pause() resume() stop() next() prev()   events: state, segment(block, index)
  provider: RecordedProvider when the target's playlist files exist and load, otherwise SpeechProvider
```

**Segments** (`speechtext.js`) are typed: `{kind: "speech", display, spoken, block}` or `{kind: "pause", ms}`. Blocks are `theme`, `s1`, `s2`, `s3`, `context`, `meditation` and `question`.

**Order:**
1. "Today's theme: Humility. Not Judging Your Brother." Pause 1.0 s.
2. "The first saying. Abba Poemen, from the Sayings of the Desert Fathers." Then the sentences of saying 1. Pause **1.5 s**.
3. Sayings 2 and 3 the same way.
4. *Full lesson only:* "Context." … "For Meditation, written for this app." … "For today:" and the question.

Pauses are scaled by 1/speed. **Single saying:** the attribution and the saying, then stop.

**Spoken text:**
- Page numbers are never read; the spoken source is "Chapter thirty-three", "Abba Poemen, saying twenty-one", "Conference one, chapter seven".
- Scripture references are spoken in LXX numbering only: "Psalm fifty, verse seventeen".
- `content/pronunciations.json` adds the new names (Poemen, Sisoes, Silouan, Staretz, Macarius, Shenouda, Chryssavgis, Zosimas, Brianchaninov, Theophan, Nicodemus, prelest).
- The *Unseen Warfare* attribution is read "From Unseen Warfare, edited by Saint Nicodemus and Saint Theophan".

**SpeechProvider:**
- One utterance per sentence, with chunks of 200 characters or less split again. A reference is kept to each utterance; about 50 ms between `cancel()` and `speak()`.
- **Voice ranking:** local enhanced voices first; network voices excluded offline; the user can override. Rate 0.9.
- **iOS:** the first `speak()` happens inside the tap handler.
- Pause is `cancel()` plus remembering the index; a watchdog advances the queue if `onend` never fires.
- **Timers** (pauses and the watchdog) are cancelled on stop, on navigation and on `visibilitychange: hidden`.
- **Unavailable states:** with no English voice, Listen is hidden with a note. With only network voices while offline, it is disabled with a note.
- **iPhone lock:** speech stops when an iPhone locks. This is documented.

**RecordedProvider:**
- Plays playlists made of each saying's file plus the day's `intro` and `notes` files, with silent gaps.
- Media Session API, so it keeps playing on a locked screen.
- Files are cached on demand in `neptic-fathers-audio-v1`.

**`docs/AUDIO_UPGRADE.md`:** m4a, mono, 64 kbps, −16 LUFS, named `<id>.<sha8>.m4a`. Cues are `[{seg, t}]` per block. The build fails if a cue count differs from the current segment count.

### 5.12 Notifications and "today on the home screen" (free option only)

**What is possible:**
- Notification Triggers is dead.
- Periodic Background Sync exists only in installed Chromium apps and is not exactly timed.
- Web Push needs a server, and on iPhone and iPad also iOS 16.4+ and an app installed from Safari.

**What we build:**
- **Today on open,** plus the `/today/` shortcut. On Android and desktop, long-pressing the icon shows Today, Prayer and Journal.
- **An optional "Morning reminder",** off by default.
  - Permission is asked only from the toggle tap.
  - Where `periodicSync` exists, the app registers `daily-lesson` (12-hour minimum interval).
  - After the chosen time, if nothing was shown today, the service worker shows: today's theme plus the **shortest of the three sayings in full** if it is 250 characters or less, otherwise the theme and the three names. A saying is never cut.
  - Tapping opens `/today/`.
- **iPhone, iPad, Safari and Firefox:** the setting says plainly that free scheduled reminders are not available and offers no toggle.
- **Not built:** a notification fired when the app is opened.

**Widgets:** native widgets are not available to web apps; a true widget needs a native or wrapped app later.

### 5.13 Share pages and Open Graph images

**Pages:** `/d/<id>/` and `/s/<id>/` are the app shell itself, with the content pre-rendered and `<base href="/neptic-fathers/">`. They are readable without JavaScript and need no redirect hop. The router reads `location.pathname`.

**Meta tags:**

| Page | `og:title` | `og:description` |
|---|---|---|
| Day | "<Theme> — <Father 1>, <Father 2>, <Father 3>" | the theme line plus the first complete sentence of the core saying if it is 150 characters or less |
| Saying | "<Saint> on <theme>" | the first complete sentence if it is 150 characters or less, plus the citation; otherwise the citation only |

Both carry `og:url` (canonical), `og:image` with its dimensions, `twitter:card=summary_large_image` and `rel=canonical`.

**OG images** (`tools/og_images.py`, Playwright, 1200×630, under 300 KB, `site/og/<id>.<sha8>.png`, incremental cache in `.cache/og/`):
- **Day images:** the theme, the title and the three Fathers' names. No saying text, so they always fit.
- **Saying images:** the full saying if it fits at **44 px or more** with the card fit routine; otherwise the saint and theme only. Never truncated.

**After deploy:** `deploy.sh` lists the share pages whose tags changed, for the Facebook Sharing Debugger. URLs are never reused.

**Tombstones:** withdrawn IDs keep a 200 page with `noindex` and no saying text.

**Share payloads:**
- **Saying:** the saying, "— Saint, Work, Reference, p. N", "Translation: …", "The Neptic Fathers · …/s/<id>/".
- **Day:** the theme and title, the three sayings with citations, and the `/d/` link. Never the meditation.
- The payload is built at render, so `navigator.share()` runs synchronously in the tap handler. The URL appears in both `text` and `url`.
- **Fallbacks:** copy link, copy saying (or day) with attribution, and the Facebook sharer. `AbortError` is ignored silently.

### 5.14 Cards and the theme card

**Single-saying cards:**
- Square 1080×1080 (text box 888×640) and portrait 1080×1350 (888×860), with 96 px margins, on light parchment.
- EB Garamond from 64 down to **44 px** in 2 px steps.
- Greedy wrap: never a broken word, no hyphenation, no orphan word, quotation marks hung outside the margin.
- The attribution block is laid out first. If the text does not fit at 44 px, that format is disabled. It is never truncated.

**Theme card, portrait only** (1080×1350):
- 72 px margins.
- Header: the primary theme and the title.
- Three blocks, each a saying plus a one-line attribution (saint, work, reference) at 28 px.
- Footer: page numbers, translators, the app name and the `/d/` link.
- **One shared font size** for all three sayings, from 56 down to **44 px**. It fits when all blocks plus gaps fit inside the box after 8% padding; otherwise it is disabled.
- **Expected fit:** 20–35% of days. That is reported, never optimised for, so selection is never bent toward card fit.

**Build precheck:** Playwright runs the real `cardlayout.js` and stores `card` per saying and `theme_card` per day. The e2e checks the cards in WebKit.

**Output:**
- Blobs render in an idle callback when the share sheet opens.
- [Share image] calls `share({files})` synchronously when `canShare` allows; otherwise [Download PNG].
- File names: `neptic-fathers-<id>-<square|portrait|theme>.png`.

### 5.15 Offline, service worker, storage

**Service worker:**
- `/neptic-fathers/sw.js`, a classic script with scope `./`, registered by every page.
- **Caches:** `neptic-fathers-shell-<version>`, `neptic-fathers-data-<h8>`, `neptic-fathers-audio-v1` (on demand).
- **Install:** `addAll` with `cache: "no-cache"`.
- **Navigations** get the cached shell, so every `/d/` and `/s/` URL works offline. OG images and `/guide/` are network-only.

**First launch:**
- Today shows "Preparing for offline reading…", then a toast, "Ready to read offline".
- If the shell loaded but the data is missing and there is no connection, a calm screen asks the user to connect once, with [Try again], which also retries automatically when the connection returns.

**Updates:**
- `registration.update()` on every return to the app.
- A new worker waits. `SKIP_WAITING` is sent only on calm screens or at a cold start.
- `activate` deletes only stale `neptic-fathers-*` caches.
- `manifest.json` (`no-store`) carries `withdrawn[]` and `content_hash`.

**Storage stem `neptic-fathers`:**

| Store | Name and contents |
|---|---|
| IndexedDB database | `neptic-fathers` |
| `journal` store | UUID entries; unique `[day_id, local_date]`; index on `day_id` |
| `favorites` store | `{kind: "day" \| "saying", id, snapshot}` |
| `history` store | one row per local date |
| `paths` store | continue positions |
| localStorage | `neptic-fathers:*` keys |

**Further rules:**
- **Snapshots:** each stored item keeps `{title, saint, reference}`, never the saying text.
- **Persistence:** `navigator.storage.persist()` is requested at the first journal entry.
- **Erase all** removes only `neptic-fathers` names. A test asserts that no other key or cache name exists.

**Backup** (`schema/backup.schema.json`):
- **Export:** journal, favorites and paths, with history optional. Delivered by `share({files})` where possible, otherwise as a download.
- **Import:** validated first, then written in one transaction.
  - Merge by UUID.
  - Identical entries are de-duplicated.
  - When a conflict occurs, both entries are kept and the imported one is labelled "(from backup)".
  - Favorites and history are combined.
  - For a path position, the later timestamp wins.

### 5.16 Content Security Policy

The CSP is a `<meta>` tag on every page:

```
default-src 'self'; script-src 'self' 'sha256-<boot>'; style-src 'self';
img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self';
font-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none';
base-uri 'self'; form-action 'none'
```

There are no third-party origins and no inline styles.

### 5.17 Deploy, fissehab safeguards, CI

**`tools/gh_owner.sh`:**
- exports `GH_TOKEN=$(gh auth token --user fissehab)`;
- aborts unless `gh api user -q .login` is `fissehab`;
- never puts the token in a URL.

The work account is never used.

**One-time setup:**
1. A repo-local `user.name fissehab` and `user.email <id>+fissehab@users.noreply.github.com`.
2. `gh repo create fissehab/neptic-fathers --public`.
3. Pages from `gh-pages` root.
4. `make hooks`.
5. `git log --all -- source_books` must be empty.

**`deploy.sh`:**
1. sources `gh_owner.sh`;
2. requires `make check`;
3. runs the leak guard over `site/`;
4. refuses `source_books/`, `work/`, PDFs or EPUBs in the repo, any file of 5 MB or more, and "holybooks.com";
5. makes one `commit-tree` of `site/` and force-pushes it to `gh-pages`;
6. lists the share pages whose OG tags changed.

**Makefile targets:**
- `setup`, `hooks`, `ingest`, `verify-quotes`, `psalm-map`
- `check` (schemas, IDs, verification freshness, Scripture, Psalm map, ledger, lints, feast gate, budgets, reduced leak check)
- `test`, `test-tz`, `e2e`
- `site` (`OG=0` to skip images), `serve`, `reports`, `snapshot`
- `release`: ingest check → verify → leak guard → check → test → snapshot → site → e2e → deploy
- `deploy`

**CI** (GitHub Actions, Python 3.12 and Node 22):
- `make check`, pytest, `node --check` on all JS, `node --test`, `make test-tz`, `make site OG=0`
- Playwright in Chromium and WebKit, with axe-core.

**Deploys stay local only,** because verification and the leak guard need the books.

---

## 6. Testing plan

**Python:**
- The normaliser, including superscripts before NFKC, Mason punctuation, "°" callouts and hyphenation.
- The matcher.
- **Page-sequence detectors** on synthetic samples of every scheme: `[Vn] p`, footer, Ward header, CCEL footer, Mason header, Chryssavgis's two offsets with the plate gap, and PDF-page editions.
- The Barsanuphius refusal; editorial ranges.
- The VPL parser, refs parity, the Scripture rules, and the Psalm map pairs and totality.
- The ledger: union of spans, surfaces, caps, Ward, Ladder, the small books, own words.
- Every lint.
- The ID patterns per work.
- The leak guard on a synthetic corpus.
- **Build smoke:**
  - every route exists;
  - `/d/` and `/s/` pages have complete OG tags with absolute URLs, and each image exists and is under 300 KB;
  - each CSP hash matches its page;
  - the service worker lists only existing files;
  - the web manifest is valid;
  - storage and cache prefixes are correct.
- The Pascha oracle fixture.

**Node:**
- The calendar suite (section 5.9).
- **Scheduler:**
  - every date from 2026 to 2060 returns a published day;
  - the minimum gap of N_o − 20 holds;
  - out of season, tagged days are used only as a last resort;
  - reserved days fall on their dates;
  - every collision rule: a feast in Lent, a feast in Holy Week or on Pascha, two feasts on one date, feasts before and after 29 February in years beginning on 12 September;
  - a replay across two synthetic releases never shortens a gap;
  - every withdrawal case;
  - the pinned record;
  - per-time-zone processes (Kiritimati, Adak, Santiago, Kolkata, with their DST days);
  - the 2025–2035 table snapshot.
- `speechtext.js`: order, pauses, single saying, spoken references, pronunciations.
- `cardlayout.js`: single and theme fit with a fake `measure`.
- Search and Ask ranking (at most 3 days; 6 sayings, at most 2 per Father).
- The router against `routes.json`.
- The backup merge rules.

**End to end (Chromium and WebKit):**
- install criteria;
- offline cold reload of `/`, `/today/`, `/d/<id>/`, `/s/<id>/` and each route kind;
- an update taking over without data loss, and the service worker and page agreeing on the first day after an update;
- tombstones;
- share fallbacks, with `navigator.share` stubbed;
- card rendering;
- Listen with a mocked `speechSynthesis`: modes, single saying, pause timers cancelled on navigation;
- journal recurrence;
- the layout check that saying I starts within 600 px;
- axe-core on every screen.

**Manual matrix** (`docs/test_matrix.md`):
- installs on iPhone, iPad, Android, Mac and Windows;
- Listen on each platform, including with the screen locked and with other audio playing;
- share sheets;
- the Facebook Sharing Debugger and WhatsApp previews;
- 150% text size on narrow and wide screens.

---

## 7. Performance budget

Enforced by `make check`. The data budgets scale with the number of days.

| Item | Budget |
|---|---|
| Shell (HTML, CSS, JS) | ≤ 150 KB gzipped (raised from 130 KB in fix round 1 for citations, Ask ranking, cards and calm mode) |
| Fonts | ≤ 150 KB |
| Icons in precache | ≤ 40 KB |
| Data (content plus search) | ≤ 50 KB + 2.5 KB × days, gzipped (≈ 425 KB at 150 days) |
| First install (precache) | ≤ 320 KB + the data budget (≈ 745 KB at 150 days; ≈ 920 KB at 220) |
| Stored on device | ≤ 3 MB (reported) |
| Each OG image | < 300 KB |
| Any file in `site/` | < 5 MB |

**Expected at 150 days:** about 370 KB of data and about 690 KB of precache.

**Runtime:**
- first paint of today's day under 1.5 s on a mid-range Android over 4G, under 300 ms from cache;
- `dayFor` under 20 ms cold;
- search under 50 ms;
- Lighthouse accessibility and best-practices scores of at least 95;
- zero third-party requests.

**Pages hosting at 150 days:** about 620 HTML pages (about 5 MB) and about 600 OG images (about 50 MB).

---

## 8. Alternatives considered and trade-offs

| Decision | Alternatives | Why / trade-off |
|---|---|---|
| Saying and day records, one file each | one big JSON; days embedding text | parallel curation without conflicts; each saying belongs to one day, so "no repeat" reduces to days |
| Release-snapshot scheduler with G = N_o − 20 | plain rotation; date-indexed plan; full-pass rotation | keeps season preference and a provable gap; updates never shorten a gap. Costs a committed state file and a replay |
| Season-tagged days stay in circulation all year | season-exclusive days | exclusive pools would shrink N_o so far that ordinary days repeat about 6 times a year. Seasonal fit is reported instead |
| Reading "never twice in a year" as "never twice within a cycle" | strict calendar year | the strict reading needs about 457 ordinary days; the spec itself allows cycling |
| Union-of-spans ledger, rejected entries without text | counting copies; incipits | honest totals; the tight books (Ward, Ladder, Isaac) stay under 2% |
| 44 px floor everywhere, portrait-only theme card | 34 px theme card | legible in social feeds; theme cards on a minority of days |
| `/d/` and `/s/` pre-rendered shells | date URLs; redirect pages | stable, crawlable, offline. A date URL would point at different sayings in later cycles |
| Chryssavgis translations allowed (≤8) | never; any quotation | he is the translator, not a second-hand quoter; still capped and checked |
| *Unseen Warfare* used with heavy restrictions | exclude it entirely | the owner asked to use it. Lint, review flag and position rules contain the risk |
| Exact matching with declared single-token corrections | fuzzy matching | word-for-word is the spec |
| Local verification plus a hash manifest on CI | encrypted corpus on CI | the books never leave the machine |
| Vanilla ES modules plus a Python build | frameworks; Eleventy or Astro | LexiMaster's proven path, no dependency churn |
| Free reminder only | build push now | the spec requires proposing the server first |

---

## 9. Assumptions

1. **"A saying never twice in the same year"** is read as "never twice within one pass of the cycle". With about 122 ordinary days, a strict calendar-year reading is impossible (it needs about 457 ordinary days), and the spec itself says to build fewer days and cycle. Every ordinary showing is at least N_o − 20 days after the previous one, about 3½ months. Feast, Holy Week and Pascha days appear once a year.
2. Every translation is copyrighted except Gibson's Cassian (1894) and Mason's Macarius (1921). The Ladder (1959) is treated as copyrighted.
3. The copyright limits are a self-imposed fair-dealing policy, not legal advice.
4. The owner's PDFs are the only source of the Fathers' words, even where web versions are well known.
5. The page maps in section 3.1 are correct. Isaac pp. 185–196 are absent. *The Arena* and *Unseen Warfare* have no printed folios and are cited by chapter plus page of this edition.
6. *Unseen Warfare*: PDF 377–720 is filler. Part Two in the owner's copy is chapters 1–27 (PDF 267–376), and SOURCES.md records that the copy may lack later material.
7. OCR text is accepted only with page-image checks of declared corrections. Source typos are never corrected; such excerpts are rejected.
8. The eBible Brenton and KJV VPL files are faithful public-domain copies.
9. Traditional LXX Psalm numbering means printed Brenton numbering without superscriptions.
10. Coptic Pascha always coincides with Eastern Orthodox Pascha, so `dateutil` EASTER_ORTHODOX is a valid oracle.
11. The Coptic Church keeps the Nativity on 7 January every year. The calendar stream records the citation before any feast set is built.
12. A feast is shown only when copticchurch.net and St-Takla.org agree on the same person and date.
13. Holy Week and Pascha take precedence over feasts. A colliding feast is skipped that year.
14. Days follow civil days in the device's time zone. Crossing the date line may repeat or skip a day.
15. "Modern" means 20th-century authors only: Shenouda III, Matthew the Poor, Silouan, and Sophrony as narrator.
16. Brianchaninov, Theophan and Nicodemus are canonized saints and not "modern".
17. Pope Shenouda III and Matthew the Poor are shown without "St" and without a feast.
18. Fathers quoted inside secondary or modern books are not reliable texts of those Fathers, except Chryssavgis's own translations of Desert sayings.
19. Ward's Abba names are credited as Ward gives them. Identity rulings in `saints.json` govern the distinct-Father check and feasts.
20. `favorites.md` is absent, so there is no owner priority list. If the owner adds it, curation re-runs with those passages first.
21. Lives are written from general knowledge in our own words and reviewed. They are not Father quotations.
22. No priest's review is required (owner decision 2026-11-30); the Theological Reviewer's verdict is the final review.
23. 150 days is the target and 100 the minimum. Review cost, not supply, sets the size; the reserve allows growth to about 250 days.
24. No analytics, no account and no server in v1.
25. Fonts are OFL and self-hosted.
26. GitHub Pages serves files with `max-age=600`, so `manifest.json` is fetched `no-store`.
27. The first launch of an installed iOS app needs a connection, and device speech stops when an iPhone locks.
28. The `fissehab` gh account is available via `gh auth token --user fissehab`.
29. Facebook re-scrapes only when asked; `deploy.sh` lists the pages that changed.
30. Periodic Background Sync and Web Push behave as described in section 5.12, as of November 2026.
31. The KJV is public domain outside the UK.
32. The evening theme defaults to Sepia, 19:00–06:00.
33. A day's theme card fits on a minority of days (20–35%), and that is accepted.

---

## 10. Proposal — awaiting owner approval: a push server for exact-time reminders

**Not built.** It is built only on the owner's approval.

**Why it would be needed:**
- exact-time reminders on any platform;
- any reminder at all on iPhone and iPad, which needs iOS/iPadOS 16.4+ and an app installed from Safari.

**Design:**
- **Platform:** a Cloudflare Worker with a Cron Trigger every 5 minutes, and a D1 table `{endpoint, p256dh, auth, local_time, tz, updated_at}`. No user id, name or email.
- **Subscribing:** the app subscribes with the VAPID public key after the user's tap and posts `{subscription, time, tz}`. It refreshes `tz` on each open.
- **Each run:**
  - selects the subscriptions due in the current window that have not been sent on their local date;
  - computes the day with the same `schedule.js`, content and snapshot;
  - sends an aes128gcm payload `{title, body, url: "/today/"}`, using the same rule as the free reminder (the shortest saying in full if it is 250 characters or less).
- **Cleanup:** a 404 or 410 from the push service deletes the row; `/unsubscribe` deletes on request.
- **Keys:** the VAPID private key is a Worker secret.
- **Code:** about 300 lines in `fissehab/neptic-fathers-push`, deployed with `wrangler`.

**Cost:** the Workers free tier (100,000 requests a day) plus D1 free (5 million row reads a day) cover about 10,000 daily users at $0. Beyond that, Workers Paid is $5 a month. No domain is needed (`*.workers.dev`).

**Trade-offs:**
- A server stores a push endpoint and a time zone per subscriber. That touches "no tracking", so it needs a privacy note, and the data is deleted on unsubscribe.
- Maintenance and VAPID key custody; dependence on Cloudflare.
- iOS still requires installation.
- If the server's content is newer than the device's, the tap opens `/today/`, which shows the device's pinned day.

**Recommendation:** approve only if exact-time reminders, or reminders on iPhone, matter to the owner.

---

## 11. Phase 3 work breakdown

**Order of work:**
1. **Infrastructure first:** scaffold, frozen schemas and ID patterns, ingestion of all 17 books, verifiers, ledger and lints. Everyone depends on these.
2. **Calendar sources:** the calendar stream writes the "Calendar sources" section and `feasts.json`.
3. **Curation batches,** in parallel by book group: sayings first, then days, in the order feasts and Holy Week/Pascha → season pools → ordinary days.
4. **Review, commentary and theological review,** in waves behind curation.
5. **Front end, audio and sharing,** in parallel against the schemas and synthetic fixtures.

**Rules for every stream:**
- Each stream edits only the files it owns.
- Father text is written only into `content/sayings/*.json` and `work/`.
- Fixtures are synthetic.

### 11.1 Infrastructure (repo scaffold, build, verifiers, service worker, deploy, CI)

**Owns:**
- `Makefile`, `requirements-*.txt`, `package.json`, `.githooks/`, `.github/workflows/ci.yml`
- `schema/*`, including the ID patterns in a seed `works.json` that curation then completes
- `tools/` except `og_images.py`
- `app/sw.template.js`, `app/manifest.template.json`
- `vendor/scripture/psalm_map.json`, `docs/psalm_map_review.md`
- `content/book_stats.json`, `verification.json`, `ledger.json`, `schedule_state.json`
- `guide/`, `docs/test_matrix.md`
- the README's build, deploy and platform sections

**Interfaces:**
- the frozen schemas;
- the `make` targets;
- `data/manifest.json`;
- the computed fields;
- `SKIP_WAITING`;
- `tools/scripture.py lookup`;
- `make verify-quotes` and `quote_ledger.py`, run per batch.

**Done when:**
- `gh_owner.sh` verifies fissehab, the noreply email is set, the hooks are installed, and history contains no `source_books`.
- All 17 books are ingested, with page maps verified and the Barsanuphius file refused.
- `make check`, `make test`, `make e2e` and CI pass.
- The Psalm map is fully aligned and every psalm confirmed.
- The leak guard is clean.
- The budgets hold.
- The site works offline.
- Updates take over at calm moments.
- `make deploy` publishes as fissehab.

### 11.2 Calendar

**Owns:**
- `app/js/core/coptic.js`, `app/js/core/schedule.js`
- `content/feasts.json`
- the calendar and scheduler tests and the Pascha fixture
- `docs/saint_feast_days.md`, `docs/season_table_2025_2035.md`
- the SOURCES.md "Calendar sources" section

**Interfaces:** `toCoptic`, `fromCoptic`, `pascha`, `seasonsOn`, `feastsOn`, `dayFor`, `todayDay`, `nextMidnight`.

**Done when:**
- The Calendar sources section and the Nativity citation are written **before** curation starts any feast set.
- Every credited saint in `saints.json` has been checked against both sources, with evidence, a status and a date.
- The tests in sections 5.9 and 5.10 pass.
- The season and schedule table is generated and snapshot-tested.

### 11.3 Content curation, in parallel curator batches

Each batch owns `content/sayings/` files for its works, plus `work/candidates/<batch>/`. It reads whole works, writes its candidates and curator scores, and runs `verify-quotes`, the ledger and the lints after each batch.

| Batch | Books |
|---|---|
| **A, Desert** | Ward, Cassian, Macarius, Chryssavgis translations |
| **B1, Philokalia vols 1–2** | Philokalia vols 1–2 |
| **B2, Philokalia vols 3–4** | Philokalia vols 3–4 |
| **C, Syriac and Sinai** | Isaac (with OCR flags), Ladder |
| **D, Russian and Athonite** | *The Arena*, *Unseen Warfare*, Silouan |
| **E, Coptic 20th century** | Shenouda's six books, Matthew the Poor |

**After the batches, a single Composer** (the curation lead) owns:
- `content/days/*` selection fields (sayings, roles, theme, day theme, seasons, kind, `feast_for`, `holy_week_position`, curator coherence);
- `content/themes.json`, `seasons.json`, `paths.json`, `works.json` (completed), `translations.json`, `saints.json` identity fields;
- the book rows of SOURCES.md, including the *Unseen Warfare* text in section 3.1 and the note that `favorites.md` is absent.

**Interfaces:** the frozen schemas; `feasts.json` from the calendar stream.

**Done when:**
- The quotas in section 3.5 are met within caps.
- Every saying is verified and lint-clean.
- Every day meets the section 3.3 rules with curator coherence ≥4.
- Feast, Holy Week and Pascha days exist, or `no-qualifying-set` is recorded.
- The season minimums are met.
- Paths are filled.
- `selected_passages.md` reports the number of days built.

### 11.4 Content review

**Owns:** the reviewer halves of the saying scores and of `review`; the reviewer coherence; rejection records (locator only); OCR, Chryssavgis-absence and Catholic-flag checks.

**Interfaces:** reads blind, from page ranges and full contexts. `reports.py` generates `selected_passages.md` and `rejected_passages.md`.

**Done when:**
- Every saying and set has a reviewer verdict and reason.
- Every OCR correction is checked against its page image.
- Every *Unseen Warfare* saying is confirmed or rejected.
- The acceptance rate is reported.
- Both documents are generated, with no rejected text in them.

### 11.5 Meditation commentary

**Owns:**
- the day fields `title`, `context_note`, `meditation`, `question`;
- commentary saying records (`<day-id>-cN`);
- `content/glossary.json`;
- the lives, `descriptor` and `descriptor_short` in `saints.json`;
- path introductions;
- `content/site_text.json` (About).

**Interfaces:** Scripture comes only through `scripture.py lookup`. `make check` covers Scripture, the Psalm map, the word window and own words.

**Done when:**
- Every day has a context note of 60–120 words, a meditation of 200–300 words with a meaning per saying, 1–2 verified connections and a question.
- The day window is 500–700 words, and own words are at least 1.5 × the copyrighted words.
- The glossary (all terms used) and the lives are complete.

### 11.6 Theological review

**Owns:** `review.theology` on every day, the life review notes, and `docs/commentary_review.md` (generated from its records).

**Interfaces:** gets all three sayings in their full contexts and every cited verse in full. Rejected work goes back to commentary with notes.

**Done when:**
- Every published day and every life has an accepted verdict with notes.
- Every *Unseen Warfare* placement is confirmed.
- No banned framing appears.
- The document is complete.

### 11.7 Front end

**Owns:**
- `app/index.html`, `app/routes.json`, `app/css/*`, `app/fonts/*`
- `app/js/ui/*` except `share.js`, `card.js` and `player.js`
- `app/js/store/*`, `app/js/core/search.js`, `app/js/core/normalize.js`
- `app/templates/icon.html`
- `schema/backup.schema.json`
- the README's usage and install steps for phone, tablet and desktop

**Interfaces:** `content.<h8>.json`, `search.<h8>.json`, `manifest.json`; `dayFor` and `todayDay`; `AudioPlayer`; `share.open`, `card.render`, `card.renderTheme`.

**Done when:**
- Every screen in section 2 works at every breakpoint, in all three themes and five text sizes.
- Routes, `/today/` and Back behave as specified.
- Favorites, history, recurring-day journal entries, export, import and Erase all work.
- The layout e2e, axe-core and the shell and font budgets pass.

### 11.8 Audio

**Owns:**
- `app/js/audio/*`, `app/js/core/speechtext.js`, `app/js/ui/player.js`
- `content/pronunciations.json`
- `docs/AUDIO_UPGRADE.md`

**Interfaces:** the section 5.11 API, with `data-block` and `data-seg` spans rendered from `speechtext.segments(target, mode)`.

**Done when:**
- Sayings-only, full-lesson and single-saying playback work, with pauses, section jumps, highlighting, timer cancellation, both unavailable states and the offline voice fallback, in Chrome, Edge, Safari and Firefox (mocked in CI).
- Every name and term has a pronunciation.
- RecordedProvider playlists are tested with a generated tone file.
- `AUDIO_UPGRADE.md` is complete.

### 11.9 Sharing

**Owns:**
- `app/js/core/cardlayout.js`, `app/js/ui/card.js`, `app/js/ui/share.js`
- `app/templates/share.html`, `app/templates/og.html`
- `tools/og_images.py`, the card-fit precheck

**Interfaces:**
- `share.open(item)`, with the payload built at render;
- `card.render(saying, format)` and `card.renderTheme(day)` → `Promise<Blob>`;
- `og_images.build(items)`.

**Done when:**
- `/d/` and `/s/` pages carry complete tags.
- Day images carry no saying text; saying images show the full saying at 44 px or more, otherwise saint and theme.
- Tombstones work.
- The tap-safe share and its fallbacks work on iOS, Android and desktop.
- The single and portrait theme cards never truncate.
- The precheck results are stored and the theme-card rate is reported.
- The Sharing Debugger checklist is written.

## Addendum A (lead, 2026-11-28): books 19–21
The owner added three more books (see SOURCES.md rows 19–21 and work/CONTEXT.md "MORE BOOKS 2"). The following changes apply on top of everything above.
- **Ingestion:** add `theophan_spiritual_life`, `mark_counsels` and `isaiah_scetis` to `books.toml`, with page maps from footer detection, front matter, notes and indexes excluded, and ID patterns `theophan-sl-<ch>-<nn>`, `mark-<work>-<nn>` and `isaiah-disc-<nn>-<nn>`.
- **Theophan:**
  - Every excerpt is checked against the page image because of OCR damage.
  - The owner flagged this book as important. It gets a quota of about 20–25 sayings, may be a core saying, and counts in the 18th–19th c. Russian/Athonite balance bucket with Brianchaninov and Nicodemus.
  - It shares one author cap with Theophan's editorial role in *Unseen Warfare*, and the two are never on the same day.
- **Mark the Monk:** Mark (SVS) and the Philokalia's Mark the Ascetic are one canonical saint, with one shared per-Father cap; quota about 10 from the SVS book. Isaiah of Scetis (Gorgias) and the Philokalia's Isaiah the Solitary are likewise one saint; quota about 10.
- **Batches:** Theophan goes to batch D; Mark and Isaiah go to batch A.
- **Caps and release:** the 2% ledger cap applies to each book. Quotas taken by these books come from the Philokalia's surplus, so the release target stays at 150 days.

## Addendum B (lead, 2026-11-28): rulings from curation
- **Spacing in apophthegmata collections:** the rule that excerpts sit at least 1,500 source words apart does not apply within Ward's *Sayings* or Zosimas' *Reflections*, where sayings are short, separate units. For these, the per-Abba rules apply instead: at most 4 sayings per Abba (6 for Antony and Poemen), never consecutive saying numbers, at most 4 for Zosimas. Every other book keeps the 1,500-word rule.
- **Canonical IDs:** Abba Isaiah of Scetis / St Isaiah the Solitary is `isaiah-scetis` everywhere, including `feasts.json`. *Unseen Warfare* is credited to `nicodemus-hagiorite`, counts against the shared `theophan-recluse` author cap, and is never on the same day as Theophan or *The Arena*.
- **Ward's copyright cap:** published Ward sayings must average 43 words or fewer to stay under 2%. The Composer prefers the short ones.
- **Feasts with no qualifying Ward saying** (Basil, Hilarion) get `no-qualifying-set` this release.
- **OCR flag:** every saying with `excerpt.ocr: true` also carries `review_flag` "ocr". This is applied by a mechanical pass after review.

## Addendum C (owner decision, 2026-11-28): Jesus Prayer mode removed as unnecessary complexity
- The app has four tabs: **Today, Explore, Ask, Notebook**, in the bottom bar below 720 px and in the rail from 720 px.
- Removed: the `/prayer/` route and its shell, the Prayer tab, the manifest shortcut (shortcuts are now Today and Journal), the prayer screen (breath guide, rope counter, vibration, Wake Lock), its settings (`prayerVibrate`, `prayerWake`, `breathSeconds`, `ropeKnots`), its night palette and CSS, and the glossary term "Prayer rope".
- An old `/prayer/` URL gets the app's 404 page ("This page isn't here").
- Unchanged: the prayer themes, prayer-themed days and sayings, and the glossary term "The Jesus Prayer".

## Addendum D (owner decision, 2026-11-28): Scripture translations
- **New Testament:** the Revised Standard Version (RSV) replaces the KJV for every New Testament quotation and reference. The RSV is copyrighted (National Council of the Churches of Christ in the USA). Its publisher allows quotation of up to 500 verses without written permission, provided the verses are not a complete book and not 25% or more of the work quoting them, and the RSV copyright notice appears on the Credits page. The app quotes well under 500 New Testament verses.
- **Old Testament:** stays with Brenton's Septuagint, in LXX numbering, because it is the text the Fathers quote and the Church prays. Psalm references keep the LXX number, with the KJV/RSV number in brackets.
- **Verification:** every RSV quotation must match an actual copy of the RSV word for word, checked automatically. The text comes from the owner's own copy in source_books/ (copyrighted, so never committed), ingested like the other books into `vendor`-equivalent local storage under work/, with only the quoted verses stored in content/.
- **Done (2026-11-28):** the owner pasted the quoted verses from Bible Gateway's RSV into source_books/rsv_nt_verses.txt (never committed). All New Testament quotations now use the RSV, verified locally against that file and in CI against content/scripture_verification.json (hashes only). Galatians 6:1 and Mark 9:29 are absent from the paste; Matthew 17:21 is not in the RSV.

## Addendum E (owner decision, 2026-11-28): calm reading mode removed; the evening auto-theme in Settings remains
- Removed: calm reading (`app/js/ui/calm.js`): the full-screen overlay, its control bar, close button and hint, section jumps, its own history entry, its CSS, and the manual theme choice it held until the next evening boundary (the `themeOverride` setting).
- The day actions are **Listen, Save, Share**. The ⋯ "More day actions" menu held only Calm reading, so it is gone too.
- Unchanged: the Theme setting (Auto, Light, Sepia, Dark) and the evening theme under Auto (Sepia, 19:00–06:00 by default, never lighter than a dark system), and the five text sizes.

## Addendum F (2026-11-28): settings defaults improved
Owner-approved changes to the defaults; nothing new is sent off the device.
1. **Seasonal evening theme.** Under Auto, a dark system stays dark. Otherwise the evening theme runs from approximate local sunset to sunrise, computed with the NOAA approximation (`app/js/core/sun.js`) from the date and the device's time zone only (no geolocation, network or permission). The zone maps to a representative city in a built-in table of about 160 IANA zones; unknown zones use the UTC offset × 15° for longitude and ±40° latitude, the hemisphere taken from the zone name. Results are clamped (sunset 15:00–22:30, sunrise 03:30–09:30); polar day or night, and a sunset after midnight, fall back to 19:00–06:00. `ui/theme.js` computes the window once a day and caches it under `neptic-fathers:sun` (`{d, set, rise}` in minutes), which the boot script in `index.html` reads before first paint; the theme re-applies at the next boundary and when `prefers-color-scheme` changes.
2. **The device's text size.** On the first run only, and never over an explicit choice, a default text size of 18 px or more starts the app at 112.5 % (125 % from 20 px). The browser's default rem and, on Apple devices, the Dynamic Type body size are read. When the browser's own default was large, `neptic-fathers:osText` makes the five sizes absolute (16 px base) so text is not scaled twice.
3. **Listen mode per context.** The default is "Full lesson" (changed from "Sayings only", owner decision 2026-11-30). A mode chosen from a day view (its menu, or Settings › Listen plays) is stored as `neptic-fathers:audio.mode.day` and offered first on days; single-saying listening is separate.
4. **Reading position.** The scroll offset of each day is kept in sessionStorage and in an LRU of the last 10 days (`neptic-fathers:readpos`); returning to a day restores it instantly (no smooth scroll, so reduced motion is respected). A day opened for the first time starts at the top.
5. **A quieter first week.** At most one piece of guidance per calendar day (the introduction, the install tip, "Ready to read offline"), each shown once, ever; the others wait for later days (`neptic-fathers:guide`). The introduction no longer carries the install tip; that comes on a later day.



## Addendum G: a separate allowance for the recordings' records (2026-11-29)

The recorded Listen audio adds an `audio` record (file, SHA-256, duration, cues) to every saying and day part.
Those records are measured on their own, as the gzipped size they add to the content file, against an allowance
of 80 KB; the reading data keeps its own budget (50 KB + 2.5 KB a day) and the first-install budget still
applies to the total. With 718 recordings the records take about 72 KB. For the five-saying release (1,890 recordings, about 180 KB)
the allowance is 200 KB (owner decision 2026-11-30).

## Addendum H (owner decision, 2026-11-29): five sayings a day

The owner chose to move from three sayings a day to **five**: about 1,500 sayings in about 300 days, every day
rebuilt, every own-words text rewritten (context, the meditation "Written for this app as an aid to reflection",
the For Today question), every recording regenerated, the theology review kept. The full rules are in
`work/bulk/FIVE_SPEC.md`; this addendum records what the code does.

**Slots, in order.** I · The teaching (`core`), II · Going deeper (`deepening`), III · Further light
(`illumination`: a story, image or example), IV · In practice (`application`), V · Take heart (`encouragement`:
hope and consolation). On a feast, saying I reads "I · The teaching · on his/her feast" as before.

**Transition.** Until the rebuild is complete the code accepts both shapes and branches on the number of
sayings. The label comes from the role and the numeral from the role's place in that day's order, so `application`
is "III · In practice" on a three-saying day and "IV · In practice" on a five-saying day. The roles, labels and
numerals live in `app/js/core/roles.js` (app) and `tools/day_rules.py` (tools, with every numeric day limit);
a test keeps the two in step. Three-saying days keep exactly their old rules.

**Day rules (five-saying day, `tools/lint_days.py`).** Exactly five slots in the order above; at least four
different Fathers by canonical ID and never the same Father in adjacent slots; at most three Philokalia sayings;
at most two modern (20th-century) authors, never the core; Shenouda III and Matthew the Poor never together;
moses-cassian and moses-black never together; Unseen Warfare at most once, never the core, never with The Arena or
St Theophan; at least three era buckets. Words: sayings together 150–450 (each saying ≤ 100 copyrighted, ≤ 120
public domain, as before), context 80–170, meditation 260–420 in 2–3 paragraphs, question 10–25 words ending in
"?", the whole day 650–1,000. Own words ≥ 1.0 × the copyrighted words quoted that day (1.5 × on a three-saying
day). `meditation.meanings` has one entry per saying and `coherence.roles` names the five roles. The coherence
floor (both judges ≥ 4 on every sub-score) and the ambiguous-senses rule are unchanged; "progression" judges the
five-step arc.

**Book level (`tools/quote_ledger.py`, `content/translations.json` `policy.five_sayings`).** Once any live day
has five sayings, the per-book cap is warn 6 %, fail 15 % of body words for every book (owner decision 2026-11-30; the owner is
seeking the publishers' permission), the per-Father share is at most 12 % of sayings, and the Ward/Ladder average-length, Ward per-Abba,
per-chapter and spacing rules are not applied. Per-saying length rules, per-translation and author caps stay.

**Schema.** `schema/day.schema.json` accepts a three-slot or a five-slot `sayings` array (roles fixed by
position), `coherence.roles` with three or five keys, and up to three meditation paragraphs; the role enum
(`_defs`) has the five roles.

**Screens and sharing.** "Five voices: …" under the title; the margin index runs I–V; the screen-reader heading
reads "Saying n of 5"; the saying view says "One of five voices on <theme>" with the other four linked. The day
share text carries all five sayings (never the meditation); the theme card takes three or five sayings at one
shared size (with five it rarely fits at 44 px and is then simply not offered); the pre-rendered /d/ and /s/ pages
and the site card follow the day's count.

**Audio.** Blocks s1..s5 (`speechtext.js`); the day leads are "The first saying" … "The fifth saying", with the
same 1.5 s between sayings and before the notes. A saying's own recording does not depend on its position, so
the existing saying recordings are reused unchanged; the recorded playlist and the player labels cover s4, s5.

**Budgets.** A five-saying day has a reading-data allowance of 4 KB gzipped (2.5 KB for a three-saying day).
