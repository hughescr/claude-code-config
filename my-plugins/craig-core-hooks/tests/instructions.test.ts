import type { InstructionFile, On, VcsWorkingCopy } from 'claude-code'
import type { Engine } from 'claude-code/testing'
import { describe, expect, mock, test } from 'claude-code/testing'
import {
  FALLBACK_MARKER,
  HUGO_CONFIG_FILES,
  PROJECT_FILE_LIMIT,
  availabilityLine,
  contextFiles,
  declaresTypescript,
  displayPath,
  effortLine,
  firstTrue,
  isXcodeProject,
  namesCode,
  projectSkipped,
  startFiles,
  withReferencePath,
} from '../hooks/loadout'

// Stand-ins for the engine beneath the plugin. Each instruction file reads as `TEXT OF <name>`, so a test can tell
// which files a conversation got. Paths are fixtures; nothing touches the disk. Each test loads the module afresh,
// as a reload does.

/** The shared files of every project type: what a folder whose type cannot be told gets. */
const EVERY_TYPE = ['GIT.md', 'CODE.md', 'TYPESCRIPT.md', 'HUGO.md']

const HOME = '/home/craig'
const PLAIN = '/work/plain'
const REPO = '/work/repo'
const SUB = '/work/repo/src'
const WORKTREE = '/work/repo-wt'
const CODE = '/work/code'
const APP = '/work/app'
const GIT_CODE = '/work/gitcode'
const JJ = '/work/jj'
const USER_CLAUDE = `${HOME}/.claude/CLAUDE.md`

const text = (name: string): string => `TEXT OF ${name}`
const OTHER_PLUGIN = 'another plugin says hello'
const FALLBACK = `${FALLBACK_MARKER}\nthe fallback text`

type Listing = Record<string, { name: string; kind: 'file' | 'dir' | 'other' }[]>
type Kind = 'file' | 'dir' | 'other'

/** Switches a test flips after the world is built (the world cannot be hooked again once `$` was called). */
type Control = { rootFails: boolean }

type World = {
  root?: string
  copies?: Record<string, VcsWorkingCopy>
  listings?: Listing
  /** A directory that can be neither listed nor looked into. */
  failList?: string
  failVcs?: boolean
  /** Paths that exist besides the listed entries (a project's own files). */
  exists?: readonly string[]
  /** Readable files and their text (`.claude-mixins`, `package.json`); each also exists. */
  files?: Record<string, string>
  /** Paths that exist and cannot be read. */
  failRead?: readonly string[]
  /** Paths whose existence cannot be checked. */
  failExists?: readonly string[]
  /** Where a path lands; every other path lands on itself. */
  realPaths?: Record<string, string>
  kinds?: Record<string, Kind>
  sizes?: Record<string, number>
  /** Every stat answers this real path (the plugin's own path is unknown to a test). */
  everyRealPath?: string
  env?: Record<string, string>
  /** `~/.claude/CLAUDE.md` is not craig-core's common file. */
  nonNativeHome?: boolean
  /** No other plugin answers SessionStart / SubagentStart. */
  alone?: boolean
  control?: Control
}

type Seen = { logs: string[]; invalidated: string[]; vcsCalls: number; listed: string[]; reads: string[] }

const copy = (root: string, mainRoot: string = root, vcs = 'git'): VcsWorkingCopy => ({
  vcs,
  root,
  mainRoot,
  revision: null,
  branch: 'main',
  defaultBranch: null,
  remote: null,
})

const COPIES: Record<string, VcsWorkingCopy> = {
  [REPO]: copy(REPO),
  [SUB]: copy(REPO),
  [WORKTREE]: copy(WORKTREE, `${REPO}/.git`),
  [GIT_CODE]: copy(GIT_CODE),
  [JJ]: copy(JJ, JJ, 'jj'),
}

const LISTINGS: Listing = {
  [PLAIN]: [{ name: 'notes.md', kind: 'file' }],
  [REPO]: [
    { name: 'README.md', kind: 'file' },
    { name: 'src', kind: 'dir' },
  ],
  [SUB]: [{ name: 'main.go', kind: 'file' }],
  [WORKTREE]: [{ name: 'Cargo.toml', kind: 'file' }],
  [CODE]: [{ name: 'package.json', kind: 'file' }],
  [APP]: [{ name: 'App.xcodeproj', kind: 'dir' }],
  [GIT_CODE]: [{ name: 'go.mod', kind: 'file' }],
  [JJ]: [],
  [`${HOME}/.claude/agents`]: [],
}

const parentOf = (path: string): string => path.slice(0, path.lastIndexOf('/'))
const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1)
const projectText = (path: string): string => `project file at ${path}\r\nsecond line`

function world(on: On, w: World = {}): Seen {
  const seen: Seen = { logs: [], invalidated: [], vcsCalls: 0, listed: [], reads: [] }
  const copies = w.copies ?? COPIES
  const listings = w.listings ?? LISTINGS
  const files = w.files ?? {}
  const failRead = new Set(w.failRead ?? [])
  const exists = new Set([...(w.exists ?? []), ...failRead])
  const isPresent = (path: string): boolean => exists.has(path) || files[path] !== undefined
  const failExists = new Set(w.failExists ?? [])
  const real = (path: string): string => w.realPaths?.[path] ?? path
  mock.env(on, { HOME, ...(w.env ?? {}) })
  on('session.root', () => (w.control?.rootFails === true ? { deny: 'no session root' } : { value: w.root ?? PLAIN }))
  on('vcs.detect', (_$, e) => {
    seen.vcsCalls += 1
    if (w.failVcs === true) throw new Error('vcs is down')
    return copies[e.path] ?? null
  })
  on('fs.list', (_$, e) => {
    seen.listed.push(e.path)
    const entries = listings[e.path]
    return e.path === w.failList || entries === undefined
      ? { deny: `ENOENT: ${e.path}` }
      : { value: entries.map(entry => ({ ...entry, size: 0, mtimeMs: 0, isLink: false })) }
  })
  on('fs.read', (_$, e) => {
    seen.reads.push(e.path)
    if (failRead.has(e.path)) return { deny: `EACCES: ${e.path}` }
    const known = files[e.path]
    if (known !== undefined) {
      const from = e.offset ?? 0
      return { value: e.length === undefined ? known.slice(from) : known.slice(from, from + e.length) }
    }
    const own = /\/instructions\/([^/]+)$/u.exec(e.path)
    if (own !== null) return { value: text(own[1] ?? '') }
    if (e.path === USER_CLAUDE) return w.nonNativeHome === true ? { value: '# somebody else' } : { value: text('COMMON-CLAUDE.md') }
    if (e.path.includes('/.claude/')) {
      const body = projectText(e.path)
      return { value: e.length === undefined ? body : body.slice(0, e.length) }
    }
    // A package.json that is only listed declares nothing.
    if (nameOf(e.path) === 'package.json') return { value: '{"name":"x"}' }
    return { deny: `ENOENT: ${e.path}` }
  })
  on('fs.exists', (_$, e) => {
    const dir = parentOf(e.path)
    if (failExists.has(e.path) || dir === w.failList) return { deny: `EPERM: ${e.path}` }
    return { value: isPresent(e.path) || (listings[dir] ?? []).some(entry => entry.name === nameOf(e.path)) }
  })
  on('fs.stat', (_$, e) => {
    const realPath = w.everyRealPath ?? real(e.path)
    const listed = (listings[parentOf(e.path)] ?? []).find(entry => entry.name === nameOf(e.path))?.kind
    const kind = w.kinds?.[e.path] ?? listed ?? (isPresent(e.path) || e.path === USER_CLAUDE ? 'file' : 'dir')
    const size = w.sizes?.[e.path] ?? files[e.path]?.length ?? 40
    return { value: { kind, size, mtimeMs: 0, isLink: realPath !== e.path, realPath, version: 1 } } as never
  })
  on('ui.log', (_$, e) => {
    seen.logs.push(e.text)
    return { value: undefined }
  })
  on('ui.invalidate', (_$, e) => {
    seen.invalidated.push(e.event)
    return { value: undefined }
  })
  on('prompt.context', (_$, e) => ({ blocks: e.blocks, instructionFiles: e.instructionFiles ?? [] }))
  on('classic.SessionStart', () => (w.alone === true ? {} : { additionalContext: [FALLBACK, OTHER_PLUGIN] }))
  on('classic.SubagentStart', () => (w.alone === true ? {} : { additionalContext: [OTHER_PLUGIN] }))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  return seen
}

