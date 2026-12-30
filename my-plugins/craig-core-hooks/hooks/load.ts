// craig-core's instruction loading: the parts that reach outside the module through `$` (files, version control,
// environment). Every read happens at use time from the plugin's own folder, so an edit to an instruction file
// reaches the next conversation without a reload. Reads are batched with Promise.all; nothing starts a process.
// Helpers that take `$` are function declarations: `claude plugin validate` follows `$` across an import only into
// those.

import type { EngineInterface, InstructionFile } from 'claude-code'
import {
  CODE_MARKER_FILES,
  COMMON_FILE,
  type Detection,
  EVERY_SERVER,
  HUGO_CONFIG_FILES,
  INSTRUCTIONS_DIR,
  MIXINS_FILE,
  PROJECT_FILE,
  PROJECT_FILE_LIMIT,
  PROJECT_TYPE_NAMES,
  type ProjectKind,
  type Role,
  SMALL_FILE_LIMIT,
  TSCONFIG_FILE,
  availabilityLine,
  declaresTypescript,
  effortLine,
  everything,
  fileHeader,
  firstTrue,
  isCrossFamilyAgentFile,
  isXcodeProject,
  namesCode,
  namesHugo,
  namesTypescript,
  parseAgentServers,
  projectSection,
  projectSkipped,
  sameText,
  section,
  unreadable,
  withReferencePath,
} from './loadout'

type Dollar = EngineInterface

/** One instruction file as read: its text, or why it could not be read. */
export type Loaded = { readonly name: string; readonly path: string; readonly text: string; readonly isRead: boolean }

/** Detection answers kept for one main-loop turn, by directory. */
export type DetectCache = Map<string, Promise<Detection>>

const reason = (err: unknown): string => (err instanceof Error ? err.message : String(err))

/** The folder holding the instruction files of the copy of craig-core that is running. */
export function instructionsDir($: Dollar): string {
  return `${$.plugin.root}/${INSTRUCTIONS_DIR}`
}

/** Logs one line to the debug log, naming the folder the plugin runs from. */
export function debug($: Dollar, text: string): void {
  $.ui.log(`instructions (${$.plugin.root}): ${text}`, { to: 'debug' })
}

/** Logs one line to the transcript and the debug log: something went wrong and more was loaded because of it. */
export function warn($: Dollar, text: string): void {
  $.ui.log(`craig-core instructions: ${text}`)
}

/** `warn` for a hook's failure handler, which must not fail itself. */
export function warnQuietly($: Dollar, text: string): void {
  try {
    warn($, text)
  } catch {
    // Nothing more can be told.
  }
}

/**
 * Reads the named instruction files in one batch, with the path of their reference folder filled in. A file that
 * cannot be read carries the `unreadable` line.
 */
export async function readInstructions($: Dollar, names: readonly string[]): Promise<Loaded[]> {
  const dir = instructionsDir($)
  const reads = await Promise.allSettled(names.map(name => $.fs.read(`${dir}/${name}`)))
  return names.map((name, i) => {
    const path = `${dir}/${name}`
    const read = reads[i]
    if (read?.status === 'fulfilled') {
      return { name, path, text: typeof read.value === 'string' ? withReferencePath(read.value, dir) : '', isRead: true }
    }
    const why = reason(read?.status === 'rejected' ? read.reason : 'no answer')
    warn($, `could not read ${path}: ${why}`)
    return { name, path, text: unreadable(path, why), isRead: false }
  })
}

/** The injected section for one loaded file. */
export const sectionOf = (file: Loaded): string => section(fileHeader(file.name), file.text)

/** True when a fixed marker name is there and is not a directory (a link to a file counts, as `[ -f ]` follows it). */
async function isMarkerFile($: Dollar, path: string): Promise<boolean> {
  if (!(await $.fs.exists(path))) return false
  const stat = await $.fs.stat(path)
  return stat.kind !== 'dir'
}

/**
 * True when a code marker is in one of `dirs`: the fixed names are checked all at once, and the first hit answers;
 * only when none is there is each directory listed, for `*.xcodeproj`.
 */
