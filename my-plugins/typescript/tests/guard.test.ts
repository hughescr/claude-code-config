import type { On } from 'claude-code'
import { describe, expect, test, type Engine } from 'claude-code/testing'
import {
  EXPAND_SCRIPT,
  hasGlob,
  shellNormalize,
  splitWords,
  tscArgs,
  tscDecide,
  tscGuard,
  compilerName,
  TSC_REASON,
  TSRS_REASON,
} from '../hooks/guard'

// `reason` names the compiler a deny should mention; tsc when omitted.
type Row = { command: string; expect: 'allow' | 'deny'; reason?: string }
const reasonOf = (row: Row): string => row.reason ?? TSC_REASON

// Golden corpus: decisions recorded from the original shell hook (parity-checked).
const CORPUS: Row[] = [
  { command: 'tsc', expect: 'allow' },
  { command: 'tsc --noEmit', expect: 'allow' },
  { command: 'tsc src/a.ts', expect: 'deny' },
  { command: 'npx tsc a.tsx', expect: 'deny' },
  { command: 'pnpm dlx tsc a.ts', expect: 'deny' },
  { command: 'pnpm dlx  tsc a.ts', expect: 'deny' },
  { command: 'yarn tsc a.ts', expect: 'deny' },
  { command: 'bunx tsc a.ts', expect: 'deny' },
  { command: 'tsc -p tsconfig.json', expect: 'allow' },
  { command: 'tsc -p a.ts', expect: 'allow' },
  { command: 'tsc --outFile out.ts --noEmit', expect: 'allow' },
  { command: 'tsc -b a.ts', expect: 'deny' },
  { command: 'tsc a.mts', expect: 'allow' },
  { command: 'tsc a.d.ts', expect: 'deny' },
  { command: 'tsc "a.ts"', expect: 'allow' },
  { command: 'tsc a.ts;', expect: 'allow' },
  { command: 'tsc --noEmit && git add foo.ts', expect: 'deny' },
  { command: 'tsc --noEmit | head -50', expect: 'allow' },
  { command: 'cp a.ts b.ts\ntsc --noEmit', expect: 'deny' },
  { command: 'foo;tsc a.ts', expect: 'deny' },
  { command: './node_modules/.bin/tsc a.ts', expect: 'allow' },
  { command: 'npxtsc a.ts', expect: 'deny' },
  { command: 'mytsc a.ts', expect: 'allow' },
  { command: 'tsc --noEmit a.ts', expect: 'deny' },
  { command: 'echo tsc a.ts', expect: 'deny' },
  { command: 'tsc src/*', expect: 'allow' },
  { command: 'tsc nomatch*.ts', expect: 'deny' },
  { command: 'tsc nomatch*', expect: 'allow' },
  { command: 'tsc "src/*"', expect: 'allow' },
  { command: `${' '.repeat(40)}echo ok\ntsc a.ts`, expect: 'deny' },
  // tsrs shares tsc's rule; `tsrs-lint` is a different binary and never matches.
  { command: 'tsrs a.ts', expect: 'deny', reason: TSRS_REASON },
  { command: 'tsrs --noEmit src/a.tsx', expect: 'deny', reason: TSRS_REASON },
  { command: 'bunx tsrs a.ts', expect: 'deny', reason: TSRS_REASON },
  { command: 'npx tsrs a.ts', expect: 'deny', reason: TSRS_REASON },
  { command: 'false && tsrs a.ts', expect: 'deny', reason: TSRS_REASON },
  { command: 'tsrs --noEmit', expect: 'allow' },
  { command: 'tsrs -p tsconfig.json', expect: 'allow' },
  { command: 'tsrs -p tsconfig.types.json', expect: 'allow' },
  { command: 'tsrs --fast --noEmit', expect: 'allow' },
  { command: 'tsrs --lsp --stdio', expect: 'allow' },
  { command: 'tsrs-lint a.ts', expect: 'allow' },
  { command: 'node node_modules/tsrs/bin/tsrs a.ts', expect: 'allow' },
  { command: 'tsrs nomatch*.ts', expect: 'deny', reason: TSRS_REASON },
  // Both names: the compiler named last is the one in the message.
  { command: 'tsc --noEmit && tsrs a.ts', expect: 'deny', reason: TSRS_REASON },
  { command: 'tsrs --noEmit && tsc a.ts', expect: 'deny', reason: TSC_REASON },
  { command: '', expect: 'allow' },
]

