#!/bin/sh
# typescript: SessionStart check of the TypeScript language server choice.
#
# Outside a TypeScript project (see below) it exits at once, silent. Otherwise it
# runs `scripts/ts-lsp --explain` (the same resolution the launcher execs) and stays
# silent when the server the project's package.json declares was found. When a fallback or no server
# was chosen it prints one SessionStart JSON object: `systemMessage` shows the
# text to the user in the terminal, and `additionalContext` gives Claude the same
# text so it can explain odd diagnostics.
#
# POSIX sh only; no jq. Always exits 0 so a failure here never breaks the session.

set -u
LC_ALL=C
export LC_ALL

# Performance: this runs at every session start, so it spawns as few processes
# as it can (each costs a fork): the shell itself drains stdin, finds its own
# directory and splits the launcher's output.

# Drain the hook input JSON so Claude Code never writes into a closed pipe.
while IFS= read -r _line || [ -n "$_line" ]; do :; done 2>/dev/null

# The plugin loads in every session; outside a TypeScript project say nothing and
# start nothing. The workspace ($CLAUDE_PROJECT_DIR, else the cwd) is one when it
# has tsconfig.json, a package.json holding the string "typescript" or "tsrs"
# anywhere (a key in any section, whatever spacing precedes its colon; a false
# hit only runs the check), or a .claude-mixins line naming typescript.
ws=${CLAUDE_PROJECT_DIR:-$PWD}
is_ts=
if [ -f "$ws/tsconfig.json" ]; then
  is_ts=1
else
  if [ -f "$ws/package.json" ]; then
    while IFS= read -r _line || [ -n "$_line" ]; do
      case $_line in *'"typescript"'* | *'"tsrs"'*) is_ts=1; break ;; esac
    done <"$ws/package.json" 2>/dev/null
  fi
  if [ -z "$is_ts" ] && [ -f "$ws/.claude-mixins" ]; then
    set -f
    while IFS= read -r _line || [ -n "$_line" ]; do
      # shellcheck disable=SC2086 # split on purpose: it trims the name
      set -- ${_line%%#*}
      # Drop one trailing control character: a CRLF file's carriage return (no
      # process can make a CR literal here). Any other trailing character, as in
      # typescript2 or typescript!, keeps the name from matching.
      if [ "$#" = 1 ] && [ "${1%[[:cntrl:]]}" = typescript ]; then is_ts=1; break; fi
    done <"$ws/.claude-mixins" 2>/dev/null
    set +f
  fi
fi
[ -n "$is_ts" ] || exit 0

root=${CLAUDE_PLUGIN_ROOT:-}
if [ -z "$root" ]; then
  here=${0%/*}
  [ "$here" != "$0" ] || here=.
  root=$(cd "$here/.." 2>/dev/null && pwd) || exit 0
fi
launcher=$root/scripts/ts-lsp
[ -f "$launcher" ] || exit 0

out=$(sh "$launcher" --explain 2>/dev/null </dev/null) || exit 0

# The first line of the output that starts with KEY= gives that field.
matched=
kind=
reason=
hint=
command=
nl='
'
set -f
IFS=$nl
for _line in $out; do
  case $_line in
    matched=*) [ -n "$matched" ] || matched=${_line#matched=} ;;
    kind=*) [ -n "$kind" ] || kind=${_line#kind=} ;;
    reason=*) [ -n "$reason" ] || reason=${_line#reason=} ;;
    hint=*) [ -n "$hint" ] || hint=${_line#hint=} ;;
    command=*) [ -n "$command" ] || command=${_line#command=} ;;
  esac
done
set +f
unset IFS

# Only a definite matched=no speaks; a missing or odd answer stays silent.
[ "$matched" = no ] || exit 0

if [ "$kind" = none ]; then
  msg="TypeScript LSP unavailable: $reason. To fix it, in the project: $hint."
else
  msg="TypeScript LSP is using a fallback ($kind: $command), not the server the project declares. Why: $reason. To get the declared server, in the project: $hint."
fi

# Print $1 as one JSON string literal: control characters are dropped, backslash
# and double quote are escaped.
json_string() {
  printf '"%s"' "$(printf '%s' "$1" | tr -d '\000-\037' | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g')"
}

js=$(json_string "$msg") # both fields carry the same text, so encode it once
printf '{"systemMessage":%s,"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":%s}}\n' \
  "$js" "$js"
exit 0