async function hasCodeMarker($: Dollar, dirs: readonly string[]): Promise<boolean> {
  const checks = dirs.flatMap(dir => CODE_MARKER_FILES.map(name => isMarkerFile($, `${dir}/${name}`)))
  if (await firstTrue(checks)) return true
  const listings = await Promise.all(dirs.map(dir => $.fs.list(dir)))
  return listings.some(entries => entries.some(isXcodeProject))
}

/**
 * A small file's text; undefined when there is none. Rejects when it cannot be read or is over `SMALL_FILE_LIMIT`:
 * such a file is never read in part.
 */
async function readSmallFile($: Dollar, path: string): Promise<string | undefined> {
  if (!(await $.fs.exists(path))) return undefined
  const stat = await $.fs.stat(path)
  if (stat.kind === 'dir') return undefined
  if (stat.size > SMALL_FILE_LIMIT) throw new Error(`${path} is over ${SMALL_FILE_LIMIT} bytes`)
  const text = await $.fs.read(path)
  return typeof text === 'string' ? text : ''
}

/** The text of a directory's own `.claude-mixins`; undefined when there is none. */
async function readMixinsFile($: Dollar, dir: string): Promise<string | undefined> {
  return readSmallFile($, `${dir}/${MIXINS_FILE}`)
}

/** True when the `package.json` in `dir` declares a TypeScript compiler. */
async function declaresCompiler($: Dollar, dir: string): Promise<boolean> {
  const text = await readSmallFile($, `${dir}/package.json`)
  return text !== undefined && declaresTypescript(text)
}

/** True when one of `dirs` has a `tsconfig.json` or a `package.json` that declares a TypeScript compiler. */
async function hasTypescript($: Dollar, dirs: readonly string[]): Promise<boolean> {
  return firstTrue(dirs.flatMap(dir => [isMarkerFile($, `${dir}/${TSCONFIG_FILE}`), declaresCompiler($, dir)]))
}

/** True when a Hugo configuration is in one of `dirs`: every fixed name is checked at once, and the first hit answers. */
async function hasHugoConfig($: Dollar, dirs: readonly string[]): Promise<boolean> {
  return firstTrue(dirs.flatMap(dir => HUGO_CONFIG_FILES.map(name => isMarkerFile($, `${dir}/${name}`))))
}

/** Whether a type applies: its `.claude-mixins` line decides, else its markers. Throws when only a failed check could tell. */
const applies = (isNamed: boolean, marked: PromiseSettledResult<boolean>): boolean => {
  if (isNamed) return true
  if (marked.status === 'rejected') throw marked.reason
  return marked.value
}

/**
 * The MCP servers that a `.claude-mixins` in any of `dirs` leaves to route agents. The repository root's file counts
 * beside the directory's own, and so does the main checkout's for a worktree, which may lack a file that git does not
 * track: another file can only keep more.
 */
async function namedServers($: Dollar, dirs: readonly string[]): Promise<ReadonlySet<string>> {
  const texts = await Promise.all(dirs.map(dir => readMixinsFile($, dir)))
  return new Set(texts.flatMap(text => (text === undefined ? [] : [...parseAgentServers(text)])))
}

async function detectNow($: Dollar, dir: string): Promise<Detection> {
  try {
    const copy = await $.vcs.detect({ path: dir })
    const dirs = copy !== null && copy.root !== dir ? [dir, copy.root] : [dir]
    const [own, marked, typescriptMarked, hugoMarked, servers] = await Promise.allSettled([
      readMixinsFile($, dir),
      hasCodeMarker($, dirs),
      hasTypescript($, dirs),
      hasHugoConfig($, dirs),
      namedServers($, copy?.mainRoot == null || dirs.includes(copy.mainRoot) ? dirs : [...dirs, copy.mainRoot]),
    ])
    if (own.status === 'rejected') throw own.reason
    const mixins = own.value ?? ''
    const kind: ProjectKind = {
      git: copy?.vcs === 'git',
      code: applies(namesCode(mixins), marked),
      typescript: applies(namesTypescript(mixins), typescriptMarked),
      hugo: applies(namesHugo(mixins), hugoMarked),
    }
    if (marked.status === 'fulfilled' && servers.status === 'fulfilled') return { kind, agentServers: servers.value }
    // Any doubt about this directory leaves route agents every MCP server.
    const doubt = [servers, marked].find((result): result is PromiseRejectedResult => result.status === 'rejected')
    warn($, `could not tell which MCP servers route agents need in ${dir} (${reason(doubt?.reason)}); offering every one`)
    return { kind, agentServers: new Set([EVERY_SERVER]) }
  } catch (err) {
    warn($, `could not detect the project type of ${dir} (${reason(err)}); loading the instructions of every project type and hiding no MCP server`)
    return everything()
  }
}

