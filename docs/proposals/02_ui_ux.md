# Proposal 02: UI/UX Design

**Revision 2, after the spec change** (2026-11-28). Author: UI/UX Designer. Status: Phase 1 rerun.

All saint names, references and IDs in the wireframes are layout placeholders; no Father text appears here, and real content comes only from verified data.

The daily lesson is now **one theme with three sayings from three Fathers**, ordered core → deepening → application, followed by one meditation that draws them together. This revision replaces the single-quote design. What follows is carried over from the debate and DESIGN.md, and is only restated where it changes.

## 0. Carried over from the debate

- **Tabs:** five: Today, Explore, Ask, Prayer, Notebook. Settings, About and Credits open from the gear button. Bottom bar below 720 px; 84 px rail from 720 px; 220 px rail and list + detail split from 1100 px.
- **Routes:** `app/routes.json` is the single list, read by both the build (one real `index.html` per enumerable route) and the router. Every URL ends in `/`, nothing is hash-only, and `404.html` is the same shell.
- **Storage stem `neptic-fathers`:** the IndexedDB database `neptic-fathers`, localStorage keys `neptic-fathers:*` and caches `neptic-fathers-*`. Erase all removes only those.
- **Fonts, at most 150 KB:** EB Garamond Regular for the Fathers' words and cards; Literata roman (400–600) and italic for body, commentary and Scripture; `system-ui` for the controls.
- **Colour:** tokens and contrast ratios for light, sepia and dark as in DESIGN.md. Evening theme Sepia 19:00–06:00 by default.
- **Separating the Fathers from our words:** five signals (typeface, a left rule on sayings against the tinted meditation panel, the "FOR MEDITATION" label with "written for this app as an aid to reflection", a fleuron, and different markup for screen readers).
- **Cards:** minimum 44 px for the Fathers' words. A card that does not fit is disabled, never truncated.
- **Sharing:** tap-safe. The payload and card blobs are prepared before the tap, with no `await` between the tap and `navigator.share()`.
- **No streaks or badges.** History is a quiet list of days read.

## 1. URLs: `/d/<id>/` for days and `/s/<id>/` for sayings

These replace `/l/` and `/q/` in `routes.json`. Nothing has been deployed yet, so no redirects are needed.

- **`/d/<day-id>/`**: a themed day, e.g. `/d/humility-03/`.
  - The ID is the theme ID plus a sequence number from the content data. It is never a calendar date, because days cycle across years and a date URL would later point at different sayings.
  - Pre-rendered with OG tags. The preview image shows the theme and the three Fathers' names.
- **`/s/<saying-id>/`**: a single saying, using the content IDs agreed in the debate, e.g. `/s/climacus-s25-03/`.
  - Pre-rendered with OG tags. The preview image is the saying card when the saying fits at ≥44 px; otherwise the saint's name and the theme. A cut-off quote is never used.
- **Short letters keep shared links short** in WhatsApp and Facebook. Both kinds follow the never-rename, never-reuse rule, and a withdrawn ID keeps a 200 + `noindex` tombstone page.
- **A Father quoted inside a meditation** is not a saying, so he gets no `/s/` page.
- **Routes for the rest of the app** are unchanged: the tab roots, the browse routes (`/theme/<id>/` …) and the pages.

## 2. Today: three sayings without crowding

### 2.1 Principles

1. **All three sayings are shown in full.** There is no "read more", carousel or tabs: the Fathers' words are never hidden behind a tap, and the reading stays a single calm scroll of 5–10 minutes.
2. **The rhythm is set by space, not boxes.** Each saying is a block with a 3 px oxblood left rule and no card border. Sayings are separated by 2.5rem and a small gilt `·  ✠  ·` ornament. Boxes would make three sayings look like a feed.
3. **Phone type size:** sayings use `--fs-saying` 1.3125rem (21 px at 100%) on phones and 1.5rem from 720 px. At about 70 words, one saying with its attribution fills roughly one phone screen at default size.
4. **The core → deepening → application order is quiet but visible.** A small-caps label sits above each saying in `--muted`: **I · THE TEACHING**, **II · GOING DEEPER**, **III · IN PRACTICE**. The roman numerals carry the order, and the words carry the role.
5. **Each saying names its Father and his place in the tradition.** The saint line is in accent small caps, followed by the era and tradition in muted text:
   - "ABBA POEMEN · 5th c. · Desert of Egypt"
   - "ST ISAAC THE SYRIAN · 7th c. · Syriac"
   - "ST JOHN CLIMACUS · 7th c. · Sinai"
   - "ST SILOUAN THE ATHONITE · 20th c. · Mount Athos"
   - "FR MATTHEW THE POOR · 20th c. · Coptic monastic"
   - "H.H. POPE SHENOUDA III · 20th c. · Coptic"
   - The labels come from `saints.json` fields `era` and `tradition`, written by the content team, never derived. "Attributed to" and "as recounted by" (`speaker`) appear in the saint line where the content data marks them.
