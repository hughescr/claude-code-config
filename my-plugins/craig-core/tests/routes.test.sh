#!/usr/bin/env bash
# Structural checks for the route agents: the module's route list
# (ROUTE_AGENTS in hooks/loadout.ts, which the route-and-effort check in
# hooks/register.ts uses) agrees with the agent files and with the routing
# table in instructions/ROUTING.md, and hooks.json runs no command hook on
# Agent calls (the module checks them). The check's own cases are in
# tests/route-effort.test.ts. Needs jq. Exits non-zero on any failure.
#
# ROUTES_PLUGIN and ROUTES_REPO_AGENTS point the checks at other copies; the
# last section uses them to prove that known breakages fail.
set -u

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLUGIN="${ROUTES_PLUGIN:-$(cd "$HERE/.." && pwd)}"
# The repository-level agents/ beside my-plugins/, which holds the local
# cross-family agents; absent for a standalone copy of the plugin.
REPO_AGENTS="${ROUTES_REPO_AGENTS:-$PLUGIN/../../agents}"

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

# The module's route list, one name per line.
ROUTES=$(awk '/^export const ROUTE_AGENTS/ { on = 1; next } on && /^\]/ { exit } on' "$PLUGIN/hooks/loadout.ts" |
  sed -n "s/^ *'\([^']*\)',\{0,1\}$/\1/p")
count=$(printf '%s\n' "$ROUTES" | grep -c .)
if [ "$count" -ge 4 ]; then ok "ROUTE_AGENTS has $count routes"; else bad "ROUTE_AGENTS could not be read ($count found)"; fi

# The routing table alone: from "## Routing table" to the pairing section.
# Each row's first column starts with the route's name in backticks.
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
  if in_list "$r" "$ROUTES"; then ok "routing row $r is in ROUTE_AGENTS"; else bad "routing row $r is not in ROUTE_AGENTS"; fi
done <<<"$ROWS"

# check_agent LABEL FILE FULLNAME: a route agent pins model and no effort and
# is in the route list; any other agent pins both model and effort.
check_agent() {
  local label="$1" f="$2" full="$3" model effort
  model=$(frontmatter "$f" model)
  effort=$(frontmatter "$f" effort)
  if in_list "$full" "$ROUTES"; then
    if [ -n "$model" ] && [ -z "$effort" ]; then ok "$label route agent $full pins model only"; else bad "$label route agent $full: model='$model' effort='$effort'"; fi
  else
    if [ -n "$model" ] && [ -n "$effort" ]; then ok "$label capability agent $full pins model and effort"; else bad "$label agent $full is no route and does not pin both: model='$model' effort='$effort'"; fi
  fi
}

# craig-core's agent files, by their frontmatter name (namespaced
# craig-core:<name>), which must match the file name.
PLUGIN_AGENTS=
for f in "$PLUGIN"/agents/*.md; do
  [ -e "$f" ] || continue
  name=$(frontmatter "$f" name)
  if [ "$name" = "$(basename "$f" .md)" ]; then ok "plugin agent $name: name matches its file"; else bad "plugin agent $(basename "$f"): frontmatter name '$name'"; fi
  PLUGIN_AGENTS="$PLUGIN_AGENTS
craig-core:$name"
  check_agent plugin "$f" "craig-core:$name"
done

# The local cross-family agents (gpt-*, deepseek-*), by frontmatter name.
LOCAL_AGENTS=
if [ -d "$REPO_AGENTS" ]; then
  for f in "$REPO_AGENTS"/gpt-*.md "$REPO_AGENTS"/deepseek-*.md; do
    [ -e "$f" ] || continue
    name=$(frontmatter "$f" name)
    if [ "$name" = "$(basename "$f" .md)" ]; then ok "local agent $name: name matches its file"; else bad "local agent $(basename "$f"): frontmatter name '$name'"; fi
    LOCAL_AGENTS="$LOCAL_AGENTS
$name"
    check_agent local "$f" "$name"
  done
else
  ok "no repository-level agents/ (a standalone plugin): local cross-family agents not checked"
fi

# Every route has its agent: craig-core routes in the plugin; the others in
# the repository-level agents/, when that folder is here.
while IFS= read -r r; do
  [ -n "$r" ] || continue
  case $r in
    craig-core:*)
      if in_list "$r" "$PLUGIN_AGENTS"; then ok "route $r has a plugin agent"; else bad "route $r has no plugin agent file"; fi
      ;;
    *)
      if [ ! -d "$REPO_AGENTS" ]; then
        :
      elif in_list "$r" "$LOCAL_AGENTS"; then
        ok "route $r has a local agent"
      else
        bad "route $r has no agent file in $REPO_AGENTS"
      fi
      ;;
  esac
done <<<"$ROUTES"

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
  # fresh: a copy of what these checks read, the plugin's and the local agents.
  fresh() {
    rm -rf "$P" "$A"
    mkdir -p "$P/hooks" "$P/instructions" "$A"
    cp -R "$PLUGIN/agents" "$P/agents"
    cp "$PLUGIN/hooks/loadout.ts" "$PLUGIN/hooks/hooks.json" "$P/hooks/"
    cp "$PLUGIN/instructions/ROUTING.md" "$P/instructions/"
    if [ -d "$REPO_AGENTS" ]; then cp "$REPO_AGENTS"/*.md "$A/"; fi
  }
  inner() { ROUTES_INNER=1 ROUTES_QUIET=1 ROUTES_PLUGIN="$P" ROUTES_REPO_AGENTS="$A" bash "$HERE/routes.test.sh" >/dev/null 2>&1; }
  # broken LABEL EDIT: run EDIT on a fresh copy, then expect the checks to fail.
  broken() {
    fresh
    eval "$2"
    if inner; then bad "breakage not caught: $1"; else ok "breakage caught: $1"; fi
  }
  fresh
  if inner; then ok "a clean copy passes, so a failing copy shows its breakage"; else bad "a clean copy fails, so the breakage checks prove nothing"; fi
  broken "a routing row removed, its pairing row kept" \
    'grep -v "^| \`craig-core:haiku\` @ \`xhigh\` (also" "$P/instructions/ROUTING.md" >"$P/r" && mv "$P/r" "$P/instructions/ROUTING.md"'
  broken "a routing row for a route not in the list" \
    'awk "{print} /^\| \`deepseek-v4-pro\` @ /{print \"| \`gpt-extra\` @ \`low\` | x |\"}" "$P/instructions/ROUTING.md" >"$P/r" && mv "$P/r" "$P/instructions/ROUTING.md"'
  broken "a local cross-family agent that is no route" \
    'printf -- "---\nname: gpt-example\nmodel: example\n---\nx\n" >"$A/gpt-example.md"'
  broken "a local route agent that pins effort" \
    'printf "effort: high\n" | awk "NR==FNR{e=\$0;next} FNR==2{print e} {print}" - "$A/gpt-sol.md" >"$A/x" && mv "$A/x" "$A/gpt-sol.md"'
  broken "a local route agent whose frontmatter name differs" \
    'sed "s/^name: gpt-luna$/name: gpt-moon/" "$A/gpt-luna.md" >"$A/x" && mv "$A/x" "$A/gpt-luna.md"'
  broken "a route with no local agent file" 'rm "$A/deepseek-flash.md"'
  broken "a route with no plugin agent file" 'rm "$P/agents/fable.md"'
fi

echo
echo "passed=$PASS failed=$FAIL"
[ "$FAIL" -eq 0 ]
