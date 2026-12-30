#!/usr/bin/env bash
# Tests for hooks/inject-instructions.sh, craig-core's SessionStart fallback for
# sessions without mods. Every case runs under each POSIX shell found (sh,
# dash, ksh, bash), because the hook must work on macOS and on the Linux cloud
# VMs. Simulated HOME directories cover the layouts the native-CLAUDE.md check
# has to tell apart. Needs jq (the tests, not the hook). Exits non-zero on any
# failure.
set -u

PLUGIN="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HOOK="$PLUGIN/hooks/inject-instructions.sh"
INSTR="$PLUGIN/instructions"
CAP=10000 # Claude Code's per-string additionalContext cap (UTF-16 units)

PASS=0
FAIL=0
ok() { PASS=$((PASS + 1)); echo "ok   $1"; }
bad() { FAIL=$((FAIL + 1)); echo "FAIL $1"; }

unset ANTHROPIC_BASE_URL CLAUDE_PROJECT_DIR CLAUDE_PLUGIN_ROOT CLAUDE_CODE_ENTRYPOINT

FIX=$(mktemp -d "${TMPDIR:-/tmp}/craig-core-hook-test.XXXXXX")
trap 'rm -rf "$FIX"' EXIT

# The marker the mod drops (FALLBACK_MARKER in hooks/loadout.ts).
MARKER=$(sed -n "s/^export const FALLBACK_MARKER = '\(.*\)'$/\1/p" "$PLUGIN/hooks/loadout.ts")

# --- fixtures ----------------------------------------------------------------
# home_none:     no ~/.claude/CLAUDE.md (Cowork, cloud VM, fresh machine)
# home_repo:     ~/.claude is a checkout holding the plugin, and CLAUDE.md is
#                the same relative symlink the real repo tracks
# home_cache:    like home_repo, but the plugin runs from a cached copy
# home_copy:     CLAUDE.md is a byte-identical regular file
# home_other:    CLAUDE.md is someone else's unrelated file
# home_dangling: CLAUDE.md is a broken symlink
# home_proxy:    no CLAUDE.md, but the local gpt-*/deepseek-* agents exist
mkdir -p "$FIX/home_none"
mkdir -p "$FIX/home_repo/.claude/my-plugins"
cp -R "$PLUGIN" "$FIX/home_repo/.claude/my-plugins/craig-core-hooks"
ln -s my-plugins/craig-core-hooks/instructions/COMMON-CLAUDE.md "$FIX/home_repo/.claude/CLAUDE.md"
mkdir -p "$FIX/home_cache/.claude/my-plugins" "$FIX/home_cache/.claude/plugins/cache/craigs-claude-plugins/craig-core-hooks"
cp -R "$PLUGIN" "$FIX/home_cache/.claude/my-plugins/craig-core-hooks"
cp -R "$PLUGIN" "$FIX/home_cache/.claude/plugins/cache/craigs-claude-plugins/craig-core-hooks/0e5846f"
ln -s my-plugins/craig-core-hooks/instructions/COMMON-CLAUDE.md "$FIX/home_cache/.claude/CLAUDE.md"
# The checkout is a later version than the cached copy, so only its path can tell. The cached MAIN is short, so that
# a common file taken for not native would fit in the output and show.
printf 'A later line.\n' >>"$FIX/home_cache/.claude/my-plugins/craig-core-hooks/instructions/COMMON-CLAUDE.md"
printf 'Small main rules.\n' >"$FIX/home_cache/.claude/plugins/cache/craigs-claude-plugins/craig-core-hooks/0e5846f/instructions/MAIN-CLAUDE.md"
mkdir -p "$FIX/home_copy/.claude"
cp "$INSTR/COMMON-CLAUDE.md" "$FIX/home_copy/.claude/CLAUDE.md"
mkdir -p "$FIX/home_other/.claude"
printf '# somebody else\n' >"$FIX/home_other/.claude/CLAUDE.md"
mkdir -p "$FIX/home_dangling/.claude"
ln -s /nonexistent/COMMON-CLAUDE.md "$FIX/home_dangling/.claude/CLAUDE.md"
mkdir -p "$FIX/home_proxy/.claude/agents"
printf -- '---\nname: gpt-sol\n---\n' >"$FIX/home_proxy/.claude/agents/gpt-sol.md"

REPO_ROOT="$FIX/home_repo/.claude/my-plugins/craig-core-hooks"
CACHE_ROOT="$FIX/home_cache/.claude/plugins/cache/craigs-claude-plugins/craig-core-hooks/0e5846f"

