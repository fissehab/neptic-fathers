# The Neptic Fathers -- build, verification and deploy tasks. `make help` lists them.
# Local-only targets (need source_books/ and work/): ingest, verify-quotes, leak, release, deploy.
PY       ?= .venv/bin/python
NODE     ?= node
PORT     ?= 8766
OG       ?= 1
export OG

.PHONY: help setup hooks ingest verify-quotes psalm-map check check-js validate lint ledger leak test test-py \
        test-js test-tz e2e site serve reports snapshot release deploy guide guide-shots

help: ## List the targets
	@grep -E "^[a-z-]+:.*## " $(MAKEFILE_LIST) | sed -E "s/:.*## /\t/"

setup: ## Create .venv and install the tools, test deps, Playwright browsers and the e2e packages
	[ -d .venv ] || python3.12 -m venv .venv
	.venv/bin/pip install --quiet --upgrade pip
	.venv/bin/pip install --quiet -r requirements-dev.txt
	.venv/bin/python -m playwright install chromium webkit
	npm install --no-audit --no-fund

hooks: ## Install the pre-push hook (leak guard, history and identity checks)
	git config core.hooksPath .githooks
	chmod +x .githooks/pre-push tools/deploy.sh tools/gh_owner.sh
	@echo "hooks installed (.githooks/pre-push)"

ingest: ## Ingest all books into work/corpus (local; needs source_books/)
	$(PY) tools/ingest.py

verify-quotes: ## Verify every saying word for word against the books; update content/verification.json (local)
	$(PY) tools/verify_quotes.py --all

psalm-map: ## Rebuild vendor/scripture/psalm_map.json and docs/psalm_map_review.md
	$(PY) tools/psalm_map.py

validate: ## Schemas for every record and registry
	$(PY) tools/validate.py

lint: ## Excerpt and day lints (per curation batch)
	$(PY) tools/lint_excerpts.py --quiet
	$(PY) tools/lint_days.py

ledger: ## The quotation ledger (writes content/ledger.json and docs/quotation_totals.md)
	$(PY) tools/quote_ledger.py

leak: ## Full leak guard over tracked files, outgoing commits and site/ (local; needs work/corpus)
	$(PY) tools/leak_guard.py --tracked --site

check: ## The full gate; writes nothing: schemas, cross-references, snapshot freshness, verification, Scripture, Psalm map, ledger, lints, feast gate, budgets, reduced leak check
	$(PY) tools/validate.py
	$(PY) tools/schedule_snapshot.py --check
	$(PY) tools/verify_quotes.py --check
	$(PY) tools/verify_scripture.py
	$(PY) tools/psalm_map.py --check
	$(PY) tools/quote_ledger.py --check
	$(PY) tools/lint_excerpts.py --quiet
	$(PY) tools/lint_days.py --release
	$(PY) tools/leak_guard.py --reduced
	@if [ -d site ]; then $(PY) tools/build_site.py --budgets-only; fi

check-js: ## Syntax-check all front-end JavaScript
	@for f in $$(find app -name "*.js"); do $(NODE) --check "$$f" || exit 1; done; echo "js ok"

test: test-py test-js ## All unit tests (pytest + node --test)

test-py:
	$(PY) -m pytest

test-js:
	$(NODE) --test "tests/js/**/*.test.mjs"

test-tz: ## The scheduler tests in several time zones
	@for tz in Pacific/Kiritimati America/Adak America/Santiago Asia/Kolkata UTC; do \
	  echo "TZ=$$tz"; TZ=$$tz $(NODE) --test tests/js/schedule.test.mjs || exit 1; done

site: ## Build the static site into site/ (OG=0 skips OG images)
	$(PY) tools/build_site.py

serve: ## Serve site/ at http://localhost:$(PORT)/neptic-fathers/
	$(PY) tools/build_site.py --serve --port $(PORT)

guide: ## Install guide: deck -> slide PNGs (work/guide/slides) -> guide/*.pdf, guide/*.pptx, guide/index.html (needs site/icons)
	$(PY) tools/guide/build_guide.py

guide-shots: ## Retake the live-app screenshots for the install guide, then rebuild it
	$(PY) tools/guide/build_guide.py --shots

e2e: ## Playwright end-to-end tests, Chromium and WebKit: the built fixture site (pytest) and the front-end specs
	$(PY) -m pytest tests/e2e -q -p no:cacheprovider
	npx playwright test -c tests/e2e/playwright.config.js

reports: ## Review documents (selected/rejected passages, commentary review)
	$(PY) tools/reports.py

snapshot: ## Append a release snapshot when the roster changed (REBASE=1 regenerates the single base snapshot)
	$(PY) tools/schedule_snapshot.py $(if $(REBASE),--rebase)

release: ## ingest check -> verify -> ledger -> snapshot -> leak guard -> check -> test -> site -> e2e -> deploy
	$(PY) tools/ingest.py --report
	$(PY) tools/verify_quotes.py --all
	$(MAKE) ledger snapshot
	$(PY) tools/leak_guard.py --tracked
	$(MAKE) check test site e2e
	sh tools/deploy.sh

deploy: ## Publish site/ to gh-pages as fissehab (one commit, force-pushed; leak guard first)
	sh tools/deploy.sh

# ---- recorded audio (local; Kokoro af_heart in work/tts/venv; files in work/tts/out, never committed)
TTS_PY   ?= work/tts/venv/bin/python
.PHONY: audio verify-audio

audio: ## Generate the recorded Listen audio (Kokoro af_heart; incremental) into work/tts/out
	$(TTS_PY) tools/gen_audio.py

verify-audio: ## Transcribe and check every recorded file, re-render failures; writes work/tts/verify_report.md
	$(TTS_PY) tools/verify_audio.py
