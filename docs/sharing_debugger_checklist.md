# Sharing debugger checklist

This checklist is for after a deploy that changed share pages, OG images or the share flow (DESIGN §5.13, §5.14, §6). `deploy.sh` prints the `/d/` and `/s/` pages whose Open Graph tags changed, so start with those. Check at least one day, one saying with a full-text image, one saying with a fallback image (saint and theme) and one tombstone.

## 1. Before using any debugger

- [ ] Run `curl -s https://fissehab.github.io/neptic-fathers/d/<id>/ | grep -E 'og:|twitter:|canonical|robots'` on each page in the list. The tags must be in the raw HTML, because Facebook and WhatsApp do not run JavaScript.
- [ ] The page has `og:title`, `og:description`, `og:url`, `og:type`, `og:site_name`, `og:image`, `og:image:width` (1200), `og:image:height` (630), `og:image:alt`, `twitter:card=summary_large_image`, `twitter:image` and `<link rel="canonical">`.
- [ ] `og:url` and the canonical link are the same absolute `https://fissehab.github.io/neptic-fathers/...` URL, ending in `/`.
- [ ] `og:image` is absolute, HTTPS, and hash-named (`og/<id>.<sha8>.png`). Open it: it is 1200×630 and under 300 KB (`curl -sI` shows `content-length`).
- [ ] Day image: the theme, the title and the three Fathers' names only. No saying text.
- [ ] Saying image: either the whole saying at a readable size with its saint and citation, or the saint's name and the theme. Never a cut-off quotation.
- [ ] The title follows DESIGN: day "<Theme> — <Father 1>, <Father 2>, <Father 3>"; saying "<Saint> on <theme>".
- [ ] The description never contains meditation or context text. The quoted part is one complete sentence of 150 characters or fewer, otherwise only the citation is shown.
- [ ] The page reads correctly with JavaScript turned off: the sayings, citations and translation credits are visible.

## 2. Facebook Sharing Debugger

Use <https://developers.facebook.com/tools/debug/>.

- [ ] Paste each changed URL and press **Debug**. If Facebook scraped the page before, press **Scrape Again**. Facebook caches previews for about 30 days.
- [ ] There are no warnings about missing `og:` properties. A warning about a missing `fb:app_id` is expected; we have no Facebook app.
- [ ] "Response Code" is 200, including for tombstones.
- [ ] "Canonical URL" is the page itself. If it shows another URL, the canonical link or `og:url` is wrong.
- [ ] The link preview shows the right image, title and description. A stale image means the PNG name did not change. Names are content hashes, so check that the build actually re-rendered the image.
- [ ] Use **Batch Invalidator** (in the same tool) when many URLs changed.
- [ ] Share the URL from the app's Facebook fallback (`sharer.php?u=…`) once and check the composer preview.

## 3. Other previews

- [ ] **WhatsApp:** send the link to yourself. The preview needs an image under 300 KB, which is why the limit exists. WhatsApp caches per URL, so test a URL you have not sent before.
- [ ] **Telegram:** send the link to "Saved Messages". To refresh a stale preview, send the URL to @WebpageBot.
- [ ] **X / Twitter:** paste the link into a draft post. There is no longer a public card validator. Check that the large image card appears.
- [ ] **LinkedIn:** <https://www.linkedin.com/post-inspector/>.
- [ ] **iMessage / Messages:** send the link. The rich preview uses `og:title` and `og:image`.
- [ ] **Email (Gmail, Apple Mail):** shared text arrives with the saying, attribution, translation credit and link, all intact.

## 4. Tombstones

- [ ] A withdrawn ID's `/d/` or `/s/` URL returns 200, with `<meta name="robots" content="noindex">`, no saying text and no `og:image`.
- [ ] Facebook Debugger shows "This … is no longer available" as the title.
- [ ] The URL has not been reused for other content. IDs are never renamed or reused.

## 5. The share flow on devices

Do this on iPhone (Safari tab and installed app), Android (Chrome tab and installed app), and desktop (Chrome, Edge, Safari, Firefox).

- [ ] **Share…** opens the system sheet at the first tap. The text contains the saying(s), saint, work, reference, page, translation credit and the `/d/` or `/s/` link. The link also appears as the shared URL.
- [ ] Cancelling the system sheet shows no error.
- [ ] Firefox desktop has no Web Share: **Share…** is hidden, and Copy link, Copy saying (or Copy day) and Facebook work.
- [ ] **Copy saying / Copy day** pastes with full attribution. A day never includes the meditation.
- [ ] **Save as image** (square and portrait) on iOS and Android opens the share sheet with a PNG named `neptic-fathers-<id>-<format>.png`. On desktop it downloads the PNG.
- [ ] In the installed iOS app, saving an image works through the share sheet, not a download link.
- [ ] A saying too long for a format offers no button for that format. A day whose three sayings do not fit shows **Save theme card** greyed, with "These sayings are too long for one card. Share each saying's card instead."
- [ ] Cards: the words are complete and never cut off, at 44 px or larger, with no single-word last line. The quotation marks hang in the margin. The saint, reference, translation credit, app name and link are present, and nothing from the meditation appears.
- [ ] Cards render offline (airplane mode) once the app is installed.
- [ ] At 150% text size and at 320 px width, the share sheet's buttons are reachable and at least 44 px tall.

## 6. Build-side checks (automatic, but confirm the numbers)

- [ ] `python3 tools/og_images.py precheck` reports `fonts: bundled`. Any other value means `app/fonts/` is missing a face and the card fit results are not trustworthy.
- [ ] Theme-card rate is reported (expected 20–35% of days). It is never tuned.
- [ ] The build smoke test passes: every `/d/` and `/s/` page has complete tags with absolute URLs, and every image exists and is under 300 KB.
