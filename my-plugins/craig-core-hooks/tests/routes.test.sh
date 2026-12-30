#!/usr/bin/env bash
# Structural checks for the routes: the module's two route lists
# (CLAUDE_MODELS and CROSS_FAMILY_AGENTS in hooks/loadout.ts; the check of
# Agent calls in hooks/register.ts uses the second) agree with the routing
# table in instructions/ROUTING.md and with the local agent files, craig-core's
# own agents pin what they should, and hooks.json runs no command hook on
# Agent calls (the module checks them). The check's own cases are in
# tests/route-effort.test.ts. Needs jq. Exits non-zero on any failure.
#
# ROUTES_PLUGIN, ROUTES_REPO_AGENTS and ROUTES_CORE_AGENTS point the checks at
# other copies; the last section uses them to prove that known breakages fail.
set -u

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLUGIN="${ROUTES_PLUGIN:-$(cd "$HERE/.." && pwd)}"
# The repository-level agents/ beside my-plugins/, which holds the local
# cross-family agents; absent for a standalone copy of the plugin.
REPO_AGENTS="${ROUTES_REPO_AGENTS:-$PLUGIN/../../agents}"
# The agents of the craig-core plugin, which are no routes; absent likewise.
CORE_AGENTS="${ROUTES_CORE_AGENTS:-$PLUGIN/../craig-core/agents}"

PASS=0
FAIL=0
ok() { PASS=$((PASS + 1)); [ -n "${ROUTES_QUIET:-}" ] || echo "ok   $1"; }
bad() { FAIL=$((FAIL + 1)); echo "FAIL $1"; }

# frontmatter FILE KEY: the value of KEY in FILE's frontmatter, if any.
frontmatter() {
  awk -v key="$2" 'NR == 1 && /^---$/ { on = 1; next } on && /^---$/ { exit } on && index($0, key ":") == 1 { sub(/^[^:]*:[ \t]*/, ""); print; exit }' "$1"
}
# in_list NAME LIST: NAME is one of LIST's lines, compared literally.
in_list() { printf '%s\n' "$2" | grep -Fxq -- "$1"; }
# module_list NAME: the strings of the one-line array NAME in loadout.ts, one per line.
module_list() {
  sed -n "s/^export const $1: readonly string\[\] = \[\(.*\)\]$/\1/p" "$PLUGIN/hooks/loadout.ts" |
    tr ',' '\n' | sed -n "s/^ *'\([^']*\)' *$/\1/p"
}

MODELS=$(module_list CLAUDE_MODELS)
CROSS=$(module_list CROSS_FAMILY_AGENTS)
for list in CLAUDE_MODELS CROSS_FAMILY_AGENTS; do
  count=$(module_list "$list" | grep -c .)
  if [ "$count" -ge 2 ]; then ok "$list has $count routes"; else bad "$list could not be read ($count found)"; fi
done
ROUTES="$MODELS
$CROSS"

# The routing table alone: from "## Routing table" to the pairing section.
# Each row's first column starts with the route's name in backticks: the bare
# model of a Claude route, the agent name of a cross-family one.
ROWS=$(awk '/^## Routing table/ { on = 1; next } /^### Cross-family pairing/ { exit } on' "$PLUGIN/instructions/ROUTING.md" |
  sed -n 's/^| `\([^`]*\)` @ .*/\1/p')
rows=$(printf '%s\n' "$ROWS" | grep -c .)
if [ "$rows" -ge 4 ]; then ok "ROUTING.md's routing table has $rows rows"; else bad "ROUTING.md's routing table could not be read ($rows rows)"; fi
dups=$(printf '%s\n' "$ROWS" | sort | uniq -d)
if [ -z "$dups" ]; then ok "no route has two routing rows"; else bad "routes with two routing rows: $dups"; fi
while IFS= read -r r; do
  [ -n "$r" ] || continue
  if in_list "$r" "$ROWS"; then ok "route $r has a routing row"; else bad "route $r has no row in ROUTING.md's routing table"; fi
done <<<"$ROUTES"
while IFS= read -r r; do
  [ -n "$r" ] || continue
  if in_list "$r" "$ROUTES"; then ok "routing row $r is a route of the module"; else bad "routing row $r is in neither CLAUDE_MODELS nor CROSS_FAMILY_AGENTS"; fi
