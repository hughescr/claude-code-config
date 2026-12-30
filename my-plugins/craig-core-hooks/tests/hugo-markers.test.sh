#!/usr/bin/env bash
# craig-core loads HUGO.md and the hugo plugin's deploy guard applies in the
# same projects: HUGO_CONFIG_FILES and the .claude-mixins name are equal in
# hooks/loadout.ts here and in the hugo plugin's hooks/project.ts. A test of
# its own, because a plugin's own tests cannot count on another plugin's files.
# Needs bun and the repository's my-plugins/hugo. Exits non-zero on failure.
set -u

PLUGIN="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

LOADOUT="$PLUGIN/hooks/loadout.ts" GUARD="$PLUGIN/../hugo/hooks/project.ts" bun -e '
  const core = await import(process.env.LOADOUT)
  const guard = await import(process.env.GUARD)
  const pairs = [
    ["HUGO_CONFIG_FILES", core.HUGO_CONFIG_FILES, guard.HUGO_CONFIG_FILES],
    ["the .claude-mixins name", core.HUGO_NAME, guard.MIXIN],
    ["the .claude-mixins file", core.MIXINS_FILE, guard.MIXINS_FILE],
    ["the .claude-mixins size limit", core.SMALL_FILE_LIMIT, guard.SMALL_FILE_LIMIT],
  ]
  let failed = 0
  for (const [name, ours, theirs] of pairs) {
    const same = ours !== undefined && Bun.deepEquals(ours, theirs, true)
    if (!same) failed += 1
    console.log(same ? `ok   ${name}` : `FAIL ${name}: craig-core ${JSON.stringify(ours)}, hugo ${JSON.stringify(theirs)}`)
  }
  process.exit(failed === 0 ? 0 : 1)
'
