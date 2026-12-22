// Pure guard logic for the hugo plugin: does a Bash command run a deploy script of one of Craig's Hugo sites? No
// imports, no Node: a hooks module runs in a restricted environment (no eval, no dynamic import).
//
// The sites reserve scripts/cfn-deploy.ts, scripts/s3-publish.ts and the package scripts `deploy` and `deploy:*` for
// GitHub Actions, so these are denied whatever flags follow, plans and dry runs included.
//
// This is not a shell parser. It splits a command into simple commands and words, and where it cannot tell it denies.
// It guards against a mistake, not a disguise: a script name held in a variable or written to a file is not seen.

export const HUGO_REASON =
  'BLOCKED: this runs a deploy script of a Hugo site. The sites reserve the package scripts deploy and deploy:*, scripts/cfn-deploy.ts and scripts/s3-publish.ts for GitHub Actions. That includes plans and dry runs.\n\nDo not run them, and do not start a deploy another way. If a deploy or a plan is needed, tell Craig and stop there. Reading and testing these files is allowed; if this command only does that, run it on its own.'

export const UNKNOWN_DIR_REASON =
  "BLOCKED: this runs a deploy script, and the guard cannot tell in which directory. Craig's Hugo sites reserve their deploy scripts, plans included, for GitHub Actions. If this is another project, write its directory as a literal path."

const SCRIPT = /^(?:cfn-deploy|s3-publish)(?:\.[cm]?[jt]s)?$/u
const PACKAGE_SCRIPT = /^deploy(?::|$)/u
/** What a glob after a runner may stand for. */
const NAMES = ['deploy', 'deploy:plan', 'deploy:takeover', 'deploy:takeover:plan', 'cfn-deploy.ts', 's3-publish.ts']

const words = (text: string): Set<string> => new Set(text.split(' '))
const RUNNERS = words('bun npm pnpm yarn node deno tsx ts-node')
const CHECKERS = words('oxlint eslint prettier biome tsc')
/** Commands that read, check, copy or print what they are given, and never run it. */
const READERS = new Set([
  ...CHECKERS,
  ...words('echo printf cat bat head tail less more wc ls tree stat file diff cmp jq grep egrep fgrep rg ag ast-grep sed awk find'),
  ...words('git gh test [ [[ type which : true cp mv rm mkdir touch chmod sort uniq cut nl shasum md5 md5sum open code'),
])
/** Arguments with which `git`, `find` or `awk` does run a command. */
const RUNS_ARGUMENT = /^(?:bisect|rebase|submodule|-exec|-execdir|-ok|-okdir)$/u
const AWK_RUNS = /system|\|/u
/** Commands that may run what another part of the command prints. */
const SHELLS = words('sh bash zsh dash ksh fish ssh eval source xargs parallel')
/** Words before the command proper. */
const PREFIXES = words('if then else elif do while until ! { } time env command exec nohup nice sudo timeout caffeinate bunx npx')
const DIRECTORY_FLAGS = words('--cwd -C --dir --prefix --chdir')