6. **The citation sits directly under each saying:** work, reference, page and translator, in UI type at `--fs-meta`.

### 2.2 Wireframe: Today (phone)

```
 The Neptic Fathers                             [⚙]
 Saturday, 28 November · Nativity Fast    (muted)
 ───────────────────────────────────────────────
 TODAY'S THEME                       (meta label)
 Humility                  (h1, Literata 1.75rem)
 Three voices: Abba Poemen · St Isaac · St John
 Climacus                 (muted; links jump to each)
 [▷ Listen ▾]  [♡]  [↗]  [◫]       (day actions)

 I · THE TEACHING                      (muted sc)
 ABBA POEMEN · 5th c. · Desert of Egypt  (accent)
 ┃ <verified saying text, EB Garamond, 21px,
 ┃  shown in full>
 Sayings of the Desert Fathers, Poemen <n> · p. <n>
 tr. B. Ward                              (meta)
                                   ▷   ♡   ↗
                 ·  ✠  ·
 II · GOING DEEPER
 ST ISAAC THE SYRIAN · 7th c. · Syriac
 ┃ <verified saying text>
 Ascetical Homilies, Homily <n> · p. <n> · tr. HTM
                                   ▷   ♡   ↗
                 ·  ✠  ·
 III · IN PRACTICE
 ST JOHN CLIMACUS · 7th c. · Sinai
 ┃ <verified saying text>
 The Ladder, Step <n> · p. <n> · tr. L. Moore
                                   ▷   ♡   ↗
 ───────────────────── ❧ ─────────────────────
 CONTEXT                 (Literata, our words, 2–4 lines)
 ╭ FOR MEDITATION ──────────────────────────────╮
 │ Written for this app as an aid to reflection  │
 │ Paragraphs drawing the three together…        │
 │ *"…"* (Ps 50:17 (51:17 KJV), Brenton LXX)      │
 ╰───────────────────────────────────────────────╯
 ┌ FOR TODAY ───────────────────────────────────┐
 │ <the practical question>                      │
 └───────────────────────────────────────────────┘
 ▸ Reflect in your journal            (collapsed)
 [Make a theme card]   (only when it fits, see §5)
 More on Humility ›   About these Fathers ›
 Yesterday's day ›                 (from history)
```

The sections follow the spec's order and the Listen order: theme, three sayings, context, meditation, question.

**Feast days:** the date line reads "Feast of St Isaac the Syrian". On those days the saint's saying is first, and its label reads **I · THE TEACHING · on his feast**.

### 2.3 Per-saying actions without clutter

- **Three icon buttons per saying,** right-aligned under the citation: **▷ Listen to this saying**, **♡ Save this saying**, **↗ Share this saying**.
  - Each is a 44×44 target drawn in `--muted` at 20 px. ♡ fills with the accent when saved.
  - The visible glyph has a full accessible name, e.g. `aria-label="Share Abba Poemen's saying"`. A long-press or hover tooltip shows the same text.
- **The card is not a fourth icon.** "Save as image" lives inside that saying's share sheet, which keeps the row to three marks.
- **Day-level actions** sit once, under the theme heading: Listen ▾ (with mode), ♡ save the day, ↗ share the day, ◫ calm mode. These have visible labels from 360 px wide and are icon-only below that.
- Nothing else is attached to a saying: no counters and no "liked by".

## 3. Day view vs saying view

**Day view, `/d/<id>/`:** identical to Today, except:

- The date line is replaced by "A day on Humility".
- When the day is opened from a reading path, a footer reads "Part of: Seven Days on Humility (3 of 7) [Continue ›]".

Today is simply the day view of whichever day the calendar picks.

**Saying view, `/s/<id>/`:** this is where a shared saying lands.

```
 [‹ Back]
                    ✠
  ST ISAAC THE SYRIAN · 7th c. · Syriac
  ┃ <verified saying, EB Garamond 1.875rem>
  Ascetical Homilies, Homily <n> · p. <n>
  tr. Holy Transfiguration Monastery (1984)
  [▷ Listen] [♡ Save] [↗ Share] [⤓ Image]
  ───────────────────────────────────────
  One of three voices on Humility        (muted)
  I  Abba Poemen ›
  II St Isaac the Syrian  (this saying)
  III St John Climacus ›
  [Read the whole day and its meditation ›]
  About St Isaac ›
```

