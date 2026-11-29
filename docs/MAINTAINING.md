# Maintaining The Neptic Fathers

Four checklists: **Add a book**, **Add or change days**, **Withdraw a day** and **Release**. Follow each one top to bottom. Every command runs from the repository root. The README has the one-time setup (`make setup`, `make hooks`) and explains the build.

Some ground rules hold for every checklist:

- **The books stay local.** `source_books/` and `work/` are gitignored. Never commit, copy or paste book text anywhere except `content/sayings/*.json`. The pre-push hook and `make leak` enforce this.
- **Every quotation is verified word for word** against the book (`make verify-quotes`), and stays inside the quotation caps (`make ledger`: copyrighted books warn at 1.5% and fail above 2.0% of their body words; author caps are in `content/translations.json` `policy`).
- **The schedule history is append-only.** A day that readers may have seen is never deleted or renamed. It is withdrawn (see below), and its ID is never reused.
- **`make check` writes nothing.** It is the gate. The commands that write generated files are `make ledger` (`content/ledger.json`, `docs/quotation_totals.md`), `make snapshot` (`content/schedule_state.json`), `make verify-quotes` (`content/verification.json`) and `make reports`. When `make check` says one of them is stale, run that command, review the diff and commit it.

## Add a book

1. **Put the PDF in `source_books/`.** It stays there and is never committed.
2. **Describe it in `tools/books.toml`** with a new `[[book]]` block. The comment at the top of that file explains every field. You need:
   - `key` (short, lowercase; used everywhere else as the book key), `title`, `file`, `pages`, `status` (`copyrighted` or `public-domain`) and `scheme` (`printed` when the book has printed page numbers, otherwise `pdf-edition`);
   - `[book.page_map]`: `method = "markers"`, `"detect"` (with the declared ranges, `offset`, and `tolerate` for OCR misreads) or `"pdf"`;
   - `exclude` for the editorial PDF pages (front matter, notes, indexes, plates), and `editorial_spans` for editorial stretches inside text pages;
   - `callouts` and `footnotes` so that note markers and footnotes are cleaned out of the text.
3. **Ingest it:** `.venv/bin/python tools/ingest.py --book <key> --report` prints the page-map report without writing. Fix `books.toml` until every check in the report passes, then run `.venv/bin/python tools/ingest.py --book <key>`. This writes `work/corpus/<key>.json` and updates `content/book_stats.json` (body word counts, numbers only). The ledger cannot run without that entry.
4. **Register it in `content/`:**
   - `translations.json`: one entry with `id`, `book`, `title`, `translator`, `publisher`, `year`, `status` and the `credit` line shown on the Credits page.
   - `works.json`: one entry per citable work, with `book`, `title`, `translation`, `status`, `scheme`, `modern`, `own_words_rule`, the `citation` template, `id_pattern` (the regular expression every saying ID of that work must match) and an `id_example`.
   - `saints.json`: every new Father, with `kind`, `name_line`, `descriptor` (and `descriptor_short`), `tradition_bucket` (the era bucket), `modern`, `feast_core_allowed` and the short life.
   - `pronunciations.json`: an entry for every new name a device voice may mispronounce. `make check` warns about entries that occur nowhere in the content.
   - If the book needs an author cap, add it to `translations.json` `policy.author_caps`.
5. **Curate** into `work/candidates/<batch>/` (one saying record per file, in the format of `schema/saying.schema.json`; see DESIGN §11.3). While curating, check a passage with `.venv/bin/python tools/verify_quotes.py --book <key> --text "..."`, and look at the page image with `tools/page_image.py` when OCR is in doubt.
   - The excerpt is always the printed words. Where the book's text layer differs, declare it, one token each way: on an OCR page as `excerpt.ocr_corrections`; on a text-layer page, only for punctuation or letter case (a lost full stop, a stray quote mark, small capitals), as `excerpt.layer_corrections` with `pdf_page` and a `checked` note naming the page image. A layer correction that changes a letter or digit is refused.
6. **Project the caps before publishing:** `.venv/bin/python tools/quote_ledger.py --candidates work/candidates` (writes nothing).
7. **Publish the accepted sayings** into `content/sayings/<id>.json` (the file name is the ID).
8. **Verify and count:** `make verify-quotes`, then `make ledger`. Both write files; review and commit them.
9. **Lint:** `make lint`.
10. **Credits and sources:** add the book's row to `SOURCES.md`. The Credits page is built from `translations.json`, so check it after `make site`.
11. Continue with **Add or change days** if the sayings are to appear in days, then **Release**.

## Add or change days

A day is `content/days/<id>.json` (schema: `schema/day.schema.json`; rules: DESIGN §3.3).

