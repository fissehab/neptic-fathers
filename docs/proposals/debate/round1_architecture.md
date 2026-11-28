# Debate Round 1: Architect's Response

This responds to 01 (product), 02 (UI/UX), 04 (critic) and the lead's facts. Each point is marked accept, revise or reject. Anything not mentioned here stands as written in 03.

## 1. Facts from the lead and critic items 1, 2, 4, 5: accepted

- **Isaac page numbers.**
  - Ingestion takes printed pages from `work/page_map_raw.json`, the page footers. The raw map contains noise from the table of contents and from OCR (pdf 16 maps to "148", for example). So `ingest.py` reduces it to checked ranges in `books.toml`:
    - pdf 119–300: printed = pdf − 116
    - pdf 301: printed 197 (no footer)
    - pdf 302–488: printed = pdf − 104
  - The ingester fails if any detected footer breaks the sequence by more than one page or disagrees with these ranges. Every disagreement goes to a hand-check list.
  - Printed pp. 185–196 are recorded as `missing`. The verifier rejects any excerpt that maps to them, and SOURCES.md and the final summary report the gap.
- **Matthew the Poor:** printed = pdf + 2. This is checked at 5 points before it is trusted.
- **Ladder:** cited as "p. N of the owner's copy (PDF)".
- **Philokalia:** the `[Vn] p` markers.
- **Isaac source text:** `work/text/StIsaac_merged.txt` is the Isaac source. OCR excerpts carry `ocr: true`. The Reviewer checks each one against the page image. Each `ocr_corrections` entry is a single-token change.
- **Scripture format:** the Scripture source is `vendor/scripture/*_vpl.txt`, pinned by sha256. My USFM parser is dropped. `tools/scripture.py` parses `BOOK C:V text` lines and maps SIL codes to LXX display names, such as "1 Kingdoms (1 Samuel)". Before matching it strips the KJV's `[italic]` brackets from both texts, but displays the quoted words unbracketed.

## 2. Copyright: one rule (critic 9). Accepted, and 01's caps are rejected

`translations.json` is the single source. `copyright_budget.py` is the only enforcer.

| Rule | Limit |
|---|---|
| Excerpt length | target 40–80 words; warn above 80; fail above 100 |
| Each copyrighted book | fail above 2.0% of its body words (warn at 1.5%) |
| Spacing | at least 1,500 source words between excerpts; at most 3 per homily, step or chapter |
| Original words | at least 2.5 times the excerpt |

