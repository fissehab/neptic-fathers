# The Neptic Fathers

**Daily Wisdom on Watchfulness and Purity of Heart.** An installable, offline web app: each day, one theme and three short sayings of the Fathers, with a context note, a meditation written for the app, and one practical question.

App: https://fissehab.github.io/neptic-fathers/

<!-- Build, deploy and platform sections: owned by the infrastructure stream (DESIGN §11.1). -->

## Platforms

| | Install | Offline | Listen | Locked-screen audio | Morning reminder | Share sheet |
|---|---|---|---|---|---|---|
| iPhone, iPad (Safari, iOS/iPadOS 16.4+) | Add to Home Screen | yes, after one connected launch | device voice | recorded audio only (device speech stops on lock) | not available free | yes |
| Android (Chrome, Edge, Samsung Internet) | Install app | yes | device voice | recorded audio | installed app only; the browser picks the moment | yes |
| Windows, macOS, Linux (Chrome, Edge) | address-bar install icon | yes | device voice | recorded audio | installed app only | where the OS offers one; otherwise copy link |
| macOS Safari (Sonoma+) | File › Add to Dock | yes | device voice | recorded audio | not available | yes |
| Firefox | not installable | yes | device voice | recorded audio | not available | copy link |

Notes:
- The site is static, at `https://fissehab.github.io/neptic-fathers/`, served from the `gh-pages` branch. There is no server, account or analytics, and no request goes to any other site.
- The service worker (`sw.js`, scope `./`) precaches the shell and the readings, so every page, including `/d/<id>/` and `/s/<id>/`, opens offline. A new version waits and takes over only at a calm moment (a cold start, or a quiet screen), so a reading is never swapped mid-way. Caches and storage all start with `neptic-fathers`, because the `fissehab.github.io` origin is shared with other projects.
- Free reminders use Periodic Background Sync, which only installed Chromium apps have. Exact-time reminders, and any reminder on iPhone, need a push server; DESIGN §10 has the proposal awaiting the owner's approval.
- Manual cross-device checks are in [`docs/test_matrix.md`](docs/test_matrix.md). The install guide is at [`/guide/`](guide/index.html).

## Build

Requirements: Python 3.12, Node 22+, poppler (`pdftotext`, `pdftoppm`) and git. Playwright browsers (Chromium, WebKit) are installed by `make setup`.

```sh
make setup        # .venv with requirements-dev.txt, Playwright browsers, npm devDependencies
make hooks        # the pre-push guard (.githooks/pre-push)
make test         # pytest + node --test (no books needed)
make site         # build site/ (OG=0 skips the Open Graph images; CARDS=0 skips the card precheck)
make serve        # http://127.0.0.1:8766/neptic-fathers/ (404.html as on GitHub Pages)
make e2e          # Playwright, Chromium and WebKit: the built fixture site and the front-end specs
make check        # the full gate: schemas, IDs, verification freshness, Scripture, Psalm map, ledger, lints, feast gate, budgets, reduced leak check
```

The owner's books stay local: `source_books/` and `work/` are gitignored and never committed, copied or pushed. Verification therefore runs locally, and CI checks the committed hashes instead.

```sh
make ingest                      # all 20 usable books -> work/corpus/ (page maps verified; the Barsanuphius sample is refused)
make verify-quotes               # every saying, word for word -> content/verification.json (numbers only, never text)
.venv/bin/python tools/verify_quotes.py --book ward --text "..."         # check one excerpt while curating
.venv/bin/python tools/page_image.py --book silouan --pdf-page 282       # page image for OCR checks (work/page_images/)
.venv/bin/python tools/scripture.py lookup "Ps 50:17"                    # Brenton/KJV text and display form
make ledger                      # quotation totals (docs/quotation_totals.md); --candidates work/candidates projects drafts
make lint                        # excerpt and day lints
make reports                     # docs/selected_passages.md, rejected_passages.md (locator only), commentary_review.md
make psalm-map                   # vendor/scripture/psalm_map.json and docs/psalm_map_review.md
make snapshot                    # append a release snapshot to content/schedule_state.json
```

