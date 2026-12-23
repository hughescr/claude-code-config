#!/usr/bin/env bash
# The TypeScript instructions against the real files:
#   - craig-core loads TYPESCRIPT.md and the typescript plugin's compiler guard
#     applies in the same projects: the markers, the .claude-mixins name and
#     declaresTypescript agree in hooks/loadout.ts here and in the typescript
#     plugin's hooks/project.ts, and its SessionStart check looks for the same
#     package names;
#   - every reference file that TYPESCRIPT.md names exists, and TYPESCRIPT.md
#     has the token that load.ts replaces with their folder's absolute path;
#   - COMMON-CLAUDE.md, which every conversation has, says "TypeScript" in one
#     line, and that line names Bun.
# Needs bun and the repository's my-plugins/typescript. Exits non-zero on failure.
set -u

PLUGIN="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

PLUGIN="$PLUGIN" bun -e '
  const { existsSync, readdirSync, readFileSync } = await import("node:fs")
  const plugin = process.env.PLUGIN
  const theirs = `${plugin}/../typescript/hooks`
  const core = await import(`${plugin}/hooks/loadout.ts`)
  const guard = await import(`${theirs}/project.ts`)
  let failed = 0
  const check = (name, isGood, why = "") => {
    if (!isGood) failed += 1
    console.log(isGood ? `ok   ${name}` : `FAIL ${name} ${why}`)
  }
  const same = (name, a, b) =>
    check(name, a !== undefined && Bun.deepEquals(a, b, true), `craig-core ${JSON.stringify(a)}, typescript ${JSON.stringify(b)}`)

  same("TSCONFIG_FILE", core.TSCONFIG_FILE, guard.TSCONFIG_FILE)
  same("TYPESCRIPT_PACKAGES", core.TYPESCRIPT_PACKAGES, guard.TYPESCRIPT_PACKAGES)
  same("the .claude-mixins name", core.TYPESCRIPT_NAME, guard.MIXIN)
  same("the .claude-mixins file", core.MIXINS_FILE, guard.MIXINS_FILE)
  same("the size limit", core.SMALL_FILE_LIMIT, guard.SMALL_FILE_LIMIT)
  const values = ["\"^5\"", "\"\"", "null", "false", "0", "{}"]
  const samples = ["", "null", "[]", "{", "{}", "{\"dependencies\":\"typescript\"}", "\uFEFF{\"dependencies\":{\"tsrs\":\"7\"}}"]
  for (const section of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
    for (const name of ["typescript", "tsrs", "tsrs-lint", "typescript-eslint"]) {
      for (const value of values) samples.push(`{"${section}":{"${name}":${value}}}`)
    }
  }
  const differ = samples.filter(text => core.declaresTypescript(text) !== guard.declaresTypescript(text))
  check(`declaresTypescript on ${samples.length} samples`, differ.length === 0, `differs on ${differ.join(" ")}`)
  const shell = readFileSync(`${theirs}/ts-lsp-check.sh`, "utf8")
  const pattern = core.TYPESCRIPT_PACKAGES.map(name => `*\u0027"${name}"\u0027*`).join(" | ")
  check("ts-lsp-check.sh looks for the same packages", shell.includes(`in ${pattern})`), `no pattern ${pattern}`)

  const text = readFileSync(`${plugin}/instructions/TYPESCRIPT.md`, "utf8")
  check("TYPESCRIPT.md names the reference folder once", text.split(core.REFERENCE_FOLDER).length === 2)
  const named = [...text.matchAll(/`([A-Z]+\.md)`/gu)].map(m => m[1])
  check("TYPESCRIPT.md names reference files", named.length > 0)
  for (const name of named) check(`reference/${name} exists`, existsSync(`${plugin}/instructions/reference/${name}`))
  const unnamed = readdirSync(`${plugin}/instructions/reference`).filter(name => !named.includes(name))
  check("every reference file is named", unnamed.length === 0, unnamed.join(" "))

  const always = readFileSync(`${plugin}/instructions/COMMON-CLAUDE.md`, "utf8").split("\n").filter(line => /typescript/iu.test(line))
  check("COMMON-CLAUDE.md has one line on TypeScript, naming Bun", always.length === 1 && /\bBun\b/u.test(always[0]), JSON.stringify(always))
  process.exit(failed === 0 ? 0 : 1)
'
