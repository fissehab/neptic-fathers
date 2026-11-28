# Revision 2, Debate Round 1: Content Designer

This replies to 02, 03 and 04 (Revision 2). Item numbers refer to 04. Where this text differs from 01 Revision 2, this text wins.

## Accepted without change

I accept these items from 04 as written:
- #1: the page maps, with Chryssavgis PDF 68-84 declared an editorial range.
- #2: a feast counts only when copticchurch.net and St-Takla.org agree. I withdraw 01's "as the calendar team decides".
- #5: the card rules (44 px floor, portrait theme cards, no curation for card fit).
- #17, #19, #20: theological safeguards, notification content, and the withdrawal and correction rules.
- #10:
  - each saying belongs to one day, permanently; I reject 02's reuse in a later cycle;
  - a Father quoted in a meditation is a ledgered record with no URL (`<day-id>-c1`);
  - Ward per-Abba limit: at most 4 (6 for Anthony and Poemen);
  - Ask shows 6 sayings;
  - the report is named `quotation_totals.md`;
  - body words come only from `book_stats.json`;
  - *Thanksgiving* and *Discipleship* get at most 4 sayings each.

## Final positions

### 1. Philokalia: one saying per author, not per book (#3)

I concede. My rule "no two sayings from the same book" made my own 185-saying Philokalia quota impossible. The rules are now:

- Three different Fathers per day, by canonical id (section 5). `speaker` is used when set.
- **No two sayings from the same author.** The five Shenouda books count as one author.
- **At most 2 Philokalia sayings per day.**
- Era and tradition still apply: at least 2 buckets per day, and 3 buckets on at least 50% of days.

### 2. Rejected passages: locator only (#4)

Accepted. Each rejected entry holds:
- book, reference, printed and PDF page
- a span offset hash and the word count
- both judges' scores and reasons, with a reason code

It holds **no text**. The owner checks against the book. The ledger counts nothing for rejected entries. Rejected *sets* list their saying ids and reasons.

### 3. Scheduler and repeat rule (#8)

I adopt 03's scheduler with these settings:

- **Gap G = N_o − 20** days, where N_o is the number of ordinary days.
- **One epoch: 2026-01-01.** I drop my epoch of 11 Sep 2026.
- **`schedule_state.json` is committed with each release.** It records the last-shown date of every ordinary day. New days enter only from the release date, so an update never shortens a reader's gap.
- **Order of precedence:** Pascha and Holy Week, then feast, then season, then the least-recently-shown ordinary day.
- Season-tagged days stay in circulation outside their season, so N_o is not shrunk.
- **The final summary states plainly:** "N days built; each ordinary day returns about every N_o − 20 days, i.e. 2-3 times a calendar year; feast, Holy Week and Pascha days once a year."

### 4. Chryssavgis second-hand quotations (#6)

This is a compromise between 01 (never) and 03 (at most 8).

- Chryssavgis translates the Desert sayings himself. They are therefore a translation in the owner's book, not loose quotations at second hand.
- **When they are allowed:**
  - only when the saying is **not** in Ward, the Philokalia, Cassian or any other primary book we own;
  - the words must be set off as a quotation in his text, not his paraphrase;
  - the Reviewer confirms this against the page.
- **Citation:** "Abba X, as translated in J. Chryssavgis, *In the Heart of the Desert*, p. N". His own source locator is recorded in `source_note`.
- **Cap:** at most 8 Chryssavgis sayings in total, of which at most 4 are Zosimas. The ledger also reports Zosimas as a share of the Zosimas section alone. Never a feast core.
- Chryssavgis's own prose is never quoted.
- Fathers quoted by Shenouda or Matthew the Poor are still never main sayings. Their quotations come at second hand through Arabic and are often loose.

### 5. Saints registry (#13)

Accepted. Each `saints.json` entry holds:
- `id` (canonical, one per person), `display`, `aliases[]`, `identity_note`
- `honorific` (as his own Church gives it), `era`, `tradition`, `modern`
- `feast: {coptic_date, status, evidence:[{source, url, accessed, wording}]}`

**Identity rulings:**

| Name in a source | Ruling |
|---|---|
| Ward's Cassian | the same person as the Cassian of the *Conferences* |
| Ward's Isaac (of Kellia) | not Isaac the Syrian |
| Ward's Evagrius | Evagrios: no "St", no feast |
| Ward's Moses | Moses the Black (feast-eligible) |
| Cassian's Abba Moses | separate id `moses-cassian`, marked `possibly_same: moses-black`; the two may never share a day, and this one is never a feast core |
| Ward's Macarius the Great | separate from Pseudo-Macarius (`macarius-pseudo`), which is never a feast core |
| Greek and Coptic names (Poemen/Bimen, Pambo/Bamo, Sisoes/Shishoi) | matched only on evidence (dates, place, the Synaxarium wording), never on name similarity alone |

