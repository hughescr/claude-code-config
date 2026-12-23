import type { EngineInterface, Register } from 'claude-code'
import { compilerName, EXPAND_SCRIPT, hasGlob, splitWords, tscArgs, tscDecide } from './guard'
import {
  changesDirectory,
  declaresTypescript,
  MIXIN,
  MIXINS_FILE,
  namesMixin,
  projectDirs,
  SMALL_FILE_LIMIT,
  TSCONFIG_FILE,
} from './project'

// The plugin loads in every session; the guard applies only in a TypeScript project: `tsconfig.json`, or a
// `typescript` or `tsrs` dependency in `package.json`, in the command's directory, the session root or the repository root of
// either, or a `.claude-mixins` naming `typescript` in the command's directory or the session root. A command that may
// change directory (`changesDirectory`) is always judged. The check runs only for a command the guard would judge,
// in-process ($.fs, $.vcs; no process), once per directory pair per main-loop turn. Any error in it, an oversized
// file included, means the guard applies.

/** The size of a fixed name that is there and is not a directory; undefined when there is none. */
async function fileSize($: EngineInterface, path: string): Promise<number | undefined> {
  if (!(await $.fs.exists(path))) return undefined
  const stat = await $.fs.stat(path)
  return stat.kind === 'dir' ? undefined : stat.size
}

/** A small file's text; rejects for a file over `SMALL_FILE_LIMIT`, which is never read in part. */
async function readSmall($: EngineInterface, path: string, size: number): Promise<string> {
  if (size > SMALL_FILE_LIMIT) throw new Error(`${path} is over ${SMALL_FILE_LIMIT} bytes`)
  const text = await $.fs.read(path)
  return typeof text === 'string' ? text : ''
}

async function isTypescriptDir($: EngineInterface, dir: string, mayForce: boolean): Promise<boolean> {
  const [tsconfig, pkg, mixins] = await Promise.all([
    fileSize($, `${dir}/${TSCONFIG_FILE}`),
    fileSize($, `${dir}/package.json`),
    mayForce ? fileSize($, `${dir}/${MIXINS_FILE}`) : Promise.resolve(undefined),
  ])
  if (tsconfig !== undefined) return true
  const [declared, forced] = await Promise.all([
    pkg === undefined ? false : readSmall($, `${dir}/package.json`, pkg).then(declaresTypescript),
    mixins === undefined ? false : readSmall($, `${dir}/${MIXINS_FILE}`, mixins).then(text => namesMixin(text, MIXIN)),
  ])
  return declared || forced
}

/** Rejects when it cannot tell. */
async function isTypescriptProject($: EngineInterface, cwd: string, root: string): Promise<boolean> {
  const copies = await Promise.all([cwd, ...(root === cwd ? [] : [root])].map(path => $.vcs.detect({ path })))
  const dirs = projectDirs(cwd, root, copies.map(copy => copy?.root))
  const answers = await Promise.all(dirs.map(dir => isTypescriptDir($, dir, dir === cwd || dir === root)))
  return answers.some(Boolean)
}

/** The guard's decision on the command's own words, with no glob expansion. */
const literalDecision = (cmd: string, args: string): string | undefined => tscDecide(splitWords(args), compilerName(cmd))

export const register: Register = on => {
  /** The answers of the current main-loop turn, by command directory and session root. */
  const cache = new Map<string, Promise<boolean>>()

  on('turn.start', (_$, e, next) => {
    if (e.agentId === undefined) cache.clear()
    return next(e)
  })

  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const cmd: unknown = e.command
    if (typeof cmd !== 'string') return next(e)

    const args = tscArgs(cmd)
    if (args === undefined) return next(e)

    let cwd: string | undefined
    let applies = true
    try {
      const [here, root] = await Promise.all([$.session.cwd(), $.session.root()])
      cwd = here
      if (!changesDirectory(cmd)) {
        const key = `${here}\0${root}`
        let answer = cache.get(key)
        if (answer === undefined) {
          answer = isTypescriptProject($, here, root)
          cache.set(key, answer)
        }
        applies = await answer
      }
    } catch {
      // Cannot tell: the guard applies.
    }
    if (!applies) return next(e)

    let words = splitWords(args)

    if (hasGlob(words)) {
      // Same unquoted expansion (split + pathname) as the old shell hook, by the
      // same bash, in the session's cwd. Any failure keeps the literal words.
      try {
        const r = await $.process.run(['/bin/bash', '-c', EXPAND_SCRIPT, 'tsc-guard', args], {
          cwd: cwd ?? (await $.session.cwd()),
          timeoutMs: 3000,
        })
        if (r.exitCode === 0 && !r.isStdoutTruncated) words = r.stdout.split('\0').slice(0, -1)
      } catch {
        // keep literal words
      }
    }

    const reason = tscDecide(words, compilerName(cmd))
    return reason === undefined ? next(e) : { deny: reason }
  }).catch(($, e, next) => {
    // The hook threw: the guard applies, on the command's literal words.
    if (next.called) return next(e)
    const cmd: unknown = e.command
    const args = typeof cmd === 'string' ? tscArgs(cmd) : undefined
    const reason = typeof cmd === 'string' && args !== undefined ? literalDecision(cmd, args) : undefined
    return reason === undefined ? next(e) : { deny: reason }
  })
}
