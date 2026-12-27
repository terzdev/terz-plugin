#!/usr/bin/env bash
# Prints the commits a run must check, one SHA per line, from the GitHub event.
#   pull_request: every commit on the head that the base does not have.
#   push to main: every commit the push added (all of them on the first push).
#   push to any other branch: every commit on the branch that main does not have.
# Needs the full history (checkout with fetch-depth: 0).
set -euo pipefail

Z=0000000000000000000000000000000000000000
case "$EVENT" in
  pull_request)
    git rev-list "$BASE_SHA..$HEAD_SHA" ;;
  push)
    [ "$AFTER" != "$Z" ] || exit 0   # branch deleted, nothing to check
    if [ "$REF" = "refs/heads/main" ]; then
      if [ "$BEFORE" = "$Z" ] || ! git cat-file -e "$BEFORE^{commit}" 2>/dev/null; then
        git rev-list "$AFTER"
      else
        git rev-list "$BEFORE..$AFTER"
      fi
    elif git rev-parse -q --verify refs/remotes/origin/main >/dev/null; then
      git rev-list "$AFTER" --not refs/remotes/origin/main
    else
      git rev-list "$AFTER"
    fi ;;
  *)
    echo "commits: unsupported event $EVENT" >&2; exit 1 ;;
esac
