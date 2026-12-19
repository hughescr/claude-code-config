import type { On } from 'claude-code'
import { describe, test, expect, type Engine } from 'claude-code/testing'
import { hugoGuard, HUGO_REASON } from '../hooks/guard'

// Golden corpus: expectations proven against the original
// the shell hook it replaced with the same inputs.
const CORPUS: ReadonlyArray<readonly [string, 'deny' | 'allow']> = [
  ['serverless deploy', 'deny'],
  ['sls deploy', 'deny'],
  ['npx serverless deploy --stage prod', 'deny'],
  ['sls deploy function -f x', 'deny'],
  ['serverless\ndeploy', 'deny'],
  ['sls\tdeploy', 'deny'],
  ['sls deploy', 'deny'],
  ['sls﻿deploy', 'allow'],
  ['serverless deployment', 'deny'],
  ['echo "sls deploy"', 'deny'],
  ['jsls deploy', 'deny'],
  ['sls package', 'allow'],
  ['slsdeploy', 'allow'],
  ['SLS deploy', 'allow'],
  ['cdk deploy', 'allow'],
  ['sls  --verbose deploy', 'allow'],
  ['', 'allow'],
  // Extra quirks, also checked against the shell hook.
  ['sls\u0000 deploy', 'deny'],
  ['sls\u0085deploy', 'allow'],
  ['sls　deploy', 'deny'],
  ['sls​deploy', 'allow'],
  // jq rejects a lone high surrogate (the shell hook exited 0, allowing the call);
  // lone low surrogates and valid pairs parse fine. Checked against the shell hook.
  ['\uD800sls deploy', 'allow'],
  ['sls deploy\uD800', 'allow'],
  ['\uD800 x sls deploy', 'allow'],
  ['\uD800\u0000sls deploy', 'allow'],
  ['\uDC00\uD800sls deploy', 'allow'],
  ['\uD800\uD800sls deploy', 'allow'],
  ['\uDC00sls deploy', 'deny'],
  ['sls deploy\uDC00', 'deny'],
  ['😀sls deploy', 'deny'],
  ['serverless deploy 😀', 'deny'],
]

/** The files of the stand-in disk, by path: a text, or `DIR` for a directory. */
type Disk = Record<string, string>
const DIR = '<dir>'
const HUGO_SITE: Disk = { '/work/site/hugo.toml': 'title = "x"' }

type Place = {
  cwd?: string
  root?: string
  /** The repository root `$.vcs.detect` answers for the command's directory; none when absent. */
  repo?: string
  /** Repository roots by the path asked about, beside `repo`. */
  repos?: Record<string, string>
  /** File sizes that differ from the text's length. */
  sizes?: Record<string, number>
  vcsFails?: boolean
  rootFails?: boolean
  /** Paths that exist and cannot be read. */
  unreadable?: readonly string[]
}

/** Stands in for the engine beneath the plugin, the session's place and its disk. */
function hugoWorld(on: On, disk: Disk = HUGO_SITE, place: Place = {}): { reached: number; checks: number } {
  const seen = { reached: 0, checks: 0 }
  const unreadable = new Set(place.unreadable ?? [])
  on('tool.call', { tool: 'Bash' }, () => {
    seen.reached++
    return { result: 'ran' as never }
  })
  on('session.cwd', () => ({ value: place.cwd ?? '/work/site' }))
  on('session.root', () => (place.rootFails === true ? { deny: 'no root' } : { value: place.root ?? place.cwd ?? '/work/site' }))
  on('vcs.detect', (_$, e) => {
    if (place.vcsFails === true) throw new Error('vcs is down')
    const cwd = place.cwd ?? '/work/site'
    const repo = place.repos?.[e.path] ?? (e.path === cwd ? place.repo : undefined)
    return repo === undefined
      ? null
      : { vcs: 'git', root: repo, mainRoot: repo, revision: null, branch: 'main', defaultBranch: null, remote: null }
  })
  on('fs.exists', (_$, e) => {
    seen.checks++
    return { value: disk[e.path] !== undefined || unreadable.has(e.path) }
  })
  on('fs.stat', (_$, e) => {
    const text = disk[e.path]
    const size = place.sizes?.[e.path] ?? (text === undefined || text === DIR ? 0 : text.length)
    return { value: { kind: text === DIR ? 'dir' : 'file', size, mtimeMs: 0, isLink: false, version: 1 } } as never
  })
  on('fs.read', (_$, e) => {
    const text = disk[e.path]
    if (text === undefined || unreadable.has(e.path)) return { deny: `EACCES: ${e.path}` }
    const from = e.offset ?? 0
    return { value: e.length === undefined ? text.slice(from) : text.slice(from, from + e.length) }
  })
  return seen
}

test('golden corpus through the Bash tool.call path', async ($, on) => {
  hugoWorld(on)
  for (const [command, expected] of CORPUS) {
    const r = await $.tool.call({ tool: 'Bash', command })
    if (expected === 'deny') {
      expect(r.deny).toBe(HUGO_REASON)
    } else {
      expect(r.deny).toBeUndefined()
    }
  }
})

test('malformed input passes through', () => {
  expect(hugoGuard(undefined)).toBeUndefined()
  expect(hugoGuard(null)).toBeUndefined()
  expect(hugoGuard(42)).toBeUndefined()
})

test('deny reason is the human message with real newlines', () => {
  expect(HUGO_REASON.startsWith('BLOCKED: Manual serverless deploy is prohibited.\n\n')).toBe(true)
  expect(HUGO_REASON.includes('\\n')).toBe(false)
})

