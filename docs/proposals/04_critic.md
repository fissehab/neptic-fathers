# Proposal 04: Critic, Revision 2

**What this is:** a review written after the spec change, where each day now has one theme and three sayings. It replaces Revision 1 and the round-2 notes.

**What I read:** the spec, the SPEC CHANGE section in `work/CONTEXT.md`, `SOURCES.md`, the Revision 2 proposals 01-03, and `docs/DESIGN.md` for the decisions carried forward.

**What I checked:** claims against `work/text`.

**Severity levels:**
- **blocker:** settle before curation starts
- **high:** fix before release
- **medium:** fix, or record the decision in DESIGN.md
- **low:** worth doing if cheap

## A. Facts checked

1. **03's page offsets are all correct (no action).** I checked them against footers and running heads:

   | Book | Rule | Pages checked |
   |---|---|---|
   | Ward | PDF − 34 | PDF 36, 100, 200, 291 |
   | CCEL Cassian | PDF − 20 | PDF 100, 300, 600, 700 |
   | Mason | PDF − 56 | PDF 58, 200, 372 |
   | Silouan | PDF − 10 | PDF 20-500; Part II begins at p. 263 |
   | Spiritual Man | PDF − 2 | — |
   | Other four Shenouda books | PDF = printed | — |
   | Chryssavgis | PDF − 24, then PDF − 40 | — |

   03 left Chryssavgis PDF 66-84 for a hand check. I resolved it: PDF 66-67 are pp. 42-43. PDF 68-84 are unnumbered picture plates whose OCR'd captions are junk, for example "Holy Transfiguration Monastery, Boston". Declare 68-84 an editorial range, so captions can never match a quote.

2. **SOURCES.md points to a "Calendar sources" section that does not exist (high).** DESIGN.md §3.7 and 03 both say a feast counts only when copticchurch.net and St-Takla.org agree, so the source question is settled. But SOURCES.md has no section with the URLs, access dates, or a citation for the Nativity being kept on 7 January. 01 still says "as the calendar team decides".
   - **Fix:** add the section before any feast set is built, and update 01 to match.

## B. Contradictions between the Revision 2 proposals

3. **01's rule "no two sayings from the same book" breaks its own quotas (blocker).** The Philokalia is one book. A 150-day release can hold at most 150 Philokalia sayings under that rule, but 01 plans 185. The rule would also force a Philokalia voice into almost every day.
   - **Fix:** replace it with "no two sayings from the same author" plus "at most 2 Philokalia sayings per day". Keep 01's three-Father rule and its era-bucket rules. The same applies to the five Shenouda books, which count as one author.

4. **The ledger counts rejected incipits, which pushes the tight books over their caps (blocker).** 03 counts the 8-word incipits in `rejected_passages.md` toward each book's ledger total.
   - At about 50% yield, roughly 450 sayings get rejected, about 3,600 words in total.
   - Ward is planned at 43 × ~45 = 1,935 words against a cap of about 2,000, so 100 rejected Ward incipits (800 words) break it.
   - The Ladder (26 × 60 = 1,560 of 1,600) and Isaac (45 × 65 = 2,925 of 3,200) break the same way.
   - **Fix:** rejected entries carry the locator (book, reference, page, offset hash) and **no text**. The owner has the book. The ledger then counts nothing for rejected entries.

5. **Theme card size floor (high).** 03 §9 shrinks the theme card from 44 to 34 px, and draws saying OG images down to 30 px. 02 and the debate fixed 44 px. A 1080-px card seen at about 400 px in a feed renders 34 px as roughly 12.6 px, which is too small.
   - **Fix:**
     - All cards keep a 44 px floor.
     - Saying OG images use a 40 px floor, otherwise a name-and-theme image.
     - Theme cards come in portrait only. Square holds about 55 words and will almost never fit.
     - Accept that 02 estimates theme cards for only 20-35% of days. The spec calls the theme card optional.
     - Drop 03's rule that sends curation back for "shorter companions" when the rate falls below 40%. That would bend selection toward card fit.

6. **Second-hand Fathers in Chryssavgis (high).** 01 §7 says Fathers quoted in Chryssavgis are never main sayings. 03 §5 allows them, with `speaker`, at most 8. CONTEXT.md allows them too.
   - **Fix:** allowed only when the saying is not in Ward. Credit the translation to Chryssavgis and record his source locator. These count against the Chryssavgis cap.
   - Zosimas gets at most 4 sayings, as in 01. That totals about 240 words from what is probably a short translated section, so the ledger should also report it as a share of the Zosimas section alone.

