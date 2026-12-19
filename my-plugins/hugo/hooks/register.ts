import type { EngineInterface, Register } from 'claude-code'
import { hugoGuard } from './guard'
import {
  changesDirectory,
  HUGO_CONFIG_FILES,
  MIXIN,
  MIXINS_FILE,
  namesMixin,
  projectDirs,
  SMALL_FILE_LIMIT,
} from './project'

// The plugin loads in every session; the guard applies only in a Hugo project: a Hugo configuration
// (`HUGO_CONFIG_FILES`) in the command's directory, the session root or the repository root of either, or a
// `.claude-mixins` naming `hugo` in the command's directory or the session root. A command that may change directory
// (`changesDirectory`) is always judged. The check runs only for a command the guard would deny, in-process ($.fs,
// $.vcs; no process), once per directory pair per main-loop turn. Any error in it, an oversized file included, means
// the guard applies.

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
async function isHugoProject($: EngineInterface, cwd: string, root: string): Promise<boolean> {
  const copies = await Promise.all([cwd, ...(root === cwd ? [] : [root])].map(path => $.vcs.detect({ path })))
  const dirs = projectDirs(cwd, root, copies.map(copy => copy?.root))
  const answers = await Promise.all(dirs.map(dir => isHugoDir($, dir, dir === cwd || dir === root)))
  return answers.some(Boolean)
}

export const register: Register = on => {
  /** The answers of the current main-loop turn, by command directory and session root. */
  const cache = new Map<string, Promise<boolean>>()

  on('turn.start', (_$, e, next) => {
    if (e.agentId === undefined) cache.clear()
    return next(e)
  })

  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const reason = hugoGuard(e.command)
    if (reason === undefined) return next(e)
    if (typeof e.command === 'string' && changesDirectory(e.command)) return { deny: reason }
    let applies = true
    try {
      const [cwd, root] = await Promise.all([$.session.cwd(), $.session.root()])
      const key = `${cwd}\0${root}`
      let answer = cache.get(key)
      if (answer === undefined) {
        answer = isHugoProject($, cwd, root)
        cache.set(key, answer)
      }
      applies = await answer
    } catch {
      // Cannot tell: the guard applies.
    }
    return applies ? { deny: reason } : next(e)
  }).catch(($, e, next) => {
    // The hook threw: the guard applies.
    if (next.called) return next(e)
    const reason = hugoGuard(e.command)
    return reason === undefined ? next(e) : { deny: reason }
  })
}