- The saying view never shows the meditation, so a shared saying arrives with only the Father's words.
- If a later cycle reuses a saying in another day, the "voices" block lists each day.
- Back from a saying opened from a shared link goes to Today, as agreed.

## 4. Single-saying card

The rules from DESIGN.md still apply: 1080×1080 and 1080×1350, light parchment background, 96 px margins, 64→44 px in 2 px steps, no orphan word, quotation marks hung outside the margin, Fathers' words only.

- **Saint line:** adds the era, e.g. "— ST ISAAC THE SYRIAN · 7th c."
- **No day label:** the card never names the day or I/II/III, because a card carries one Father's words, not our arrangement.
- **`card_ok`:** computed at build time per saying for `{square, portrait}`.

## 5. Theme card (all three sayings)

```
┌────────────── 1080 × 1350 ──────────────┐
│ margins 72 px                            │
│ HUMILITY            (Literata sc, gilt)  │
│ Three sayings of the Fathers   (muted)   │
│ ──────────                               │
│ "Saying I …" (EB Garamond ≥44 px)        │
│  — Abba Poemen, Sayings, Poemen <n>       │
│ ·  ✠  ·                                  │
│ "Saying II …"                            │
│  — St Isaac the Syrian, Homily <n>        │
│ ·  ✠  ·                                  │
│ "Saying III …"                           │
│  — St John Climacus, Ladder, Step <n>     │
│ ──────────                               │
│ Translations: B. Ward (1975); Holy       │
│ Transfiguration Monastery (1984);        │
│ L. Moore                     (26 px)     │
│ ◉ The Neptic Fathers · fissehab.github.io│
│   /neptic-fathers/d/humility-03/         │
└──────────────────────────────────────────┘
```

**Layout:**
- All three sayings use one shared font size, so no Father looks louder than another.
- Each saying gets a single-line attribution (saint, work, reference) at 28 px. The page numbers and translators are gathered in the footer, so every saying keeps its full source reference and translation credit.
- There is no theme intro, context or question.

**Fit:**
- Search 56→44 px in 2 px steps, with the same wrap rules as the single card.
- The capacity is about 12–13 lines at 44 px, roughly **100–110 words across all three sayings** in portrait. Square holds about 55 words, so it will rarely qualify. It is offered only when it fits.
- **Disabled when:** the three sayings do not fit together at ≥44 px; or the theme title plus attributions overflow. The control is then not shown on Today. In the day share sheet it appears greyed: "These sayings are too long for one card. Share each saying's card instead."
- **Build:** stores `theme_card: {square, portrait}` per day and reports the share of days with a theme card. My estimate is a minority, about 20–35% of days. That is acceptable: the spec calls the theme card optional, and the single-saying cards always remain. The 44 px floor is not lowered to raise the rate.

**Delivery:**
- **Where it appears:** in the day share sheet as "Save theme card", and as the quiet [Make a theme card] link near the bottom of the day.
- **File name:** `neptic-fathers-<day-id>-theme-<portrait|square>.png`.
- **Tap safety:** the blob is prerendered when the share sheet opens, as for single cards.

## 6. Sharing

**The sheet:** for a saying, Share… · Copy link · Copy saying · Save as image · Facebook. For a day, Share… · Copy link · Copy day · Save theme card (when enabled) · Facebook.

**Saying payload:** the saying, "— Saint, Work, Reference, p. N", "Translation: …", then "The Neptic Fathers · …/s/<id>/".

**Day payload:**
```
Humility: three sayings of the Fathers
"…" — Abba Poemen, Sayings of the Desert Fathers, Poemen <n>, p. <n> (tr. B. Ward)
"…" — St Isaac the Syrian, Ascetical Homilies, Homily <n>, p. <n> (tr. HTM)
"…" — St John Climacus, The Ladder, Step <n>, p. <n> (tr. L. Moore)
The Neptic Fathers · https://fissehab.github.io/neptic-fathers/d/humility-03/
```

The meditation is never included. Platform behaviour (URL repeated in `text`, Facebook URL-only via the sharer, Firefox sheet-only, `AbortError` ignored silently) is unchanged from DESIGN.md.

## 7. Listen

