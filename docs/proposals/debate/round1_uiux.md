# Debate Round 1: UI/UX Designer

Responds to 01 (product), 03 (architecture) and 04 (critic). Section numbers in brackets point to the critic's items.

## 1. Accepted without change

- **[3] Sample quote:** my sample quote is the web wording, not the owner's copy. From now on, wireframes and fixtures use only text from `verification.json`, or a placeholder clearly marked as not the Father's words. I support the lint.
- **[14] Small conflicts:** saint lives 120–200 words; voice timeout 3 s; card minimum font 44 px (03's 34 px is unreadable in a feed).
- **[15] Themes:** Explore → Themes shows the ten primary themes, plus a "Passions & remedies" view built from 01's opposite pairs. This replaces my separate Virtues and Passions groups.
- **[16] Rotation drift:** Today reads the date's lesson from history once it has been shown. "Yesterday's lesson" also comes from history.
- **[21] Long passages:** the citation sits directly under the quote (it already does). The 100-word cap makes most quotes card-eligible.
- **[27] Feature detection:** controls that do nothing are hidden:
  - vibrate toggle (no Vibration API on iOS);
  - fullscreen (prayer and calm mode simply fill the viewport);
  - Wake Lock (the toggle is hidden; prayer mode still works).
  - Back always reaches Today, even after a standalone launch on `/l/…`.
  - Settings → Reminder states plainly on iPhone that there is no free reminder.
- **[28] Updates:** a favorite or journal entry for a withdrawn lesson shows its stored title, saint and reference with the muted line "This lesson has been withdrawn". The journal text stays.
- **03 overall:** vanilla ES modules, IndexedDB for user data and `cardlayout.js` with an injected `measure()`. These fit the UI as designed.

## 2. Rejected, with reasons

- **01's `/l/<slug>/`:** slugs get edited and break the stable-URL promise [12]. I withdraw my `/lesson/<slug>` for the same reason.
- **03's "Ps 50:19 (51:17 in Hebrew numbering)":** wrong on two counts [6]. It uses the file's verse number, not the printed LXX number, and 51:17 is the KJV number, not the Hebrew. See §4.
- **[36] 404.html for query routes:** not needed. Query routes live on real pages (`/ask/?q=`, `/search/?q=`), so `404.html` only handles unknown paths. See §3.
- **[14] Three font families at 220 KB:** I go further and cut a family. See §10.
- **03 step 4 (a notification when the app opens):** this is a toast pretending to be a reminder. I agree with the critic to drop it.

## 3. URL scheme, reload 404s and the 404.html shell

**Revised position:** every URL is a real path with a trailing slash, and every enumerable one is a real file written by the build. This means no route depends on the service worker being in control.

| Route | Kind |
|---|---|
| `/l/<id>/`, `/q/<id>/` | Pre-rendered share pages with OG tags (03 §12) |
| `/saint/<id>/`, `/work/<id>/`, `/theme/<id>/`, `/scripture/<book>/`, `/path/<id>/` | Pre-rendered app shell |
| `/explore/`, `/ask/`, `/prayer/`, `/notebook/`, `/notebook/journal/`, `/notebook/history/`, `/glossary/`, `/lives/`, `/paths/`, `/settings/`, `/about/`, `/credits/`, `/search/` | Shell |
| `/` | Today |

- **IDs:** 01's IDs (e.g. `hesychios-watchfulness-005`) are already readable, so we lose nothing by dropping slugs. A withdrawn ID keeps a tombstone page with a link to Today.
- **Routing:** the router intercepts in-app links with `history.pushState`. A reload or a bookmark hits a real file, so neither can 404.
- **`404.html`:** the same shell with `<base href="/neptic-fathers/">`. It renders a calm "This page isn't here" view with [Go to Today] and a search field. It never redirects silently, and it registers the same `/neptic-fathers/sw.js`.
- **Glossary terms** use fragments (`/glossary/#nepsis`). Fragments are fine for in-page anchors, but are never used for shareable lessons.
- **e2e:** cold-reload each route kind, both online and offline.

## 4. Psalm and LXX numbering

- **Full citations:** shown as **"Ps 50:17 (51:17 KJV)"**, using traditional LXX numbering (superscriptions not counted) with the KJV number in brackets.
- **Compact spots** (chips, list rows): "Psalm 50 (51)".
- **Other books whose numbering differs:**
  - "Mal 3:19 (4:1 KJV)", "Joel 3:1 (2:28 KJV)";
  - LXX names first: "1 Kingdoms (1 Samuel)".
- **Browse by Scripture:** lists Psalms by LXX number with the KJV number in brackets, using canonical keys so the two numberings never split. Search accepts either number: "Ps 51" and "Psalm 50" find the same lessons.
- **Listen:** reads only the displayed LXX number ("Psalm fifty, verse seventeen"), never the bracket.
- **Commentary:** the translation name follows the quotation, e.g. *"…"* (Ps 50:17 (51:17 KJV), Brenton LXX).

## 5. Storage on the origin shared with LexiMaster [29]

- **Names:**
  - IndexedDB database `neptic-fathers` (stores: journal, favorites, history, paths);
  - localStorage keys prefixed `nf:` (`nf:theme`, `nf:textSize`, `nf:voice`…);
  - caches prefixed `neptic-fathers-`.
- **Settings → Erase all:** deletes only those names, after a confirmation dialog that lists what will go. It never calls `localStorage.clear()` and never deletes every cache.
- **Revised journal warning:** "Your journal stays only on this device and is never uploaded. It is lost if you clear this website's data in your browser, uninstall the app, or change devices. Use Export to keep a copy."

## 6. Journal export and import [30]

- **Export** (Notebook → Journal header, and Settings → Your data):
  - The file is `neptic-fathers-backup-YYYY-MM-DD.json`. It holds the journal, favorites and path positions, with a checkbox for history. Each entry carries a stored title, saint and reference.
  - A readable `.txt` copy of the journal can be chosen alongside.
  - Delivery: `navigator.share({files})` when `canShare` accepts the file (iOS and Android, which avoids the broken `<a download>` in iOS standalone mode); otherwise a download link.
- **Import:**
  - A file picker, then a preview: "This backup has entries from 3 Jan to 28 Nov. New entries will be added; nothing will be deleted."
  - Merge by ID. If the same ID has different text, both entries are kept and the imported one is labelled "(from backup)". Nothing is ever overwritten silently.
- **Reminder:** a quiet, dismissible line in the Journal pane only: "Some entries aren't in a backup yet. [Export]". It never shows a number. It appears once there are 10 or more unexported entries and returns at most every 30 days.
- **Safari tab (not installed):** the Journal pane shows "Install to your Home Screen first; entries written here won't appear in the installed app. Moving later? Export here, then Import there."

## 7. Share flow that keeps the tap gesture [34]

The rule: **no `await` between the tap and `navigator.share()`.**

- **Text and link share:**
  - [↗ Share] opens my sheet synchronously.
  - "Share…" calls `navigator.share({title, text, url})` directly, with the payload built when the lesson renders.
  - The URL appears in both `text` and `url`.
- **Image:**
  - Fonts are loaded with the lesson.
  - When the share sheet opens, the square and portrait card blobs render in the background (`toBlob` in an idle callback) and are cached in memory per quote.
  - "Save as image" opens a preview. Its [Share image] / [Download PNG] button is enabled only once the blob exists, and calls `share({files})` synchronously in the tap handler.
  - The label is chosen by `canShare({files})`. If rendering fails, the button reads "Image unavailable".
- **Fallbacks are unchanged:** copy link, copy quote with attribution, Facebook sharer. `AbortError` is ignored silently.

## 8. First launch offline [26]

- **First online launch:**
  - A thin, indeterminate line at the bottom of Today reads "Preparing for offline reading…". It is never a percentage.
  - When precaching finishes, it is replaced by a one-time toast: "Ready to read offline".
- **Shell loaded but content not cached, and offline** (typically the first open of an installed iOS app, whose storage is separate from Safari's): a calm full-screen message:
  > *The Neptic Fathers needs an internet connection once to prepare for offline reading. Please connect, then tap Try again.* [Try again]
  - [Try again] also fires automatically on the `online` event.
- **Nothing loaded at all:** when the very first request fails, the OS error page is beyond our control. The README and the install sheet say "Open the app once while online after installing."

## 9. Offline voices [33]

- **Voice list:** Settings lists local voices first and marks network voices "(needs internet)". When offline, network voices are filtered out of both ranking and choice.
- **Fallback:** if the chosen voice is a network voice and we are offline (or it errors), the player falls back to the best `localService` voice and says once, quietly, "Using this device's voice offline".
- **Two distinct unavailable states:**
  1. No English voice at all: Listen is hidden, with the note "Listening isn't available in this browser."
  2. Only network voices, while offline: Listen stays visible but disabled, with "Listening needs an internet connection in this browser."
- **iPhone:** a Settings note says speech stops when an iPhone locks.

## 10. Font weight vs the 1 MB precache

Measured from LexiMaster's files: Literata variable roman (latin) is 86 KB, Literata italic is 89 KB, and IBM Plex Sans is 40 KB. My original 220 KB plan does not fit 03's ≤150 KB budget.

**Revised plan:**

| Face | Use | Est. |
|---|---|---|
| EB Garamond Regular, static, latin subset | The Father's quote; quote card | ~45 KB |
| Literata variable roman, axis pinned to 400–600 with `varLib.instancer`, subset to Latin-1 + General Punctuation | Body, commentary, card attribution | ~55 KB |
| Literata italic, same treatment | Scripture inside commentary, emphasis | ~50 KB |
| UI | `system-ui` (IBM Plex dropped) | 0 |

- **Totals:** about 150 KB of fonts, out of 03's ~900 KB precache total.
- **If the subset still exceeds budget:** Literata italic leaves the precache and loads lazily, with a synthetic italic fallback offline. Canvas cards do not need it, because Scripture never appears on a card.
- **The quote-vs-commentary separation does not depend on the dropped family:** it rests on EB Garamond vs Literata, plus the frame, label and markup.
- **CI:** `make check` enforces the font budget.
