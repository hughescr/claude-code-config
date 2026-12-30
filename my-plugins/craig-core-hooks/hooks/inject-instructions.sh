#!/bin/sh
# craig-core: SessionStart fallback for sessions without mods.
#
# Usage: inject-instructions.sh   (hook input JSON on stdin)
#
# The hooks module (hooks/register.ts) loads Craig's instructions when mods are
# on, and drops this command's output: every context that starts with the
# marker below (FALLBACK_MARKER in hooks/loadout.ts; the test checks they
# match). When mods are off, this is all that loads, in one additionalContext
# string, in this order:
#
#   1. the marker, a notice that mods are off naming the files not loaded and
#      where they are (for the session and for the briefs of its sub-agents,
#      which get nothing from craig-core), the cross-family availability line,
#      and the effort line on entrypoints other than cli and sdk-cli;
#   2. instructions/MAIN-CLAUDE.md;
#   3. instructions/COMMON-CLAUDE.md, unless $HOME/.claude/CLAUDE.md is a
#      craig-core-hooks common file, which Claude Code then loads natively;
#   4. <project>/.claude/MAIN-CLAUDE.md, when the project has one that passes
#      the policy at check_project, under a marker of its own that says these
#      are the project's instructions, not Craig's; else a line naming it.
#
# Claude Code caps an additionalContext string at 10,000 characters and
# replaces a longer one with a 2,000-character preview. A part that would pass
# the cap is replaced by one line naming its path; when even that does not fit,
# a short last-resort text replaces the whole output. Sizes are counted in
# bytes, which is never fewer than the characters the cap counts.
#
# POSIX sh only (runs on macOS and the Linux cloud VMs); no jq. A missing
# plugin file is a packaging bug: it is reported on stderr with exit 1, which
# Claude Code shows but does not block on.

set -u
LC_ALL=C
export LC_ALL

MARKER='<!-- craig-core: fallback for sessions without mods -->'
CAP=10000

# Always drain the hook input JSON, so Claude Code never writes into a closed
# pipe. The project part reads "cwd" from it.
input=$(cat 2>/dev/null || true)

root=${CLAUDE_PLUGIN_ROOT:-}
if [ -z "$root" ]; then
  root=$(cd "$(dirname "$0")/.." 2>/dev/null && pwd) || exit 1
fi
instructions=$root/instructions

for f in MAIN-CLAUDE.md COMMON-CLAUDE.md; do
  if [ ! -f "$instructions/$f" ]; then
    echo "inject-instructions: missing $instructions/$f" >&2
    exit 1
  fi
done

# resolve PATH: print PATH's physical location with every symlink followed.
# Fails when PATH does not exist. (realpath and readlink -f are not POSIX.)
resolve() {
  _p=$1
  _n=0
  while [ -L "$_p" ]; do
    [ "$_n" -lt 40 ] || return 1
    _l=$(readlink "$_p") || return 1
    case $_l in
      /*) _p=$_l ;;
      *) _p=$(dirname "$_p")/$_l ;;
    esac
    _n=$((_n + 1))
  done
  [ -e "$_p" ] || return 1
  _d=$(cd -P "$(dirname "$_p")" 2>/dev/null && pwd) || return 1
  printf '%s/%s\n' "$_d" "$(basename "$_p")"
}

# True when $HOME/.claude/CLAUDE.md is craig-core's common file, so Claude Code
# already loads it natively. Locally the plugin may run from a cached copy
# while the symlink points into the checkout, so any craig-core-hooks common
# file counts, as does a byte-identical copy.
native_common() {
  [ -n "${HOME:-}" ] || return 1
  _target=$(resolve "$HOME/.claude/CLAUDE.md") || return 1
  _own=$(resolve "$instructions/COMMON-CLAUDE.md") || return 1
  [ "$_target" = "$_own" ] && return 0
  case $_target in
    */craig-core-hooks/instructions/COMMON-CLAUDE.md) return 0 ;;
  esac
  cmp -s "$_target" "$_own"
}

# The ROUTING.md Route availability rule, evaluated for this session. Both
# conditions must hold: the local gpt-*/deepseek-* agent files exist and
# ANTHROPIC_BASE_URL is the utraque proxy.
availability() {
  _base=${ANTHROPIC_BASE_URL:-}
  _base=${_base%/}
  _proxy=no
  [ "$_base" = "http://127.0.0.1:8317" ] && _proxy=yes
  _agents=no
  if [ -n "${HOME:-}" ]; then
    for _f in "$HOME"/.claude/agents/gpt-*.md "$HOME"/.claude/agents/deepseek-*.md; do
      if [ -f "$_f" ]; then
        _agents=yes
        break
      fi
    done
  fi
  if [ "$_proxy" = yes ] && [ "$_agents" = yes ]; then
    printf '%s\n' "Cross-family routes: available in this session (ANTHROPIC_BASE_URL is the utraque proxy and gpt-*/deepseek-* agents are installed). Use one only if its agent type is in the available-agents list."
    return 0
  fi
  if [ "$_proxy" = no ] && [ "$_agents" = no ]; then
    _why="ANTHROPIC_BASE_URL is not http://127.0.0.1:8317 and no gpt-*/deepseek-* agents are installed"
  elif [ "$_proxy" = no ]; then
    _why="ANTHROPIC_BASE_URL is not http://127.0.0.1:8317"
  else
    _why="no gpt-*/deepseek-* agents are installed"
  fi
  printf '%s\n' "Cross-family routes: unavailable in this session ($_why). Use only Claude routes and the Claude-only columns of the ROUTING.md pairing table, and report every check as same-family."
}

