# Proposal 03: Software Architecture

**Revision 2, after the spec change** (2026-11-28). Author: Software Architect.

**What changed in the spec:** each day is now one theme with three sayings from three Fathers. The source library is now 14 books, two of them public domain.

**What this revision does:** it replaces Revision 1 and supersedes `docs/DESIGN.md` wherever the two conflict. Section 1 lists what carries forward unchanged and what changes.

**Book facts** (word counts, page offsets, OCR noise) were measured from `work/text/*.txt` and `SOURCES.md`.

## 1. Carried forward, and what changes

**Unchanged from DESIGN.md:**

| Area | DESIGN.md section |
|---|---|
| Stack: vanilla ES modules, Python build, node:test, pytest, Playwright | §5.1 |
| `site/` build output, deployed to `gh-pages` | §5.3 |
| Normaliser and exact-match quote verification, with the `verification.json` hash manifest checked on CI | §5.4–5.5 |
| VPL Scripture verification and the per-verse Psalm map (file numbering → traditional LXX → KJV; a quote must sit inside its mapped verse) | §5.6 |
| Coptic calendar engine (JDN, Julian computus, seasons, Nativity on 7 January, 6 Nasie only in leap years, tests 1583–4099) | §5.9 |
| Time zones and midnight; today's lesson pinned in IndexedDB history | §5.10 |
| `AudioPlayer` with speech and recorded providers, sentence chunking, iOS workarounds | §5.11 |
| Free reminder only, plus the push-server proposal | §5.12, §10 |
| Share pages that are the pre-rendered app shell, hashed OG images, tombstones | §5.13 |
| Canvas cards, fit-or-disable, build-time fit precheck | §5.14 |
| Service worker, `neptic-fathers` storage stem, calm-moment updates, journal import merge | §5.15 |
| CSP | §5.16 |
| `gh_owner.sh` (fissehab only, repo-local noreply email), `deploy.sh`, pre-push hook, 12-word leak guard, CI | §5.8, §5.17 |
| Synaxarium rule: copticchurch.net and St-Takla.org must agree, otherwise no feast | §3.7 |

**What changes:**

| Area | Before | Now |
|---|---|---|
| Unit of content | the lesson | the **saying** (verified excerpt) and the **day** (theme plus three sayings plus our notes) |
| URLs | `/l/<id>/`, `/q/<id>/` | `/d/<id>/` and `/s/<id>/`. The old routes were never published, so no redirects are needed |
| Daily selection | rotation over lessons | spacing-guaranteed scheduler over days, with reserved feast and Holy Week days (§4) |
| Copyright | per-book budget | becomes the **quotation ledger** over all surfaces (§6) |
| New checks | — | coherence scores (§7), theme card fit (§9), three-saying audio playlists (§10), a larger performance budget (§11) |
| Sources | 4 books | 14 books, with page maps and editorial ranges for the 10 new ones (§5) |

## 2. Data model (one file per record, frozen schemas)

```
content/sayings/<saying-id>.json    one verified excerpt each (about 450 files)
content/days/<day-id>.json          one themed day each (about 150 files)
content/saints.json works.json translations.json book_stats.json feasts.json
content/themes.json seasons.json paths.json glossary.json pronunciations.json
content/withdrawn.json verification.json ledger.json (generated)
schema/saying.schema.json  schema/day.schema.json  (JSON Schema 2020-12)
```

One file per record lets the curation, review, commentary and theology streams work in parallel without merge conflicts.

### 2.1 `saying.schema.json`

