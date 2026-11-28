#!/bin/sh
# Source this before any GitHub operation for this project (DESIGN 5.17):
#     . tools/gh_owner.sh
# It exports GH_TOKEN for the fissehab account (never the work account that may be the
# active gh login) and aborts unless the token really belongs to fissehab. The token is
# never put in a URL or printed.
OWNER=fissehab
if ! command -v gh >/dev/null 2>&1; then
  echo "gh_owner: the GitHub CLI (gh) is required" >&2
  return 1 2>/dev/null || exit 1
fi
GH_TOKEN=$(gh auth token --user "$OWNER" 2>/dev/null) || GH_TOKEN=""
if [ -z "$GH_TOKEN" ]; then
  echo "gh_owner: no gh token for $OWNER (run: gh auth login, choosing the $OWNER account)" >&2
  return 1 2>/dev/null || exit 1
fi
export GH_TOKEN
login=$(gh api user -q .login 2>/dev/null)
if [ "$login" != "$OWNER" ]; then
  echo "gh_owner: the token belongs to '${login:-unknown}', not $OWNER; refusing" >&2
  unset GH_TOKEN
  return 1 2>/dev/null || exit 1
fi