const NATIVE: InstructionFile = { path: USER_CLAUDE, kind: 'user', content: text('COMMON-CLAUDE.md') }

/** The names of the plugin files the conversation's instruction files gained. */
async function contextNames($: Engine, files: readonly InstructionFile[] = [NATIVE]): Promise<string[]> {
  const out = await $.prompt.context({ blocks: [{ name: 'claudeMd', text: 'x' }], instructionFiles: files })
  return (out.instructionFiles ?? []).slice(files.length).map(f => f.path.split('/').pop() ?? '')
}

async function sessionStart(
  $: Engine,
  cwd: string,
  source: 'startup' | 'resume' | 'clear' | 'compact' | 'fork' = 'startup',
): Promise<string[]> {
  const out = await $.classic.SessionStart({ source, cwd })
  return out.additionalContext ?? []
}

async function subagentStart($: Engine, cwd: string): Promise<string[]> {
  const out = await $.classic.SubagentStart({ agent_id: 'a1', agent_type: 'general-purpose', cwd })
  return out.additionalContext ?? []
}

const projectMarker = (path: string): string => `<!-- project instructions: ${path} -->`

describe('load-outs', () => {
  const none = { git: false, code: false, typescript: false, hugo: false }
  const both = { ...none, git: true, code: true }
  const hugo = { ...none, hugo: true }
  const typescript = { ...none, code: true, typescript: true }

  test('main gets MAIN and ROUTING everywhere, the git and code parts as detected', () => {
    expect(startFiles('main', none, none)).toEqual(['MAIN-CLAUDE.md', 'ROUTING.md'])
    expect(startFiles('main', both, both)).toEqual(['MAIN-CLAUDE.md', 'ROUTING.md', 'GIT-MAIN.md', 'CODE-MAIN.md'])
    expect(contextFiles(both)).toEqual(['GIT.md', 'CODE.md'])
    expect(contextFiles(none)).toEqual([])
  })

  test('a sub-agent gets the shared files only when the session directory did not qualify', () => {
    expect(startFiles('subagent', both, both)).toEqual(['SUBAGENT-CLAUDE.md', 'CODE-SUBAGENT.md'])
    expect(startFiles('subagent', both, none)).toEqual(['SUBAGENT-CLAUDE.md', 'GIT.md', 'CODE.md', 'CODE-SUBAGENT.md'])
    expect(startFiles('subagent', none, both)).toEqual(['SUBAGENT-CLAUDE.md'])
  })

  test('Hugo adds its one shared file for both roles, and nothing for a role alone', () => {
    expect(contextFiles(hugo)).toEqual(['HUGO.md'])
    expect(startFiles('main', hugo, hugo)).toEqual(['MAIN-CLAUDE.md', 'ROUTING.md'])
    expect(startFiles('subagent', hugo, hugo)).toEqual(['SUBAGENT-CLAUDE.md'])
    expect(startFiles('subagent', hugo, none)).toEqual(['SUBAGENT-CLAUDE.md', 'HUGO.md'])
  })

  test('TypeScript adds its one shared file for both roles, after the code files', () => {
    expect(contextFiles(typescript)).toEqual(['CODE.md', 'TYPESCRIPT.md'])
    expect(startFiles('main', typescript, typescript)).toEqual(['MAIN-CLAUDE.md', 'ROUTING.md', 'CODE-MAIN.md'])
    expect(startFiles('subagent', typescript, typescript)).toEqual(['SUBAGENT-CLAUDE.md', 'CODE-SUBAGENT.md'])
    expect(startFiles('subagent', typescript, none)).toEqual(['SUBAGENT-CLAUDE.md', 'CODE.md', 'CODE-SUBAGENT.md', 'TYPESCRIPT.md'])
  })

  test('the reference folder of an instruction text is given by absolute path; other text is unchanged', () => {
    expect(withReferencePath('Read there, in `reference/`: `A.md`, not reference/ or $&.', '/p/$&/instructions')).toBe(
      'Read there, in `/p/$&/instructions/reference/`: `A.md`, not reference/ or $&.',
    )
  })

  test('*.xcodeproj counts as a directory or a link, never as a plain file or a bare suffix', () => {
    expect(isXcodeProject({ name: 'Foo.xcodeproj', kind: 'dir' })).toBe(true)
    expect(isXcodeProject({ name: 'Foo.xcodeproj', kind: 'other' })).toBe(true)
    expect(isXcodeProject({ name: 'Foo.xcodeproj', kind: 'file' })).toBe(false)
    expect(isXcodeProject({ name: '.xcodeproj', kind: 'dir' })).toBe(false)
  })

  test('firstTrue answers at the first hit and rejects only when nothing hit', async () => {
    const never = new Promise<boolean>(() => {})
    expect(await firstTrue([never, Promise.resolve(true)])).toBe(true)
    expect(await firstTrue([Promise.resolve(false), Promise.resolve(false)])).toBe(false)
    expect(await firstTrue([])).toBe(false)
    expect(await firstTrue([Promise.reject(new Error('refused')), Promise.resolve(true)])).toBe(true)
    let rejected = false
    await firstTrue([Promise.reject(new Error('refused')), Promise.resolve(false)]).catch(() => {
      rejected = true
    })
    expect(rejected).toBe(true)
  })

  test('a displayed path cannot end a comment or start a line', () => {
    expect(displayPath('/a/b-->c\nd\re')).toBe('/a/b--\\>c\\nd?e')
  })

  test('availability and effort lines match the former shell hook', () => {
    expect(availabilityLine('http://127.0.0.1:8317/', true)).toContain(
      'available in this session (ANTHROPIC_BASE_URL is the utraque proxy',
    )
    expect(availabilityLine(undefined, false)).toContain(
      'unavailable in this session (ANTHROPIC_BASE_URL is not http://127.0.0.1:8317 and no gpt-*/deepseek-* agents are installed)',
    )
    expect(availabilityLine('http://127.0.0.1:8317', false)).toContain('(no gpt-*/deepseek-* agents are installed)')
    expect(effortLine('cli')).toBeUndefined()
    expect(effortLine('sdk-cli')).toBeUndefined()
    expect(effortLine(undefined)).toBeUndefined()
    expect(effortLine('remote_cowork')).toContain('omit effort')
  })
})

