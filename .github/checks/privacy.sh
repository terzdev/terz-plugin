#!/usr/bin/env bash
# Privacy check. For each commit given on stdin (one SHA per line), reads the message, the name of
# every file the commit adds or changes, and the lines it adds. Fails if any of them matches the
# private pattern list.
#
# The list never lives in this repository: it comes from the PRIVACY_PATTERNS secret. Line 1 is
# matched without case, line 2 (may be empty) with case. With no list the check fails, so a run
# that cannot see the secret (a fork's pull request, a missing secret) is red, never green.
#
# The log names the commit and a place (message line, file number, line number). It never prints
# matched text, a line, or the name of a file. Anything this script cannot read is a failure.
set -uo pipefail

OWN="terz"   # this product's own name is allowed

fail() { echo "privacy: $1 Failing closed." >&2; exit 1; }

# Read git's output in its default form only: no system or user config, and the diff settings the
# parser below depends on pinned.
export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null
G=(git -c diff.interHunkContext=0 -c diff.outputIndicatorNew=+ -c diff.outputIndicatorOld=- \
  -c diff.outputIndicatorContext=' ' -c diff.noprefix=false -c diff.mnemonicPrefix=false -c core.quotePath=true)

list=${PRIVACY_PATTERNS:-}
[ "$(printf '%s\n' "$list" | sed -n '3,$p' | grep -c .)" -eq 0 ] || fail "pattern list has more than two lines."
P=$(printf '%s\n' "$list" | sed -n 1p)
PCS=$(printf '%s\n' "$list" | sed -n 2p)
[ -n "$P" ] || fail "no pattern list (secret missing or not available to this run)."

# A list that does not parse must fail the run, not match nothing. grep's own message is dropped.
for list_line in "$P" "$PCS"; do
  [ -n "$list_line" ] || continue
  printf '' | grep -qE -- "$list_line" 2>/dev/null
  [ $? -le 1 ] || fail "pattern list does not parse."
done

work=$(mktemp -d) || fail "no temporary directory."
trap 'rm -rf "$work"' EXIT

# $1: a text file. Prints the line numbers (1-based) that match, after removing the allowed company
# name and dropping matches of this product's own name. Returns 1 if a search fails.
matching_lines() {
  sed -e 's/RADLAB LLC//g' "$1" > "$work/text" || return 1
  : > "$work/hits"
  local rc
  grep -noiE -- "$P" "$work/text" >> "$work/hits" 2>/dev/null; rc=$?
  [ "$rc" -le 1 ] || return 1
  if [ -n "$PCS" ]; then
    grep -noE -- "$PCS" "$work/text" >> "$work/hits" 2>/dev/null; rc=$?
    [ "$rc" -le 1 ] || return 1
  fi
  awk -F: -v own="$OWN" '{ tok = tolower(substr($0, index($0, ":") + 1)); if (tok != own) print $1 }' \
    "$work/hits" | sort -un > "$work/lines" || return 1
  cat "$work/lines"
}

status=0
count=0
rc=0
while read -r c; do
  [ -n "$c" ] || continue
  count=$((count + 1))
  short=${c:0:8}
  git cat-file -e "$c^{commit}" 2>/dev/null || fail "commit $short not found."

  # Main keeps a linear history, so a merge commit has no business here, and the changes a merge
  # makes on its own would otherwise go unread.
  parents=$(git rev-list --parents -n1 "$c") || fail "cannot read commit $short."
  [ "$(printf '%s\n' "$parents" | wc -w)" -le 2 ] || { echo "privacy: commit $short is a merge commit (not allowed)" >&2; status=1; continue; }

  # The message.
  git log -1 --format=%B "$c" > "$work/message" || fail "cannot read the message of $short."
  matching_lines "$work/message" > "$work/found" || fail "a pattern search failed."
  while read -r n; do echo "privacy: commit $short, message line $n" >&2; status=1; done < "$work/found"

  # File names, read NUL-separated so no quoting changes them. Files are reported by number (a name
  # holding a newline counts as two, so its number can be off; the check still fails).
  "${G[@]}" diff-tree -r --root --no-commit-id --no-renames --name-only --diff-filter=d -z "$c" > "$work/names0" \
    || fail "cannot list the files of $short."
  tr '\0' '\n' < "$work/names0" > "$work/names" || fail "cannot read the file names of $short."
  matching_lines "$work/names" > "$work/found" || fail "a pattern search failed."
  while read -r n; do echo "privacy: commit $short, file $n, its name" >&2; status=1; done < "$work/found"

  # Binary content cannot be read line by line, so it is not accepted.
  "${G[@]}" diff-tree -r --root --no-commit-id --no-renames --numstat --diff-filter=d "$c" > "$work/numstat" \
    || fail "cannot read the changes of $short."
  grep -q $'^-\t-\t' "$work/numstat"; rc=$?
  [ "$rc" -le 1 ] || fail "cannot read the changes of $short."
  if [ "$rc" -eq 0 ]; then
    echo "privacy: commit $short adds binary content (not allowed)" >&2
    status=1
  fi

  # Added lines. File headers are only read between hunks; inside a hunk the header's line count
  # says how many added lines follow, so content can never pass for a header.
  "${G[@]}" diff-tree -p -r --root --no-commit-id --no-renames --no-color --no-ext-diff -U0 --diff-filter=d "$c" \
    > "$work/diff" || fail "cannot read the changes of $short."
  awk -v meta="$work/meta" -v text="$work/added" '
    BEGIN { printf "" > meta; printf "" > text; file = 0; left = 0 }
    left > 0 {
      if (substr($0, 1, 1) == "+") { print file ":" line > meta; print substr($0, 2) > text; line++; left-- }
      next
    }
    /^diff --git / { file++; next }
    /^@@ / {
      split($3, a, ","); line = substr(a[1], 2) + 0
      left = (a[2] == "") ? 1 : a[2] + 0
      next
    }
  ' "$work/diff" || fail "cannot parse the changes of $short."
  matching_lines "$work/added" > "$work/found" || fail "a pattern search failed."
  while read -r n; do
    where=$(sed -n "${n}p" "$work/meta") || fail "cannot read the changes of $short."
    echo "privacy: commit $short, file ${where%%:*}, line ${where#*:}" >&2
    status=1
  done < "$work/found"
done

[ "$count" -gt 0 ] || echo "privacy: no commits to check." >&2
[ "$status" -eq 0 ] && echo "privacy: $count commit(s) clean."
exit "$status"
