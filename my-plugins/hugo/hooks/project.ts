// Pure helpers for telling a Hugo project, which the deploy guard applies in. No imports: the plugin's
// tests exercise them directly. The plugin loads in every session, so the guard checks the project itself;
// craig-core's detection uses the same conditions.

/** This plugin's name, as a `.claude-mixins` line names it. */
export const MIXIN = 'hugo'

/** A Hugo project's configuration, any one of these. */
export const HUGO_CONFIG_FILES: readonly string[] = [
  'hugo.toml',
  'hugo/hugo.toml',
  'config/_default/hugo.toml',
  'config/_default/config.toml',
]

/** The file in a session's directory that makes a plugin's project type apply there, whatever its markers say. */
export const MIXINS_FILE = '.claude-mixins'

/** The most bytes read from a `.claude-mixins`. */
export const SMALL_FILE_LIMIT = 1_048_576

/** True when a `.claude-mixins` text names `name` on a line of its own (`#` starts a comment, blanks dropped). */
export const namesMixin = (text: string, name: string): boolean =>
  text.split(/\r?\n/u).some(line => line.replace(/#.*$/u, '').trim() === name)

/** The directories to look in, without repeats: `dirs`, and the repository root of each. */
export const projectDirs = (dirs: readonly string[], repoRoots: readonly (string | undefined)[]): string[] => [
  ...new Set([...dirs, ...repoRoots.filter((dir): dir is string => dir !== undefined)]),
]

/** `path` seen from the absolute directory `base`, with `.` and `..` taken out. */
export const resolvePath = (base: string, path: string): string => {
  const parts: string[] = []
  for (const part of (path.startsWith('/') ? path : `${base}/${path}`).split('/')) {
    if (part === '..') parts.pop()
    else if (part !== '' && part !== '.') parts.push(part)
  }
  return `/${parts.join('/')}`
}

/** True when a path starts with the home directory, in any of the shell's spellings. */
export const namesHome = (path: string): boolean => /^(?:~|\$HOME|\$\{HOME\})(?=\/|$)/u.test(path)

/** More directories than this cannot be told apart from a mistake in reading the command. */
const MAX_DIRS = 64

/**
 * The absolute directories in which a command that names `places` may run, or undefined when they cannot be told from
 * the text (a variable, a substitution, a glob, `~user`). Which `cd` applies where is not worked out: each place is
 * taken from `cwd` and from every place before it.
 */
export const placeDirs = (places: readonly string[], cwd: string, home: string | undefined): string[] | undefined => {
  const dirs = new Set([cwd])
  for (const place of places) {
    if (namesHome(place) && home === undefined) return undefined
    const path = namesHome(place) ? place.replace(/^(?:~|\$HOME|\$\{HOME\})/u, () => home ?? '') : place
    if (/^~|[$*?[{]/u.test(path)) return undefined
    for (const dir of [...dirs]) dirs.add(resolvePath(dir, path))
    if (dirs.size > MAX_DIRS) return undefined
  }
  return [...dirs]
}