describe('prompt.context detection', () => {
  const cases: readonly [string, string, string[]][] = [
    ['plain folder', PLAIN, []],
    ['repository root', REPO, ['GIT.md']],
    ['subdirectory of a repository', SUB, ['GIT.md']],
    ['worktree with a marker at its root', WORKTREE, ['GIT.md', 'CODE.md']],
    ['code marker in the directory, no repository', CODE, ['CODE.md']],
    ['*.xcodeproj in the directory', APP, ['CODE.md']],
    ['repository with a marker at the directory', GIT_CODE, ['GIT.md', 'CODE.md']],
    ['a working copy of another version-control system is not git', JJ, []],
  ]
  for (const [label, root, expected] of cases) {
    test(label, async ($, on) => {
      world(on, { root })
      expect(await contextNames($)).toEqual(expected)
    })
  }

  test('a directory named like a fixed marker does not count; a link to a marker file does', async ($, on) => {
    world(on, {
      root: PLAIN,
      listings: { ...LISTINGS, [PLAIN]: [{ name: 'package.json', kind: 'dir' }], [CODE]: [{ name: 'go.mod', kind: 'other' }] },
    })
    expect(await contextNames($)).toEqual([])
  })

  test('a link to a fixed marker file counts', async ($, on) => {
    world(on, { root: CODE, listings: { ...LISTINGS, [CODE]: [{ name: 'go.mod', kind: 'other' }] } })
    expect(await contextNames($)).toEqual(['CODE.md'])
  })

  test('a code marker at the repository root counts in a subdirectory', async ($, on) => {
    world(on, { root: SUB, listings: { ...LISTINGS, [REPO]: [{ name: 'go.mod', kind: 'file' }] } })
    expect(await contextNames($)).toEqual(['GIT.md', 'CODE.md'])
  })

  test('a fixed marker answers without listing; a directory is listed only to look for *.xcodeproj', async ($, on) => {
    const seen = world(on, { root: CODE })
    expect(await contextNames($)).toEqual(['CODE.md'])
    expect(seen.listed.filter(p => p.startsWith('/work/'))).toEqual([])
  })

  test('without a fixed marker the directory is listed once', async ($, on) => {
    const seen = world(on, { root: PLAIN })
    await contextNames($)
    expect(seen.listed.filter(p => p.startsWith('/work/'))).toEqual([PLAIN])
  })

  test('detection is kept for the turn and done again after the next main-loop turn starts', async ($, on) => {
    const seen = world(on, { root: GIT_CODE })
    await contextNames($)
    await contextNames($)
    expect(seen.vcsCalls).toBe(1)
    await $.turn.start({ text: 'next', turnId: 't1' })
    expect(seen.vcsCalls).toBe(2)
    await contextNames($)
    expect(seen.vcsCalls).toBe(2)
  })

  test('a directory that cannot be looked into loads every type, and says so in the transcript', async ($, on) => {
    const seen = world(on, { root: PLAIN, failList: PLAIN })
    expect(await contextNames($)).toEqual(EVERY_TYPE)
    expect(seen.logs.some(l => l.includes('could not detect the project type of /work/plain'))).toBe(true)
  })

  test('a version-control error loads every type', async ($, on) => {
    world(on, { root: CODE, failVcs: true })
    expect(await contextNames($)).toEqual(EVERY_TYPE)
  })

  test('the content is deterministic: two answers are equal', async ($, on) => {
    world(on, { root: GIT_CODE })
    const input = { blocks: [{ name: 'claudeMd', text: 'x' }], instructionFiles: [NATIVE] }
    const first = await $.prompt.context(input)
    const second = await $.prompt.context(input)
    expect(second.instructionFiles).toEqual(first.instructionFiles)
    const git = first.instructionFiles?.[1]
    expect(git?.path.endsWith('/instructions/GIT.md')).toBe(true)
    expect(git?.kind).toBe('user')
    expect(git?.content).toBe(text('GIT.md'))
  })
})

describe('prompt.context and the native CLAUDE.md', () => {
  test('a user CLAUDE.md with the common text counts as native', async ($, on) => {
    world(on, { root: PLAIN })
    expect(await contextNames($, [NATIVE])).toEqual([])
  })

  test('a user CLAUDE.md linked to any craig-core-hooks common file counts as native', async ($, on) => {
    const linked: InstructionFile = { ...NATIVE, content: 'an older checkout of the common text' }
    world(on, {
      root: PLAIN,
      realPaths: { [NATIVE.path]: `${HOME}/.claude/my-plugins/craig-core-hooks/instructions/COMMON-CLAUDE.md` },
    })
    expect(await contextNames($, [linked])).toEqual([])
  })

  test("without it (cloud, Cowork, someone else's CLAUDE.md) the common file is added first", async ($, on) => {
    world(on, { root: REPO })
    expect(await contextNames($, [])).toEqual(['COMMON-CLAUDE.md', 'GIT.md'])
    expect(await contextNames($, [{ ...NATIVE, content: '# somebody else' }])).toEqual(['COMMON-CLAUDE.md', 'GIT.md'])
  })

  for (const kind of ['project', 'local', 'memory'] as const) {
    test(`a ${kind} file never counts, by its text or by its path`, async ($, on) => {
      world(on, { root: PLAIN })
      const sameText: InstructionFile = { path: `${REPO}/CLAUDE.md`, kind, content: text('COMMON-CLAUDE.md') }
      const samePath: InstructionFile = { path: `${REPO}/vendor/craig-core-hooks/instructions/COMMON-CLAUDE.md`, kind, content: 'x' }
      expect(await contextNames($, [sameText])).toEqual(['COMMON-CLAUDE.md'])
      expect(await contextNames($, [samePath])).toEqual(['COMMON-CLAUDE.md'])
    })
  }
})