```jsonc
{
  "id": "isaac-h64-12",                // ^[a-z]+(-[a-z0-9]+)+$, at most 40 chars, frozen, never reused
                                       // Ward: "sdf-poemen-62"   Cassian: "cassian-c1-7"   Mason: "macarius-h15-3"
                                       // Silouan: "silouan-p412"  Shenouda: "shenouda-rep-p60"
  "status": "published",               // published | withdrawn
  "saint": "isaac-syrian",             // host author -> saints.json
  "speaker": null,                     // {"id": "abba-moses", "as": "as recounted by St John Cassian"}
                                       // Cassian's abbots, Abbas quoted in Chryssavgis, Silouan quoted by Sophrony
  "work": "isaac-ascetical-homilies",  // -> works.json
  "translation": "htm-1984",           // -> translations.json (status: copyrighted | public-domain)
  "ref": {"kind": "homily", "volume": null, "number": 64, "paragraph": 12, "label": "Homily 64"},
                                       // kinds: text | step | homily | chapter | conference | saying | page
  "excerpt": {
    "text": "…",                       // one contiguous span, exact words of the owner's copy
    "ocr": false,
    "ocr_corrections": [],             // [{"source", "excerpt", "pdf_page"}], one token each
    "page": {"printed": 312, "printed_end": 312, "pdf": 416, "scheme": "printed"}
                                       // scheme: printed | pdf | ccel | mason (§5)
  },
  "themes": ["humility"],              // themes[0] = primary
  "subthemes": ["self-reproach"],
  "feast_eligible": true,
  "scores": {                          // six criteria, each {curator, reviewer, curator_why, reviewer_why}, all at least 4
    "standalone": {}, "complete": {}, "edifying": {}, "central": {}, "memorable": {}, "undistorted": {}
  },
  "review": {"curator": "accept", "reviewer": "accept", "reason": "…", "lint_override": null, "date": "…"},
  "audio": null                        // {src, sha256, duration, voice, cues: [{seg, t}]}
}
```

### 2.2 `day.schema.json`

```jsonc
{
  "id": "humility-07",                 // <theme>-<nn>, frozen; feast days: "feast-antony-great"; Holy Week: "holyweek-3"
  "status": "published",
  "kind": "ordinary",                  // ordinary | feast | holy-week | pascha
  "title": "The low place",            // our words, optional, never in quotation marks
  "theme": "humility", "subtheme": "self-reproach",
  "sayings": [                         // exactly 3, three different Fathers (speaker if set, otherwise saint)
    {"id": "sdf-poemen-62", "role": "core"},
    {"id": "isaac-h64-12", "role": "deepening"},
    {"id": "silouan-p412", "role": "application"}
  ],
  "feast_for": null,                   // saint id when kind = feast; sayings[0] must be that saint's
  "holy_week_position": null,          // 1 (Palm Sunday) to 7 (Holy Saturday)
  "seasons": ["great-lent"],
  "context_note": "…",                 // 60-120 words, ours
  "meditation": {"meaning": "…", "paragraphs": ["…"],   // 150-300 words, draws the three together
                 "scripture": [], "fathers": []},       // as DESIGN.md §4; Father quotes get ids "<day-id>-c1"
  "question": "…?",
  "coherence": {                       // §7
    "agreement": "One sentence: what the three teach together.",
    "roles": {"core": "…", "deepening": "…", "application": "…"},
    "no_distortion": "…",
    "curator": {"score": 5, "why": "…"},
    "reviewer": {"score": 4, "why": "…"}
  },
  "review": {"selection": {"curator": "accept", "reviewer": "accept", "reason": "…", "date": "…"},
             "theology": {"verdict": "accept", "notes": "…", "date": "…"}, "priest": "awaiting"},
  "audio": {"intro": null, "notes": null}   // recorded theme intro; context + meditation + question
}
```

### 2.3 Integrity rules (`make check`)

- **Each published saying belongs to exactly one published day.** This is what makes "no saying repeats" reduce to "no day repeats".
- **The three Fathers are distinct**, using `speaker` if set, otherwise `saint`. All three sayings share the day's primary theme or a declared subtheme.
- **Era variety:** `saints.json` gains `era` and `tradition` fields (desert, syriac, byzantine, russian, coptic-modern). A day whose three Fathers share one tradition gets a warning. The distribution is reported.
- **Reading time:** the three sayings plus the context, meditation and question must come to 450–1,300 words. That is 5 to 10 minutes at a calm 130 words per minute.
- **Withdrawal cascades:** withdrawing a saying withdraws its day, and both leave tombstones. A replacement day gets a new id.

### 2.4 What ships to the browser

The browser gets `site/data/content.<h8>.json` (days and sayings with display fields only) and `search.<h8>.json`.

The audit material stays in the repo and in `docs/` and is never shipped: scores, the reasons behind each score, review records and the coherence notes.

## 3. Build outputs

