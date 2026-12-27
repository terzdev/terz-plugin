#!/usr/bin/env bash
# Privacy check. For each commit given on stdin (one SHA per line), reads the message and the
# lines the commit adds, and fails if any of them matches the private pattern list.
#
# The list never lives in this repository: it comes from the PRIVACY_PATTERNS secret. Line 1 is
# matched without case, line 2 (optional) with case. With no list the check fails, so a run that
# cannot see the secret (a fork's pull request, a missing secret) is red, never green.
#
# The log names the commit, the file and the line number. It never prints the line or the match.
set -uo pipefail

OWN="terz"   # this product's own name is allowed

list=${PRIVACY_PATTERNS:-}
P=$(printf '%s\n' "$list" | sed -n 1p)
PCS=$(printf '%s\n' "$list" | sed -n 2p)
if [ -z "$P" ]; then
  echo "privacy: no pattern list (secret missing or not available to this run). Failing closed." >&2
  exit 1
fi

# A list that does not parse must fail the run, not match nothing.
for list_line in "$P" "$PCS"; do
  [ -n "$list_line" ] || continue
  printf '' | grep -qE -- "$list_line"
  [ $? -le 1 ] || { echo "privacy: pattern list does not parse. Failing closed." >&2; exit 1; }
done

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# stdin: text, one line per entry. stdout: the line numbers (1-based) that match, after removing
# the allowed company name and dropping matches of this product's own name.
matching_lines() {
  sed -e 's/RADLAB LLC//g' > "$work/text"
  : > "$work/hits"
  local rc
  grep -noiE -- "$P" "$work/text" >> "$work/hits"; rc=$?
  [ "$rc" -le 1 ] || { : > "$work/error"; return; }
  if [ -n "$PCS" ]; then
    grep -noE -- "$PCS" "$work/text" >> "$work/hits"; rc=$?
    [ "$rc" -le 1 ] || { : > "$work/error"; return; }
  fi
  awk -F: -v own="$OWN" '{ tok = tolower(substr($0, index($0, ":") + 1)); if (tok != own) print $1 }' \
    "$work/hits" | sort -un
}

status=0
count=0
while read -r c; do
  [ -n "$c" ] || continue
  count=$((count + 1))
  short=${c:0:8}
  git cat-file -e "$c^{commit}" 2>/dev/null || { echo "privacy: commit $short not found. Failing closed." >&2; exit 1; }

  for n in $(git log -1 --format=%B "$c" | matching_lines); do
    echo "privacy: commit $short, message line $n" >&2
    status=1
  done

  # Merge commits: message only, their content is already checked.
  [ "$(git rev-list --parents -n1 "$c" | wc -w)" -le 2 ] || continue

  # Added lines, with the file and the line number each one has in the new file, plus the name of
  # every file the commit adds. A rename counts as a new file, so it is read in full.
  git show --format= --no-color --no-ext-diff --no-renames -U0 "$c" | awk -v meta="$work/meta" -v text="$work/added" '
    BEGIN { printf "" > meta; printf "" > text }
    /^\+\+\+ \/dev\/null$/ { next }
    /^\+\+\+ / { f = substr($0, 5); sub(/^b\//, "", f); print "a file name (not shown)" > meta; print f > text; next }
    /^@@ / { split($3, a, ","); line = substr(a[1], 2) + 0; next }
    /^\+/ { print f ":" line > meta; print substr($0, 2) > text; line++ }
  '
  for n in $(matching_lines < "$work/added"); do
    echo "privacy: commit $short, $(sed -n "${n}p" "$work/meta")" >&2
    status=1
  done
done

# matching_lines runs in a subshell, so a grep failure there is reported through this file.
if [ -e "$work/error" ]; then
  echo "privacy: a pattern search failed. Failing closed." >&2
  exit 1
fi
if [ "$count" -eq 0 ]; then
  echo "privacy: no commits to check." >&2
fi
[ "$status" -eq 0 ] && echo "privacy: $count commit(s) clean."
exit "$status"