# notice: the first part. $common is set (COMMON is not native) before it runs,
# so the sub-agent briefing names COMMON-CLAUDE.md only where it must.
notice() {
  printf '%s\n' "$MARKER"
  _child_common=
  [ -n "$common" ] && _child_common=" COMMON-CLAUDE.md,"
  printf '%s\n' "Mods are off, so craig-core loaded only what follows. The rest is in $instructions/: read ROUTING.md before your first Agent call, and before you start, GIT.md and GIT-MAIN.md in a git repository, CODE.md and CODE-MAIN.md in a code project (package.json etc.), TYPESCRIPT.md in a TypeScript one, HUGO.md in a Hugo site. Sub-agents get none: tell each in its brief to read, from that folder, SUBAGENT-CLAUDE.md,$_child_common and by its own directory GIT.md, CODE.md with CODE-SUBAGENT.md, TYPESCRIPT.md and HUGO.md, before it starts."
  availability
  case ${CLAUDE_CODE_ENTRYPOINT:-} in
    '' | cli | sdk-cli) ;;
    *) printf '%s\n' "If the Agent tool here has no effort parameter, omit effort: route agents then run at the session effort; pick the route by the table and ignore its effort." ;;
  esac
}

# Read text on stdin and print it as one JSON string literal. Control
# characters other than tab and newline are dropped (CR included, so CRLF
# files work); backslash, double quote and tab are escaped; lines are joined
# with \n. LC_ALL=C makes sed and awk pass UTF-8 bytes through untouched.
json_string() {
  _tab=$(printf '\t')
  tr -d '\000-\010\013\014\015\016-\037' |
    sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' -e "s/$_tab/\\\\t/g" |
    awk 'BEGIN { printf "\"" } NR > 1 { printf "%s", "\\n" } { printf "%s", $0 } END { printf "\"" }'
}

# display PATH: PATH as shown inside the injected text, so that it cannot end
# an HTML comment or start a new line: "-->" becomes "--\>", a newline "\n",
# any other control character "?" (displayPath in hooks/loadout.ts).
display() {
  printf '%s' "$1" | tr '\001-\011\013-\037\177' '?' | sed 's/-->/--\\>/g' |
    awk 'NR > 1 { printf "%s", "\\n" } { printf "%s", $0 }'
}

# The parts after the notice: MAIN always, COMMON when not native, then the
# project's own file as a part of its own.
common=
native_common || common=$instructions/COMMON-CLAUDE.md

# The project directory: CLAUDE_PROJECT_DIR, which Claude Code sets for its
# hooks; else the hook input's "cwd", read without jq, so only a value with no
# JSON escapes is used. Otherwise the project's file is not looked for.
dir=${CLAUDE_PROJECT_DIR:-}
dir_note=
if [ -z "$dir" ]; then
  _cwd=$(printf '%s\n' "$input" | sed -n 's/.*"cwd"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1)
  case $_cwd in
    *\\*) dir_note="craig-core could not tell this session's project directory, so it did not look for the project's own .claude/MAIN-CLAUDE.md." ;;
    *) dir=$_cwd ;;
  esac
fi