// bash [[:space:]] under a UTF-8 locale, without the newline: not JS \s, which adds U+FEFF.
const SP = '\\t\\v\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000'
/** One piece of a command: a quoted string, an escape, a redirection, an operator, blanks or plain text. */
const PIECE = new RegExp(
  `\\$'[^'\\\\]*(?:\\\\[^][^'\\\\]*)*'?|'[^']*'?|"[^"\\\\]*(?:\\\\[^][^"\\\\]*)*"?|\\\\[^]?|&>|[<>]+[&|]?|[;&|()\`\\n#$]|[${SP}]+|[^'"\\\\<>;&|()\`\\n#$${SP}]+`,
  'uy',
)
const BLANK = new RegExp(`[\\n${SP}]`, 'u')
/** A double-quoted string with a substitution that is not escaped. */
const LIVE = /^(?:\\[^]|[^\\`$]|\$(?!\())*(?:\$\(|`)/u

const MAX_DEPTH = 20
const MAX_OPEN_HEREDOCS = 10

const baseName = (word: string): string => word.slice(word.lastIndexOf('/') + 1)

/** Takes heredoc bodies out of a command. One whose end is not found stays, so its lines count as commands. */
function takeHeredocs(text: string): { rest: string; bodies: { text: string; literal: boolean }[] } {
  const lines = text.split('\n')
  const rest: string[] = []
  const bodies: { text: string; literal: boolean }[] = []
  let open = 0
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string
    rest.push(line)
    for (const [, quote, mark] of line.matchAll(/(?<!<)<<-?[ \t]*(['"\\]?)([\w.-]+)/gu)) {
      if (open > MAX_OPEN_HEREDOCS) break
      let end = i + 1
      while (end < lines.length && lines[end]?.replace(/^\t+/u, '') !== mark) end++
      if (end === lines.length) {
        open++
        continue
      }
      bodies.push({ text: lines.slice(i + 1, end).join('\n'), literal: quote !== '' })
      i = end
    }
  }
  return { rest: rest.join('\n'), bodies }
}

/** Splits a command into the words of its simple commands, and the double-quoted substitutions in them. */
function split(text: string): { commands: string[][]; nested: string[] } {
  const commands: string[][] = []
  const nested: string[] = []
  /** The commands around the current substitution or subshell. */
  const outer: { command: string[]; close: string }[] = []
  let command: string[] = []
  let word: string | undefined
  let live = false
  const endWord = (): void => {
    if (word !== undefined) command.push(word)
    if (word !== undefined && live) nested.push(word.slice(word.search(/\$\(|`/u)))
    word = undefined
    live = false
  }
  const endCommand = (): void => {
    endWord()
    if (command.length > 0) commands.push(command)
    command = []
  }
  PIECE.lastIndex = 0
  for (let piece = PIECE.exec(text)?.[0]; piece !== undefined; piece = PIECE.exec(text)?.[0]) {
    const first = piece[0] as string
    if (first === '"') {
      live ||= LIVE.test(piece.slice(1))
      word = (word ?? '') + piece.slice(1).replace(/"$/u, '').replace(/\\([^])/gu, '$1')
    } else if (first === "'" || piece.startsWith("$'")) {
      word = (word ?? '') + piece.replace(/^\$?'|'$/gu, '')
    } else if (first === '\\') {
      word = (word ?? '') + piece.slice(1)
    } else if (piece === '#' && word === undefined) {
      const newline = text.indexOf('\n', PIECE.lastIndex)
      PIECE.lastIndex = newline === -1 ? text.length : newline
    } else if (piece === '&>' || first === '<' || first === '>' || (first !== '\n' && BLANK.test(first))) {
      endWord()
    } else if (piece === ')' || (piece === '`' && outer.at(-1)?.close === '`')) {
      endCommand()
      command = outer.pop()?.command ?? []
    } else if (piece === '(' || piece === '`') {
      if (piece === '`') word = `${word ?? ''}$`
      endWord()
      outer.push({ command, close: piece === '(' ? ')' : '`' })
      command = []
    } else if (/^[;&|\n]$/u.test(piece)) {
      endCommand()
    } else {
      word = (word ?? '') + piece
    }
  }
  endCommand()
  for (const { command: open } of outer) if (open.length > 0) commands.push(open)
  return { commands, nested }
}

/** True when a word with a glob could stand for a deploy script. */
function globMatches(word: string): boolean {
  if (!/[*?[{]/u.test(word)) return false
  if (word.includes('{')) return /deploy|publish/u.test(word)
  const parts = word.split(/[*?]+|\[[^\]]*\]?/u)
  return NAMES.some(name => {
    let from = 0
    for (const part of parts) {
      const at = name.indexOf(part, from)
      if (at === -1) return false
      from = at + part.length
    }
    return name.startsWith(parts[0] ?? '') && name.endsWith(parts.at(-1) ?? '')
  })
}

/**
 * True when `bun` with these arguments tests, bundles or checks files, and so runs none of them. Only flags known to
 * take a value are passed over: with others, such as `--parallel` after `--filter`, `test` can name a package script.
 */
function bunReads(args: readonly string[]): boolean {
  let i = 0
  while (/^--(?:env-file|cwd)(?:=|$)/u.test(args[i] ?? '')) i += args[i]?.includes('=') === true ? 1 : 2
  const verb = args[i] ?? ''
  return verb === 'test' || verb === 'build' || (verb === 'x' && CHECKERS.has(args[i + 1] ?? ''))
}

/** True when these words run a deploy script: one command, or with `mixed` all of them, in any order. */
function runsDeploy(command: readonly string[], mixed: boolean): boolean {
  const args = command.map(word => baseName(BLANK.test(word) ? '' : word.replace(/^--?[\w-]+=/u, '')))
  const runner = args.findIndex(word => RUNNERS.has(word))
  if (runner !== -1) {
    const after = mixed ? 0 : runner + 1
    const bun = !mixed && args[runner] === 'bun'
    if (bun && bunReads(command.slice(after))) return false
    const names = args.slice(after).filter((_, i) => !(bun && /^(?:--filter|-F)$/u.test(command[runner + i] ?? '')))
    if (names.some(word => PACKAGE_SCRIPT.test(word) || globMatches(word))) return true
  }
  return args.some(word => SCRIPT.test(word))
}

/** Looks through a command and the commands in it; adds the directories they name to `places`. */
function look(text: string, places: string[], depth: number): boolean {
  if (depth > MAX_DEPTH) return true
  const { rest, bodies } = takeHeredocs(text)
  const { commands, nested } = split(rest)
  const running: string[][] = []
  let shell = false
  for (const command of commands) {
    const start = command.findIndex(word => !PREFIXES.has(baseName(word)) && !/^(?:-|\w+\+?=|\d+[smhd]?$)/u.test(word))
    const name = baseName(command[start] ?? '')
    if (name === 'cd' || name === 'pushd') {
      places.push(command.slice(start + 1).find(word => !word.startsWith('-')) ?? '~')
      continue
    }
    if (READERS.has(name) && !command.some(word => (name === 'awk' ? AWK_RUNS : RUNS_ARGUMENT).test(word))) continue
    running.push(command)
    if (name === '.' || command.some(word => SHELLS.has(baseName(word)))) shell = true
    command.forEach((word, i) => {
      const [flag = '', value = command[i + 1]] = word.split(/=(.*)/su)
      if (DIRECTORY_FLAGS.has(flag) && value !== undefined) places.push(value)
      const file = baseName(word)
      const dir = word.slice(0, -file.length)
      if (dir !== '' && (SCRIPT.test(file) || globMatches(file))) places.push(dir, `${dir}..`)
    })
  }
  // With a shell in the command, any part of it may be run.
  const judged = shell ? [commands.flat()] : running
  const inner = [
    ...nested,
    ...judged.flat().filter(word => BLANK.test(word)),
    ...bodies.filter(body => shell || (!body.literal && LIVE.test(body.text))).map(body => body.text),
  ]
  // `filter`, not `some`: every part is read, for the directories it names.
  return [...judged.filter(command => runsDeploy(command, shell)), ...inner.filter(part => look(part, places, depth + 1))].length > 0
}

/** The directories that a command names, if it runs a deploy script; else undefined. A shell drops NUL. */
export function findDeploy(raw: unknown): string[] | undefined {
  if (typeof raw !== 'string') return undefined
  const places: string[] = []
  return look(raw.replace(/\u0000|\\\n/gu, ''), places, 0) ? places : undefined
}
