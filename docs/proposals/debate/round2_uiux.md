# Debate Round 2: UI/UX Designer

This covers only the points still open after round 1.

## 1. ID format (`climacus-s25-03`): concede

I accept the content designer's `<saint-short>-<work-short>-<ref>` pattern, with three UI rules:

- IDs are lowercase ASCII `[a-z0-9-]`, at most 40 characters, so they paste cleanly into WhatsApp and Facebook.
- The UI never displays an ID or derives a citation from one. Citations always come from the locator fields. If a page number is later corrected, the ID stays as it was, even though its `ref` part becomes slightly stale.
- Quote IDs follow the content proposal: the main excerpt reuses the lesson ID, and a quotation inside a commentary gets `<lesson-id>-c1`.

## 2. Route shells: concede to the architect's flat names, add the missing tab roots

The architect's list drops a few routes my screens need, and I give up my nested `/notebook/journal/`. Final list, each written by the build as a real `index.html` shell:

- **Content:** `/l/<id>/`, `/q/<id>/` (pre-rendered with OG tags)
- **Browse:** `/saint/<id>/`, `/work/<id>/`, `/theme/<id>/`, `/scripture/<book>/`, `/path/<id>/`
- **Tab roots:** `/` (Today), `/explore/`, `/ask/`, `/prayer/`, `/notebook/` (opens the last pane used, defaulting to Favorites)
- **Panes and pages:** `/favorites/`, `/journal/`, `/history/`, `/glossary/`, `/lives/`, `/paths/`, `/search/`, `/settings/`, `/about/`, `/credits/`

The tab bar highlights Notebook on `/favorites/`, `/journal/` and `/history/`, and Explore on every browse route.

I agree that these pages are not precached, and that `404.html` is the same shell for anything else.

## 3. Card minimum of 44 px: holding

The 44 px minimum stays, and the font never goes below it to make a quote fit. My text boxes are 888×640 (square) and 888×860 (portrait). At 44 px EB Garamond with a line height of 1.4, they hold about 10 and 13 lines of about 8 words each: roughly 80 words square and 100 portrait. That agrees with the 100-word cap.

- **Card fit:**
  - Excerpts of 81–100 words usually get a portrait card only.
  - A quote that fits neither size gets `card_ok: false`. Share-as-text still works for it.
- **Build report:** the build lists the excerpts that get no card. If more than 10% of accepted excerpts get no card, the Curator should prefer shorter, equally strong spans next time. Neither the font nor the excerpt is ever shrunk to make a card fit.

## 4. Withdrawn lessons: both a tombstone and a snapshot

These two solve different problems, so we need both.

- **Tombstone (the public URL):** the build keeps writing `/l/<id>/index.html` and `/q/<id>/index.html` for a withdrawn ID.
  - The page returns 200 and carries `noindex`, plus OG tags reading "This lesson has been withdrawn · The Neptic Fathers" with the site image.
  - Body: "This passage has been withdrawn from the app." [Go to Today]
  - It never shows the old quote text.
  - It does not rely on `404.html`, which GitHub Pages serves with a 404 status that Facebook previews badly.
- **Snapshot (the user's own data):** favorites, journal entries and history keep `{title, saint, reference}`.
  - When the ID appears in `withdrawn[]`, Notebook shows the snapshot with "This lesson has been withdrawn".
  - The journal text is kept, and the link goes to the tombstone.
  - The snapshot never includes the quote.
- **Router:** if the cached app knows an ID is withdrawn, it renders the tombstone view without a network call.

## 5. Font budget: hard ceiling 220 KB, target 150 KB

I accept 220 KB as the `make check` hard ceiling and 1.1 MB as the precache ceiling, so the build has headroom. The design itself targets about 150 KB:

- EB Garamond Regular: about 45 KB
- Literata roman, weight axis pinned to 400–600: about 55 KB
- Literata italic: about 50 KB
- `system-ui` for the controls (IBM Plex is dropped)

If subsetting produces larger files, the build may use the headroom up to 220 KB. Adding a fourth family or extra weights still needs a design decision recorded in DESIGN.md.