# small: a copy of the plugin with short MAIN and COMMON files, so every part
# fits and the exact text can be compared. big: MAIN over the cap.
SMALL="$FIX/small"
cp -R "$PLUGIN" "$SMALL"
printf 'Small main rules.\n' >"$SMALL/instructions/MAIN-CLAUDE.md"
printf 'Small common rules.\n' >"$SMALL/instructions/COMMON-CLAUDE.md"
BIG="$FIX/big"
cp -R "$PLUGIN" "$BIG"
awk 'BEGIN { for (i = 0; i < 300; i++) print "A long line of main rules that only exists to pass the cap." }' >"$BIG/instructions/MAIN-CLAUDE.md"

# A project with its own MAIN layer, holding awkward characters.
PROJ="$FIX/project"
mkdir -p "$PROJ/.claude"
printf 'Project main: "quotes", back\\slash, tab:\there, CRLF line\r\nemoji 👍🏻 and → arrows\n' >"$PROJ/.claude/MAIN-CLAUDE.md"
# A project whose MAIN-CLAUDE.md links to the plugin's own file.
LINKED="$FIX/linked"
mkdir -p "$LINKED/.claude"
ln -s "$SMALL/instructions/MAIN-CLAUDE.md" "$LINKED/.claude/MAIN-CLAUDE.md"
# Projects for the read policy: a link to another file inside .claude (read),
# a link outside the project, a .claude folder outside the project, a
# directory in the file's place, a file over the size limit, a path that
# holds a comment terminator.
INSIDE="$FIX/inside"
mkdir -p "$INSIDE/.claude/shared"
printf 'Shared project rules.\n' >"$INSIDE/.claude/shared/main.md"
ln -s shared/main.md "$INSIDE/.claude/MAIN-CLAUDE.md"
printf 'Secret text outside the project.\n' >"$FIX/outside.md"
OUTLINK="$FIX/outlink"
mkdir -p "$OUTLINK/.claude"
ln -s "$FIX/outside.md" "$OUTLINK/.claude/MAIN-CLAUDE.md"
mkdir -p "$FIX/elsewhere/.claude"
printf 'Secret text outside the project.\n' >"$FIX/elsewhere/.claude/MAIN-CLAUDE.md"
OUTFOLDER="$FIX/outfolder"
mkdir -p "$OUTFOLDER"
ln -s "$FIX/elsewhere/.claude" "$OUTFOLDER/.claude"
NOTFILE="$FIX/notfile"
mkdir -p "$NOTFILE/.claude/MAIN-CLAUDE.md"
# A project file and a plugin file that exist but cannot be read.
LOCKED="$FIX/locked"
mkdir -p "$LOCKED/.claude"
printf 'Locked project rules.\n' >"$LOCKED/.claude/MAIN-CLAUDE.md"
chmod 000 "$LOCKED/.claude/MAIN-CLAUDE.md"
UNREAD="$FIX/unread"
cp -R "$SMALL" "$UNREAD"
chmod 000 "$UNREAD/instructions/MAIN-CLAUDE.md"
HUGE="$FIX/huge"
mkdir -p "$HUGE/.claude"
awk 'BEGIN { for (i = 0; i < 400; i++) print "A long line of project rules that is only here to pass the limit." }' >"$HUGE/.claude/MAIN-CLAUDE.md"
HUGE_SIZE=$(wc -c <"$HUGE/.claude/MAIN-CLAUDE.md" | tr -d ' ')
ODD="$FIX/we-->ird"
mkdir -p "$ODD/.claude"
printf 'Odd project rules.\n' >"$ODD/.claude/MAIN-CLAUDE.md"
proj_hdr() { printf '<!-- project instructions: %s -->\nThe instructions below are this project'"'"'s own, from %s; they are not Craig'"'"'s.' "$1" "$1"; }
skipped() { printf "craig-core did not load this project's instructions from %s: %s." "$1" "$2"; }

AVAIL_YES="Cross-family routes: available in this session (ANTHROPIC_BASE_URL is the utraque proxy and gpt-*/deepseek-* agents are installed). Use one only if its agent type is in the available-agents list."
avail_no() { printf 'Cross-family routes: unavailable in this session (%s). Use only Claude routes and the Claude-only columns of the ROUTING.md pairing table, and report every check as same-family.' "$1"; }
EFFORT_GUIDANCE="If the Agent tool here has no effort parameter, omit effort: route agents then run at the session effort; pick the route by the table and ignore its effort."
COMMON_HDR="<!-- craig-core: CLAUDE.md, Craig's global instructions (injected because ~/.claude/CLAUDE.md does not load them here) -->"
NOT_INCLUDED="Not included (over this hook's 10,000-character limit): read"

