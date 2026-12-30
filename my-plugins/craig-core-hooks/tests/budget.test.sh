#!/usr/bin/env bash
# Tests for tests/budget.ts, the context budget check: the real budget passes,
# and a broken budget file fails with a message naming what is wrong. Needs bun.
# Exits non-zero on any failure.
set -u

PLUGIN="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CHECK="$PLUGIN/tests/budget.ts"

PASS=0
FAIL=0
ok() { PASS=$((PASS + 1)); echo "ok   $1"; }
bad() { FAIL=$((FAIL + 1)); echo "FAIL $1"; }

FIX=$(mktemp -d "${TMPDIR:-/tmp}/craig-core-budget-test.XXXXXX")
trap 'rm -rf "$FIX"' EXIT

# expect_fail NAME JSON NEEDLE: the check exits 1 and prints NEEDLE.
expect_fail() {
  printf '%s\n' "$2" >"$FIX/$1.json"
  out=$(bun "$CHECK" "$FIX/$1.json" 2>&1)
  rc=$?
  if [ "$rc" -eq 1 ] && printf '%s' "$out" | grep -qF -- "$3"; then
    ok "$1 fails: $3"
  else
    bad "$1: rc=$rc, wanted 1 and \"$3\" in: $out"
  fi
}

out=$(bun "$CHECK" 2>&1)
rc=$?
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -qF 'budget: every component is within its budget'; then
  ok "the real budget passes"
else
  bad "the real budget: rc=$rc: $out"
fi
for needle in 'main      base' 'subagent  +code' 'subagent  +typescript' 'subagent  +hugo' 'worst case'; do
  if printf '%s' "$out" | grep -qF -- "$needle"; then ok "the table shows \"$needle\""; else bad "the table lacks \"$needle\""; fi
done

BIG=99999
TYPES='"git": { "main": '$BIG', "subagent": '$BIG' }, "code": { "main": '$BIG', "subagent": '$BIG' }, "typescript": { "main": '$BIG', "subagent": '$BIG' }, "hugo": { "main": '$BIG', "subagent": '$BIG' }'
expect_fail string '{ "base": { "main": "lots", "subagent": '$BIG' }, "types": { '"$TYPES"' } }' 'base.main in'
expect_fail negative '{ "base": { "main": -1, "subagent": '$BIG' }, "types": { '"$TYPES"' } }' 'a limit is a whole number of characters, 0 or more'
expect_fail fraction '{ "base": { "main": '$BIG', "subagent": 1.5 }, "types": { '"$TYPES"' } }' 'base.subagent in'
expect_fail type-string '{ "base": { "main": '$BIG', "subagent": '$BIG' }, "types": { "git": { "main": "1", "subagent": '$BIG' }, "code": { "main": '$BIG', "subagent": '$BIG' } } }' 'types.git.main in'
expect_fail missing-type '{ "base": { "main": '$BIG', "subagent": '$BIG' }, "types": { "git": { "main": '$BIG', "subagent": '$BIG' } } }' 'Add "code": { "main": N, "subagent": N } under "types"'
expect_fail unknown-type '{ "base": { "main": '$BIG', "subagent": '$BIG' }, "types": { '"$TYPES"', "rust": { "main": 1, "subagent": 1 } } }' 'budget for "rust", which is not a project type'
expect_fail missing-base '{ "types": { '"$TYPES"' } }' 'has no "base" object'
expect_fail over '{ "base": { "main": 10, "subagent": '$BIG' }, "types": { '"$TYPES"' } }' 'main base:'

echo
echo "passed=$PASS failed=$FAIL"
[ "$FAIL" -eq 0 ]
