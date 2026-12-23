// Pure helpers for telling a TypeScript project, which the per-file compiler guard applies in. No claude-code
// imports: the plugin's tests exercise them directly. The plugin loads in every session, so the guard checks the
// project itself. craig-core loads its TYPESCRIPT.md by the same conditions (its tests/typescript-markers.test.sh
// checks that they agree), and ts-lsp-check.sh looks for the same names.

/** This plugin's name, as a `.claude-mixins` line names it. */
export const MIXIN = 'typescript'

/** The file in a session's directory that makes a plugin's project type apply there, whatever its markers say. */
export const MIXINS_FILE = '.claude-mixins'

/** The most bytes read from a `.claude-mixins` or `package.json`. */
export const SMALL_FILE_LIMIT = 1_048_576

/** True when a `.claude-mixins` text names `name` on a line of its own (`#` starts a comment, blanks dropped). */
export const namesMixin = (text: string, name: string): boolean =>
  text.split(/\r?\n/u).some(line => line.replace(/#.*$/u, '').trim() === name)

/** The file whose presence makes a TypeScript project. */
export const TSCONFIG_FILE = 'tsconfig.json'

/** The compilers whose declaration in a `package.json` makes a TypeScript project. */
export const TYPESCRIPT_PACKAGES: readonly string[] = ['typescript', 'tsrs']

/**
 * True when a `package.json` text declares one of `TYPESCRIPT_PACKAGES` in `dependencies` or `devDependencies` (any
 * value but null or false). Text that is not JSON declares nothing.
 */
export const declaresTypescript = (text: string): boolean => {
  let parsed: unknown
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/u, ''))
  } catch {
    return false
  }
  if (typeof parsed !== 'object' || parsed === null) return false
  const record = parsed as Record<string, unknown>
  return ['devDependencies', 'dependencies'].some(key => {
    const deps = record[key]
    if (typeof deps !== 'object' || deps === null) return false
    return TYPESCRIPT_PACKAGES.some(name => {
      const value = (deps as Record<string, unknown>)[name]
      return value !== undefined && value !== null && value !== false
    })
  })
}

/**
 * The directories to look in, without repeats: the command's, the session root, and the repository root of each.
 */
export const projectDirs = (cwd: string, root: string, repoRoots: readonly (string | undefined)[]): string[] => [
  ...new Set([cwd, root, ...repoRoots.filter((dir): dir is string => dir !== undefined)]),
]

/**
 * True when a command may run somewhere other than the session's directory, judged by a short, conservative list:
 * the word `cd` or `pushd` anywhere, whatever precedes it (a quote, a parenthesis, `sh -c "cd ...`), unless it is part
 * of a longer word, path or flag; or a directory flag (`-C`, `--cwd`, `--prefix`, `--dir`, `--chdir`, `--project`,
 * `--filter`, `-F`) anywhere. A false hit such as `echo cd` only means the command is judged. The command's text is
 * not parsed for the target; such a command is always judged.
 */
export const changesDirectory = (command: string): boolean =>
  /(?<![\w./-])(?:cd|pushd)(?![\w./-])/u.test(command) ||
  /(?:^|\s)(?:-C|--cwd|--prefix|--dir|--chdir|--project|--filter|-F)(?:[\s=]|$)/u.test(command)