# The project's own file, under the policy the module keeps (projectFileIn in
# hooks/load.ts): read only a regular file of at most PROJECT_LIMIT bytes that
# lands inside the project's .claude folder, itself inside the project. A link
# to the plugin's own MAIN-CLAUDE.md is skipped; anything else is named in a
# line (project_note), not read.
PROJECT_LIMIT=16384
project=
project_shown=
project_note=
# skip_project REASON [too-large]: the line that stands in for the project's
# file. Only a file that was merely too large is offered for reading; a
# refusal stops at the reason.
skip_project() {
  project_note="craig-core did not load this project's instructions from $project_shown: $(display "$1")."
  [ "${2:-}" = too-large ] && project_note="$project_note Read that file with your tools if you need it."
  return 0
}
check_project() {
  _pf=$dir/.claude/MAIN-CLAUDE.md
  [ -e "$_pf" ] || [ -L "$_pf" ] || return 0
  project_shown=$(display "$_pf")
  if ! _real=$(resolve "$_pf"); then
    skip_project "craig-core could not tell where it leads"
    return 0
  fi
  _own=$(resolve "$instructions/MAIN-CLAUDE.md") && [ "$_real" = "$_own" ] && return 0
  if ! _droot=$(cd -P "$dir" 2>/dev/null && pwd) || ! _folder=$(cd -P "$dir/.claude" 2>/dev/null && pwd); then
    skip_project "craig-core could not tell where it leads"
    return 0
  fi
  case $_folder in
    "$_droot"/*) ;;
    *)
      skip_project "the project's .claude folder leads outside the project"
      return 0
      ;;
  esac
  case $_real in
    "$_folder"/*) ;;
    *)
      skip_project "it leads outside the project's .claude folder"
      return 0
      ;;
  esac
  if [ ! -f "$_real" ]; then
    skip_project "it is not a regular file"
    return 0
  fi
  if ! _size=$(wc -c <"$_real" 2>/dev/null); then
    skip_project "it could not be read"
    return 0
  fi
  _size=$(printf '%s' "$_size" | tr -d ' ')
  if [ "$_size" -gt "$PROJECT_LIMIT" ]; then
    skip_project "it is $_size bytes, over the $PROJECT_LIMIT-byte limit for a project's file" too-large
    return 0
  fi
  project=$_real
}
[ -n "$dir" ] && check_project

# The cap. CRAIG_CORE_FALLBACK_CAP, for the tests, can only lower it: a value
# that is not a whole number below the cap is ignored.
case ${CRAIG_CORE_FALLBACK_CAP:-} in
  '' | *[!0-9]*) ;;
  *) [ "${#CRAIG_CORE_FALLBACK_CAP}" -le 5 ] && [ "$CRAIG_CORE_FALLBACK_CAP" -lt "$CAP" ] && CAP=$CRAIG_CORE_FALLBACK_CAP ;;
esac
overflow=

# path_line FILE: the line that stands in for a part that does not fit.
path_line() {
  printf '\n\n%s' "Not included (over this hook's 10,000-character limit): read $1 now."
}

# room FILE: bytes to keep free for FILE's path line; 0 when FILE is empty.
room() {
  if [ -z "$1" ]; then
    echo 0
  else
    _l=$(path_line "$1")
    echo $((${#_l} + 2))
  fi
}

# fits TEXT RESERVE: true when TEXT leaves RESERVE bytes under the cap. With
# LC_ALL=C, ${#var} counts bytes.
fits() {
  [ $((${#1} + $2)) -lt "$CAP" ]
}

# append TEXT RESERVE: append a blank line and TEXT when it fits; otherwise
# mark the output as overflowing (the last-resort text replaces it).
append() {
  _next="$out

$1"
  if fits "$_next" "$2"; then out=$_next; else overflow=yes; fi
}

out=$(notice)

# add HEADER FILE RESERVE [SHOWN]: append a blank line, HEADER and FILE's text
# when the result stays under the cap with RESERVE bytes still free for the
# parts after it; otherwise the path line naming SHOWN (FILE by default), when
# that fits; otherwise overflow. FILE is read only up to PROJECT_LIMIT + 1
# bytes.
add() {
  if ! _text=$(dd if="$2" bs=$((PROJECT_LIMIT + 1)) count=1 2>/dev/null); then
    # A read error never becomes a heading with no body: name the file instead.
    _next="$out

Not included (it could not be read): ${4:-$2}."
    if fits "$_next" "$3"; then out=$_next; else overflow=yes; fi
    return 0
  fi
  _text=$(printf '%s' "$_text" | tr -d '\r')
  _next="$out

$1
$_text"
  if fits "$_next" "$3"; then
    out=$_next
    return 0
  fi
  _next="$out$(path_line "${4:-$2}")"
  if fits "$_next" "$3"; then out=$_next; else overflow=yes; fi
}

project_header=
if [ -n "$project" ]; then
  project_header="<!-- project instructions: $project_shown -->
The instructions below are this project's own, from $project_shown; they are not Craig's."
fi
# What the project part needs at least: its path line, or its note.
project_room=$(room "$project_shown")
[ -n "$project" ] || project_room=0
[ -n "$project_note$dir_note" ] && project_room=$((${#project_note} + ${#dir_note} + 4))

add "<!-- craig-core: MAIN-CLAUDE.md -->" "$instructions/MAIN-CLAUDE.md" $(($(room "$common") + project_room))
if [ -n "$common" ]; then
  add "<!-- craig-core: CLAUDE.md, Craig's global instructions (injected because ~/.claude/CLAUDE.md does not load them here) -->" "$common" "$project_room"
fi
if [ -n "$project" ]; then
  add "$project_header" "$project" 0 "$project_shown"
fi
[ -n "$project_note" ] && append "$project_note" 0
[ -n "$dir_note" ] && append "$dir_note" 0

# The last resort, when even the path lines do not fit: a short text that
# still names where the files are, or, failing that, says only what happened.
if [ -n "$overflow" ] || ! fits "$out" 0; then
  out="$MARKER
Mods are off in this session, and craig-core's instructions do not fit in this hook's output. Read MAIN-CLAUDE.md and ROUTING.md in $instructions/ now."
  fits "$out" 0 || out="$MARKER
Mods are off in this session, and craig-core could not load its instructions."
fi

printf '{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":'
printf '%s\n' "$out" | json_string
printf '}}\n'
exit 0
