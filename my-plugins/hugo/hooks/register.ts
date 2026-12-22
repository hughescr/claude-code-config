import type { EngineInterface, Register } from 'claude-code'
import { findDeploy, HUGO_REASON, UNKNOWN_DIR_REASON } from './guard'
import {
  HUGO_CONFIG_FILES,
  MIXIN,
  MIXINS_FILE,
  namesHome,
  namesMixin,
  placeDirs,
  projectDirs,
  SMALL_FILE_LIMIT,
} from './project'

// The plugin loads in every session, and `bun run deploy` is an ordinary command elsewhere, so the guard applies only in
// a Hugo project: a Hugo configuration (`HUGO_CONFIG_FILES`) in the command's directory, the session root, any directory
// that the command names (`cd`, `--cwd`, the script's own path) or the repository root of any of these, or a
// `.claude-mixins` naming `hugo` in one of them other than a repository root. A named directory that cannot be read from
// the text is denied. The check runs only for a command that runs a deploy script, in-process ($.fs, $.vcs; no process), once per set
// of directories per main-loop turn. Any error in it, an oversized file included, means the guard applies.

/** The size of a fixed name that is there and is not a directory; undefined when there is none. */
async function fileSize($: EngineInterface, path: string): Promise<number | undefined> {
  if (!(await $.fs.exists(path))) return undefined
  const stat = await $.fs.stat(path)
  return stat.kind === 'dir' ? undefined : stat.size
}

async function isHugoDir($: EngineInterface, dir: string, mayForce: boolean): Promise<boolean> {
  const [configs, mixins] = await Promise.all([
    Promise.all(HUGO_CONFIG_FILES.map(name => fileSize($, `${dir}/${name}`))),
    mayForce ? fileSize($, `${dir}/${MIXINS_FILE}`) : Promise.resolve(undefined),
  ])
  if (configs.some(size => size !== undefined)) return true
  if (mixins === undefined) return false
  const path = `${dir}/${MIXINS_FILE}`
  if (mixins > SMALL_FILE_LIMIT) throw new Error(`${path} is over ${SMALL_FILE_LIMIT} bytes`)
  const text = await $.fs.read(path)
  return namesMixin(typeof text === 'string' ? text : '', MIXIN)
}

/** Rejects when it cannot tell. */
async function isHugoProject($: EngineInterface, named: readonly string[]): Promise<boolean> {
  const copies = await Promise.all(named.map(path => $.vcs.detect({ path })))
  const dirs = projectDirs(named, copies.map(copy => copy?.root))
  const answers = await Promise.all(dirs.map(dir => isHugoDir($, dir, named.includes(dir))))
  return answers.some(Boolean)
}

export const register: Register = on => {
  /** The answers of the current main-loop turn, by the directories looked in. */
  const cache = new Map<string, Promise<boolean>>()

  on('turn.start', (_$, e, next) => {
    if (e.agentId === undefined) cache.clear()
    return next(e)
  })

  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const places = findDeploy(e.command)
    if (places === undefined) return next(e)
    let reason: string | undefined = HUGO_REASON
    try {
      const [cwd, root] = await Promise.all([$.session.cwd(), $.session.root()])
      const home = places.some(namesHome) ? await $.env.get('HOME') : undefined
      const dirs = placeDirs(places, cwd, home)
      const named = [...new Set([cwd, root, ...(dirs ?? [])])]
      const key = named.join('\0')
      let answer = cache.get(key)
      if (answer === undefined) {
        answer = isHugoProject($, named)
        cache.set(key, answer)
      }
      if (!(await answer)) reason = dirs === undefined ? UNKNOWN_DIR_REASON : undefined
    } catch {
      // Cannot tell: the guard applies.
    }
    return reason === undefined ? next(e) : { deny: reason }
  }).catch(($, e, next) => {
    // The hook threw: the guard applies.
    if (next.called) return next(e)
    return findDeploy(e.command) === undefined ? next(e) : { deny: HUGO_REASON }
  })
}