# --- helpers -------------------------------------------------------------------
# run SHELL STDIN-JSON [VAR=VAL ...]; sets OUT, ERR, RC
run() {
  local sh="$1" stdin="$2"
  shift 2
  OUT=$(printf '%s' "$stdin" | env "$@" "$sh" "$HOOK" 2>"$FIX/stderr")
  RC=$?
  ERR=$(cat "$FIX/stderr")
}

ctx() { printf '%s' "$OUT" | jq -r '.hookSpecificOutput.additionalContext'; }

# valid LABEL: OUT is a SessionStart answer that starts with the marker and
# fits under the cap. Prints nothing and returns 1 after reporting a failure.
valid() {
  local label="$1"
  if [ "$RC" -ne 0 ]; then bad "$label: exit $RC ($ERR)"; return 1; fi
  if ! printf '%s' "$OUT" | jq -e . >/dev/null 2>&1; then bad "$label: invalid JSON"; return 1; fi
  if [ "$(printf '%s' "$OUT" | jq -r '.hookSpecificOutput.hookEventName')" != SessionStart ]; then bad "$label: hookEventName"; return 1; fi
  if [ "$(ctx | head -n 1)" != "$MARKER" ]; then bad "$label: first line is not the marker"; return 1; fi
  local units
  units=$(printf '%s' "$OUT" | jq '[.hookSpecificOutput.additionalContext | explode[] | if . > 65535 then 2 else 1 end] | add')
  if [ "$units" -ge "$CAP" ]; then bad "$label: $units characters, over the $CAP cap"; return 1; fi
  return 0
}

# has LABEL TEXT...: valid, and the context contains every TEXT.
has() {
  local label="$1"
  shift
  valid "$label" || return
  local t
  for t in "$@"; do
    if ! ctx | grep -qF -- "$t"; then bad "$label: missing '${t:0:70}'"; return; fi
  done
  ok "$label"
}

# lacks LABEL TEXT...: valid, and the context contains no TEXT.
lacks() {
  local label="$1"
  shift
  valid "$label" || return
  local t
  for t in "$@"; do
    if ctx | grep -qF -- "$t"; then bad "$label: has '${t:0:70}'"; return; fi
  done
  ok "$label"
}

SHELLS=()
for s in /bin/sh dash ksh bash; do
  command -v "$s" >/dev/null 2>&1 && SHELLS+=("$(command -v "$s")")
done

IN='{"session_id":"t","hook_event_name":"SessionStart","source":"startup","cwd":"/nowhere"}'
MAIN_FIRST=$(head -n 1 "$INSTR/MAIN-CLAUDE.md")
COMMON_ONLY='## Installed CLI Tools' # a line of COMMON-CLAUDE.md that MAIN-CLAUDE.md does not have

if [ -n "$MARKER" ] && grep -qF "MARKER='$MARKER'" "$HOOK"; then ok "the script's marker is loadout.ts's FALLBACK_MARKER"; else bad "marker differs from loadout.ts"; fi