7. **Day and saying IDs come in three grammars (high).** Each proposal invents its own ID formats:

   | Proposal | Day ID | Saying IDs |
   |---|---|---|
   | 01 | `humility-not-judging-2` | `poemen-sayings-21`, `cassian-conf01-04`, `climacus-s25-3` |
   | 02 | `humility-03` | `climacus-s25-03` |
   | 03 | `humility-07` | `sdf-poemen-62`, `cassian-c1-7` |

   Page-based IDs (`silouan-p301`, `shenouda-rep-p60`) collide when two sayings share a page.
   - **Fix:** freeze one grammar in the schema before the first file is written:
     - Saying IDs: `<work-key>-<ref>`, zero-padded, with a `-b` suffix for a second saying on the same page or reference.
     - Day IDs: `<theme>-<nn>`, from 03.
   - IDs are never derived from a date. All three proposals agree on this, and it is correct: a date URL would point to different sayings in later cycles.
   - Add `/today/` as a non-shareable route that resolves to the pinned day. Copying its link yields `/d/<id>/`.

8. **"Never twice in the same year" has two readings (high).** The spec allows a saying to appear again in a later year's cycle, but never twice in the same year. When there are fewer than 365 days, it says to build fewer full-quality days and cycle. The two halves conflict whenever N < 365.
   - 01 reads "year" as one pass: no day repeats until every eligible day has been shown.
   - 03 guarantees only a gap of G = 0.8·N_o, about 115 days, which is weaker than a full pass.
   - Both read the spec defensibly. Neither meets the literal reading, which needs at least 365 days (03 says 457 ordinary days).
   - The epochs also differ: 01 uses 11 Sep 2026, 03 uses 1 Jan 2026.
   - **Fix:**
     - Use 03's scheduler, which keeps season priority, with the gap set to G = N_o − 20. Step 4 is still never empty, and the result is close to a full pass.
     - Use one epoch, 1 Jan 2026.
     - The final summary tells the owner plainly: "N days built; each ordinary day returns about every X months, i.e. 2-3 times a calendar year."
   - **Schedule drift across updates (medium):** re-simulating with new content changes every unpinned future date, so a reader can meet a day again sooner than G.
     - **Fix:** commit `schedule_state.json`, holding the last-shown dates as of each release. New days only enter the schedule from the release date forward.

9. **03 dropped the own-words rule, and 01's version needs care (medium).** 01 replaces the old 2.5× rule with 1.5×. 03 has no own-words rule at all, only a reading-time window.
   - With 210 copyrighted words in a day, 1.5× needs 315 of our own: context of at most 120, meditation of at most 300, and the question. That is feasible, but it forces meditations above 240 words on long days.
   - **Fix:** the ledger enforces own words ≥ 1.5 × the *copyrighted* words quoted that day. Public-domain words are excluded. The ledger reports the check per day.
   - 03's reading time is miscalculated: "450-1,300 words = 5-10 min at 130 wpm" is wrong, because 5 minutes is 650 words. Use 550-1,300 words and record that reflection fills the rest.

10. **Smaller conflicts (low).**
    - 02 says a later cycle may reuse a saying in another day; 01 and 03 say each saying belongs to exactly one day. Keep one day.
    - 01 makes a commentary quotation a saying record; 02 says it gets no `/s/` page; 03 gives it a `<day-id>-c1` ID. Fix: a ledgered record with no URL.
    - Ward per-Abba limit: 01 says at most 4 (6 for Anthony and Poemen); 03 says at most 6. Fix: 4/6.
    - Ask results: 01 shows 6 sayings, 02 shows 8. Fix: 6, at most 2 per Father.
    - Report filename: `copyright_report.md` (01) vs `quotation_totals.md` (03). Pick one.
    - The Philokalia's 2% figure is 12.8k words in 01 and 11.5k in 03. Fix: compute the body from `book_stats.json` only.
    - 01's Shenouda *Thanksgiving* quota of 5 × 65 words exceeds its 320-word cap. Fix: at most 4 each for *Thanksgiving* and *Discipleship*.

## C. Content quality

11. **Sets that share a keyword but not a meaning (high).** 03's lint only catches pairs with *low* overlap. The real danger is pairs that share the word but use it in different senses:
    - fear of God vs fear as a passion
    - tears of compunction vs self-pity
    - righteous anger vs anger
    - fleeing people vs fleeing temptation
    - "watch" meaning nepsis vs eschatological watching
    - Silouan's "keep thy mind in hell" vs despair
    - silence as a virtue vs sullen silence
    - **Fix:**
      - `themes.json` gets a `senses` list for each ambiguous term.
      - Each saying's `teaching` names its sense.
      - The day lint fails any day whose three sayings carry different senses of the same term.
      - The Reviewer reads all three in their full source contexts before scoring the set, and states in `no_distortion` what each Father means by the shared word.