Where things live:
- `tools/books.toml` holds the page maps, editorial ranges and cleaning rules for each book.
- `schema/` holds the frozen JSON schemas.
- `content/` holds one file per saying and per day, plus the registries.
- `app/` holds the front end (vanilla ES modules).
- `tests/fixtures/` holds synthetic material only.

The build (`tools/build_site.py`) does the following:
- validates the content;
- compiles `site/data/` (hashed `content.<h8>.json` and `search.<h8>.json`, plus `manifest.json`);
- writes one `index.html` per route and pre-rendered `/d/` and `/s/` pages with Open Graph tags;
- writes tombstones for withdrawn IDs and `404.html`;
- renders the icons and Open Graph images with Playwright;
- writes `manifest.webmanifest` and `sw.js`;
- stamps a hash-based Content Security Policy into every page;
- fails if any performance budget (DESIGN §7) is exceeded.

## Deploy

Deploys run locally, never from CI, because the leak guard needs the books. The site is published as the owner's account, **fissehab**, never as the work account that may be the active `gh` login.

One-time setup:
1. `git config user.name fissehab` and `git config user.email <id>+fissehab@users.noreply.github.com` in this repository.
2. `. tools/gh_owner.sh && gh repo create fissehab/neptic-fathers --public`
3. GitHub Pages: source `gh-pages`, root folder.
4. `make hooks`
5. `git log --all -- source_books work` must print nothing.

Each release:

```sh
make release      # ingest check -> verify -> leak guard -> check -> test -> snapshot -> site -> e2e -> deploy
# or, step by step:
make check && make site && make deploy
```

`tools/deploy.sh` goes through these steps:
1. Sources `tools/gh_owner.sh`, which exports `GH_TOKEN` from `gh auth token --user fissehab` and aborts unless `gh api user` is `fissehab`. The token never appears in a URL.
2. Runs `make check`.
3. Runs the leak guard over `site/`.
4. Refuses `source_books/`, `work/`, PDFs, EPUBs, files of 5 MB or more, and the download-site boilerplate found in one PDF.
5. Writes **one** commit of `site/` and force-pushes it to `gh-pages`, so the repository never grows with rebuilds.
6. Lists the share pages whose Open Graph tags changed, so they can be re-scraped in the Facebook Sharing Debugger.

The site is live a minute or so later at https://fissehab.github.io/neptic-fathers/.


## Install

The app installs from the browser, with no app store. After the first visit, it works without a connection.

### iPhone and iPad (Safari)

1. Open https://fissehab.github.io/neptic-fathers/ in **Safari**.
2. Tap the **Share** button (the square with an arrow). On iPad it is at the top right.
3. Scroll down and tap **Add to Home Screen**, then **Add**.
4. Open **Neptic Fathers** from the Home Screen. Keep it connected the first time, until the "Ready to read offline" message appears.

Install before you start a journal: Safari can clear data kept by websites that are not installed.

### Android phones and tablets (Chrome, Edge, Samsung Internet)

1. Open https://fissehab.github.io/neptic-fathers/.
2. Tap **Install app** when it is offered, or open the browser menu (⋮) and tap **Install app** or **Add to Home screen**.
3. Open **Neptic Fathers** from the home screen or app drawer.

Long-press the icon for the shortcuts **Today**, **Prayer** and **Journal**.

### Desktop (Windows, macOS, Linux)

- **Chrome or Edge:** open the address, then click the install icon at the right of the address bar (or menu › **Install The Neptic Fathers**). It opens in its own window and appears in the Start menu, Launchpad or app list.
- **Safari on macOS (Sonoma or later):** **File › Add to Dock**.
- **Firefox:** use the site in a tab; Firefox does not install web apps. Everything except the morning reminder works.