/**
 * Detects a directory: its project types, and the MCP servers its project leaves to route agents. Git when
 * `$.vcs.detect` finds a git working copy (a subdirectory and a worktree included); code when a marker is in the
 * directory or at the working copy's root, or the directory's own `.claude-mixins` has the line `code`; TypeScript
 * likewise, by `tsconfig.json`, a `package.json` that declares `typescript` or `tsrs`, or the line `typescript`; Hugo
 * by a Hugo configuration or the line `hugo`. When a project type cannot be told, the directory counts as every type
 * and hides no MCP server, so an error loads more and hides nothing. With `cache`, a directory is detected once until the cache is cleared; `fresh` detects again
 * regardless and keeps the new answer, for the events that must see the directory as it is now (a sub-agent's
 * start, a session's start, clear or compact).
 */
export async function detection($: Dollar, dir: string, cache?: DetectCache, fresh = false): Promise<Detection> {
  const known = fresh ? undefined : cache?.get(dir)
  if (known !== undefined) return known
  const found = detectNow($, dir)
  cache?.set(dir, found)
  return found
}

/** The project types of a directory (see `detection`). */
export async function detect($: Dollar, dir: string, cache?: DetectCache, fresh = false): Promise<ProjectKind> {
  return (await detection($, dir, cache, fresh)).kind
}

export const sameKind = (a: ProjectKind, b: ProjectKind): boolean => PROJECT_TYPE_NAMES.every(type => a[type] === b[type])

/** `git=true code=false typescript=false hugo=false`, for the debug log. */
export const describeKind = (kind: ProjectKind): string => PROJECT_TYPE_NAMES.map(type => `${type}=${kind[type]}`).join(' ')

/** The lines computed for this session: cross-family availability, and the effort fallback off the CLI. */
export async function sessionLines($: Dollar): Promise<string[]> {
  const [baseUrl, home, entrypoint] = await Promise.all([
    $.env.get('ANTHROPIC_BASE_URL').catch(() => undefined),
    $.env.get('HOME').catch(() => undefined),
    $.env.get('CLAUDE_CODE_ENTRYPOINT').catch(() => undefined),
  ])
  const agents = home === undefined || home === '' ? [] : await $.fs.list(`${home}/.claude/agents`).catch(() => [])
  const hasAgents = agents.some(entry => entry.kind !== 'dir' && isCrossFamilyAgentFile(entry.name))
  const effort = effortLine(entrypoint)
  return [availabilityLine(baseUrl, hasAgents), ...(effort === undefined ? [] : [effort])]
}

/** Where a path lands with every link followed; undefined when it cannot be told. */
async function realPath($: Dollar, path: string): Promise<string | undefined> {
  try {
    const stat = await $.fs.stat(path, { resolve: true })
    return stat.realPath
  } catch {
    return undefined
  }
}

const isWithin = (path: string, dir: string): boolean => path.startsWith(dir.endsWith('/') ? dir : `${dir}/`)

/**
 * One directory's own file for a role, as its own injected text; undefined when the directory has none or the file
 * is a link to the plugin's own. Only a regular file of at most `PROJECT_FILE_LIMIT` bytes that lands inside the
 * directory's `.claude` folder, itself inside the directory, is read; anything else is named, not read.
 */