**The control:** `[▷ Listen ▾]` under the theme heading. The chevron offers **Sayings only** or **Full lesson**. The default comes from Settings and is remembered.

**Order and pauses:**
1. "Today's theme: Humility." Pause 1.0 s.
2. "The first saying. Abba Poemen, from the Sayings of the Desert Fathers." Then the saying, sentence by sentence. Pause **1.5 s** (scaled by 1 / speed).
3. "The second saying. St Isaac the Syrian, Ascetical Homilies, homily <n>." Then the saying. Pause 1.5 s.
4. The third saying, the same way.
5. *Full lesson only:* "Context." Then "For Meditation, written for this app." Then "For today:" and the question.

The spoken lead-ins mark the boundary between the Fathers' words and ours.

**Single saying:** the saying's ▷ plays only that saying with its attribution, then stops. It replaces any playback already running.

**Docked player** (above the tab bar, or at the foot of the column on wide screens):
```
 [⏮] [❚❚] [⏭] [■]   Saying II · St Isaac        0.9×
```
- ⏮ and ⏭ jump to the previous or next section (theme, I, II, III, context, meditation, question). In single-saying mode they are hidden.
- The current sentence gets the `--hl` background. The view scrolls only if that sentence leaves the screen, and never while the user is scrolling.

**Unavailable states** (no English voice → hidden with a note; only network voices while offline → disabled with a note) and stopping on navigation or hiding are unchanged.

## 8. Explore

**Explore root:** a search field, then `[Themes] [Saints] [Works] [Scripture]`. Themes is now first, because the day is built around a theme.

**Theme page, `/theme/humility/`:**
```
 Humility                                   (h1)
 One-line definition (our words)
 ── Days on this theme ──
 ▸ Humility · I  Abba Poemen · II St Isaac · III St John Climacus
 ▸ Humility · I  St Silouan · II Fr Matthew the Poor · III St Mark
 ── All sayings on humility (24) ──
 [saying card: saint · era, saying in full, citation, ▷ ♡ ↗]
 …   Related: Self-reproach › Pride (the opposing passion) ›
```

**Saint page:**
- The saint's name, era and tradition, the life summary (120–200 words) and his works.
- Then "Sayings (N)": each saying in full with its citation and "in: Humility ›" linking to its day.

**Work page:**
- Title, translator, publisher, year, and copyright status, with "Please buy the book".
- Then the sayings in reference order.

**Scripture:**
- Books in canonical order with LXX numbering, e.g. "Ps 50 (51)".
- Each verse lists the **days** whose meditation cites it, because Scripture lives in the meditation, not in the sayings.

**Counts and layout:** all counts are content counts, never "read" counts. Sayings in lists are shown in full; they are short, and showing them in full avoids cutting the Fathers' words. From 1100 px, Explore uses the agreed list + detail split.

## 9. Ask the Fathers: results

```
 Ask the Fathers
 [ can't pray                                ]
 Matched: Prayer · Acedia            (transparent)
 ── Days ──
 ▸ Prayer in dryness · St Isaac · St John Climacus · Fr Matthew
 ▸ Acedia · Evagrios · St John Cassian · St Silouan
 ── Sayings ──
 [ST JOHN CLIMACUS · 7th c. · saying in full · citation · ▷ ♡ ↗]
 [… up to 8, then "Show more"]
 ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄
 These are passages from the Fathers, not advice. This app
 does not replace a spiritual father or confession.  (always visible)
```

Days come first, because a day gives three voices and a meditation, which is the better answer to a struggle. If nothing matches: "No passage matched. Browse themes ›".

## 10. Notebook

**Favorites** (`/favorites/`): filter chips `[All] [Days] [Sayings]`, newest first.
- **Day row:** ♥ · **Humility** · Poemen · Isaac · Climacus · saved 28 Nov.
- **Saying row:** ♥ · ST ISAAC THE SYRIAN, the saying in full, citation.
- Tapping ♥ again removes the item, with an undo toast. Saving a day does not save its sayings, and the reverse, so the two lists stay distinct.
- A withdrawn item shows its stored title, saint and reference with "This has been withdrawn".

**History** (`/history/`): "28 Nov · Humility · Poemen, Isaac, Climacus". There is no calendar grid and no totals.

**Journal** (`/journal/`):
- The device-only warning in the header.
- Search across entries.
- Each entry shows the date, the theme (linking to `/d/<id>/`) and its first two lines.
- Export and Import as agreed.

## 11. Journal under each day