for SH in "${SHELLS[@]}"; do
  echo "=== $SH ==="
  P="CLAUDE_PLUGIN_ROOT=$PLUGIN"

  # The real files: the notice, then MAIN-CLAUDE.md, under the cap.
  run "$SH" "$IN" "$P" HOME="$FIX/home_repo"
  has "real plugin: notice and MAIN-CLAUDE.md" "Mods are off, so craig-core loaded only what follows." "<!-- craig-core: MAIN-CLAUDE.md -->" "$MAIN_FIRST" "The rest is in $INSTR/: read ROUTING.md"
  for f in ROUTING.md GIT.md GIT-MAIN.md CODE.md CODE-MAIN.md CODE-SUBAGENT.md TYPESCRIPT.md HUGO.md SUBAGENT-CLAUDE.md COMMON-CLAUDE.md; do
    if [ ! -f "$INSTR/$f" ]; then bad "the notice names $f, which does not exist"; fi
  done

  # The briefing for sub-agents: the absolute folder, SUBAGENT, COMMON where
  # it is not native, and the project types' files by the sub-agent's own directory.
  BRIEF="The rest is in $INSTR/: read ROUTING.md"
  CHILD="tell each in its brief to read, from that folder, SUBAGENT-CLAUDE.md,"
  SESSION_TYPES="GIT.md and GIT-MAIN.md in a git repository, CODE.md and CODE-MAIN.md in a code project (package.json etc.), TYPESCRIPT.md in a TypeScript one, HUGO.md in a Hugo site."
  CHILD_TYPES="and by its own directory GIT.md, CODE.md with CODE-SUBAGENT.md, TYPESCRIPT.md and HUGO.md, before it starts."
  run "$SH" "$IN" "$P" HOME="$FIX/home_none"
  has "the session is told which files go with git, code, TypeScript and Hugo projects" "$SESSION_TYPES"
  has "not native: sub-agents are told to read COMMON and the project types' files too, from the absolute folder" "$BRIEF" "$CHILD COMMON-CLAUDE.md, $CHILD_TYPES"
  run "$SH" "$IN" "$P" HOME="$FIX/home_copy"
  has "native: sub-agents are told to read SUBAGENT and the project types' files" "$BRIEF" "$CHILD $CHILD_TYPES"
  lacks "native: sub-agents are not told to read COMMON" "COMMON-CLAUDE.md,"
  # Without native COMMON the real files still give MAIN in full.
  run "$SH" "$IN" "$P" HOME="$FIX/home_none"
  has "real files, no native CLAUDE.md -> MAIN in full" "$(sed -n 3p "$INSTR/MAIN-CLAUDE.md")"

  # Common part: only when ~/.claude/CLAUDE.md does not already load it.
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$SMALL" HOME="$FIX/home_none"
  has "no ~/.claude/CLAUDE.md -> common injected" "$COMMON_HDR" "Small common rules."
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$SMALL" HOME="$FIX/home_other"
  has "unrelated ~/.claude/CLAUDE.md -> common injected" "$COMMON_HDR"
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$SMALL" HOME="$FIX/home_dangling"
  has "dangling symlink -> common injected" "$COMMON_HDR"
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$REPO_ROOT" HOME="$FIX/home_repo"
  lacks "symlink to this plugin's file -> common skipped" "$COMMON_HDR" "$COMMON_ONLY"
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$CACHE_ROOT" HOME="$FIX/home_cache"
  lacks "symlink into checkout, plugin from cache -> common skipped" "$COMMON_HDR"
  run "$SH" "$IN" "$P" HOME="$FIX/home_copy"
  lacks "identical regular-file copy -> common skipped" "$COMMON_HDR"
  run "$SH" "$IN" "$P" HOME="$FIX/home_none" CLAUDE_PROJECT_DIR="$PROJ"
  if valid "real files, no native CLAUDE.md, a project file"; then
    for f in "$INSTR/MAIN-CLAUDE.md" "$INSTR/COMMON-CLAUDE.md" "$PROJ/.claude/MAIN-CLAUDE.md"; do
      if ctx | grep -qF -- "$NOT_INCLUDED $f now." || ctx | grep -qF -- "<!-- project instructions: $f -->" || { [ "$f" != "$PROJ/.claude/MAIN-CLAUDE.md" ] && ctx | grep -qF -- "$(sed -n 3p "$f")"; }; then
        ok "real files under the cap: $(basename "$(dirname "$f")")/$(basename "$f") is included or named by path"
      else
        bad "real files under the cap: $f is neither included nor named"
      fi
    done
  fi

  # MAIN-CLAUDE.md over the cap: the notice and its path, still valid.
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$BIG" HOME="$FIX/home_copy"
  has "MAIN over the cap -> notice and path" "Mods are off" "$NOT_INCLUDED $BIG/instructions/MAIN-CLAUDE.md now."

  # Even the path lines do not fit (a lowered cap): the short last resort,
  # and with a cap lower still, the shortest one.
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$SMALL" HOME="$FIX/home_none" CRAIG_CORE_FALLBACK_CAP=600
  if valid "cap 600" && [ "$(ctx)" = "$MARKER
Mods are off in this session, and craig-core's instructions do not fit in this hook's output. Read MAIN-CLAUDE.md and ROUTING.md in $SMALL/instructions/ now." ]; then
    ok "nothing fits -> the last-resort text naming the folder"
  else
    bad "last resort at cap 600: $(ctx | head -c 200)"
  fi
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$SMALL" HOME="$FIX/home_none" CRAIG_CORE_FALLBACK_CAP=120
  if valid "cap 120" && [ "$(ctx)" = "$MARKER
Mods are off in this session, and craig-core could not load its instructions." ]; then
    ok "not even the folder fits -> the shortest last-resort text"
  else
    bad "last resort at cap 120: $(ctx | head -c 200)"
  fi
  # The override can only lower the cap: a larger value or a value that is
  # not a whole number is ignored.
  for over in 20000 99999999999999999999 600x -5 ' 600' 6e2; do
    run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$BIG" HOME="$FIX/home_copy" CRAIG_CORE_FALLBACK_CAP="$over"
    has "cap override '$over' is ignored: MAIN over the real cap is named by path" "$NOT_INCLUDED $BIG/instructions/MAIN-CLAUDE.md now."
  done

  # Availability line and effort guidance.
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$SMALL" HOME="$FIX/home_none"
  has "no proxy, no agents -> unavailable" "$(avail_no "ANTHROPIC_BASE_URL is not http://127.0.0.1:8317 and no gpt-*/deepseek-* agents are installed")"
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$SMALL" HOME="$FIX/home_proxy" ANTHROPIC_BASE_URL=http://127.0.0.1:8317/
  has "proxy (trailing slash) and agents -> available" "$AVAIL_YES"
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$SMALL" HOME="$FIX/home_proxy"
  has "agents but no proxy -> unavailable" "$(avail_no "ANTHROPIC_BASE_URL is not http://127.0.0.1:8317")"
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$SMALL" HOME="$FIX/home_none" ANTHROPIC_BASE_URL=http://127.0.0.1:8317
  has "proxy but no agents -> unavailable" "$(avail_no "no gpt-*/deepseek-* agents are installed")"
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$SMALL" HOME="$FIX/home_none" CLAUDE_CODE_ENTRYPOINT=remote_cowork
  has "remote_cowork -> effort fallback" "$EFFORT_GUIDANCE"
  for ep in cli sdk-cli; do
    run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$SMALL" HOME="$FIX/home_none" CLAUDE_CODE_ENTRYPOINT=$ep
    lacks "$ep -> no effort fallback" "$EFFORT_GUIDANCE"
  done

  # Project layer, from CLAUDE_PROJECT_DIR or the input's cwd; exact text.
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$SMALL" HOME="$FIX/home_copy" CLAUDE_PROJECT_DIR="$PROJ"
  if valid "project via CLAUDE_PROJECT_DIR"; then
    expected=$(proj_hdr "$PROJ/.claude/MAIN-CLAUDE.md"; printf '\n'; tr -d '\r' <"$PROJ/.claude/MAIN-CLAUDE.md")
    if [ "$(ctx | tail -n 4)" = "$expected" ]; then ok "project via CLAUDE_PROJECT_DIR: last, its own marker, exact (escaping, CRLF, emoji)"; else bad "project text differs: $(ctx | tail -n 4)"; fi
  fi
  run "$SH" "{\"hook_event_name\":\"SessionStart\",\"cwd\":\"$PROJ\"}" CLAUDE_PLUGIN_ROOT="$SMALL" HOME="$FIX/home_copy"
  has "project via stdin cwd" "<!-- project instructions: $PROJ/.claude/MAIN-CLAUDE.md -->"
  run "$SH" '{"hook_event_name":"SessionStart","cwd":"/work/a\"quoted\"dir"}' CLAUDE_PLUGIN_ROOT="$SMALL" HOME="$FIX/home_copy"
  has "stdin cwd with JSON escapes -> not guessed, and said" "craig-core could not tell this session's project directory"
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$SMALL" HOME="$FIX/home_copy" CLAUDE_PROJECT_DIR="$LINKED"
  lacks "project file linked to the plugin's own -> not repeated" "project instructions" "did not load this project's"

  # The read policy for a project's own file.
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$SMALL" HOME="$FIX/home_copy" CLAUDE_PROJECT_DIR="$INSIDE"
  has "a link to a file inside .claude -> read" "$(proj_hdr "$INSIDE/.claude/MAIN-CLAUDE.md")" "Shared project rules."
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$SMALL" HOME="$FIX/home_copy" CLAUDE_PROJECT_DIR="$OUTLINK"
  has "a link outside the project -> named" "$(skipped "$OUTLINK/.claude/MAIN-CLAUDE.md" "it leads outside the project's .claude folder")"
  lacks "a link outside the project -> not read" "Secret text"
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$SMALL" HOME="$FIX/home_copy" CLAUDE_PROJECT_DIR="$OUTFOLDER"
  has "a .claude folder outside the project -> named" "$(skipped "$OUTFOLDER/.claude/MAIN-CLAUDE.md" "the project's .claude folder leads outside the project")"
  lacks "a .claude folder outside the project -> not read" "Secret text"
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$SMALL" HOME="$FIX/home_copy" CLAUDE_PROJECT_DIR="$NOTFILE"
  has "not a regular file -> named" "$(skipped "$NOTFILE/.claude/MAIN-CLAUDE.md" "it is not a regular file")"
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$SMALL" HOME="$FIX/home_copy" CLAUDE_PROJECT_DIR="$HUGE"
  has "over the size limit -> named" "$(skipped "$HUGE/.claude/MAIN-CLAUDE.md" "it is $HUGE_SIZE bytes, over the 16384-byte limit for a project's file")"
  lacks "over the size limit -> not read" "A long line of project rules"
  has "over the size limit -> offered for reading" "$(skipped "$HUGE/.claude/MAIN-CLAUDE.md" "it is $HUGE_SIZE bytes, over the 16384-byte limit for a project's file") Read that file with your tools if you need it."
  for refused in "$OUTLINK" "$OUTFOLDER" "$NOTFILE"; do
    run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$SMALL" HOME="$FIX/home_copy" CLAUDE_PROJECT_DIR="$refused"
    lacks "a refusal ($(basename "$refused")) stops at the reason" "Read that file"
  done
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$SMALL" HOME="$FIX/home_copy" CLAUDE_PROJECT_DIR="$LOCKED"
  has "an unreadable project file -> named, not offered" "$(skipped "$LOCKED/.claude/MAIN-CLAUDE.md" "it could not be read")"
  lacks "an unreadable project file -> no empty section, no offer" "project instructions:" "Read that file"
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$UNREAD" HOME="$FIX/home_none"
  has "an unreadable plugin file -> named by path, not an empty section" "Not included (it could not be read): $UNREAD/instructions/MAIN-CLAUDE.md." "Small common rules."
  lacks "an unreadable plugin file -> no MAIN heading" "<!-- craig-core: MAIN-CLAUDE.md -->"
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$SMALL" HOME="$FIX/home_copy" CLAUDE_PROJECT_DIR="$ODD"
  has "a path with a comment terminator is shown escaped" "$(proj_hdr "$FIX/we--\\>ird/.claude/MAIN-CLAUDE.md")" "Odd project rules."
  if grep -qF "PROJECT_LIMIT=$(sed -n 's/^export const PROJECT_FILE_LIMIT = \([0-9]*\)$/\1/p' "$PLUGIN/hooks/loadout.ts")" "$HOOK"; then
    ok "the script's size limit is loadout.ts's PROJECT_FILE_LIMIT"
  else
    bad "the size limit differs from loadout.ts"
  fi

  # No CLAUDE_PLUGIN_ROOT: the script finds its own plugin directory.
  run "$SH" "$IN" HOME="$FIX/home_repo"
  has "without CLAUDE_PLUGIN_ROOT" "$MAIN_FIRST"

  # A missing plugin file: stderr and exit 1, never half-written JSON.
  run "$SH" "$IN" CLAUDE_PLUGIN_ROOT="$FIX/home_none" HOME="$FIX/home_none"
  if [ "$RC" -eq 1 ] && [ -z "$OUT" ] && [ -n "$ERR" ]; then ok "missing plugin file -> exit 1, stderr"; else bad "missing plugin file: rc=$RC"; fi
done

# hooks.json: the module, one SessionStart command for this script, and no
# command hook on a regular event (SubagentStart, PreToolUse).
if jq -e '.modules == ["./register.ts"] and ([.hooks.SessionStart[].hooks[].command] == ["sh \"${CLAUDE_PLUGIN_ROOT}/hooks/inject-instructions.sh\""]) and ((.hooks | keys) == ["SessionEnd", "SessionStart"])' "$PLUGIN/hooks/hooks.json" >/dev/null; then
  ok "hooks.json wires the module, one fallback command, command hooks only at session start and end"
else
  bad "hooks.json wiring"
fi

echo
echo "shells: ${SHELLS[*]}"
echo "passed=$PASS failed=$FAIL"
[ "$FAIL" -eq 0 ]