describe('classic.SessionStart', () => {
  test('main in a git code project: MAIN, ROUTING, GIT-MAIN, CODE-MAIN and the session line', async ($, on) => {
    world(on, { root: GIT_CODE })
    const [mine] = await sessionStart($, GIT_CODE)
    for (const name of ['MAIN-CLAUDE.md', 'ROUTING.md', 'GIT-MAIN.md', 'CODE-MAIN.md']) {
      expect(mine).toContain(`<!-- craig-core: ${name} -->\n${text(name)}`)
    }
    expect(mine).toContain('Cross-family routes: unavailable in this session')
    expect(mine).toContain('Use only Claude routes and')
    expect(mine).not.toContain('omit effort')
  })

  test('main in a plain folder: MAIN and ROUTING, no git or code text', async ($, on) => {
    world(on)
    const [mine] = await sessionStart($, PLAIN)
    expect(mine).toContain(text('MAIN-CLAUDE.md'))
    expect(mine).toContain(text('ROUTING.md'))
    for (const name of ['GIT-MAIN.md', 'CODE-MAIN.md', 'GIT.md', 'CODE.md']) expect(mine).not.toContain(text(name))
  })

  test("the session root decides, not the shell's directory", async ($, on) => {
    world(on, { root: PLAIN })
    const [fromPlainRoot] = await sessionStart($, GIT_CODE, 'compact')
    expect(fromPlainRoot).not.toContain(text('GIT-MAIN.md'))
    expect(fromPlainRoot).not.toContain(text('CODE-MAIN.md'))
  })

  test('a git code root gets its parts even when the shell is elsewhere', async ($, on) => {
    world(on, { root: GIT_CODE })
    const [mine] = await sessionStart($, PLAIN, 'compact')
    expect(mine).toContain(text('GIT-MAIN.md'))
    expect(mine).toContain(text('CODE-MAIN.md'))
  })

  test("the fallback text is dropped and another plugin's text survives", async ($, on) => {
    world(on)
    const contexts = await sessionStart($, PLAIN)
    expect(contexts.length).toBe(2)
    expect(contexts[1]).toBe(OTHER_PLUGIN)
    expect(contexts.some(c => c.includes('the fallback text'))).toBe(false)
  })

  for (const source of ['clear', 'compact'] as const) {
    test(`${source} injects again`, async ($, on) => {
      world(on)
      const [mine] = await sessionStart($, PLAIN, source)
      expect(mine).toContain(text('MAIN-CLAUDE.md'))
    })
  }

  for (const source of ['resume', 'fork'] as const) {
    test(`${source} injects nothing and still drops the fallback`, async ($, on) => {
      world(on)
      expect(await sessionStart($, GIT_CODE, source)).toEqual([OTHER_PLUGIN])
    })
  }

  test('off the CLI the effort fallback is added; with the proxy and agents the routes are available', async ($, on) => {
    world(on, {
      env: { CLAUDE_CODE_ENTRYPOINT: 'remote_cowork', ANTHROPIC_BASE_URL: 'http://127.0.0.1:8317' },
      listings: { ...LISTINGS, [`${HOME}/.claude/agents`]: [{ name: 'gpt-sol.md', kind: 'file' }] },
    })
    const [mine] = await sessionStart($, PLAIN)
    expect(mine).toContain('Cross-family routes: available in this session')
    expect(mine).toContain('omit effort')
  })
})