```
 ▸ Reflect in your journal
 ┌─────────────────────────────────────────────┐
 │ <placeholder: today's practical question>    │
 │                                              │
 └─────────────────────────────────────────────┘
 Saved on this device            Your journal ›
 🛈 Your journal stays only on this device and is never uploaded.
   It is lost if you clear this website's data, uninstall the app,
   or change devices. Use Export to keep a copy.
```

- **One entry per day, not per saying:** the meditation and question gather the three sayings into one practice.
- **Autosave** after 800 ms idle. The entry is keyed to the day ID and the local date.
- **The warning** is shown above the box until the first entry exists, and always in the Journal pane header.
- **Collapsed by default** on Today, so the reading stays uncluttered.

## 12. Calm reading mode with three sayings

- **Layout:** full screen, no chrome, text +25%, line height 1.8, column 34rem.
- **Order:** the theme heading, then the three sayings in sequence, each beginning after generous space (6rem) with its I/II/III label and saint line. Then the context, meditation and question.
- **Navigation:** arrow keys, J/K or a two-finger swipe jump between the sayings and the meditation. Each jump is a section move with the focus set on that heading.
- **Tap bar:** a tap in the middle third shows `[×] [A− A+] [☀ ◐ ☾] [▷] I · II · III`. The numerals jump to a saying. They are a position marker, never a progress score.
- **Hidden in calm mode:** per-saying action rows, cards and the journal.
- **Theme:** the automatic evening theme applies as agreed. A manual choice holds until the next evening boundary.

## 13. Tablet and desktop

- **720–1099 px:** the same single column at 38rem. Sayings use 1.5rem. The per-saying action row shows labels ("Listen · Save · Share").
- **≥1100 px:** the column stays centered at 38rem, and a **margin index** sits in the right gutter. It is a sticky list:
  ```
  Humility
  I   Abba Poemen · 5th c.
  II  St Isaac the Syrian · 7th c.
  III St John Climacus · 7th c.
  ❧   For Meditation
  ?   For Today
  ```
  The current section is shown by weight, not colour. Clicking an entry scrolls there and moves focus.
- **No side-by-side columns:** I reject three sayings in three columns. Uneven lengths would leave ragged gaps, the core → deepening → application order would read as a comparison rather than a progression, reading order for screen readers and zoom would suffer, and the measure at 1100–1400 px would be too narrow for EB Garamond.
- **Docked player:** sits at the foot of the reading column.

## 14. Accessibility

**Heading structure for a day:**
```
h1  Humility   (visually preceded by the "TODAY'S THEME" label, which is a <p>)
  h2  Saying 1 of 3, the teaching: Abba Poemen
  h2  Saying 2 of 3, going deeper: St Isaac the Syrian
  h2  Saying 3 of 3, in practice: St John Climacus
  h2  Context
  h2  For Meditation (written for this app)
  h2  For Today
  h2  Reflect in your journal
```

**Markup for each saying:**
- `<article aria-labelledby>` holds an `<h2>` that renders as the I/II/III label and saint line, so the visual and spoken structure match.
- Inside it, a `<figure>` with `<blockquote cite="/s/<id>/">` for the words and a `<figcaption>` for the citation.
- Era and tradition are in the heading's text, e.g. "Abba Poemen, 5th century, Desert of Egypt".

**Reading order:** the DOM order equals the visual order and the Listen order, and the margin index comes after `main` in the DOM, as a `nav aria-label="On this page"`. The day action bar comes before the sayings and has its own label, "Day actions".

**Per-saying controls** are named per Father ("Save St Isaac's saying"). The saved state uses `aria-pressed`, and toasts announce "Saying saved" or "Day saved" in the single polite live region.

**Other:**
- Skip links: "Skip to the first saying" and "Skip to meditation".
- Focus rings, 44 px targets, reduced motion, landmarks and `lang="el-Latn"` on Greek terms are unchanged.

**Zoom:** at 200% zoom or 150% text size on a 320 px screen, the per-saying action row wraps below the citation and nothing is clipped. There is no horizontal scroll at any width.

## 15. Other screens

- **Glossary, Lives, Reading Paths, Jesus Prayer mode, Settings, About, Credits:** as in the agreed design, with these changes:
  - Path lists now contain days, not lessons.
  - Credits and Work pages include the new translations.
- **Settings → Listening:** default mode is "Sayings only" or "Full lesson".
- **About:** the line now reads "The 'For Meditation' notes are written for this app as aids to reflection; only the quoted sayings are the words of the Fathers."
- **Jesus Prayer mode:** its teachings are verified sayings shown with the same saint line and citation.
