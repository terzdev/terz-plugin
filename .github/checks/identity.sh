#!/usr/bin/env bash
# Identity check. For each commit given on stdin (one SHA per line): the author and committer
# emails must end with @terz.dev, and the message must carry no trailers. Both ship with every
# clone, so both have to be the product's.
set -uo pipefail

SUFFIX="@terz.dev"

fail() { echo "identity: $1 Failing closed." >&2; exit 1; }

status=0
count=0
while read -r c; do
  [ -n "$c" ] || continue
  count=$((count + 1))
  short=${c:0:8}
  git cat-file -e "$c^{commit}" 2>/dev/null || fail "commit $short not found."
  for role in author committer; do
    case $role in author) fmt=%ae ;; committer) fmt=%ce ;; esac
    email=$(git log -1 --format="$fmt" "$c") || fail "cannot read commit $short."
    case "$email" in
      *"$SUFFIX") ;;
      *) echo "identity: commit $short, $role email does not end with $SUFFIX" >&2; status=1 ;;
    esac
  done
  trailers=$(git log -1 --format=%B "$c" | git interpret-trailers --parse) || fail "cannot read the message of $short."
  if [ -n "$trailers" ]; then
    echo "identity: commit $short, message has trailers (this repo allows none)" >&2
    status=1
  fi
done

[ "$status" -eq 0 ] && echo "identity: $count commit(s) clean."
exit "$status"