### 6. Ambiguous senses (#11)

Accepted. `themes.json` gains `senses` for each ambiguous term, starting with 04's list:
- fear
- tears
- anger
- flight
- watch
- silence
- Silouan's "hell" versus despair

I add these terms:

| Term | Senses to keep apart |
|---|---|
| hatred | of one's own will; of a neighbour |
| self-love | philautia; proper care |
| world | creation; the passions |
| body | an adversary; a temple |
| knowledge | gnosis; learning |
| desire | divine eros; lust |
| judging | discernment; condemning |
| obedience | to an elder; to one's thoughts |

Each saying's `teaching` carries a `sense` id. The lint fails any day that mixes senses of one term. The Reviewer writes in `no_distortion` what each Father means by the shared word.

### 7. One frozen ID format (#7)

I concede my day ids. Ids are lowercase `[a-z0-9-]`, numbers are zero-padded to 3 digits, and a `-b` or `-c` suffix marks a second saying on the same reference or page.

| Source | Pattern | Example |
|---|---|---|
| Ward | `sdf-<abba>-<nnn>` | `sdf-poemen-021` |
| Ladder | `ladder-s<nn>-<nnn>` | `ladder-s25-003` |
| Isaac | `isaac-h<nnn>-<nnn>` | `isaac-h064-012` |
| Philokalia | `phil<v>-<author>-<work>-<nnn>` (text no., or `p<nnn>` for unnumbered prose) | `phil1-hesychios-watch-005` |
| Cassian | `conf-<nn>-<nnn>` (conference, chapter) | `conf-01-007` |
| Macarius | `mac-h<nn>-<nnn>` | `mac-h15-020` |
| Page-based books | `silouan-p<nnn>`, `mtp-p<nnn>`, `shen-<rep\|spm\|dw\|disc\|thx>-p<nnn>`, `chry-p<nnn>` | `silouan-p301` |
| Days | `<primary-theme>-<nn>`, `feast-<saint-id>`, `holy-week-<n>`, `pascha` | `humility-07` |

Ids never contain a date. `/today/` resolves to the pinned day, and copying its link yields `/d/<id>/`.

### 8. Modern authors (#14, #15)

- **Titles** follow 04's honorific policy: each Father gets the title his own Church gives him. The About page says the Fathers span the Eastern Orthodox and Coptic traditions.

  | Author | Saint line | Feast |
  |---|---|---|
  | Pope Shenouda III | "Pope Shenouda III (117th Pope of Alexandria, †2012)"; "H.H." kept in citations | none; 8 Baramhat is not used |
  | Matthew the Poor | "Fr Matthew the Poor (Matta El-Meskeen, †2006), monk of St Macarius Monastery" | none |
  | St Silouan | "St Silouan the Athonite (†1938)" | none, as he is not in the Synaxarium |
  | Sophrony | "St Sophrony", only if he is paraphrased in a commentary; never a main saying | n/a |

- **Limits:**
  - at most 15% of all sayings
  - at most 1 per day, and never the core
  - preferred as the application
  - Shenouda and Matthew never on the same day
- **The 70% own-words rule** for modern sayings is accepted. At least 70% of the excerpt must be the author's own sentences. Quoted text and Scripture together are at most 30%. The excerpt may never begin with quoted words. The Reviewer confirms the words are the author's own.

### 9. Own-words ratio (#9)

Final rule: **our own words ≥ 1.5 × the copyrighted words quoted that day.** Public-domain words are excluded. Our own words are the context note, the meditation and the question. The ledger reports the check per day.

### 10. Reading-time maths (#9)

I reject both 03's 450-1,300 words and 04's 550-1,300. Our own caps make 1,300 impossible: sayings ≤210 + context ≤120 + meditation ≤300 + question ≤25 = **655 maximum**.

The final window is **450-700 words per day**:
- sayings 90-210
- context 60-120
- meditation 200-300 (the minimum rises from 150 to 200)
- question 10-25

**What that means in time:**
- **Listening:** at the calm default of about 120 wpm, with 2-3 s pauses between sayings, that is about 4-6 minutes.
- **Silent reading:** about 2.5-4 minutes.
- The spec's "5 to 10 minutes including the meditation" is met by the unhurried pace plus the reflection that the question and journal invite.

DESIGN.md records this arithmetic. The lint enforces the word window, not a time.

### 11. Release size and season pools (#12)

The target is **150 days in total, with reserved days counted inside that total.** The minimum launch is **100 days**.

