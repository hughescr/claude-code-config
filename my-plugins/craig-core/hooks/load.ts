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
  type Mixin,
  type MixinKind,
  PROJECT_FILE,
  PROJECT_FILE_LIMIT,
  PROJECT_TYPE_NAMES,
  type ProjectKind,
  type Role,
  SMALL_FILE_LIMIT,
  availabilityLine,
  declaresTypescript,
  effortLine,
  everyMixin,
  everything,
  fileHeader,
  firstTrue,
  isCrossFamilyAgentFile,
  isXcodeProject,
  parseAgentServers,
  parseMixins,
  projectSection,
  projectSkipped,
  sameText,
  section,
  unreadable,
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

/** Reads the named instruction files in one batch. A file that cannot be read carries the `unreadable` line. */
export async function readInstructions($: Dollar, names: readonly string[]): Promise<Loaded[]> {
  const dir = instructionsDir($)
  const reads = await Promise.allSettled(names.map(name => $.fs.read(`${dir}/${name}`)))
  return names.map((name, i) => {
    const path = `${dir}/${name}`
    const read = reads[i]
    if (read?.status === 'fulfilled') return { name, path, text: typeof read.value === 'string' ? read.value : '', isRead: true }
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

/** True when any of `names` is a marker file in any of `dirs`; all are checked at once. */
async function hasAnyFile($: Dollar, dirs: readonly string[], names: readonly string[]): Promise<boolean> {
  const checks = await Promise.all(dirs.flatMap(dir => names.map(name => isMarkerFile($, `${dir}/${name}`))))
  return checks.some(Boolean)
}

/**
 * A small marker file's text; undefined when there is none. Rejects for a file over `SMALL_FILE_LIMIT`, which is
 * never read in part, so detection fails as a whole.
 */
async function readSmallMarker($: Dollar, path: string): Promise<string | undefined> {
  if (!(await $.fs.exists(path))) return undefined
  const stat = await $.fs.stat(path)
  if (stat.kind === 'dir') return undefined
  if (stat.size > SMALL_FILE_LIMIT) throw new Error(`${path} is over ${SMALL_FILE_LIMIT} bytes`)
  const text = await $.fs.read(path)
  return typeof text === 'string' ? text : ''
}

/** True when a `package.json` in one of `dirs` declares a `typescript` dependency. */
async function declaresTypescriptIn($: Dollar, dirs: readonly string[]): Promise<boolean> {
  const texts = await Promise.all(dirs.map(dir => readSmallMarker($, `${dir}/package.json`)))
  return texts.some(text => text !== undefined && declaresTypescript(text))
}

/** The mixins JavaScript, TypeScript and Hugo, by their marker files in any of `dirs`. */
async function markedMixins($: Dollar, dirs: readonly string[]): Promise<Omit<MixinKind, 'generic-dev'>> {
  const [javascript, tsconfig, tsDependency, hugo] = await Promise.all([
    hasAnyFile($, dirs, ['package.json']),
    hasAnyFile($, dirs, ['tsconfig.json']),
    declaresTypescriptIn($, dirs),
    hasAnyFile($, dirs, HUGO_CONFIG_FILES),
  ])
  return { javascript, typescript: tsconfig || tsDependency, hugo }
}

/** The mixins the directory's own `.claude-mixins` file names; none when it has no such file. */
async function forcedMixins($: Dollar, dir: string): Promise<ReadonlySet<Mixin>> {
  const text = await readSmallMarker($, `${dir}/${MIXINS_FILE}`)
  return text === undefined ? new Set() : parseMixins(text)
}

/**
 * The MCP servers that a `.claude-mixins` in any of `dirs` leaves to route agents. The repository root's file counts
 * beside the directory's own, and so does the main checkout's for a worktree, which may lack a file that git does not
 * track: another file can only keep more.
 */
async function namedServers($: Dollar, dirs: readonly string[]): Promise<ReadonlySet<string>> {
  const texts = await Promise.all(dirs.map(dir => readSmallMarker($, `${dir}/${MIXINS_FILE}`)))
  return new Set(texts.flatMap(text => (text === undefined ? [] : [...parseAgentServers(text)])))
}

async function detectNow($: Dollar, dir: string): Promise<Detection> {
  try {
    const copy = await $.vcs.detect({ path: dir })
    const dirs = copy !== null && copy.root !== dir ? [dir, copy.root] : [dir]
    const [forced, marked, mixins, servers] = await Promise.allSettled([
      forcedMixins($, dir),
      hasCodeMarker($, dirs),
      markedMixins($, dirs),
      namedServers($, copy?.mainRoot == null || dirs.includes(copy.mainRoot) ? dirs : [...dirs, copy.mainRoot]),
    ])
    if (forced.status === 'rejected') throw forced.reason
    const code = forced.value.has('generic-dev') || (marked.status === 'fulfilled' ? marked.value : undefined)
    if (code === undefined) throw marked.status === 'rejected' ? marked.reason : new Error('no answer')
    const kind: ProjectKind = { git: copy?.vcs === 'git', code }
    // Any doubt about this directory leaves route agents every MCP server.
    const every: ReadonlySet<string> = new Set([EVERY_SERVER])
    if (mixins.status === 'rejected') {
      warn($, `could not tell which plugins apply in ${dir} (${reason(mixins.reason)}); offering every agent and MCP server`)
      return { kind, mixins: { ...everyMixin(true), 'generic-dev': code }, agentServers: every }
    }
    const doubt = [servers, marked].find((result): result is PromiseRejectedResult => result.status === 'rejected')
    if (doubt !== undefined) {
      warn($, `could not tell which MCP servers route agents need in ${dir} (${reason(doubt.reason)}); offering every one`)
    }
    const found = mixins.value
    const has = (mixin: Exclude<Mixin, 'generic-dev'>): boolean => forced.value.has(mixin) || found[mixin]
    return {
      kind,
      mixins: { 'generic-dev': code, javascript: has('javascript'), typescript: has('typescript'), hugo: has('hugo') },
      agentServers: doubt === undefined && servers.status === 'fulfilled' ? servers.value : every,
    }
  } catch (err) {
    warn($, `could not detect the project type of ${dir} (${reason(err)}); loading the instructions of every project type and hiding no agent or MCP server`)
    return everything()
  }
}

/**
 * Detects a directory, project types and mixins at once. Git when `$.vcs.detect` finds a git working copy (a
 * subdirectory and a worktree included); code when a marker is in the directory or at the working copy's root, or
 * the directory's `.claude-mixins` names `generic-dev`; each other mixin by its markers there, or when
 * `.claude-mixins` names it. Any failure counts as every type and every mixin, so an error loads more instructions
 * and hides no agent and no MCP server. With `cache`, a directory is detected once until the cache is cleared; `fresh` detects again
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

/** `git=true code=false`, for the debug log. */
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

const commonSuffix = `/craig-core/${INSTRUCTIONS_DIR}/${COMMON_FILE}`

/**
 * True when the conversation's own user-tier instruction files already hold craig-core's common file: one is (or
 * links to) any craig-core `COMMON-CLAUDE.md` (Craig's Mac, where the plugin may run from a cached copy), or has its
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
 * `$HOME/.claude/CLAUDE.md` links to a craig-core common file or has its text, as the shell fallback checks.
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
