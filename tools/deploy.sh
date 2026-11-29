#!/bin/sh
# Publish site/ to GitHub Pages as fissehab (DESIGN 5.17). Local only: it needs the books
# for the leak guard. LexiMaster's approach: ONE commit of site/ on gh-pages, force-pushed
# over the last one, so the repository never grows with rebuilds.
#
#     make ledger && make snapshot && make check && make site && make deploy   (or: make release)
#
# Steps: 1 fissehab token (tools/gh_owner.sh); 2 schedule snapshot current, then make check;
# 3 leak guard over site/;
# 4 refuse source_books/, work/, PDFs, EPUBs, files of 5 MB or more and "holybooks.com";
# 5 one commit-tree of site/, force-pushed to gh-pages; 6 list share pages whose OG tags changed.
set -eu
cd "$(dirname "$0")/.."
PY=${PY:-.venv/bin/python}

[ -f site/index.html ] || { echo "site/ is not built: run 'make site' first." >&2; exit 1; }

# 1. the owner's token, verified
. tools/gh_owner.sh

# 2. the schedule snapshot must match the published roster (a deploy without one rewrites the
#    dates readers have already seen), and no day may vanish without a withdrawal record;
#    then the full gate (which repeats the snapshot check).
"$PY" tools/schedule_snapshot.py --check || {
  echo "deploy: the schedule snapshot is stale or a day vanished; run 'make snapshot' (and withdraw, never delete, days), then 'make site'" >&2
  exit 1
}
make check

# 2b. site/ must carry the current schedule state (built after the last 'make snapshot')
"$PY" - <<'PYEOF' || { echo "deploy: site/ was built before the newest schedule snapshot; run 'make site' again" >&2; exit 1; }
import json, sys
m = json.load(open("site/data/manifest.json"))
built = json.load(open("site/data/" + m["files"]["content"])).get("schedule_state")
sys.exit(0 if built == json.load(open("content/schedule_state.json")) else 1)
PYEOF

# 3. the leak guard over what is about to be published
"$PY" tools/leak_guard.py --site

# 4. never publish the books or anything that looks like them.
#    source_books/ and work/ are checked in the code history only: the gh-pages branch
#    legitimately holds the site's own /work/<id>/ book pages. PDFs and EPUBs are refused anywhere, except
#    the install guide, guide/Neptic-Fathers-Install-Guide.pdf (its text is leak-guarded in step 3).
if { git log --exclude='refs/heads/gh-pages' --exclude='refs/remotes/*/gh-pages' --all --oneline -- ':(top)source_books' ':(top)work'; git log --all --oneline -- '*.pdf' '*.epub' ':(exclude)guide/Neptic-Fathers-Install-Guide.pdf'; } | grep -q .; then
  echo "deploy: git history contains source_books/, work/, a PDF or an EPUB; refusing" >&2; exit 1
fi
bad=$(find site -type f \( \( -iname '*.pdf' ! -path site/guide/Neptic-Fathers-Install-Guide.pdf \) -o -iname '*.epub' -o -size +5119k \) | head -5)
[ -z "$bad" ] || { echo "deploy: refusing to publish: $bad" >&2; exit 1; }
if grep -rIl "holybooks.com" site >/dev/null 2>&1; then
  echo "deploy: 'holybooks.com' found in site/; refusing" >&2; exit 1
fi
[ ! -e site/templates ] || { echo "deploy: app/templates/ must not be deployed" >&2; exit 1; }

email=$(git config user.email || true)
case "$email" in
  *@users.noreply.github.com) ;;
  *) echo "deploy: git user.email must be the fissehab noreply address (git config user.email <id>+fissehab@users.noreply.github.com)" >&2; exit 1 ;;
esac

# 5. one commit of site/, force-pushed to gh-pages
git_dir=$(cd "$(git rev-parse --git-dir)" && pwd)
index="$git_dir/deploy-index"
rm -f "$index"
(cd site && GIT_DIR="$git_dir" GIT_WORK_TREE=. GIT_INDEX_FILE="$index" \
    git add -A -- . ':(exclude,glob)**/.DS_Store')
tree=$(GIT_INDEX_FILE="$index" git write-tree)
rm -f "$index"
src=$(git rev-parse --short HEAD 2>/dev/null || echo "uncommitted")
dirty=$(git status --porcelain --untracked-files=no 2>/dev/null | head -1)
commit=$(git commit-tree "$tree" -m "Site built from $src${dirty:+ (with uncommitted changes)}")

prev=$(git rev-parse -q --verify refs/remotes/origin/gh-pages || true)
git -c credential.helper= \
    -c credential.helper='!f() { echo username=fissehab; echo "password=$GH_TOKEN"; }; f' \
    push -f origin "$commit:refs/heads/gh-pages"
git update-ref refs/remotes/origin/gh-pages "$commit"
echo "Deployed $commit (from $src). Live in a minute or so: https://fissehab.github.io/neptic-fathers/"

# 6. share pages whose Open Graph tags changed (re-scrape them in the Facebook Sharing Debugger)
if [ -n "$prev" ]; then
  echo "Share pages whose OG tags changed (https://developers.facebook.com/tools/debug/):"
  git diff --name-only "$prev" "$commit" -- 'd/*/index.html' 's/*/index.html' | while read -r f; do
    if git diff "$prev" "$commit" -- "$f" | grep -q '^[-+]<meta property="og:'; then
      echo "  https://fissehab.github.io/neptic-fathers/${f%index.html}"
    fi
  done
fi