- The per-book total includes Father quotations inside commentaries.
- The total counts distinct source spans. It does not count every copy, because the leak guard (section 6) ensures the only copies in the repo are verified excerpts. `rejected_passages.md` holds only the locator, an incipit of 8 words or fewer, the scores and the reason.
- **Elisions are rejected:** an excerpt is one contiguous span (01's `elisions` field is dropped).
- The quote card's minimum font rises to **44 px**, as the critic proposed. So a card fits roughly 70–100 words, which agrees with the 100-word cap.

## 3. Schema and URLs (critic 11, 12, 36): accepted

- **Schema:** 03's double scores plus 01's theme hierarchy and `quoted_in`. The schema is frozen before curation starts.
- **IDs and URLs:** IDs are permanent. Slugs are display-only and never appear in a URL. Every route ends in a slash:
  - `/l/<id>/` and `/q/<id>/`
  - `/saint/<id>/`, `/work/<id>/`, `/theme/<id>/`, `/scripture/<book>/`, `/path/<id>/`
  - `/glossary/`, `/search/`, `/journal/`, `/favorites/`, `/settings/`, `/prayer/`, `/about/`, `/credits/`

  02's `/lesson/<slug>` routes are renamed to fit this scheme.
- **One `index.html` per enumerable route, plus `404.html`:**
  - Each route gets a real `index.html` app shell with `<base href="/neptic-fathers/">`.
  - Only `/l/` and `/q/` pages carry pre-rendered content and their own OG image. The others carry the site-level OG tags.
  - `404.html` is the same shell, for anything else (unknown IDs, typos). The router then shows "not found" or the tombstone page for a withdrawn lesson.
  - All pages register the same `/neptic-fathers/sw.js` with scope `./`. An e2e test reloads every route type cold, with no network.
  - These pages are never precached. Offline, navigations get the cached shell.

## 4. Calendar: revised positions

- **6 Nasie: I drop my invented 6 → 5 Nasie rule.** A feast on 6 Nasie occurs only in Coptic leap years. The saint gets no feast in other years, and `saint_feast_days.md` flags this. All other feasts follow their Coptic date, so their Gregorian date moves by one day in years that start on 12 September. That is correct Coptic practice and is tested.
- **Nativity Fast (critic 19): accepted.**
  - The Church keeps the Nativity on 7 January (Julian 25 December) every year.
  - Normally that is 29 Koiahk, and the fast runs 16 Hatour to 28 Koiahk, that is 25 November to 6 January.
  - In years that begin on 12 September (AM ≡ 0 mod 4, e.g. AM 1740) the Coptic dates shift. Nativity falls on 28 Koiahk, and the fast runs 15 Hatour to 27 Koiahk.
  - The engine therefore defines both by their Julian-calendar anchor and reports the Coptic date as derived.
  - Tests pin 2023-11-24 (no fast), 2023-11-25 (fast), 2024-01-06 (fast), 2024-01-07 (Nativity) and 2024-01-08 (no fast), across 1900–2099.
  - The church ruling is to be cited in SOURCES.md. Until a citation exists, this is an assumption recorded in DESIGN.md.
- **Pascha:** general Julian → JDN → Gregorian conversion (already JDN-based), tested 1583–4099 against `dateutil` EASTER_ORTHODOX.
- **Apostles' Fast:** it can never be empty, because the latest P+50 is 27 June. The empty-fast branch becomes an assertion.
- **Leap-year edges:** tests for 2023-09-11 (6 Nasie 1739) and 2023-09-12 (1 Thout 1740).
- **Precedence (critic 13): accepted.** Highest first:
  1. Pascha day and Holy Week
  2. A quoted saint's feast
  3. Seasonal pool
  4. Rotation

  Holy Week displaces saints' commemorations in Coptic practice. When two quoted saints fall on the same day, a fixed order decides and the second is linked. The Lenten pool needs at least 30 lessons; that is a request to 01.

## 5. Psalm map (critic 6): accepted, with a three-layer design

The file numbering, the traditional LXX numbering and the KJV numbering are three different things, so the map keeps all three:

```
file (eBible Brenton, superscription counted)  → traditional LXX (displayed)  → KJV
PSA 50:19                                      → Ps 50:17                      → 51:17
```

**Generation.** `tools/psalm_map.py` writes `vendor/scripture/psalm_map.json`. For each LXX psalm it records `title_verses` (k = 0, 1 or 2, so traditional = file − k) and the matching KJV psalm and verse offset.

- **The 1:1 psalms:** k = Brenton verse count − KJV verse count of the matching psalm.
  - It is accepted only if the k leading verses look like a title: short text without a finite clause.
  - It is checked by aligning traditional verse 1 against KJV verse 1, using shared content words after the KJV's merged title is stripped.
- **The split and merged psalms** are hand-entered and reviewed:
  - LXX 9 = KJV 9–10
  - LXX 113 = KJV 114–115
  - LXX 114–115 = KJV 116
  - LXX 146–147 = KJV 147
  - LXX 151 has no KJV equivalent
- **Other books** where Brenton's verse count differs from the KJV's (Jeremiah 25–51, Malachi 3/4, Joel 2/3, Esther, Daniel) are listed automatically for a hand check.

**Where it is used.** Content cites traditional LXX numbering. The verifier converts it to the file number before matching. The UI and the speech text show "Ps 50:17 (51:17 KJV)".

**Tests:**
- 50:17 → file 50:19 → KJV 51:17
- 33:14 → KJV 34:14
- 22:1 = KJV 23:1
- 9:22 → KJV 10:1
- 113:9 → KJV 115:1
- 146 and 147 → KJV 147
- Psalm 151 has no KJV mapping
- The map is total: every file verse has exactly one traditional number

`commentary_review.md` prints all three numbers.

**Allusions (critic 8): accepted.** Every reference has either a `quote` or `allusion_keywords` that the verifier finds in that verse.

## 6. Leak guard (critic 31): accepted, as two layers

**`tools/leak_guard.py`:**
- Tokenises `work/corpus/*` (lowercased, punctuation stripped, normalised as in 03 §4).
- Builds a set of 64-bit hashes of every **12-word** shingle, about 1.1 million entries in memory.
- Scans every file `git ls-files` lists, plus the staged and outgoing content, plus `site/` when it is built.
- A shingle passes only if it falls inside a span recorded in `verification.json`, in a lesson or commentary quote.

**Pre-push hook** (`.githooks/pre-push`, activated by `make hooks` through `core.hooksPath`). It runs the leak guard and fails the push if:
- `git log --all -- source_books work '*.pdf' '*.epub'` returns anything;
- `user.email` is not a `users.noreply.github.com` address;
- the gh login is not fissehab.

**Build check:** `deploy.sh` runs the same guard over `site/` before it commits. CI cannot hold the corpus, so it runs a reduced check: no file with a `.pdf` or `.epub` extension, `rejected_passages.md` incipits of 8 words or fewer, and the `verification.json` freshness check.

## 7. GitHub account (critic 32): accepted

**`tools/gh_owner.sh`** is sourced by `deploy.sh`, by repo creation and by the hook. It:
- exports `GH_TOKEN=$(gh auth token --user fissehab)`;
- aborts unless `gh api user -q .login` returns `fissehab`;
- never writes the token into the remote URL, using the inline credential helper as LexiMaster does.

**Before the first commit:**
```
git config --local user.name  fissehab
git config --local user.email "$(gh api user -q .id)+fissehab@users.noreply.github.com"
```
That runs under the fissehab token, and the hook re-checks the settings.

## 8. Local verification and CI: confirmed

- **Local `make release`:** ingest check → `verify-quotes` → leak guard → `check` → `test` → `site` → `e2e` → `deploy`.
- **`verification.json`** additionally records the hash of the verifier's source code. A change to the tool invalidates every entry.
- **CI** runs everything that needs no books:
  - schema validation
  - verification freshness (every excerpt hash present and unchanged)
  - Scripture and Psalm-map checks
  - the budget check, from the committed `book_stats.json` (word counts only)
  - pytest and node tests
  - `make site OG=0`
  - Playwright in Chromium and WebKit
- **Deploys stay local only.**

## 9. Today's lesson stays fixed (critic 16): accepted

- On the first render of a local date, the app writes `{date: "YYYY-MM-DD", lesson_id, reason}` to IndexedDB (`neptic-fathers` database, `history` store). Later opens that day read it back, and so does "Yesterday".
- It is recomputed only if that lesson has since been withdrawn.
- The app mirrors today's pick into the small `neptic-state` cache, so the service worker's notification shows the same lesson.
- Tapping a notification for lesson X before the app has picked today's lesson records X as today's.
- Date logic as the critic proposed:
  - Midnight is computed as `new Date(y, m, d+1)` and dates are compared by Y/M/D.
  - Re-checks happen on `visibilitychange`, `focus` and `pageshow`.
  - Each test time zone runs in its own process: Kiritimati, Adak, Santiago, Kolkata, including the DST days.

## 10. Other items: accepted

- **Notifications:** step 4 (a notification when the app opens) is dropped. DESIGN.md says plainly that iPhone has no free reminder. A notification shows the first complete sentence of the quote if it is 120 characters or less, otherwise "Today: St Isaac the Syrian on stillness".
- **Shared origin:** the IndexedDB is named `neptic-fathers`, localStorage keys are prefixed `nf:`, and "Erase all" deletes only our own data.
- **Updates and freshness:**
  - Apply `registration.update()` each time the app becomes visible.
  - Fetch `data/manifest.json` with `cache: 'no-store'` and fall back to the cached copy. It carries a `withdrawn[]` list.
  - Apply updates on cold start as well as at calm moments.
  - Show "Preparing for offline use…" on first standalone launch.
- **Speech:** keep a reference to each utterance, pause about 50 ms between `cancel()` and `speak()`, prefer local voices offline, use a 3-second voice timeout, and hide controls for features that are missing.
- **Sharing:** render the card blob before Share is tapped. Put the URL in both `text` and `url`. Keep `og:image` under 300 KB with width and height set. The deploy step lists changed share pages for re-scraping in the Facebook Sharing Debugger.
- **Fonts:** budget raised to 220 KB (three subset families). The total precache budget becomes 1.1 MB.

## 11. Rejected

- 01's per-book caps (1.5–3%), 120-word excerpts and elisions.
- 02's slug URLs.
- 02's `/glossary#term` is kept for in-page anchors only. It is never a share URL.