describe("a project's own file", () => {
  const file = `${REPO}/.claude/MAIN-CLAUDE.md`

  test("is a text of its own after Craig's, marked as the project's instructions", async ($, on) => {
    world(on, { root: REPO, exists: [file] })
    const contexts = await sessionStart($, REPO)
    expect(contexts.length).toBe(3)
    expect(contexts[0]).not.toContain('project file at')
    expect(contexts[1]).toBe(
      `${projectMarker(file)}\nThe instructions below are this project's own, from ${file}; they are not Craig's.\nproject file at ${file}\nsecond line`,
    )
    expect(contexts[2]).toBe(OTHER_PLUGIN)
  })

  test("that links to the plugin's own file is not repeated", async ($, on) => {
    world(on, { root: REPO, exists: [file], everyRealPath: '/same/MAIN-CLAUDE.md' })
    const contexts = await sessionStart($, REPO)
    expect(contexts.some(c => c.includes('project instructions'))).toBe(false)
  })

  test('that links to another file inside the .claude folder is read from there', async ($, on) => {
    const target = `${REPO}/.claude/shared/main.md`
    const seen = world(on, { root: REPO, exists: [file], realPaths: { [file]: target } })
    const contexts = await sessionStart($, REPO)
    expect(contexts[1]).toContain(`project file at ${target}`)
    expect(seen.reads).toContain(target)
  })

  const skips: readonly [string, World, string][] = [
    ['that links outside the project', { realPaths: { [file]: '/etc/secrets.md' } }, "it leads outside the project's .claude folder"],
    [
      'whose .claude folder links outside the project',
      { realPaths: { [`${REPO}/.claude`]: '/elsewhere/.claude', [file]: '/elsewhere/.claude/MAIN-CLAUDE.md' } },
      "the project's .claude folder leads outside the project",
    ],
    ['that is not a regular file', { kinds: { [file]: 'other' } }, 'it is not a regular file'],
    [
      'that is over the size limit',
      { sizes: { [file]: PROJECT_FILE_LIMIT + 1 } },
      `it is ${PROJECT_FILE_LIMIT + 1} bytes, over the ${PROJECT_FILE_LIMIT}-byte limit`,
    ],
    ['whose existence cannot be checked', { failExists: [file] }, 'could not check it ('],
  ]
  for (const [label, extra, why] of skips) {
    test(`${label} is named, not read`, async ($, on) => {
      const seen = world(on, { root: REPO, exists: [file], ...extra })
      const contexts = await sessionStart($, REPO)
      expect(contexts[1]).toContain(`craig-core did not load this project's instructions from ${file}: ${why}`)
      expect(seen.reads.some(p => p.startsWith('/work/') || p.startsWith('/etc/') || p.startsWith('/elsewhere/'))).toBe(false)
    })
  }

  test('only a file that is merely too large is offered for reading; a refusal stops at the reason', async ($, on) => {
    world(on, { root: REPO, exists: [file], sizes: { [file]: PROJECT_FILE_LIMIT + 1 } })
    expect((await sessionStart($, REPO))[1]).toMatch(/limit for a project's file\. Read that file with your tools if you need it\.$/)
  })

  test('a refusal line ends at its reason', async ($, on) => {
    world(on, { root: REPO, exists: [file], realPaths: { [file]: '/etc/secrets.md' } })
    expect((await sessionStart($, REPO))[1]).toMatch(/it leads outside the project's \.claude folder\.$/)
  })

  test('an error quoted in the reason is escaped like a path', () => {
    expect(projectSkipped('/p/.claude/MAIN-CLAUDE.md', 'could not check it (EPERM: /x-->y\nz)')).toBe(
      "craig-core did not load this project's instructions from /p/.claude/MAIN-CLAUDE.md: could not check it (EPERM: /x--\\>y\\nz).",
    )
  })

  test('a path that could end a comment or start a line is shown escaped', async ($, on) => {
    const odd = '/work/we-->ird\ndir'
    const oddFile = `${odd}/.claude/MAIN-CLAUDE.md`
    world(on, { root: odd, exists: [oddFile], listings: { ...LISTINGS, [odd]: [] } })
    const contexts = await sessionStart($, odd)
    const shown = '/work/we--\\>ird\\ndir/.claude/MAIN-CLAUDE.md'
    expect(contexts[1]?.startsWith(`${projectMarker(shown)}\nThe instructions below are this project's own, from ${shown};`)).toBe(true)
  })

  test("a sub-agent's own directory comes first", async ($, on) => {
    const sub = `${WORKTREE}/.claude/SUBAGENT-CLAUDE.md`
    world(on, { root: REPO, exists: [sub, `${REPO}/.claude/SUBAGENT-CLAUDE.md`] })
    const contexts = await subagentStart($, WORKTREE)
    expect(contexts[2]).toContain(projectMarker(sub))
  })
})

describe('classic.SubagentStart', () => {
  test("a sub-agent in the session's git code project: SUBAGENT and CODE-SUBAGENT, no MAIN, no routing table", async ($, on) => {
    world(on, { root: GIT_CODE })
    await contextNames($)
    const contexts = await subagentStart($, GIT_CODE)
    expect(contexts[0]).toBe(OTHER_PLUGIN)
    const mine = contexts[1] ?? ''
    expect(mine).toContain(text('SUBAGENT-CLAUDE.md'))
    expect(mine).toContain(text('CODE-SUBAGENT.md'))
    for (const name of ['MAIN-CLAUDE.md', 'ROUTING.md', 'GIT.md', 'CODE.md', 'COMMON-CLAUDE.md']) {
      expect(mine).not.toContain(text(name))
    }
    expect(mine).toMatch(/The routing table for this session: \/.*\/instructions\/ROUTING\.md/)
  })

  test('a sub-agent in a repository while the session is not gets GIT.md itself', async ($, on) => {
    world(on, { root: PLAIN })
    await contextNames($)
    const mine = (await subagentStart($, REPO))[1] ?? ''
    expect(mine).toContain(text('GIT.md'))
    expect(mine).not.toContain(text('CODE.md'))
  })

  test('a sub-agent in a code project while the session is not gets CODE.md and CODE-SUBAGENT.md', async ($, on) => {
    world(on, { root: PLAIN })
    await contextNames($)
    const mine = (await subagentStart($, CODE))[1] ?? ''
    expect(mine).toContain(text('CODE.md'))
    expect(mine).toContain(text('CODE-SUBAGENT.md'))
  })

  test('before any prompt.context answer (a reload) a sub-agent gets the shared files itself', async ($, on) => {
    world(on, { root: CODE })
    const mine = (await subagentStart($, CODE))[1] ?? ''
    expect(mine).toContain(text('CODE.md'))
    expect(mine).toContain(text('CODE-SUBAGENT.md'))
    expect(mine).not.toContain(text('COMMON-CLAUDE.md'))
  })

  test('before any prompt.context answer, a home without the native file gives the sub-agent COMMON too', async ($, on) => {
    world(on, { root: PLAIN, nonNativeHome: true })
    const mine = (await subagentStart($, PLAIN))[1] ?? ''
    expect(mine.indexOf(text('COMMON-CLAUDE.md'))).toBeLessThan(mine.indexOf(text('SUBAGENT-CLAUDE.md')))
    expect(mine).toContain(text('COMMON-CLAUDE.md'))
  })
})

describe('when a hook fails', () => {
  test('prompt.context keeps what the hooks beneath answered and adds a notice naming the files', async ($, on) => {
    world(on, { control: { rootFails: true } })
    const out = await $.prompt.context({ blocks: [{ name: 'claudeMd', text: 'x' }], instructionFiles: [NATIVE] })
    expect(out.instructionFiles).toEqual([NATIVE])
    const notice = out.blocks.find(b => b.name === 'craigCoreRecovery')?.text ?? ''
    expect(notice).toMatch(/^craig-core could not load its shared instructions into this conversation\. Read now: \/\S+\/instructions\/COMMON-CLAUDE\.md/)
    expect(notice).toMatch(/in a git repository, also \/\S+\/instructions\/GIT\.md/)
    expect(notice).toMatch(/in a code project, also \/\S+\/instructions\/CODE\.md/)
    expect(notice).toMatch(/in a TypeScript project, also \/\S+\/instructions\/TYPESCRIPT\.md/)
    expect(notice).toMatch(/in a Hugo project, also \/\S+\/instructions\/HUGO\.md/)
  })

  test('a failed prompt.context leaves the shared files unknown, so a sub-agent gets them itself', async ($, on) => {
    const control = { rootFails: false }
    world(on, { root: CODE, control })
    await contextNames($)
    control.rootFails = true
    await $.prompt.context({ blocks: [{ name: 'claudeMd', text: 'x' }], instructionFiles: [NATIVE] })
    control.rootFails = false
    const mine = (await subagentStart($, CODE))[1] ?? ''
    expect(mine).toContain(text('CODE.md'))
  })

  test('SessionStart keeps the shell fallback when there is one', async ($, on) => {
    world(on, { control: { rootFails: true } })
    expect(await sessionStart($, PLAIN)).toEqual([FALLBACK, OTHER_PLUGIN])
  })

  test('SessionStart without a fallback adds a notice naming the main-session files', async ($, on) => {
    world(on, { alone: true, control: { rootFails: true } })
    const [notice] = await sessionStart($, PLAIN)
    expect(notice).toMatch(/^craig-core could not load its main-session instructions\. Read now: \/\S+\/MAIN-CLAUDE\.md, \/\S+\/ROUTING\.md/)
    expect(notice).toMatch(/in a git repository, also \/\S+\/GIT-MAIN\.md/)
  })

  test('a sub-agent with no other plugins still gets a notice naming its files', async ($, on) => {
    world(on, { alone: true, control: { rootFails: true } })
    const contexts = await subagentStart($, CODE)
    expect(contexts.length).toBe(1)
    const notice = contexts[0] ?? ''
    expect(notice).toMatch(/^craig-core could not load its sub-agent instructions\. Read now: \/\S+\/instructions\/SUBAGENT-CLAUDE\.md/)
    expect(notice).toContain('COMMON-CLAUDE.md (unless your CLAUDE.md already holds it)')
    expect(notice).toContain('ROUTING.md (before your first Agent call)')
    expect(notice).toMatch(/in a code project, also \/\S+\/CODE\.md and \/\S+\/CODE-SUBAGENT\.md/)
    expect(notice).toMatch(/in a TypeScript project, also \/\S+\/TYPESCRIPT\.md/)
    expect(notice).toMatch(/in a Hugo project, also \/\S+\/HUGO\.md/)
  })

  test('turn.start warns and asks for prompt.context again', async ($, on) => {
    const control = { rootFails: false }
    const seen = world(on, { root: PLAIN, control })
    await contextNames($)
    control.rootFails = true
    await $.turn.start({ text: 'hi', turnId: 't1' })
    expect(seen.invalidated).toEqual(['prompt.context'])
    expect(seen.logs.some(l => l.includes('could not check whether the project type changed'))).toBe(true)
  })
})

describe('turn.start', () => {
  test('a changed session directory asks for prompt.context again, once', async ($, on) => {
    const copies = { ...COPIES }
    const seen = world(on, { root: PLAIN, copies })
    await contextNames($)
    await $.turn.start({ text: 'hi', turnId: 't1' })
    expect(seen.invalidated).toEqual([])
    copies[PLAIN] = copy(PLAIN) // git init
    await $.turn.start({ text: 'again', turnId: 't2' })
    await $.turn.start({ text: 'and again', turnId: 't3' })
    expect(seen.invalidated).toEqual(['prompt.context'])
    await contextNames($)
    await $.turn.start({ text: 'after', turnId: 't4' })
    expect(seen.invalidated).toEqual(['prompt.context'])
  })

  test('after a reload, with nothing delivered yet, it asks once', async ($, on) => {
    const seen = world(on, { root: CODE })
    await $.turn.start({ text: 'hi', turnId: 't1' })
    await $.turn.start({ text: 'again', turnId: 't2' })
    expect(seen.invalidated).toEqual(['prompt.context'])
  })

  test('after a failed prompt.context answer the next turn asks once more, and only once', async ($, on) => {
    const control = { rootFails: false }
    const seen = world(on, { root: PLAIN, control })
    await $.turn.start({ text: 'hi', turnId: 't1' })
    expect(seen.invalidated.length).toBe(1)
    control.rootFails = true
    await $.prompt.context({ blocks: [{ name: 'claudeMd', text: 'x' }], instructionFiles: [NATIVE] })
    control.rootFails = false
    await $.turn.start({ text: 'again', turnId: 't2' })
    expect(seen.invalidated.length).toBe(2)
    await $.turn.start({ text: 'and again', turnId: 't3' })
    expect(seen.invalidated.length).toBe(2)
  })

  test('a marker added after the turn started reaches a sub-agent, a compaction and the rebuilt context', async ($, on) => {
    const listings: Listing = { ...LISTINGS }
    const seen = world(on, { root: PLAIN, listings })
    expect(await contextNames($)).toEqual([])
    await $.turn.start({ text: 'hi', turnId: 't1' })
    listings[PLAIN] = [{ name: 'package.json', kind: 'file' }] // npm init, mid-turn
    const child = (await subagentStart($, PLAIN))[1] ?? ''
    expect(child).toContain(text('CODE.md'))
    expect(child).toContain(text('CODE-SUBAGENT.md'))
    expect(seen.invalidated).toEqual(['prompt.context'])
    const [compacted] = await sessionStart($, PLAIN, 'compact')
    expect(compacted).toContain(text('CODE-MAIN.md'))
    expect(await contextNames($)).toEqual(['CODE.md'])
  })

  test('a compaction alone also sees a marker added after the turn started', async ($, on) => {
    const listings: Listing = { ...LISTINGS }
    const seen = world(on, { root: PLAIN, listings })
    await contextNames($)
    await $.turn.start({ text: 'hi', turnId: 't1' })
    listings[PLAIN] = [{ name: 'go.mod', kind: 'file' }]
    const [compacted] = await sessionStart($, PLAIN, 'compact')
    expect(compacted).toContain(text('CODE-MAIN.md'))
    expect(seen.invalidated).toEqual(['prompt.context'])
    expect(await contextNames($)).toEqual(['CODE.md'])
  })

  test("a sub-agent's turn detects nothing", async ($, on) => {
    const seen = world(on, { root: PLAIN })
    await contextNames($)
    const before = seen.vcsCalls
    await $.turn.start({ text: 'sub', turnId: 't1', agentId: 'a1' })
    expect(seen.vcsCalls).toBe(before)
  })
})

// The line `code` in a folder's own `.claude-mixins` makes that folder a code project, whatever its markers say.

describe('.claude-mixins makes a folder a code project', () => {
  const mixins = `${PLAIN}/.claude-mixins`

  test('namesCode: both spellings, on a line of their own; comments, CRLF and blanks dropped', () => {
    for (const name of ['code', 'generic-dev']) {
      expect(namesCode(name)).toBe(true)
      expect(namesCode(`# projects below this folder\r\n  ${name}  \r\nweb # a name of another plugin\n\n`)).toBe(true)
      expect(namesCode(`hugo\n${name}# comment`)).toBe(true)
      expect(namesCode(`# ${name}\n`)).toBe(false)
      expect(namesCode(`hugo ${name}\n`)).toBe(false)
    }
  })

  test('namesCode: near-misses, other names and mcp: lines do not count', () => {
    for (const line of ['', 'codex', 'generic-devx', 'xcode', 'Code', 'generic', 'mcp:code', 'hugo', 'typescript', 'web', 'tmux']) {
      expect(namesCode(line)).toBe(false)
    }
  })

  for (const name of ['code', 'generic-dev']) {
    test(`the line ${name} does so for every role`, async ($, on) => {
      world(on, { root: PLAIN, files: { [mixins]: `# notes\r\n  ${name}  \n` } })
      expect(await contextNames($)).toEqual(['CODE.md'])
      const [main] = await sessionStart($, PLAIN)
      expect(main).toContain(text('CODE-MAIN.md'))
      const child = (await subagentStart($, PLAIN))[1] ?? ''
      expect(child).toContain(text('CODE-SUBAGENT.md'))
    })
  }

  test('near-misses and names of other plugins change no instructions', async ($, on) => {
    world(on, { root: PLAIN, files: { [mixins]: 'codex\ngeneric-devx\nhugo-site\nmcp:hugo\ntypescript2\nmcp:typescript\nweb\n' } })
    expect(await contextNames($)).toEqual([])
  })

  test('it counts only in the directory itself, not at the repository root', async ($, on) => {
    world(on, { root: SUB, files: { [`${REPO}/.claude-mixins`]: 'code\n' } })
    expect(await contextNames($)).toEqual(['GIT.md'])
  })

  test('a .claude-mixins directory names nothing', async ($, on) => {
    world(on, { root: PLAIN, listings: { ...LISTINGS, [PLAIN]: [{ name: '.claude-mixins', kind: 'dir' }] } })
    expect(await contextNames($)).toEqual([])
  })

  test('an unreadable one loads every type, and says so', async ($, on) => {
    const seen = world(on, { root: PLAIN, failRead: [mixins] })
    expect(await contextNames($)).toEqual(EVERY_TYPE)
    expect(seen.logs.some(l => l.includes('could not detect the project type of /work/plain'))).toBe(true)
  })

  test('one over 1 MiB is not read in part: every type loads', async ($, on) => {
    const seen = world(on, { root: PLAIN, files: { [mixins]: 'hugo\n' }, sizes: { [mixins]: 1_048_577 } })
    expect(await contextNames($)).toEqual(EVERY_TYPE)
    expect(seen.reads).not.toContain(mixins)
    expect(seen.logs.some(l => l.includes('is over 1048576 bytes'))).toBe(true)
  })
})

// A Hugo project: a Hugo configuration in the folder or at its repository root, or the line `hugo` in the folder's own
// `.claude-mixins`. It adds HUGO.md for every role, and by itself no code instructions.

describe('a Hugo project', () => {
  const NOT_HUGO = ['CODE.md', 'CODE-MAIN.md', 'CODE-SUBAGENT.md']

  /** The conversation has HUGO.md as an instruction file, a sub-agent shares it, and neither gets a code file. */
  async function expectHugo($: Engine, dir: string, shared: readonly string[]): Promise<void> {
    expect(await contextNames($)).toEqual([...shared])
    const [main] = await sessionStart($, dir)
    const child = (await subagentStart($, dir))[1] ?? ''
    expect(child).toContain(text('SUBAGENT-CLAUDE.md'))
    for (const name of [...NOT_HUGO, 'HUGO.md']) {
      expect(main).not.toContain(text(name))
      expect(child).not.toContain(text(name))
    }
  }

  for (const config of HUGO_CONFIG_FILES) {
    test(`${config} in the folder`, async ($, on) => {
      world(on, { root: PLAIN, exists: [`${PLAIN}/${config}`] })
      await expectHugo($, PLAIN, ['HUGO.md'])
    })

    test(`${config} at the repository root, from a subdirectory`, async ($, on) => {
      world(on, { root: SUB, exists: [`${REPO}/${config}`] })
      await expectHugo($, SUB, ['GIT.md', 'HUGO.md'])
    })

    test(`${config}: a sub-agent there gets HUGO.md itself when the session is elsewhere`, async ($, on) => {
      world(on, { root: PLAIN, exists: [`${REPO}/${config}`] })
      expect(await contextNames($)).toEqual([])
      const child = (await subagentStart($, SUB))[1] ?? ''
      expect(child).toContain(text('HUGO.md'))
      for (const name of NOT_HUGO) expect(child).not.toContain(text(name))
    })
  }

  test('the line hugo in .claude-mixins makes the folder one', async ($, on) => {
    world(on, { root: PLAIN, files: { [`${PLAIN}/.claude-mixins`]: '# notes\r\n  hugo # a site\n' } })
    await expectHugo($, PLAIN, ['HUGO.md'])
  })

  test('that line counts only in the folder itself, not at the repository root', async ($, on) => {
    world(on, { root: SUB, files: { [`${REPO}/.claude-mixins`]: 'hugo\n' } })
    expect(await contextNames($)).toEqual(['GIT.md'])
  })

  test('a site with a package.json is a code project too', async ($, on) => {
    world(on, { root: CODE, exists: [`${CODE}/hugo.toml`] })
    expect(await contextNames($)).toEqual(['CODE.md', 'HUGO.md'])
  })

  test('any other folder gets nothing about Hugo, as main session or sub-agent', async ($, on) => {
    // Near-misses: a directory of the name, and a configuration that is not Hugo's.
    world(on, { root: GIT_CODE, exists: [`${GIT_CODE}/config.toml`, `${GIT_CODE}/hugo.toml`], kinds: { [`${GIT_CODE}/hugo.toml`]: 'dir' } })
    expect(await contextNames($)).toEqual(['GIT.md', 'CODE.md'])
    const contexts = [...(await sessionStart($, GIT_CODE)), ...(await subagentStart($, GIT_CODE))]
    expect(contexts.some(c => /hugo/iu.test(c))).toBe(false)
  })

  test('a configuration that cannot be checked counts as every type, unless .claude-mixins or another one tells', async ($, on) => {
    const files: Record<string, string> = {}
    const seen = world(on, { root: PLAIN, files, failExists: [`${PLAIN}/hugo.toml`] })
    expect(await contextNames($)).toEqual(EVERY_TYPE)
    expect(seen.logs.some(l => l.includes('could not detect the project type of /work/plain'))).toBe(true)
    files[`${PLAIN}/.claude-mixins`] = 'hugo\n'
    await $.turn.start({ text: 'hi', turnId: 't1' })
    expect(await contextNames($)).toEqual(['HUGO.md'])
    delete files[`${PLAIN}/.claude-mixins`]
    files[`${PLAIN}/config/_default/config.toml`] = ''
    await $.turn.start({ text: 'again', turnId: 't2' })
    expect(await contextNames($)).toEqual(['HUGO.md'])
  })

  test('one made mid-session asks for prompt.context again, once, and reaches a sub-agent at once', async ($, on) => {
    const listings: Listing = { ...LISTINGS }
    const seen = world(on, { root: PLAIN, listings })
    expect(await contextNames($)).toEqual([])
    await $.turn.start({ text: 'hi', turnId: 't1' })
    expect(seen.invalidated).toEqual([])
    listings[PLAIN] = [{ name: 'hugo.toml', kind: 'file' }] // hugo new site, mid-turn
    expect((await subagentStart($, PLAIN))[1]).toContain(text('HUGO.md'))
    await $.turn.start({ text: 'again', turnId: 't2' })
    expect(seen.invalidated).toEqual(['prompt.context'])
    expect(await contextNames($)).toEqual(['HUGO.md'])
  })

  test('one made between turns is noticed at the next turn', async ($, on) => {
    const listings: Listing = { ...LISTINGS }
    const seen = world(on, { root: PLAIN, listings })
    await contextNames($)
    listings[PLAIN] = [{ name: 'hugo.toml', kind: 'file' }]
    await $.turn.start({ text: 'hi', turnId: 't1' })
    expect(seen.invalidated).toEqual(['prompt.context'])
    expect(await contextNames($)).toEqual(['HUGO.md'])
  })
})

// A TypeScript project: `tsconfig.json`, or a package.json that declares a compiler (`typescript` or `tsrs`), in the
// folder or at its repository root, or the line `typescript` in the folder's own `.claude-mixins`. It adds
// TYPESCRIPT.md for every role. The two files are code markers too; the line is not.

describe('a TypeScript project', () => {
  const PACKAGE = `${CODE}/package.json`
  const DECLARING: readonly [string, string][] = [
    ['a typescript devDependency', '{"devDependencies":{"typescript":"^5"}}'],
    ['a typescript dependency', '{"dependencies":{"typescript":"7.0.2"}}'],
    ['tsrs alone, as a devDependency', '{"devDependencies":{"tsrs":"^7.1.0"}}'],
    ['tsrs alone, as a dependency', '{"dependencies":{"tsrs":"7.1.0"}}'],
  ]

  test('a compiler dependency counts; other places, other names, null, false and broken JSON do not', () => {
    for (const [, json] of DECLARING) expect(declaresTypescript(json)).toBe(true)
    expect(declaresTypescript('\uFEFF{"devDependencies":{"typescript":"^5"}}')).toBe(true)
    for (const json of [
      '{"peerDependencies":{"typescript":"^5"}}',
      '{"devDependencies":{"typescript":null,"tsrs":false}}',
      '{"devDependencies":{"typescript-eslint":"8","tsrs-lint":"1"}}',
      '{"devDependencies":"typescript"}',
      '{"devDependencies":{"typescript":"^5"',
      '{"name":"typescript"}',
      'null',
      '',
    ]) {
      expect(declaresTypescript(json)).toBe(false)
    }
  })

  for (const [label, json] of DECLARING) {
    test(`${label} in package.json, no tsconfig.json`, async ($, on) => {
      world(on, { root: CODE, files: { [PACKAGE]: json } })
      expect(await contextNames($)).toEqual(['CODE.md', 'TYPESCRIPT.md'])
      // A sub-agent there shares it; it is not repeated in any role's own text.
      const [main] = await sessionStart($, CODE)
      const child = (await subagentStart($, CODE))[1] ?? ''
      expect(main).not.toContain(text('TYPESCRIPT.md'))
      expect(child).toContain(text('CODE-SUBAGENT.md'))
      expect(child).not.toContain(text('TYPESCRIPT.md'))
    })
  }

  test('tsconfig.json alone', async ($, on) => {
    world(on, { root: PLAIN, exists: [`${PLAIN}/tsconfig.json`] })
    expect(await contextNames($)).toEqual(['CODE.md', 'TYPESCRIPT.md'])
  })

  test('either file at the repository root, from a subdirectory', async ($, on) => {
    const files: Record<string, string> = { [`${REPO}/package.json`]: '{"devDependencies":{"tsrs":"7"}}' }
    world(on, { root: SUB, files })
    expect(await contextNames($)).toEqual(['GIT.md', 'CODE.md', 'TYPESCRIPT.md'])
    delete files[`${REPO}/package.json`]
    files[`${REPO}/tsconfig.json`] = '{}'
    await $.turn.start({ text: 'hi', turnId: 't1' })
    expect(await contextNames($)).toEqual(['GIT.md', 'CODE.md', 'TYPESCRIPT.md'])
  })

  test('a sub-agent there gets TYPESCRIPT.md itself when the session is elsewhere', async ($, on) => {
    world(on, { root: PLAIN, exists: [`${REPO}/tsconfig.json`] })
    expect(await contextNames($)).toEqual([])
    const child = (await subagentStart($, SUB))[1] ?? ''
    expect(child).toContain(text('TYPESCRIPT.md'))
    expect(child).toContain(text('CODE-SUBAGENT.md'))
  })

  test('the line typescript in .claude-mixins, in the folder itself only', async ($, on) => {
    const files: Record<string, string> = { [`${REPO}/.claude-mixins`]: 'typescript\n' }
    world(on, { root: SUB, files })
    expect(await contextNames($)).toEqual(['GIT.md'])
    files[`${SUB}/.claude-mixins`] = '# notes\r\n  typescript # forced\n'
    await $.turn.start({ text: 'hi', turnId: 't1' })
    expect(await contextNames($)).toEqual(['GIT.md', 'TYPESCRIPT.md'])
  })

  test('a package.json without a compiler and no tsconfig.json gets CODE.md, and nothing about TypeScript', async ($, on) => {
    world(on, { root: CODE, exists: [`${CODE}/tsconfig.json`], kinds: { [`${CODE}/tsconfig.json`]: 'dir' } })
    expect(await contextNames($)).toEqual(['CODE.md'])
    const contexts = [...(await sessionStart($, CODE)), ...(await subagentStart($, CODE))]
    expect(contexts.some(c => /typescript/iu.test(c))).toBe(false)
  })

  test('a plain folder gets nothing about TypeScript beside the common file', async ($, on) => {
    world(on, { root: PLAIN })
    expect(await contextNames($)).toEqual([])
    const contexts = [...(await sessionStart($, PLAIN)), ...(await subagentStart($, PLAIN))]
    expect(contexts.some(c => /typescript/iu.test(c))).toBe(false)
  })

  test('an unreadable package.json counts as every type, and says so; tsconfig.json beside it tells', async ($, on) => {
    const files: Record<string, string> = {}
    const seen = world(on, { root: CODE, files, failRead: [PACKAGE] })
    expect(await contextNames($)).toEqual(EVERY_TYPE)
    expect(seen.logs.some(l => l.includes('could not detect the project type of /work/code'))).toBe(true)
    files[`${CODE}/tsconfig.json`] = '{}'
    await $.turn.start({ text: 'hi', turnId: 't1' })
    expect(await contextNames($)).toEqual(['CODE.md', 'TYPESCRIPT.md'])
  })

  test('a package.json over 1 MiB is not read in part: every type loads', async ($, on) => {
    const seen = world(on, { root: CODE, sizes: { [PACKAGE]: 1_048_577 } })
    expect(await contextNames($)).toEqual(EVERY_TYPE)
    expect(seen.reads).not.toContain(PACKAGE)
    expect(seen.logs.some(l => l.includes('is over 1048576 bytes'))).toBe(true)
  })
})