test('1 MB adversarial inputs stay linear', () => {
  const inputs = [
    'sls' + ' '.repeat(1_000_000),
    'serverless' + ' '.repeat(1_000_000),
    ('sls' + ' '.repeat(100)).repeat(9_700),
  ]
  for (const input of inputs) {
    const t0 = performance.now()
    expect(hugoGuard(input)).toBeUndefined()
    expect(performance.now() - t0).toBeLessThan(250)
  }
})

// The plugin loads in every session, so the guard first checks that it is in a Hugo project.
describe('only in a Hugo project', () => {
  const outcome = async ($: Engine): Promise<'allow' | 'deny'> =>
    (await $.tool.call({ tool: 'Bash', command: 'sls deploy' })).deny === undefined ? 'allow' : 'deny'

  const cases: readonly [string, Disk, Place, 'allow' | 'deny'][] = [
    ['a plain folder: passed through', {}, {}, 'allow'],
    ['hugo.toml: guarded', HUGO_SITE, {}, 'deny'],
    ['hugo/hugo.toml: guarded', { '/work/site/hugo/hugo.toml': '' }, {}, 'deny'],
    ['config/_default/hugo.toml: guarded', { '/work/site/config/_default/hugo.toml': '' }, {}, 'deny'],
    ['config/_default/config.toml: guarded', { '/work/site/config/_default/config.toml': '' }, {}, 'deny'],
    ['a hugo.toml directory does not count', { '/work/site/hugo.toml': DIR }, {}, 'allow'],
    ['a Hugo config at the session root: guarded', { '/work/hugo.toml': '' }, { cwd: '/work/site/sub', root: '/work' }, 'deny'],
    ['a Hugo config at the repository root: guarded', { '/repo/hugo.toml': '' }, { cwd: '/repo/content', repo: '/repo' }, 'deny'],
    ['.claude-mixins naming hugo: guarded', { '/work/site/.claude-mixins': '# sites below\r\n hugo \r\n' }, {}, 'deny'],
    ['.claude-mixins naming only others: passed through', { '/work/site/.claude-mixins': 'generic-dev\nhugo-extra\n# hugo\n' }, {}, 'allow'],
    ['.claude-mixins at the repository root does not count', { '/repo/.claude-mixins': 'hugo\n' }, { cwd: '/repo/content', repo: '/repo' }, 'allow'],
    ['a Hugo config at the session repository root, the command elsewhere: guarded', { '/repo/hugo.toml': '' }, { cwd: '/other', root: '/repo/site', repos: { '/repo/site': '/repo' } }, 'deny'],
    ['a .claude-mixins over 1 MiB: guarded, not read in part', { '/work/site/.claude-mixins': 'generic-dev\n' }, { sizes: { '/work/site/.claude-mixins': 1_048_577 } }, 'deny'],
    ['a version-control error: guarded', {}, { vcsFails: true }, 'deny'],
    ['an unreadable .claude-mixins: guarded', {}, { unreadable: ['/work/site/.claude-mixins'] }, 'deny'],
    ['no session root: guarded', {}, { rootFails: true }, 'deny'],
  ]
  for (const [label, disk, place, expected] of cases) {
    test(label, async ($, on) => {
      const seen = hugoWorld(on, disk, place)
      expect(await outcome($)).toBe(expected)
      expect(seen.reached).toBe(expected === 'allow' ? 1 : 0)
    })
  }

  // A command that may run elsewhere is judged without looking at the project.
  const moves = [
    'cd site && sls deploy',
    'cd site; serverless deploy',
    'pushd site && sls deploy',
    'npx --prefix site sls deploy',
    'sh -c "cd site && sls deploy"',
    "bash -lc 'cd site && serverless deploy'",
    '(cd site && sls deploy)',
    'pnpm --filter site exec sls deploy',
    'pnpm -F site exec sls deploy',
  ]
  for (const command of moves) {
    test(`${JSON.stringify(command)} in a plain folder: guarded`, async ($, on) => {
      const seen = hugoWorld(on, {})
      expect((await $.tool.call({ tool: 'Bash', command })).deny).toBe(HUGO_REASON)
      expect(seen.reached).toBe(0)
      expect(seen.checks).toBe(0)
    })
  }

  test('a cd-like word that is no cd changes nothing', async ($, on) => {
    const seen = hugoWorld(on, {})
    const commands = ['abcd x; sls deploy', 'echo cdn && sls deploy', 'tool --cd-x && sls deploy', 'mkdir -p build && sls deploy']
    for (const command of commands) {
      expect((await $.tool.call({ tool: 'Bash', command })).deny).toBeUndefined()
    }
    expect(seen.reached).toBe(commands.length)
  })

  test('a command the guard would allow checks nothing', async ($, on) => {
    const seen = hugoWorld(on, {})
    await $.tool.call({ tool: 'Bash', command: 'sls package' })
    await $.tool.call({ tool: 'Bash', command: 'hugo --minify' })
    expect(seen.checks).toBe(0)
    expect(seen.reached).toBe(2)
  })

  test('the answer is kept for the turn and asked again after the next main-loop turn starts', async ($, on) => {
    const disk: Disk = {}
    on('turn.start', (_$, e) => ({ turnId: e.turnId }))
    const seen = hugoWorld(on, disk)
    expect(await outcome($)).toBe('allow')
    const first = seen.checks
    disk['/work/site/hugo.toml'] = '' // hugo new site, mid-turn
    expect(await outcome($)).toBe('allow')
    expect(seen.checks).toBe(first)
    await $.turn.start({ text: 'sub', turnId: 't0', agentId: 'a1' })
    expect(await outcome($)).toBe('allow')
    await $.turn.start({ text: 'next', turnId: 't1' })
    expect(await outcome($)).toBe('deny')
  })
})