1. **Choose the ID.**
   - Ordinary day: `<primary-theme>-<nn>`, where the theme is the day's `theme` and `nn` is the next unused two-digit number for that theme. Never reuse a withdrawn ID (check `content/withdrawn.json`).
   - Feast day: `feast-<saint-id>`, with `feast_for` set; the verified feast must be in `content/feasts.json`.
   - Holy Week: `holyweek-<n>` with `holy_week_position` n. Pascha: `pascha`.
2. **Fill the selection fields:** exactly three main sayings in the order core, deepening, application; three different Fathers; at least two era buckets; `theme`, `day_theme` (both must exist in `content/themes.json`), `kind`, and `seasons`. `tools/lint_days.py` lists every other rule (word windows, Philokalia and modern-author limits, pairs that never share a day).
3. **Seasons:** a season tag (`great-lent`, `nineveh`, `paschal`, `apostles-fast`, `nativity-fast`) makes the scheduler prefer the day in that season. Because every day returns about every 100 days, a tagged day is also shown out of season when no untagged day is due, so **its wording must read well in any season**. When you add or remove a tag on an ordinary day, update that season's `days` list in `content/seasons.json` to match. `make validate` fails on any mismatch. Holy Week and Pascha days are reserved by date and are not listed there.
4. **Write the commentary fields:** `title`, `context_note` (60–120 words), `meditation` (200–300 words, 1–2 paragraphs, a meaning for each saying), `question` (10–25 words, ending in "?"). Scripture comes only from `.venv/bin/python tools/scripture.py lookup "<ref>"`.
5. **Reviews:** curator and reviewer coherence of at least 4 on every sub-score, both selection verdicts `accept`, the theological review, and `review.priest` set.
6. **Run the gates for the day:** `make validate`, `make lint`, `.venv/bin/python tools/verify_scripture.py`, and `make verify-quotes` if the day quotes a saying in its meditation.
7. **If the day belongs in a reading path,** add it to `content/paths.json`. Path steps must name published days.
8. **Regenerate:** `make ledger` (day words and own words feed the ledger).
9. **Snapshot:** adding a day, or changing an ordinary day's `seasons`, `theme` or `day_theme`, changes the schedule. Run `make snapshot` before the next deploy. (Changing only the text of a day needs no snapshot.) `make check` fails until you do. Then follow **Release**.

## Withdraw a day

Never delete a day file and never rename a day. Readers may have that day in their history, journal or favorites, and the scheduler must still replay the dates it was shown on.

1. In the day file, set `"status": "withdrawn"`.
2. Add a record to `content/withdrawn.json`: `{"id": "<day-id>", "kind": "day", "date": "<deploy date, YYYY-MM-DD>", "reason": "<why>", "replaced_by": "<new day id or null>"}`. The date is the day the withdrawal goes live. The scheduler keeps the day on dates before it and drops it from that date on.
3. If the day is a Holy Week, Pascha or feast day, publish its replacement first: `make check` blocks the release otherwise.
4. Remove the day from `content/seasons.json` `days` and from any path in `content/paths.json`.
5. Withdrawing a saying works the same way (`"kind": "saying"`), and a day that uses it must be withdrawn or recomposed.
6. Run `make ledger` and `make snapshot`, then follow **Release**. The build writes a tombstone page for the withdrawn ID, so old links say it was withdrawn instead of failing.

`make check` fails if a day that appears in the schedule history is no longer published and has no `withdrawn.json` record, or if a day has status `withdrawn` without a record.

## Release

Deploys run locally (the leak guard needs the books), as the owner's account.

```sh
make ledger       # regenerate content/ledger.json and docs/quotation_totals.md
make snapshot     # append a schedule snapshot if the roster changed (otherwise it says "current")
make check        # the gate: writes nothing, fails on anything stale
make test         # unit tests
make site         # build site/
make e2e          # end-to-end tests on Chromium and WebKit
make leak         # full leak guard over tracked files and site/
git add -A && git commit    # commit content/, the ledger and schedule_state.json
make deploy       # publish site/ to gh-pages (re-runs the snapshot check and make check)
```

`make release` runs the same sequence from ingest to deploy in one go.

About `make snapshot`:

- It compares the newest snapshot's roster (the IDs, seasons, theme and day_theme of the published ordinary days) with the content. If they match, it adds nothing. If they differ, it appends a snapshot effective two days after today (UTC), so the dates readers have already seen replay exactly.
- `make deploy` refuses to publish when the snapshot is stale, or when `site/` was built before the newest snapshot.
- `make snapshot REBASE=1` regenerates the single base snapshot (effective 2026-01-01) in place. It is refused once a second snapshot exists. Use it only before the first post-launch release: it rewrites the replay from the start of the schedule.

After deploying, re-scrape the share pages that `deploy.sh` lists in the Facebook Sharing Debugger (`docs/sharing_debugger_checklist.md`).