## Using the app

### Today

The **Today** tab shows the day's theme and title, then the three sayings, labelled **I · The teaching**, **II · Going deeper** and **III · In practice**, each with the Father's name, a short descriptor and the full citation. Below them come **Context**, **For Meditation** (written for this app, on a tinted panel, so it is never confused with the Fathers' words), **For Today** with the question, and **Reflect in your journal**.

The day changes at local midnight, and stays the same all day once you have opened it. On a quoted saint's feast in the Coptic calendar, his saying comes first.

- **Listen ▾**: reads the day aloud. Choose **Sayings only** or **Full lesson**; ▷ under a saying reads that saying alone. The player at the bottom pauses, skips between sections and changes the speed.
- **♡ Save day** and the ♡ under each saying keep them in your Notebook. Saving a day does not save its sayings, and the reverse.
- **↗ Share day** and ↗ under a saying open the share sheet: share, copy the link, copy the text with its attribution, save an image card, or Facebook. Links always point to the day (`/d/…`) or the saying (`/s/…`).
- **◫ Calm**: full-screen reading with larger text. Tap the middle of the screen for the controls; use the arrow keys, J/K or a two-finger swipe to move between the sayings and the meditation. Esc closes it.

On a narrow screen, or at the largest text size, the controls under each saying fold into one **⋯ Saying options** button.

### Explore

Browse by **Themes** (with the passions and their remedies), **Saints**, **Works** and **Scripture** (the verses each meditation cites, with Septuagint Psalm numbers first). Search covers the Fathers' words and the notes, offline. **Reading paths** are short guided series with a **Continue** button; opening one never changes Today. There are also brief **Lives** of the Fathers and a **Glossary** of ascetic terms.

### Ask

Type a struggle or a topic ("anger", "can't pray", "pride") or tap a suggestion. Up to three days come first, then up to six sayings, never more than two from one Father. "Matched:" shows which themes your words found. These are passages from the Fathers, not advice; the app does not replace a spiritual father or confession.

### Prayer

The Jesus Prayer, always on a dark screen, with an optional breath guide (4 to 10 seconds each way) and an optional prayer rope of 33, 50 or 100 knots that vibrates softly at each knot where the device can. The screen stays awake while it is open. Nothing is counted or saved. "The Fathers on the prayer" collects verified sayings about it.

### Notebook

- **Favorites:** saved days and sayings, filtered by **All**, **Days** or **Sayings**. Tap ♥ to remove one (with Undo).
- **Journal:** your reflections, newest first, searchable, each linked to its day. When a day returns months later, its box opens empty and your earlier reflections on it are listed underneath.
- **History:** one quiet line for each day you opened. There are no streaks, totals or reminders of missed days.

### Settings, About and Credits (the ⚙ button)

- **Theme:** Auto, Light, Sepia or Dark. Under Auto, the evening theme (Sepia by default, or Dark) turns on from 19:00 to 06:00.
- **Text size:** five steps, from 87.5% to 150%.
- **Listening:** voice, speed (0.9× by default) and what Listen plays by default.
- **Morning reminder:** in the installed app on Android and on desktop Chrome or Edge, an optional daily notification with today's theme (and one short saying in full). Browsers choose the exact moment. iPhone, iPad, Safari and Firefox do not offer free scheduled reminders; open the app or use the Today shortcut instead.
- **Your data:** **Export** saves your journal, favorites and path positions (and, if you choose, your history) to a file; **Import** merges such a file, never overwriting; **Erase all** removes everything the app stored on this device.
- **About** explains *nepsis* and the neptic Fathers; **Credits** lists every translation with its publisher. Please buy the books.

### Privacy

No account, no tracking, no requests to anyone else. Your journal, favorites and history stay on this device and are lost if you clear the site's data, uninstall the app or change devices, so use **Export** to keep a copy.