`docs/selected_passages.md` lists every day with its three sayings, both score sets and the coherence notes. It also reports:
- **the number of days built** (headline);
- the theme, saint, tradition and season distributions;
- the ledger (§6).

`docs/rejected_passages.md` lists rejected sayings and rejected sets. Each entry has a locator, an incipit of at most 8 words and a reason code; two new codes cover sets: `keyword-only`, `meaning-changed`.

## 4. Daily selection

### 4.1 The two guarantees we can give

The owner asks for two things that pull against each other:
- "never twice in the same year";
- "if there aren't enough for 365 days, build fewer days and cycle".

With about 150 days, a saying must recur within a calendar year. So we read "year" as one pass of the cycle, and guarantee:

1. **Ordinary days:** a guaranteed minimum spacing of `G = floor(0.8 × N_o)` days between two showings of the same ordinary day, where `N_o` is the number of ordinary days. That is about 115 days for `N_o` = 145.
2. **Reserved days** (feast, Holy Week, Pascha): exactly once per year, on their date.

**When does the strict reading hold?** When `N_o ≥ 457`, G is at least 365, so no saying repeats within any 365-day window. The scheduler needs no change as content grows.

### 4.2 `dayFor(localDate, content)`: pure, deterministic, offline

The function simulates the schedule from a fixed epoch (2026-01-01) to the requested local date. It keeps the last-shown date of each ordinary day, so its result depends only on the date and the content. The JDN of the local civil date is used exactly as in DESIGN.md §5.10.