// Rows with a glob word: in a session the answer comes from bash's pathname
// expansion in the session cwd. The corpus was recorded where nothing matches,
// so the glob stays literal; the tool.call path below stubs bash that way.
const NEEDS_EXPANSION = new Set([
  'tsc src/*',
  'tsc nomatch*',
  'tsc nomatch*.ts',
  'tsc "src/*"',
  'tsrs nomatch*.ts',
])

describe('literal-words path (tscGuard)', () => {
  for (const row of CORPUS) {
    test(`${row.expect}: ${JSON.stringify(row.command.slice(0, 60))}`, () => {
      const got = tscGuard(row.command)
      expect(got === undefined ? 'allow' : 'deny').toBe(row.expect)
      if (row.expect === 'deny') expect(got).toBe(reasonOf(row))
    })
  }
})

describe('helpers', () => {
  test('shellNormalize strips trailing newlines and NULs only', () => {
    expect(shellNormalize('tsc a.ts\n\n')).toBe('tsc a.ts')
    expect(shellNormalize('ts\0c')).toBe('tsc')
    expect(shellNormalize('\n\n')).toBe('')
    expect(shellNormalize('  a\n b')).toBe('  a\n b')
  })
  test('splitWords uses space, tab and newline only', () => {
    expect(splitWords(' a\tb\nc  d ')).toEqual(['a', 'b', 'c', 'd'])
    expect(splitWords('a b')).toEqual(['a b'])
  })
  test('hasGlob', () => {
    expect(hasGlob(['a.ts'])).toBe(false)
    expect(hasGlob(['a*'])).toBe(true)
    expect(hasGlob(['a?'])).toBe(true)
    expect(hasGlob(['[ab]'])).toBe(true)
  })
  test('tscDecide skip set', () => {
    expect(tscDecide(['--outDir', 'x.ts', 'y.js'])).toBeUndefined()
    expect(tscDecide(['--outDir', 'x.js', 'y.ts'])).toBe(TSC_REASON)
    expect(tscDecide(['-b', 'x.ts'])).toBe(TSC_REASON)
    expect(tscDecide(['a.mts', 'b.cts'])).toBeUndefined()
  })
  test('EXPAND_SCRIPT is an unquoted split+glob NUL emitter', () => {
    expect(EXPAND_SCRIPT).toBe(`for w in $1; do printf '%s\\0' "$w"; done`)
  })
  test('reasons name the compiler', () => {
    expect(TSRS_REASON).toBe(TSC_REASON.replaceAll('tsc', 'tsrs'))
    expect(tscDecide(['a.ts'], 'tsrs')).toBe(TSRS_REASON)
    expect(tscDecide(['a.ts'])).toBe(TSC_REASON)
  })
  test('compilerName picks the last compiler named', () => {
    expect(compilerName('tsc a.ts')).toBe('tsc')
    expect(compilerName('bunx tsrs a.ts')).toBe('tsrs')
    expect(compilerName('tsc tsrs a.ts')).toBe('tsrs')
    expect(compilerName('tsrs a\ntsc b')).toBe('tsc')
    expect(compilerName('tsrs-lint a.ts')).toBe('tsc')
  })
  test('tscArgs strips through the last tsrs too', () => {
    expect(tscArgs('tsrs --noEmit')).toBe('--noEmit')
    expect(tscArgs('pnpm dlx tsrs a.ts')).toBe('a.ts')
    expect(tscArgs('tsrs-lint a.ts')).toBeUndefined()
  })
  test('tscArgs strips through the last tsc per line', () => {
    expect(tscArgs('npx tsc a.ts')).toBe('a.ts')
    expect(tscArgs('pnpm dlx tsc a.ts')).toBe('a.ts')
    expect(tscArgs('cp a.ts b.ts\ntsc x')).toBe('cp a.ts b.ts\nx')
    expect(tscArgs('ls')).toBeUndefined()
    expect(tscArgs('')).toBeUndefined()
  })
})