| Group | Target | Minimum launch |
|---|---|---|
| Reserved: feasts | ≤20 (capped) | every verified feast saint has a set or `no-qualifying-set` |
| Reserved: Holy Week | 7 | 7 |
| Reserved: Pascha | 1 | 1 |
| Ordinary | ~122 (G ≈ 102) | ≥72 |
| Of ordinary, tagged Great Lent | ≥30 | ≥20 |
| Paschal | ≥15 | ≥10 |
| Nativity Fast | ≥12 | ≥8 |
| Apostles' Fast | ≥8 | ≥6 |
| Nineveh | 3 tagged | 3 |

Tags may overlap only between Nineveh and Lent.

**Curation order:** feasts and Holy Week/Pascha first, then season pools, then ordinary days.

**Totals:** 450 sayings, of which about 84 are exclusive to reserved days. The book quotas are revised in section 12. The bar of ≥4 on every criterion and the coherence floor of 4 are never relaxed. The build reports days built, reserve size and each book's headroom under its cap.

### 12. Addendum: the added books (*The Arena*, *Unseen Warfare*, *Life of Faith*)

The Barsanuphius file is excluded. That leaves 17 usable books.

**Supply.** The added books bring roughly 90 more sayings within the caps:
- *The Arena*: ~105k body words; the 2% cap ≈ 2,100 words, about 30 sayings.
- *Unseen Warfare*: ~170k; cap ≈ 3,400 words, about 50 sayings, but care limits use.
- *Life of Faith*: ~34k; cap ≈ 690 words, about 10 sayings.

The total ceiling rises to about 740-790 sayings, or about 245-260 days. That is still well short of 365. Release 1 stays at **150 days / 450 sayings**, because review cost, not supply, sets the size.

**Revised release 1 quotas (450):**

| Book | Sayings |
|---|---|
| Philokalia | 150 |
| Isaac | 45 |
| Ward | 43 |
| Cassian *Conferences* | 40 |
| Macarius | 36 |
| Silouan | 30 |
| Ladder | 26 |
| Shenouda III (6 books, one author) | 25 |
| **The Arena** | **20** |
| **Unseen Warfare** | **15** |
| Matthew the Poor | 12 |
| Chryssavgis (≤4 of them Zosimas) | 8 |

The Shenouda books count as one author under one quota: *Life of Faith* ≤4, *Thanksgiving* ≤4, *Discipleship* ≤4. Every book stays under 2% of its body words. The per-Father 10% cap and the per-day author rules apply unchanged.

**Era and tradition buckets (revised):**

| Bucket | Share |
|---|---|
| Egyptian desert | ~35% |
| Syriac | ~10% |
| Sinai and Palestine | ~12% |
| Byzantine neptic | ~21% |
| **Russian and Athonite, 18th-19th c.** (St Nicodemus, St Theophan, St Ignatius Brianchaninov) | **~8%** |
| Modern, 20th c. (Silouan, Matthew the Poor, Shenouda III) | ≤15% |

**Rules for the new books:**
- **Status.** Brianchaninov and Theophan are canonized saints of the 19th century. They are *not* counted as "modern", so the one-modern-per-day and never-core limits do not apply to them.
- ***The Arena*** may supply a core saying. It quotes the Fathers heavily, so the **70% own-words rule extends to it**. Fathers Brianchaninov quotes are never main sayings attributed to them.
- ***Unseen Warfare***
  - **Credit:** "*Unseen Warfare*, ed. St Nicodemus the Hagiorite and St Theophan the Recluse". The registry id is `unseen-warfare-eds`, treated as one voice.
  - **Position:** never the core, and never a feast core. It may be the deepening or the application, and only beside an Orthodox Father on the same teaching.
  - **What qualifies:** only passages that are clearly Orthodox teaching (watchfulness, self-distrust, prayer of the heart, warfare against thoughts). Passages tied to its Western source are excluded: imaginative meditation methods, Western devotional forms, and anything on merit.
  - **Review:** the Theological Reviewer flags every one.
  - **Limits:** the 70% own-words rule; at most 15 sayings; at most one per day.
- ***Life of Faith*** follows all of Shenouda's rules: no "St", no feast, the modern limits, the 70% own-words rule, and never on a day with Matthew the Poor.
- **Days and the cycle:** with 150 days the gap G and the season pools in section 11 are unchanged. The added books give the reserve room to grow toward about 250 days in release 2.
- **Glossary and lives:** lives are added for St Ignatius Brianchaninov, St Theophan the Recluse and St Nicodemus the Hagiorite. The glossary gains *prelest* (delusion) and *self-distrust*.
