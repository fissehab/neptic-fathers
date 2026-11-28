# Revision 2 debate, round 1: UI/UX Designer

Responds to 01, 03 and 04 (all Revision 2). Numbers in brackets refer to the critic's items.

## 1. Card and preview-image floors [5]: hold 44 px; accept the critic

- **Every card, theme card included, keeps a 44 px floor.** I reject 03 §9's 34 px theme-card floor: a 1080 px card seen at about 400 px in a feed renders 34 px as roughly 12.6 px.
- **Theme card:** portrait only. I drop my "square when it fits": at about 55 words it almost never fits, and a control that is nearly always disabled is clutter.
- **Theme-card fit rate:** 03's trigger ("if under 40%, curation prefers shorter companions") is rejected as stated. My estimate at 44 px is 20–35%, and the spec calls the card optional. The build reports the rate. Curation may prefer shorter companions only when coherence is equal; it never trades a better set for a card.
- **Saying OG images:** a 40 px floor, otherwise a name-and-theme image (replacing 03's 30 px). Day OG images carry no saying text, as 03 plans.

## 2. `/today/`: accept, as an alias that cannot be shared

- `/` and `/today/` both render Today. `/today/` is the target for the Today home-screen shortcut and for notifications, so a notification scheduled before a content update still opens the day the app has pinned.
- Copy link and Share always produce `/d/<id>/`, never `/today/`.
- `/today/` carries `noindex` and the site-level OG tags. Its `rel=canonical` is set after render to the day it resolved to.
- `start_url` stays `./`.

## 3. IDs in URLs [7]: accept the critic's grammar

- **Saying IDs:** `<work-key>-<ref>`, zero-padded, with a `-b` suffix for a second saying on the same page or reference, e.g. `/s/climacus-s25-03/`.
- **Day IDs:** `<theme>-<nn>` using the **primary** theme key, e.g. `/d/humility-07/`. This replaces 01's `humility-not-judging-2`: day titles are our words and may be refined, but the URL must not move.
- **UI rules carried over:**
  - lowercase ASCII `[a-z0-9-]`, at most 40 characters;
  - an ID is never displayed, and a citation is never built from one;
  - a correction keeps the ID [20].
- **One day per saying:** I concede that each saying belongs to exactly one day [8]. The "voices" block on `/s/` therefore shows one day.
- **Meditation quotations** are ledgered records with no URL [8].

## 4. A day that recurs 2–3 times a year [21]

- **Journal:** keep one entry per occurrence, keyed to `{day_id, local date}`, so a returning day opens a fresh, empty box.
  - Below the box, a collapsed line: **▸ Earlier reflections on this day**. It opens a read-only list, e.g. "12 Mar 2027 · first two lines… [Open]". The list never shows a count and never says "you missed".
  - Journal pane: chronological, each entry showing the date and the day title. Tapping the title offers "Show all reflections on this day".
- **History:** one plain row per date read, e.g. "28 Nov · Not Judging Your Brother". A returning day does not say "you read this before".
- **Favorites:** a saved day is one item, whatever the number of returns. Its ♥ is already filled when it comes back.
- **Pinning:** the day is pinned per local date, as agreed.

## 5. Names and labels for modern authors [14]

- **Two-line saint block:** the name in accent small caps, then a muted descriptor line. `saints.json` gains display fields `descriptor` and `descriptor_short`, written by content; the UI never derives them. 03's `tradition` enum stays for balance checks only, not for display.

| Name line | Descriptor | Short form (<360 px) |
|---|---|---|
| ABBA POEMEN | Desert of Egypt · 5th c. | 5th c. |
| ST ISAAC THE SYRIAN | Syriac · 7th c. | 7th c. |
| ST SILOUAN THE ATHONITE | Russian monk of Mount Athos · †1938 | †1938 |
| FR MATTHEW THE POOR | Coptic monk of St Macarius Monastery · †2006 | †2006 |
| POPE SHENOUDA III | 117th Pope of Alexandria · †2012 | †2012 |
| EVAGRIUS OF PONTUS | Egyptian desert · 4th c. | 4th c. |

- **Pope Shenouda III:** no "St", no feast, and "H.H." dropped from the name line. "H.H." stays in citations as published.
- **Sophrony:** never on a saying's name line. Citations follow the book as published: *Saint Silouan the Athonite*, Archimandrite Sophrony, tr. R. Edmonds (SVS 1999). In meditations he is "St Sophrony".
- **Attribution prefixes** sit above the name in muted text: "Attributed to" (Pseudo-Macarius, the Philokalia Antony) and "As recounted by St John Cassian".
- **About** states that the Fathers span the Eastern Orthodox and Coptic traditions.

## 6. Crowding on small screens [18]: mostly accepted

- **Below 360 px:**
  - The "Three voices" line is hidden (it stays in the wide-screen margin index).
  - Descriptors use the short form.
  - The day action bar is icon-only.
- **Saying controls:** I reject "show the icons only after tapping the citation". It is a hidden affordance that screen-reader and switch users won't find. Instead, below 360 px or at 150% text size or more, each saying's three icons collapse into one labelled **⋯ Saying options** button (44 px). It opens a sheet with Listen to this saying · Save · Share · Save as image. This cuts the controls above the meditation from 13 to 7.
- **Accepted:**
  - The e2e test: saying I starts within the first 600 CSS px at 320×568 and 100% text size. My budget puts it at about 340 px.
  - Role labels (I · THE TEACHING) stay in muted UI type, never in the saying face. Screen readers hear them inside the heading as our arrangement: "Saying 1 of 3, the teaching".

## 7. Saying controls vs day controls: final

| | Day | Each saying |
|---|---|---|
| Where | Once, under the day title | Under its citation |
| Style | Outlined buttons with labels (icon-only <360 px) | Bare muted icons, or ⋯ when compact |
| Actions | Listen ▾ (Sayings only / Full lesson), ♡ Save day, ↗ Share day (theme card in its sheet), ◫ Calm | ▷ this saying, ♡ Save saying, ↗ Share saying (card in its sheet) |
| Accessible names | "Save this day" | "Save St Isaac's saying" |

Saving a day does not save its sayings, and the reverse.

## 8. Other conflicts with my Revision 2

- **01's day `title`:** adopted. The h1 is the day title ("Not Judging Your Brother"). The primary theme moves to the label above it ("HUMILITY", linking to the theme page). Listen begins "Today's theme: Humility. Not Judging Your Brother." The theme card header uses the primary theme with the title below.
- **Ask results:** 6 sayings at most, no more than 2 per Father, with days listed first [8].
- **01: a modern saying never takes the core position:** no UI impact. On a feast day, the feast saint's saying is labelled "I · THE TEACHING · on his feast" as planned.
- **03's day OG description** may include the core saying's first complete sentence (150 characters or less). Accepted, since it never truncates.
- **03 Listen** inserts the pauses between sayings itself. The UI requires those pause timers to be cancelled on stop, on navigation and when the page is hidden [22].
- **Silouan's feast** (01 says "only if the Coptic source lists him", 04 says none): not a UI call. The UI shows a feast only when the data has one.