describe('performance (adversarial 1 MB inputs stay linear)', () => {
  const MB = 1_000_000
  const inputs: Record<string, string> = {
    leadingSpaces: ' '.repeat(MB) + 'echo ok',
    spacesThenTsc: ' '.repeat(MB) + 'tsc a.mts',
    npxSpaces: 'npx' + ' '.repeat(MB),
    npxSpacesNoTsc: 'npx' + ' '.repeat(MB) + 'x',
    repeatedTsc: 'tsc '.repeat(MB / 4),
    repeatedNpx: 'npx '.repeat(MB / 4) + 'tsc',
    manyLines: 'tsc a\n'.repeat(MB / 6),
    dlxSpaces: 'pnpm dlx' + ' '.repeat(MB) + 'x',
  }
  for (const [name, input] of Object.entries(inputs)) {
    test(`${name} within budget`, () => {
      const t0 = Date.now()
      tscGuard(input)
      expect(Date.now() - t0 < 1500).toBe(true)
    })
  }
})

// Through the tool-call path: the plugin's hook over a stand-in engine. The
// stand-in counts how often a call reaches the engine, so an allow is proven by
// the call arriving and a deny by it not arriving.
const BASH_RESULT = { result: 'ok' } as const

/** The files of the stand-in disk, by path: a text, or `DIR` for a directory. */
type Disk = Record<string, string>
const DIR = '<dir>'
const TS_PROJECT: Disk = { '/work/dir/tsconfig.json': '{}' }

type Place = {
  cwd?: string
  root?: string
  /** The repository root `$.vcs.detect` answers for the command's directory; none when absent. */
  repo?: string
  /** Repository roots by the path asked about, beside `repo`. */
  repos?: Record<string, string>
  /** File sizes that differ from the text's length. */
  sizes?: Record<string, number>
  /** `$.vcs.detect` fails. */
  vcsFails?: boolean
  /** Paths that exist and cannot be read. */
  unreadable?: readonly string[]
  /** `$.session.root` fails. */
  rootFails?: boolean
}

