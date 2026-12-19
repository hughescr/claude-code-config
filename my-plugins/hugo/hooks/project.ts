// Pure helpers for telling a Hugo project, which the serverless-deploy guard applies in. No imports: the plugin's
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