For each date d, in this order:
1. **Pascha day** → the `pascha` day. **Holy Week** (P−7 to P−1) → the `holy-week` day with `holy_week_position = d − (P−8)`.
2. **The feast of a saint with a verified feast** → that saint's `feast` day. If two feasts fall on the same date, a fixed order picks one; the other is skipped that year. A feast that falls inside Holy Week is skipped that year, and the skip is listed in `saint_feast_days.md`.
3. **A season is active** (Nineveh, Great Lent, Paschal season, Apostles' Fast, Nativity Fast):
   - candidates are the ordinary days tagged with that season and shown at least G days ago;
   - if none, ordinary days whose theme is in that season's theme list in `seasons.json`, shown at least G days ago;
   - pick the least recently shown, with ties broken by id order.
4. **Otherwise:** the least recently shown ordinary day that was shown at least G days ago.

**Why step 4 can never come up empty:** in the last G days at most G distinct days were shown. Since `N_o > G`, at least one ordinary day is always eligible. So the spacing guarantee holds by construction, and a property test checks it over 2026–2060.

Reserved days are excluded from the ordinary pool, and their sayings are exclusive to them, so they appear once a year.

**Cost:** about 12,000 simulated dates × 150 days to reach 2060, roughly 10 ms in JS. The result is memoised per session, and the service worker uses the same module.

**Pinning:** `todayDay()` keeps the DESIGN.md pin. The first render of a local date stores `{date, day_id}` in IndexedDB history. A deploy that adds content later that day cannot change what the reader already sees, and "Yesterday" reads from history.

### 4.3 Guaranteeing a day for every feast saint

1. **The calendar stream publishes `feasts.json` first,** listing the saints with verified Synaxarium dates.
2. **The curation stream composes one `feast` day for each of those saints:**
   - the saint's best feast-eligible saying comes first;
   - the theme fits that saying;
   - the two companion sayings are from other Fathers;
   - coherence must be at least 4.
3. **The build gate fails unless every verified feast saint has either:**
   - a published feast day whose `sayings[0]` is that saint's; or
   - `feast_day_status: "no-qualifying-set"` in `feasts.json`, with a reason. The feast then produces no override, and `saint_feast_days.md` says so.

   A weak set is never forced.
4. **Never feast-eligible:** speakers, attributed works (Pseudo-Macarius, "On the Character of Men"), Evagrios, Matthew the Poor and Pope Shenouda III (not commemorated in the Synaxarium).

**Holy Week and Pascha:** 7 + 1 reserved days, built with the Holy Week theme family (the Cross, humility, watchfulness) and resurrection joy.

## 5. Ingestion and page maps for the 10 new books

**How page numbers are found:** `ingest.py` detects page numbers per page from the running head or footer and checks that the sequence rises. The offsets below are what detection found; they are checks, never the method. Any page that breaks the sequence goes to a hand-check list.

**Editorial ranges** (introductions, notes, indexes, headings) are declared in `books.toml` and excluded from matching.

| Book (key) | Status | Page cited | Detected scheme (PDF → page) | Text quality and special rules |
|---|---|---|---|---|
| Sayings of the Desert Fathers, Ward 1975 (`sayings_desert_fathers`) | copyrighted | printed | printed = PDF − 34 (PDF 36–291); index after | ABBYY OCR. 49 letter-spaced runs; 389 line-end hyphens. Ref = Abba + saying number ("Poemen 62"). At most 6 sayings per Abba, never consecutive numbers |
| Cassian, *Conferences*, Gibson, NPNF 1894 via CCEL (`cassian_conferences`) | **public domain** | "p. N (CCEL edition)" | CCEL footer = PDF − 20 (about 300 footers detected) | Clean. Footnote blocks ("2 1 Cor. 12:8-11") and chapter headings stripped. Ref = Conference and chapter ("Conf. 1.7"). The speaking abbot goes in `speaker` |
| *Fifty Spiritual Homilies*, Mason 1921 (`macarius_homilies`) | **public domain** (US, pre-1929; Mason d. 1928) | "p. N (Mason)" | header "64 FIFTY SPIRITUAL HOMILIES" = PDF − 56 (PDF 58–372); index excluded | Old typography: spaces before ; : ? ! closed up on both sides by the normaliser. Margin Scripture refs ("Matt. vi. 22") and asterisk/numeral callouts stripped. Justified-column gaps collapsed. Shown as "attributed to St Macarius the Egyptian". Not feast-eligible |
| *Saint Silouan the Athonite*, SVS 1999 (`silouan`) | copyrighted | printed | printed = PDF − 10 (all pages) | Clean (NFKC fixes 6 ligatures). Only Silouan's own words: Part II, or direct speech in Part I with Sophrony as host and `speaker` set. Sophrony's narration is editorial |
| *In the Heart of the Desert*, Chryssavgis 2003 (`chryssavgis_heart_desert`) | copyrighted | printed | two offsets (PDF − 24 for PDF 26–65; PDF − 40 for PDF 85–203); PDF 66–84 to be hand-checked | Internet Archive OCR. 120 stray glyphs; "°" footnote callouts stripped; misread folios ("Oo") fixed by sequence. **Only** Fathers it quotes (`speaker`), and its Zosimas translation. Ward's wording is preferred where both have the saying. At most 8 sayings |
| *The Life of Repentance and Purity* (`shenouda_repentance`) | copyrighted | printed | printed = PDF | Clean |
| *The Spiritual Man* (`shenouda_spiritual_man`) | copyrighted | printed | printed = PDF − 2 | Clean; ✥ section ornaments stripped |
| *Diabolic Wars* (`shenouda_diabolic_wars`) | copyrighted | printed | printed = PDF | Clean |
| *Discipleship* (`shenouda_discipleship`) | copyrighted | printed | printed = PDF | Clean |
| *The Life of Thanksgiving* (`shenouda_thanksgiving`) | copyrighted | printed | printed = PDF | Clean; translator not stated (SOURCES.md) |

The four existing books keep their DESIGN.md maps: Philokalia `[Vn] p` markers, Isaac's checked ranges with pp. 185–196 missing, Ladder by PDF page, Matthew = PDF + 2.

**Two rules that span books:**
- **Pope Shenouda III** is shown as "H.H. Pope Shenouda III". His books quote Scripture in modern translations. That text is part of his verified saying, but the lint rejects sayings that are more than 40% Scripture, so the commentary's Brenton/KJV rule is not undermined.
- **One source per saying:** if a saying exists in two books (Ward and Chryssavgis; Cassian in the Philokalia and in Gibson), the day uses one source only. The leak guard's corpus includes all 14 books.

## 6. Per-book quotation ledger

`tools/quote_ledger.py` writes `content/ledger.json` (generated, committed) and `docs/quotation_totals.md`. It runs in `make check` and after every curation batch.

**Inputs:** `verification.json` now also records `src_start` and `src_end`, the offsets of each verified span in the book's normalised string. These are numbers only, never text. Further inputs:
- the sayings;
- commentary quotations (`<day-id>-cN`);
- the incipits in `rejected_passages.md`, located by the same verifier;
- `book_stats.json` (body words).

**Counting:** quoted words per book are the **union of source spans**, so a span counted once is never counted twice. What each surface counts toward the totals:

| Surface | What it counts |
|---|---|
| sayings | their span |
| commentary quotations | their span |
| rejected-passage incipits | their span |
| `/s/` and `/d/` pages, cards, theme cards, OG images, share text, notifications | only spans already counted; the ledger asserts no new span appears |

A test renders every surface's text at build and checks it against the ledger's spans.

**Caps** (from `translations.json`):
- **Copyrighted:** saying at most 100 words (target 40–80). Per book: warn at 1.5%, fail above 2.0% of body words. At least 1,500 words between spans from one book, except Ward, where the rule is no consecutive numbered sayings and at most 6 per Abba. At most 3 spans per chapter, step, homily or Abba section, and no long runs. The Ladder keeps an average of 60 words or fewer, 22–26 sayings, and no Ladder quotations in commentary.
- **Public domain** (Cassian, Mason): saying at most 120 words (a few sentences, by the day structure). No book cap; reported anyway.

**Report:** one row per book, with body words, number of sayings, words quoted in sayings and in commentary, incipit words, union total, the share as a percentage, headroom, status, and the largest single span.

**Indicative capacity at the 2% cap** (to be recomputed from `book_stats.json`):

| Book | Capacity (words) |
|---|---|
| Philokalia | 11,500 |
| Isaac | 3,200 |
| Silouan | 3,000 |
| Ward | 2,000 |
| Shenouda *Repentance* | 2,200 |
| Matthew the Poor | 2,100 |
| Ladder | 1,600 |
| Shenouda *Spiritual Man* | 1,250 |
| Chryssavgis | 1,150 |
| Shenouda *Diabolic Wars* | 850 |
| Shenouda *Thanksgiving* | 320 |
| Shenouda *Discipleship* | 280 |

Together with the uncapped Cassian and Mason, that comfortably covers about 450 sayings at a 65-word average (about 29,000 words). The small Shenouda books are limited to about 4 sayings each.

## 7. Coherence scores: storage and checks

**Storage:** `day.coherence` (§2.2) holds:
- `agreement`: a one-sentence joint teaching;
- `roles`: why each saying is core, deepening or application;
- `no_distortion`: why placing them together changes no saying's meaning;
- the curator's and reviewer's scores and reasons.

**The Reviewer** scores blind: it gets the three sayings, each with its full source context, and never sees the curator's score.

**Automated checks** (`lint_days.py`):
- Both scores at least 4 on every day.
- `agreement` must exist and must say more than the theme word: it must contain at least 8 content words beyond the theme name and its synonyms.
- **Keyword-only screen:** for each pair of sayings, the content-word overlap left after removing theme words and their synonyms is computed. A day whose three pairs all fall below a threshold is flagged `possible-keyword-match`. It is never auto-rejected; the Reviewer must address the flag in `reviewer.why`.
- `roles` must exist for all three positions.
- **Boilerplate screen:** coherence reasons identical across days, or shorter than 12 words, are flagged.
- Reviewer acceptance outside 25–85% triggers the owner's 10% audit sample (as in DESIGN.md).

**Theological review** checks that the meditation draws the three together faithfully. It reuses the DESIGN.md safeguards: the "meaning" sentence, banned framings, every cited verse read in full.

## 8. Share pages and Open Graph images

**Routes** (`app/routes.json`):
- `/d/<day-id>/`: the whole day pre-rendered.
- `/s/<saying-id>/`: the saying with its citation, plus "Part of: <theme> — read the day".

Each saying belongs to one day, so the link is unambiguous. Both are real `index.html` app shells with `<base href="/neptic-fathers/">`, readable without JavaScript, with no redirect hop. This is as in DESIGN.md §5.13, where the shell is the app.

**Other route changes:** `/theme/<id>/` lists days. Favorites hold days or sayings (`{kind: "day" | "saying", id}`).

The prefix path keeps day and saying IDs in separate namespaces, and the short `d`/`s` segments keep URLs paste-friendly.

**OG tags:**

| Page | `og:title` | `og:description` |
|---|---|---|
| Day | "Humility — St Isaac, Abba Poemen, St Silouan" | the theme line plus the first complete sentence of the core saying, if it is 150 characters or less |
| Saying | "St Isaac the Syrian on humility" | the first complete sentence, if 150 characters or less, plus the citation; otherwise just the citation |

Both carry `og:image`, `twitter:card=summary_large_image` and a canonical URL.

**OG images** (`tools/og_images.py`, Playwright, 1200×630, under 300 KB, `site/og/<id>.<sha8>.png`):
- **Day images** show the theme, the three saints' names and the app name. They carry no saying text, so they always fit.
- **Saying images** show the whole saying if it fits at 30 px or more (the same fit routine as the cards). Otherwise they show only the saint's name and the theme. They never truncate.
- About 600 images, built incrementally with a content-hash cache; 2–3 minutes for a cold build.

Withdrawn IDs keep their tombstone pages (`noindex`, no quote text).

## 9. Cards, including the theme-card fit check

**Single-saying cards:** unchanged from DESIGN.md §5.14. Square 1080×1080 and portrait 1080×1350, EB Garamond, 64→44 px, fit or disable.

**The theme card** has a portrait form and, only if everything fits, a square form. It holds:
- the theme title;
- three blocks, each a saying plus a one-line attribution (saint, reference, page, translation);
- a footer with the app name and link.

**Fit check** (`cardlayout.fitTheme(sayings, box, measure)`):
1. Lay out the header, footer and three attribution lines first, at a fixed size.
2. Try a **single shared font size** for all three sayings, from 44 down to **34 px** in 2 px steps. Each saying is wrapped greedily, with the orphan rule and hanging quotation marks.
3. Total height = the sum of the blocks plus 2 gaps of 40 px. It must fit inside the box after 8% padding.
4. If it does not fit at 34 px, the theme card is disabled for that format. A single-saying card remains available for each saying. Nothing is ever shrunk below 34 px or truncated.

**Expected:** the portrait theme card fits when the three sayings total about 130–150 words. The build precheck (Playwright with the real module) stores `card.theme = {portrait, square}` per day and `card = {square, portrait}` per saying. It reports the share of days with a theme card. If that falls below 40%, curation is told to prefer shorter companion sayings. The fit-check thresholds are fixed and never relaxed.

## 10. Audio for three sayings

`speechtext.js` builds typed segments:

```
{kind: "speech", display, spoken, block}   block = "theme" | "s1" | "s2" | "s3" | "context" | "meditation" | "question"
{kind: "pause", ms}
```

**Full lesson:**
"Today's theme: Humility." → pause 800 ms → "First saying. St Isaac the Syrian." → the sentences of saying 1 → "Ascetical Homilies, Homily sixty-four." → **pause 1,500 ms** → saying 2, then saying 3, the same way → pause 1,200 ms → "Context." → the context note → "For Meditation." → the meditation → "For today." → the question.

**Modes:**
- **"Sayings only":** the theme and the three sayings, with their pauses.
- **Single saying:** `AudioPlayer.play({kind: "saying", id})`. It plays the saint's name, the saying and the source; the button sits on each saying.

**Pauses:** a timer between utterances in SpeechProvider, because SSML is unsupported across browsers. In RecordedProvider a pause is a silent gap.

**Recorded audio as playlists:**
- each saying's own file;
- the day's `intro` (theme) and `notes` (context, meditation and question);
- every mode is assembled from these, so nothing is stored twice and the single-saying file is reused.

`docs/AUDIO_UPGRADE.md` defines files (m4a, mono, 64 kbps, −16 LUFS, named `<id>.<sha8>.m4a`) and the cues `[{seg, t}]` indexed per block.

**Highlighting:** spans carry `data-block` and `data-seg`. Stopping on leave, voice ranking, offline fallback and the unavailable states stay as in DESIGN.md.

**Pronunciation:** `pronunciations.json` gains the new names: Poemen, Sisoes, Silouan, Staretz, Macarius, Shenouda, Chryssavgis, Zosimas, and others.

**Notifications:** the free reminder shows today's theme. It adds the first complete sentence of saying 1 if that is 120 characters or less; otherwise it reads "Today: Humility — St Isaac, Abba Poemen, St Silouan".

## 11. Performance budget (about 150 days, 450 sayings)

**Sizes,** using runtime fields only (audit fields are stripped):

| Data | Raw | Gzipped |
|---|---|---|
| Sayings (about 0.7 KB each) | 315 KB | |
| Days (about 3 KB each; meditation up to 300 words) | 450 KB | |
| Glossary, lives, paths, themes, feasts | 80 KB | |
| **`content.<h8>.json` total** | 850 KB | about 260 KB |
| `search.<h8>.json` (compact inverted index plus Ask phrases) | 220 KB | about 75 KB |

**Budgets** (`make check` fails on a breach):

| Item | Budget |
|---|---|
| Shell (HTML, CSS, JS) | ≤ 130 KB gzipped |
| Fonts | ≤ 150 KB |
| Data (content plus search) | ≤ 380 KB gzipped |
| Icons | ≤ 40 KB |
| **First install (precache)** | target 750 KB, **fail above 800 KB** |
| Stored on device | ≤ 3 MB (reported) |

**Runtime:**
- First paint of today's day: under 1.5 s on a mid-range Android over 4G, under 300 ms from cache.
- `dayFor` under 20 ms cold.
- Search under 50 ms per keystroke.

**Site on Pages:**
- About 600 share pages plus about 20 routes, at about 8 KB each: about 5 MB.
- About 600 OG images at 300 KB or less each, typically about 80 KB: about 50 MB.
- No file over 5 MB.
- Share pages and OG images are never precached; offline, navigations get the cached shell.

## 12. Testing changes (in addition to DESIGN.md §6)

**Schema and integrity:**
- Day and saying schemas validate.
- Each saying is in exactly one day; the three Fathers are distinct; the roles exist; coherence is at least 4; reading time is in range.

**Scheduler** (node, a separate process per time zone):
- `dayFor` returns a published day for every date from 2026 to 2060.
- A property test checks the minimum gap G between showings for every ordinary day.
- Reserved days fall exactly on their dates.
- Feast and Holy Week collisions follow the rules in §4.
- The pinned record is respected.
- Adding days changes no already-pinned date.
- The committed 2025–2035 table snapshot includes the scheduled day per date.

**Feast gate:** every verified feast saint has a feast day or a `no-qualifying-set` record.

**Ledger:**
- Overlapping spans are counted once.
- Every surface's text is drawn from counted spans.
- Caps and the Ward rules are enforced.

**Ingestion:**
- The page-sequence detectors work on synthetic samples of each scheme: CCEL footer, Mason header, Chryssavgis's two-offset gap, Ward's header form.
- The Macarius normaliser closes punctuation spacing.
- The "°" callouts are stripped.

**Cards:** the theme-card fit at its boundaries, with a fake `measure` in node and the real one in WebKit e2e.

**Audio:** segment order, pause timing, single-saying ranges and playlist assembly, with a mocked `speechSynthesis`.

**Share and e2e:**
- `/d/` and `/s/` pages have complete OG tags and their images.
- Cold offline reload of `/d/<id>/` and `/s/<id>/`.

## 13. Assumptions introduced by this revision

1. "Never twice in the same year" with fewer than 457 ordinary days means a guaranteed spacing of at least 0.8·N_o days per cycle, as the spec's own fallback ("build fewer days and cycle") implies. Reserved days recur exactly yearly.
2. Feast days, Holy Week and Pascha use reserved, exclusive days. A feast is skipped in a year when it falls in Holy Week or collides with another feast, and the skip is recorded.
3. Mason 1921 and Gibson 1894 are public domain. They are still quoted only a few sentences at a time, because of the day structure.
4. Chryssavgis is quoted only for the Fathers' words it contains and its Zosimas translation. Pope Shenouda III, Matthew the Poor and Pseudo-Macarius have no feast override.
5. The CCEL edition's own footer page numbers are what we cite for Cassian. They are not the printed NPNF page numbers.
6. 150 ordinary days and 450 sayings is the planning figure. The real count is whatever passes review, and the scheduler and budgets scale with it. The build reports the number of days built.