/** Stands in for the session's place and its disk; counts the checks the guard makes. */
function projectStub(on: On, disk: Disk, place: Place = {}): { checks: number } {
  const seen = { checks: 0 }
  const unreadable = new Set(place.unreadable ?? [])
  on('session.cwd', () => ({ value: place.cwd ?? '/work/dir' }))
  on('session.root', () => (place.rootFails === true ? { deny: 'no root' } : { value: place.root ?? place.cwd ?? '/work/dir' }))
  on('vcs.detect', (_$, e) => {
    if (place.vcsFails === true) throw new Error('vcs is down')
    const cwd = place.cwd ?? '/work/dir'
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

function engineStub(
  on: On,
  state: { reached: number; runs: ProcessRunCall[] },
  run?: (call: ProcessRunCall) => ProcessRunAnswer,
  disk: Disk = TS_PROJECT,
  place: Place = {},
) {
  on('tool.call', { tool: 'Bash' }, () => {
    state.reached++
    return BASH_RESULT
  })
  projectStub(on, disk, place)
  on('process.run', (_$, e) => {
    const call = { argv: e.argv, init: e.init }
    state.runs.push(call)
    return run ? run(call) : { value: expansion('') }
  })
}

type ProcessRunCall = { argv: readonly string[]; init: unknown }
type ProcessRunAnswer = { value: ReturnType<typeof expansion> } | { deny: string }

// Stands in for bash expanding in a directory where no glob matches: every glob
// stays literal, so the output is the argument split on IFS.
function noMatchRun(call: ProcessRunCall): ProcessRunAnswer {
  const args = String(call.argv[4])
  return { value: expansion(args.split(/[ \t\n]+/).filter(Boolean).map(w => w + '\0').join('')) }
}

function expansion(stdout: string, over: { exitCode?: number; isStdoutTruncated?: boolean } = {}) {
  return {
    exitCode: over.exitCode ?? 0,
    stdout,
    stderr: '',
    isStdoutTruncated: over.isStdoutTruncated ?? false,
    isStderrTruncated: false,
  }
}

// In this engine build (2.1.287) a hook's `{ deny }` makes `$.tool.call` resolve to exactly `{ deny: reason }`.
const denyOf = (r: unknown): string | undefined => (r as { deny?: string }).deny

describe('tool.call path', () => {
  for (const row of CORPUS) {
    test(`${row.expect}: ${JSON.stringify(row.command.slice(0, 60))}`, async ($, on) => {
      const state = { reached: 0, runs: [] as ProcessRunCall[] }
      engineStub(on, state, noMatchRun)
      const r = await $.tool.call({ tool: 'Bash', command: row.command })
      expect(state.runs.length).toBe(NEEDS_EXPANSION.has(row.command) ? 1 : 0)
      if (row.expect === 'deny') {
        expect(state.reached).toBe(0)
        expect(denyOf(r)).toBe(reasonOf(row))
      } else {
        expect(state.reached).toBe(1)
        expect(denyOf(r)).toBeUndefined()
      }
    })
  }
})

describe('glob expansion fallback', () => {
  // The kit has no real process: $.process.run is stubbed and the test checks
  // what the plugin sends. Real expansion parity is checked by the bun harness
  // against the original shell hook.
  const expectDeny = async ($: Engine, state: { reached: number }, command: string) => {
    const r = await $.tool.call({ tool: 'Bash', command })
    expect(state.reached).toBe(0)
    expect(denyOf(r)).toBe(TSC_REASON)
  }
  const expectAllow = async ($: Engine, state: { reached: number }, command: string) => {
    const r = await $.tool.call({ tool: 'Bash', command })
    expect(state.reached).toBe(1)
    expect(denyOf(r)).toBeUndefined()
  }

  test('runs bash with the expansion script, args and session cwd', async ($, on) => {
    const state = { reached: 0, runs: [] as ProcessRunCall[] }
    engineStub(on, state, () => ({ value: expansion('src/a.ts\0') }))
    await expectDeny($, state, 'tsc src/*')
    expect(state.runs).toEqual([
      {
        argv: ['/bin/bash', '-c', EXPAND_SCRIPT, 'tsc-guard', 'src/*'],
        init: { cwd: '/work/dir', timeoutMs: 3000 },
      },
    ])
  })

  test('multi-line command passes the stripped args', async ($, on) => {
    const state = { reached: 0, runs: [] as ProcessRunCall[] }
    engineStub(on, state, () => ({ value: expansion('a.js\0') }))
    await expectAllow($, state, 'cp x y\ntsc src/*')
    expect(state.runs[0]?.argv[4]).toBe('cp x y\nsrc/*')
  })

  test('expansion result replaces the literal words', async ($, on) => {
    const state = { reached: 0, runs: [] as ProcessRunCall[] }
    engineStub(on, state, () => ({ value: expansion('js/x.js\0') }))
    await expectAllow($, state, 'tsc nomatch*.ts')
    expect(state.runs.length).toBe(1)
  })

  test('skip-next applies to the first expanded word', async ($, on) => {
    const state = { reached: 0, runs: [] as ProcessRunCall[] }
    engineStub(on, state, () => ({ value: expansion('-p\0a.ts\0b.js\0') }))
    await expectAllow($, state, 'tsc -p *')
  })

  test('empty expansion allows', async ($, on) => {
    const state = { reached: 0, runs: [] as ProcessRunCall[] }
    engineStub(on, state, () => ({ value: expansion('') }))
    await expectAllow($, state, 'tsc nomatch*.ts')
  })

  test('no spawn without a glob or without the tsc gate', async ($, on) => {
    const state = { reached: 0, runs: [] as ProcessRunCall[] }
    engineStub(on, state)
    await $.tool.call({ tool: 'Bash', command: 'tsc --noEmit' })
    await $.tool.call({ tool: 'Bash', command: 'ls src/*' })
    expect(state.runs.length).toBe(0)
  })

  test('spawn failure keeps the literal words', async ($, on) => {
    const state = { reached: 0, runs: [] as ProcessRunCall[] }
    engineStub(on, state, () => ({ deny: 'spawn failed' }))
    await expectDeny($, state, 'tsc nomatch*.ts')
  })

  test('non-zero exit keeps the literal words', async ($, on) => {
    const state = { reached: 0, runs: [] as ProcessRunCall[] }
    engineStub(on, state, () => ({ value: expansion('js/x.js\0', { exitCode: 1 }) }))
    await expectDeny($, state, 'tsc nomatch*.ts')
  })

  test('truncated output keeps the literal words', async ($, on) => {
    const state = { reached: 0, runs: [] as ProcessRunCall[] }
    engineStub(on, state, () => ({ value: expansion('js/x.js\0', { isStdoutTruncated: true }) }))
    await expectDeny($, state, 'tsc nomatch*.ts')
  })
})

// The plugin loads in every session, so the guard first checks that it is in a TypeScript project.
describe('only in a TypeScript project', () => {
  const DENIED = 'tsc src/a.ts'
  const setup = (on: On, disk: Disk, place: Place = {}) => {
    const state = { reached: 0, runs: [] as ProcessRunCall[] }
    engineStub(on, state, noMatchRun, disk, place)
    return state
  }
  const outcome = async ($: Engine): Promise<'allow' | 'deny'> =>
    denyOf(await $.tool.call({ tool: 'Bash', command: DENIED })) === undefined ? 'allow' : 'deny'

  const cases: readonly [string, Disk, Place, 'allow' | 'deny'][] = [
    ['a plain folder: passed through', {}, {}, 'allow'],
    ['package.json without typescript: passed through', { '/work/dir/package.json': '{"name":"x"}' }, {}, 'allow'],
    ['tsconfig.json: guarded', TS_PROJECT, {}, 'deny'],
    ['a typescript devDependency: guarded', { '/work/dir/package.json': '{"devDependencies":{"typescript":"^5"}}' }, {}, 'deny'],
    ['a typescript dependency: guarded', { '/work/dir/package.json': '{"dependencies":{"typescript":"7.0.2"}}' }, {}, 'deny'],
    ['a tsrs devDependency alone: guarded', { '/work/dir/package.json': '{"devDependencies":{"tsrs":"^7.1.0"}}' }, {}, 'deny'],
    ['a tsrs dependency alone: guarded', { '/work/dir/package.json': '{"dependencies":{"tsrs":"7.1.0"}}' }, {}, 'deny'],
    ['a package named like a compiler: passed through', { '/work/dir/package.json': '{"devDependencies":{"tsrs-lint":"1","typescript-eslint":"8"}}' }, {}, 'allow'],
    ['broken package.json: passed through', { '/work/dir/package.json': '{"devDependencies":' }, {}, 'allow'],
    ['a tsconfig.json directory does not count', { '/work/dir/tsconfig.json': DIR }, {}, 'allow'],
    ['tsconfig.json at the session root: guarded', { '/work/tsconfig.json': '{}' }, { cwd: '/work/dir/sub', root: '/work' }, 'deny'],
    ['tsconfig.json at the repository root: guarded', { '/repo/tsconfig.json': '{}' }, { cwd: '/repo/src', repo: '/repo' }, 'deny'],
    ['.claude-mixins naming typescript: guarded', { '/work/dir/.claude-mixins': '# here\n typescript \n' }, {}, 'deny'],
    ['.claude-mixins naming only others: passed through', { '/work/dir/.claude-mixins': 'hugo\ngeneric-dev # x\n' }, {}, 'allow'],
    ['.claude-mixins at the repository root does not count', { '/repo/.claude-mixins': 'typescript\n' }, { cwd: '/repo/src', repo: '/repo' }, 'allow'],
    ['tsconfig.json at the session repository root, the command elsewhere: guarded', { '/repo/tsconfig.json': '{}' }, { cwd: '/other', root: '/repo/pkg', repos: { '/repo/pkg': '/repo' } }, 'deny'],
    ['a BOM before package.json: still read', { '/work/dir/package.json': '\uFEFF{"devDependencies":{"typescript":"^5"}}' }, {}, 'deny'],
    ['a package.json over 1 MiB: guarded, not read in part', { '/work/dir/package.json': '{"name":"x"}' }, { sizes: { '/work/dir/package.json': 1_048_577 } }, 'deny'],
    ['a .claude-mixins over 1 MiB: guarded', { '/work/dir/.claude-mixins': 'hugo\n' }, { sizes: { '/work/dir/.claude-mixins': 1_048_577 } }, 'deny'],
    ['a version-control error: guarded', {}, { vcsFails: true }, 'deny'],
    ['an unreadable package.json: guarded', {}, { unreadable: ['/work/dir/package.json'] }, 'deny'],
    ['no session root: guarded', {}, { rootFails: true }, 'deny'],
  ]
  for (const [label, disk, place, expected] of cases) {
    test(label, async ($, on) => {
      const state = setup(on, disk, place)
      expect(await outcome($)).toBe(expected)
      expect(state.reached).toBe(expected === 'allow' ? 1 : 0)
    })
  }

  // A command that may run elsewhere is judged without looking at the project.
  const moves: readonly string[] = [
    'cd sub && tsc file.ts',
    'cd sub; tsc file.ts',
    'pushd sub && tsc file.ts',
    'true|cd sub && tsc file.ts',
    'pnpm -C sub tsc file.ts',
    'yarn --cwd sub tsc file.ts',
    'npm --prefix=sub exec tsc file.ts',
    'tsc --project sub/tsconfig.json file.ts',
    'bash -lc "cd sub && tsc file.ts --noEmit"',
    "sh -c 'pushd sub && tsc file.ts --noEmit'",
    '(cd sub && tsc file.ts --noEmit)',
    'pnpm --filter web exec tsc file.ts',
    'pnpm --filter=web exec tsc file.ts',
    'pnpm -F web exec tsc file.ts',
  ]
  for (const command of moves) {
    test(`${JSON.stringify(command)} in a plain folder: guarded`, async ($, on) => {
      const state = setup(on, {})
      const r = await $.tool.call({ tool: 'Bash', command })
      expect(denyOf(r)).toBe(TSC_REASON)
      expect(state.reached).toBe(0)
    })
  }

  test('a cd-like word that is no cd changes nothing', async ($, on) => {
    const state = setup(on, {})
    const commands = [
      'abcd x; tsc file.ts',
      'echo cdrom && tsc file.ts',
      'ls -P && tsc file.ts',
      'tool --cd-x && tsc file.ts',
      './cd && tsc file.ts',
      'mkdir -p build && tsc file.ts',
    ]
    for (const command of commands) {
      expect(denyOf(await $.tool.call({ tool: 'Bash', command }))).toBeUndefined()
    }
    expect(state.reached).toBe(commands.length)
  })

  test('a command the guard does not judge checks nothing', async ($, on) => {
    const state = { reached: 0, runs: [] as ProcessRunCall[] }
    on('tool.call', { tool: 'Bash' }, () => {
      state.reached++
      return BASH_RESULT
    })
    const seen = projectStub(on, {})
    await $.tool.call({ tool: 'Bash', command: 'ls src' })
    await $.tool.call({ tool: 'Bash', command: 'mytsc a.ts' })
    expect(seen.checks).toBe(0)
    expect(state.reached).toBe(2)
  })

  test('the answer is kept for the turn and asked again after the next main-loop turn starts', async ($, on) => {
    const disk: Disk = {}
    on('tool.call', { tool: 'Bash' }, () => BASH_RESULT)
    on('turn.start', (_$, e) => ({ turnId: e.turnId }))
    on('process.run', () => ({ value: expansion('') }))
    const seen = projectStub(on, disk)
    expect(await outcome($)).toBe('allow')
    const first = seen.checks
    disk['/work/dir/tsconfig.json'] = '{}' // tsc --init, mid-turn
    expect(await outcome($)).toBe('allow')
    expect(seen.checks).toBe(first)
    await $.turn.start({ text: 'sub', turnId: 't0', agentId: 'a1' })
    expect(await outcome($)).toBe('allow')
    await $.turn.start({ text: 'next', turnId: 't1' })
    expect(await outcome($)).toBe('deny')
  })
})