12. **Running out of high-quality sayings (high).** 01 estimates a ceiling of about 215-230 days.
    - Feast sets (01 says 15-25; Ward alone has many Coptic-commemorated Abbas) plus 8 Holy Week and Pascha days use about 100 exclusive sayings that appear only once a year.
    - Season pools (Lent ≥30, Paschal ≥15, Nativity ≥12, Apostles ≥8) must be carved from the same 150.
    - **Fix:**
      - Plan from the minimum launch of 100 days, with reserved days counted inside the total.
      - Cap feast sets at 20.
      - The curation order is: feasts and Holy Week first, then season pools, then ordinary days.
      - Never relax the ≥4 bar or the coherence floor of 4.
      - Report days built, reserve size and each book's cap headroom.

13. **Misattribution and identity (high).** The three-different-Fathers check and feast matching both depend on knowing who each Father is. Collisions to resolve:
    - Ward's "Isaac" (Kellia) vs Isaac the Syrian.
    - Ward's "Cassian" entry vs the *Conferences*. These are the same Father and must count as one.
    - Ward's Moses (the Black) vs Cassian's Abba Moses, whose identity is uncertain.
    - Ward's Macarius the Great vs Pseudo-Macarius (Mason, and the Philokalia paraphrase).
    - Ward's Evagrius: same rules as Evagrios, with no "St" and no feast.
    - Coptic Synaxarium names vs Greek names: Poemen = Anba Bimen? Pambo = Anba Bamo?
    - **Fix:**
      - A `saints.json` registry with one canonical ID per person, aliases, and an `identity_note`.
      - The distinct-Father check uses canonical IDs.
      - Each feast match in `saint_feast_days.md` states the evidence (dates, place, the Synaxarium wording). Name similarity alone never qualifies.
      - Keep the existing rules: Cassian's Abbas are never feast cores, Pseudo-Macarius is never a feast core, and the Philokalia "Antony" is shown as attributed.

14. **Modern authors: status and voice (medium).**
    - **Pope Shenouda III** reposed in 2012 and is not canonized. Coptic practice waits decades before canonization.
      - Show no "St" and no feast.
      - Do not use his commemoration (8 Baramhat) as a feast.
      - Shorten "H.H." in the saint line to "Pope Shenouda III (117th Pope of Alexandria, †2012)". Keep "H.H." as published in citations.
    - **Matthew the Poor** is not canonized and had a theological dispute with Pope Shenouda. Keep 01's rule that they never share a day.
    - **St Silouan** was canonized in 1987 by the Ecumenical Patriarchate and is not in the Coptic Synaxarium, so he has no feast.
    - **Sophrony** is himself now canonized (2019). His narration is still never a main saying. If any of his words appear in commentary, credit him as "St Sophrony".
    - **Fix:** a DESIGN.md honorific policy:
      - Each Father gets the title his own Church gives him.
      - Coptic feasts apply only to saints in the Synaxarium.
      - The About page says the Fathers span the Eastern Orthodox and Coptic traditions.

15. **Words a modern author quotes from others (high).** Shenouda, Matthew the Poor and Chryssavgis constantly quote Scripture and other Fathers, and Shenouda's Scripture is in modern translations. 03's lint only checks for "Scripture ≤ 40%". 01's rule is "never attribute to the original Father".
    - **Fix:**
      - A modern saying's excerpt must be at least 70% the author's own sentences. Text in quotation marks and Scripture together are capped at 30%.
      - The saying can never begin with the quoted words.
      - Chryssavgis's own prose is never quoted.
      - The Reviewer confirms the words are Shenouda's own and not "St Isaac says…".

16. **OCR in the new books (medium).**
    - Ward is an ABBYY layer: 49 letter-spaced runs, 389 line-end hyphens, and saying numbers at risk (l/1, O/0).
    - Chryssavgis is an Internet Archive OCR with 120 stray glyphs.
    - Mason has spaced punctuation, and margin Scripture references are injected mid-line.
    - **Fix:**
      - Check that each Abba's saying numbers run in sequence.
      - Check any Ward or Chryssavgis excerpt that has a declared correction against the page image.
      - Any Mason excerpt whose span crosses a stripped margin reference is checked by hand.
      - Isaac's earlier OCR rules stay in force.

17. **Commentary drift across three sayings (high).** Drawing three Fathers together invites flattening: putting one Father's view in another's mouth, or harmonizing Isaac with Shenouda.
    - **Fix:**
      - Write the one-sentence meaning for each saying first, then the joint sentence.
      - The Theological Reviewer rejects any meditation that states a Father's view with no support in that Father's saying.
      - The debate safeguards (banned framings, every verse read in full, `allusion_keywords`, "awaiting priest") carry forward.

## D. Screens, sharing and audio