done <<<"$ROWS"

# check_name LABEL FILE: the frontmatter name matches the file name; sets name.
check_name() {
  name=$(frontmatter "$2" name)
  if [ "$name" = "$(basename "$2" .md)" ]; then ok "$1 agent $name: name matches its file"; else bad "$1 agent $(basename "$2"): frontmatter name '$name'"; fi
}

# The local cross-family agents (gpt-*, deepseek-*): each is a route, and pins
# its model and no effort.
LOCAL_AGENTS=
if [ -d "$REPO_AGENTS" ]; then
  for f in "$REPO_AGENTS"/gpt-*.md "$REPO_AGENTS"/deepseek-*.md; do
    [ -e "$f" ] || continue
    check_name local "$f"
    LOCAL_AGENTS="$LOCAL_AGENTS
$name"
    if in_list "$name" "$CROSS"; then ok "local agent $name is a route"; else bad "local agent $name is not in CROSS_FAMILY_AGENTS"; fi
    model=$(frontmatter "$f" model)
    effort=$(frontmatter "$f" effort)
    if [ -n "$model" ] && [ -z "$effort" ]; then ok "local agent $name pins model only"; else bad "local agent $name: model='$model' effort='$effort'"; fi
  done
  while IFS= read -r r; do
    [ -n "$r" ] || continue
    if in_list "$r" "$LOCAL_AGENTS"; then ok "route $r has a local agent"; else bad "route $r has no agent file in $REPO_AGENTS"; fi
  done <<<"$CROSS"
else
  ok "no repository-level agents/ (a standalone plugin): local cross-family agents not checked"
fi