async function projectFileIn($: Dollar, role: Role, dir: string): Promise<string | undefined> {
  const path = `${dir}/.claude/${PROJECT_FILE[role]}`
  let present: boolean
  try {
    present = await $.fs.exists(path)
  } catch (err) {
    return projectSkipped(path, `could not check it (${reason(err)})`)
  }
  if (!present) return undefined
  const [stat, dirReal, folderReal, ownReal] = await Promise.all([
    $.fs.stat(path, { resolve: true }).catch(() => undefined),
    realPath($, dir),
    realPath($, `${dir}/.claude`),
    realPath($, `${instructionsDir($)}/${PROJECT_FILE[role]}`),
  ])
  const real = stat?.realPath
  if (real !== undefined && real === ownReal) return undefined
  if (stat === undefined || real === undefined || dirReal === undefined || folderReal === undefined) {
    return projectSkipped(path, 'craig-core could not tell where it leads')
  }
  if (!isWithin(folderReal, dirReal)) return projectSkipped(path, "the project's .claude folder leads outside the project")
  if (!isWithin(real, folderReal)) return projectSkipped(path, "it leads outside the project's .claude folder")
  if (stat.kind !== 'file') return projectSkipped(path, 'it is not a regular file')
  if (stat.size > PROJECT_FILE_LIMIT) {
    return projectSkipped(path, `it is ${stat.size} bytes, over the ${PROJECT_FILE_LIMIT}-byte limit for a project's file`, true)
  }
  try {
    const text = await $.fs.read(real, { length: PROJECT_FILE_LIMIT + 1 })
    const body = typeof text === 'string' ? text : ''
    if (body.length > PROJECT_FILE_LIMIT) {
      return projectSkipped(path, `it is over the ${PROJECT_FILE_LIMIT}-byte limit for a project's file`, true)
    }
    return projectSection(path, body.replace(/\r/gu, ''))
  } catch (err) {
    warn($, `could not read ${path}: ${reason(err)}`)
    return projectSkipped(path, `it could not be read (${reason(err)})`)
  }
}

/** The project's own file for a role, from the first of `dirs` that has one (see `projectFileIn`). */
export async function projectPart($: Dollar, role: Role, dirs: readonly string[]): Promise<string | undefined> {
  const parts = await Promise.all([...new Set(dirs)].map(dir => projectFileIn($, role, dir)))
  return parts.find(part => part !== undefined)
}

const commonSuffix = `/craig-core-hooks/${INSTRUCTIONS_DIR}/${COMMON_FILE}`

/**
 * True when the conversation's own user-tier instruction files already hold craig-core's common file: one is (or
 * links to) any craig-core-hooks `COMMON-CLAUDE.md` (Craig's Mac, where the plugin may run from a cached copy), or has its
 * text. Project, local and memory files never count.
 */
export async function hasNativeCommon($: Dollar, files: readonly InstructionFile[], common: Loaded): Promise<boolean> {
  const user = files.filter(f => f.kind === 'user')
  if (user.some(f => f.path.endsWith(commonSuffix) || (common.isRead && sameText(f.content, common.text)))) return true
  const candidates = user.filter(f => f.path.endsWith('/CLAUDE.md'))
  const reals = await Promise.all(candidates.map(f => realPath($, f.path)))
  return reals.some(p => p !== undefined && p.endsWith(commonSuffix))
}

/**
 * The same question without the conversation's instruction files, for a sub-agent started while they are unknown:
 * `$HOME/.claude/CLAUDE.md` links to a craig-core-hooks common file or has its text, as the shell fallback checks.
 */
export async function userHasNativeCommon($: Dollar, common: Loaded): Promise<boolean> {
  const home = await $.env.get('HOME').catch(() => undefined)
  if (home === undefined || home === '') return false
  const path = `${home}/.claude/CLAUDE.md`
  const real = await realPath($, path)
  if (real === undefined) return false
  if (real.endsWith(commonSuffix)) return true
  const text = await $.fs.read(path, { length: PROJECT_FILE_LIMIT }).catch(() => undefined)
  return common.isRead && typeof text === 'string' && sameText(text, common.text)
}