18. **Three sayings crowding small screens (medium).** 02's layout is sound: full text, space-separated, no carousel.
    - Before saying I on a 320-px phone there are the header, date, theme label, title, the "Three voices" line and the day actions. That pushes saying I below the fold.
    - Each saying adds a role label, a saint line with era and tradition, a citation and 3 icons, so 13 tap targets sit above the meditation.
    - **Fix:**
      - Below 360 px, hide the "Three voices" line and drop the tradition from the saint line, keeping the era.
      - At 150% text size, show the per-saying icons only on tapping the citation.
      - Add an e2e test: saying I must start within the first 600 CSS px at 320×568 and 100% text size.
      - Make it clear the role labels (I · THE TEACHING) are our arrangement. They are in muted UI type, never in the saying face.

19. **Notification content (medium).** The spec asks for today's theme and one of its sayings. 03 sends the first sentence of saying 1, which is part of a saying, or only names.
    - **Fix:** send the theme plus the *shortest* of the three sayings in full when it is 250 characters or less. Otherwise send theme and names. Never cut a saying. If the OS collapses the text, that is display, not truncation. iPhone still has no free reminder.

20. **Withdrawal cascade (medium).** 03 withdraws a whole day when one saying is withdrawn.
    - **Fix:** a verbatim *correction* (OCR fix, page fix) keeps the saying's ID and re-verifies. Withdrawal is only for a substantive reason, and the day's other two sayings go back to the reserve.

21. **Journal for a recurring day (medium).** 02 keys an entry to the day ID and the local date, so a recurring day starts a new entry.
    - **Fix:** keep that. Under the box, list earlier entries for the same day ("You wrote on 12 Mar"). Export, import, shared-origin naming and the Safari-vs-installed warning carry forward.

22. **Speech with three sayings (medium).** Playback is now longer.
    - Pause timers between utterances must be cancelled on stop and on navigation.
    - Spoken references need the map: "Poemen 21" is read "Abba Poemen, saying twenty-one", and "Conf. 1.7" is read "Conference one, chapter seven".
    - Earlier fixes carry forward: keep a reference to each utterance, wait about 50 ms after `cancel()`, prefer local voices offline, document the iOS lock-screen stop, and record the test matrix including other audio playing.

23. **Share and Facebook (low-medium).** These carry forward: tap-safe pre-rendered blobs, the URL in both `text` and `url`, and Firefox desktop with no Web Share.
    - **Fix:** the day share text holds three full sayings, about 210 words. That is fine for WhatsApp and Telegram, but Facebook takes only the URL. Make sure the day OG image carries no saying text, as 03 already plans.
    - Facebook caches previews for weeks, so the deploy lists changed `/d/` and `/s/` pages for the Sharing Debugger and never reuses a URL.
    - About 600 OG images at 80 KB each are fine.

## E. Calendar, time, platform (carried forward)

24. **Feast-day sets (medium).**
    - Each feast saint gets one exclusive set, or `no-qualifying-set` (03 §4.3). This is good.
    - Add tests:
      - a feast in Great Lent (the feast wins);
      - a feast on Pascha or in Holy Week (skipped and logged);
      - two feasts on one date (fixed order; the other is logged).
      - feasts between 1 Thout and Gregorian 29 Feb shift one day in years starting 12 Sep, and later feasts do not.
    - Pin the Nativity Fast as 25 Nov-6 Jan, with Nativity on 7 Jan every year, which is correct in DESIGN.md. Its citation is still missing (item 2).

25. **Time zones and midnight (low).** These carry forward: local civil date, midnight computed as `new Date(y,m,d+1)`, re-checks on `visibilitychange`, `focus` and `pageshow`, a separate test process per time zone including DST days, and the pinned day in history. The simulation in `dayFor` and in the service worker must use the same content hash. Otherwise a notification and the app can disagree on the first day after an update.

26. **Offline first launch, iOS, updates (medium).**
    - Unchanged rules:
      - The first standalone launch on iOS must be online.
      - "Preparing for offline use…" is shown meanwhile.
      - The manifest is fetched `no-store`.
      - `withdrawn[]` is checked on every visible.
    - iPhone gaps, all documented and hidden in the UI:
      - no Vibration API, so no rope buzz;
      - no element fullscreen;
      - Wake Lock is unreliable before iOS 18.4;
      - no Periodic Sync.
    - The precache budget of ≤800 KB with 150 days now holds, but recheck it at 220 days.

27. **Deploy security (high, carried forward).**
    - Book text never enters the repo. The leak guard covers all 14 books, and item 4 removes rejected text.
    - The gh-owner guard, the repo-local noreply email, and `git log --all -- source_books` run before every push.
    - Add `site/` and `.cache/` to `.gitignore`.

28. **Spec items still unassigned (medium):**
    - README install steps
    - the 2025-2035 season and schedule table in `docs/`
    - home-screen shortcuts (Today, Prayer, Journal) in the Revision 2 manifest
    - DESIGN.md recording that `favorites.md` is absent
    - the Credits list of all 14 translations, plus Brenton and KJV
    - the final summary reporting days built and per-book totals.