# craig-core's own agents, which the module does not judge. worker pins
# neither model nor effort, because each call passes them; any other is a
# capability agent and pins both.
if [ -d "$CORE_AGENTS" ]; then
  for want in project-steward worker; do
    if [ -f "$CORE_AGENTS/$want.md" ]; then ok "craig-core has the agent $want"; else bad "craig-core has no agent $want"; fi
  done
  for f in "$CORE_AGENTS"/*.md; do
    [ -e "$f" ] || continue
    check_name craig-core "$f"
    model=$(frontmatter "$f" model)
    effort=$(frontmatter "$f" effort)
    if [ "$name" = worker ]; then
      if [ -z "$model" ] && [ -z "$effort" ]; then ok "craig-core agent worker pins neither model nor effort"; else bad "craig-core agent worker: model='$model' effort='$effort'"; fi
    elif [ -n "$model" ] && [ -n "$effort" ]; then
      ok "craig-core agent $name pins model and effort"
    else
      bad "craig-core agent $name does not pin both: model='$model' effort='$effort'"
    fi
  done
else
  ok "no craig-core plugin beside this one: its agents not checked"
fi

# No command hook runs on Agent calls: the module checks them in-process.
if jq -e '.modules == ["./register.ts"] and (.hooks.PreToolUse == null)' "$PLUGIN/hooks/hooks.json" >/dev/null; then
  ok "hooks.json loads the module and has no PreToolUse command hook"
else
  bad "hooks.json still has a PreToolUse hook, or no module"
fi
if [ ! -e "$PLUGIN/hooks/require-route-effort.sh" ]; then ok "the shell route check is gone"; else bad "hooks/require-route-effort.sh still exists"; fi

# Breakages that must fail: each runs these checks on a broken copy.
if [ -z "${ROUTES_INNER:-}" ]; then
  SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/routes-test.XXXXXX")
  trap 'rm -rf "$SCRATCH"' EXIT
  P="$SCRATCH/plugin"
  A="$SCRATCH/agents"
  C="$SCRATCH/core-agents"
  # fresh: a copy of what these checks read, the plugin's, the local agents
  # and craig-core's. A folder that is absent here stays absent in the copy.
  fresh() {
    rm -rf "$P" "$A" "$C"
    mkdir -p "$P/hooks" "$P/instructions"
    cp "$PLUGIN/hooks/loadout.ts" "$PLUGIN/hooks/hooks.json" "$P/hooks/"
    cp "$PLUGIN/instructions/ROUTING.md" "$P/instructions/"
    if [ -d "$REPO_AGENTS" ]; then mkdir "$A" && cp "$REPO_AGENTS"/*.md "$A/"; fi
    if [ -d "$CORE_AGENTS" ]; then mkdir "$C" && cp "$CORE_AGENTS"/*.md "$C/"; fi
  }
  inner() { ROUTES_INNER=1 ROUTES_QUIET=1 ROUTES_PLUGIN="$P" ROUTES_REPO_AGENTS="$A" ROUTES_CORE_AGENTS="$C" bash "$HERE/routes.test.sh" 2>&1; }
  # broken LABEL EXPECTED EDIT: run EDIT on a fresh copy, then expect the
  # checks to fail with a line that holds EXPECTED.
  broken() {
    fresh
    eval "$3"
    if out=$(inner); then
      bad "breakage not caught: $1"
    elif printf '%s\n' "$out" | grep -F -- "FAIL" | grep -Fq -- "$2"; then
      ok "breakage caught: $1"
    else
      bad "breakage caught for another reason: $1: $(printf '%s\n' "$out" | grep FAIL | head -n 3)"
    fi
  }
  # pin FILE LINE: adds LINE to FILE's frontmatter.
  pin() { awk -v line="$2" 'NR == 2 { print line } { print }' "$1" >"$1.x" && mv "$1.x" "$1"; }
  fresh
  if out=$(inner); then ok "a clean copy passes, so a failing copy shows its breakage"; else bad "a clean copy fails, so the breakage checks prove nothing"; fi
  broken "a routing row removed, its pairing row kept" "route haiku has no row" \
    'grep -v "^| \`haiku\` @ \`xhigh\` (also" "$P/instructions/ROUTING.md" >"$P/r" && mv "$P/r" "$P/instructions/ROUTING.md"'
  broken "a routing row for a route not in the lists" "routing row gpt-extra is in neither" \
    'awk "{print} /^\| \`deepseek-flash\` @ /{print \"| \`gpt-extra\` @ \`low\` | x |\"}" "$P/instructions/ROUTING.md" >"$P/r" && mv "$P/r" "$P/instructions/ROUTING.md"'
  broken "a routing row that still has the old craig-core: prefix" "routing row craig-core:opus is in neither" \
    'sed "s/^| \`opus\` @/| \`craig-core:opus\` @/" "$P/instructions/ROUTING.md" >"$P/r" && mv "$P/r" "$P/instructions/ROUTING.md"'
  broken "a Claude model missing from the module" "routing row fable is in neither" \
    'sed "/^export const CLAUDE_MODELS/s/, .fable.//" "$P/hooks/loadout.ts" >"$P/r" && mv "$P/r" "$P/hooks/loadout.ts"'
  if [ -d "$REPO_AGENTS" ]; then
    broken "a local cross-family agent that is no route" "gpt-example is not in CROSS_FAMILY_AGENTS" \
      'printf -- "---\nname: gpt-example\nmodel: example\n---\nx\n" >"$A/gpt-example.md"'
    broken "a local route agent that pins effort" "local agent gpt-sol: model=" 'pin "$A/gpt-sol.md" "effort: high"'
    broken "a local route agent whose frontmatter name differs" "frontmatter name 'gpt-moon'" \
      'sed "s/^name: gpt-luna$/name: gpt-moon/" "$A/gpt-luna.md" >"$A/x" && mv "$A/x" "$A/gpt-luna.md"'
    broken "a route with no local agent file" "route deepseek-flash has no agent file" 'rm "$A/deepseek-flash.md"'
  fi
  if [ -d "$CORE_AGENTS" ]; then
    broken "a worker that pins its model" "craig-core agent worker: model='opus'" 'pin "$C/worker.md" "model: opus"'
    broken "a worker that pins its effort" "craig-core agent worker: model='' effort='high'" 'pin "$C/worker.md" "effort: high"'
    broken "a project-steward that pins no effort" "craig-core agent project-steward does not pin both" \
      'grep -v "^effort:" "$C/project-steward.md" >"$C/x" && mv "$C/x" "$C/project-steward.md"'
    broken "no worker agent" "craig-core has no agent worker" 'rm "$C/worker.md"'
  fi
fi

echo
echo "passed=$PASS failed=$FAIL"
[ "$FAIL" -eq 0 ]
