# The Neptic Fathers -- build, verification and deploy tasks. `make help` lists them.
# Local-only targets (need source_books/ and work/): ingest, verify-quotes, leak, release, deploy.
PY       ?= .venv/bin/python
NODE     ?= node
PORT     ?= 8766
OG       ?= 1
export OG

.PHONY: help setup hooks ingest verify-quotes psalm-map check check-js validate lint ledger leak test test-py \
        test-js test-tz e2e site serve reports snapshot release deploy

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

check: ## Schemas, IDs, verification freshness, Scripture, Psalm map, ledger, lints, feast gate, budgets, reduced leak check
	$(PY) tools/validate.py
	$(PY) tools/verify_quotes.py --check
	$(PY) tools/verify_scripture.py
	$(PY) tools/psalm_map.py --check
	$(PY) tools/quote_ledger.py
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

e2e: ## Playwright end-to-end tests, Chromium and WebKit: the built fixture site (pytest) and the front-end specs
	$(PY) -m pytest tests/e2e -q -p no:cacheprovider
	npx playwright test -c tests/e2e/playwright.config.js

reports: ## Review documents (selected/rejected passages, commentary review)
	$(PY) tools/reports.py

snapshot: ## Append a release snapshot to content/schedule_state.json
	$(PY) tools/schedule_snapshot.py

release: ## ingest check -> verify -> leak guard -> check -> test -> snapshot -> site -> e2e -> deploy
	$(PY) tools/ingest.py --report
	$(PY) tools/verify_quotes.py --all
	$(PY) tools/leak_guard.py --tracked
	$(MAKE) check test snapshot site e2e
	sh tools/deploy.sh

deploy: ## Publish site/ to gh-pages as fissehab (one commit, force-pushed; leak guard first)
	sh tools/deploy.sh
