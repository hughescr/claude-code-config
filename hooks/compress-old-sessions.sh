#!/bin/bash
# Compresses session files that nothing has changed for 14 days, with macOS's transparent compression.
# Programs read them as before. The original stays untouched until a checked, compressed copy replaces it.
# SessionEnd hook: starts itself in the background, at most once a day. `--run` does it now, in the foreground.
cd "${CLAUDE_CONFIG_DIR:-$HOME/.claude}" && mkdir -p state || exit 0
[ -x /opt/homebrew/bin/afsctool ] || exit 0
stamp=state/compress-old-sessions.stamp
if [ "$1" != --run ]; then
  [ -n "$(/usr/bin/find "$stamp" -mtime -1 2>/dev/null)" ] && exit 0
  (trap '' HUP; exec /usr/bin/nice -n 19 "$0" --run) </dev/null >/dev/null 2>&1 &
  exit 0
fi
/usr/bin/touch "$stamp"
/usr/bin/find state -maxdepth 1 -type d -name 'compress-old-sessions.??????' -mtime +0 -exec /bin/rm -rf {} + # left by a killed run
tmp=$(/usr/bin/mktemp -d state/compress-old-sessions.XXXXXX) || exit 1
trap '/bin/rm -rf "$tmp"' EXIT

/usr/bin/find projects file-history tasks debug uploads telemetry -type f -links 1 -mtime +14d -size +8191c ! -flags +compressed \
  ! -path '*/memory/*' ! -iname '*.png' ! -iname '*.jp*g' ! -iname '*.webp' ! -iname '*.gif' ! -iname '*.pdf' ! -iname '*.zip' ! -iname '*.gz' \
  -print0 2>/dev/null | while IFS= read -r -d '' file; do
  before=$(/usr/bin/stat -f '%i %z %Fm' "$file")
  /bin/cp -cp "$file" "$tmp/copy" && /opt/homebrew/bin/afsctool -c -T LZFSE "$tmp/copy" >/dev/null 2>&1 &&
    [[ $(/usr/bin/stat -f %Sf "$tmp/copy") == *compressed* ]] && /usr/bin/cmp -s "$file" "$tmp/copy" &&
    [ "$before" = "$(/usr/bin/stat -f '%i %z %Fm' "$file")" ] &&
    /bin/mv -f "$tmp/copy" "$file"
  /bin/rm -f "$tmp/copy"
done
