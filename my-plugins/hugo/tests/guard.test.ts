import type { On } from 'claude-code'
import { describe, test, expect, mock, type Engine } from 'claude-code/testing'
import { findDeploy, HUGO_REASON, UNKNOWN_DIR_REASON } from '../hooks/guard'
import { placeDirs, resolvePath } from '../hooks/project'

const DENIED: readonly string[] = [
  'bun run deploy',
  'bun run deploy:takeover',
  'bun run deploy:plan',
  'bun deploy:takeover:plan',
  'bun run deploy --plan',
  'bun run --silent deploy',
  'bun --env-file aws.env run deploy',
  'bun run --shell system deploy',
  'bun run --sequential build deploy',
  "bun run --parallel 'deploy*'",
  "bun run --parallel '*'",
  'bun run --parallel build:* dep*',
  'bun run {build,deploy}',
  'bun run --parallel deploy --plan',
  // With these flags `test` names a package script, one of several.
  'bun --filter p --parallel test deploy',
  'bun --env-file .env --sequential test deploy',
  "bun run --filter '*' deploy",
  'bun x tsx scripts/cfn-deploy.ts',
  "awk 'BEGIN { system(\"bun run deploy\") }'",
  '~/.bun/bin/bun run deploy',
  'npm run deploy',
  'npm run-script deploy -- --plan',
  'pnpm run deploy',
  'yarn deploy',
  'node --run deploy',
  'node --run=deploy',
  'bun scripts/cfn-deploy.ts',
  'bun scripts/cfn-deploy --plan',
  'bun scripts/cfn-*',
  'bun --no-install scripts/cfn-deploy.ts --allow-iam',
  'bun ./scripts/s3-publish.ts --bucket example.com --dry-run',
  './scripts/cfn-deploy.ts',
  'AWS_PROFILE=x ./scripts/s3-publish.ts --bucket b',
  'npx tsx scripts/cfn-deploy.ts',
  // Wrapped, joined and nested commands.
  'env A=1 scripts/cfn-deploy.ts',
  'op run --env-file=aws.env -- bun run deploy',
  'nohup bun run deploy > out.log 2>&1 &',
  'bun &>err.log run deploy',
  'bun run deploy>out.log',
  'bun --cwd $(pwd) run deploy',
  'bun --cwd `pwd` run deploy',
  'hugo -s hugo --minify && bun run deploy',
  'bun test && bun run deploy',
  'if true; then bun run deploy; fi',
  'case x in x) bun run deploy;; esac',
  '(bun run deploy)',
  'sh -c "bun run deploy"',
  "bash -lc 'cd . && bun run deploy'",
  'echo "$(bun run "deploy")"',
  'echo `bun run deploy`',
  'cat <(bun run deploy)',
  'echo "bun run deploy" | sh',
  'echo deploy | xargs bun run',
  '. <(echo bun run deploy)',
  'git bisect run bun run deploy',
  'bash <<EOF\nbun run deploy\nEOF',
  "cat <<'EOF' | sh\nbun run deploy\nEOF",
  'cat <<EOF\n$(bun run deploy)\nEOF',
  "cat > note <<'EOF'\ntext\nEOF\nbun run deploy",
  'echo $((1 << x))\nbun run deploy',
  "echo $'it\\'s' ; bun run deploy #'",
  // Spelling: quotes, continued lines, NUL (a shell drops it), Unicode spaces.
  'bun run "deploy"',
  "bun run dep'loy'",
  'bun run \\\n  deploy',
  'bun run\u0000 deploy',
  'bun run\u3000deploy',
]

const ALLOWED: readonly string[] = [
  '',
  'hugo --minify',
  'bun run build',
  'bun scripts/cfn-template.ts --out x.json',
  'bun scripts/lib/deploy-config.ts --github-output',
  'bun scripts/cfn-equivalence.ts live.json',
  // Reading, testing and writing about the deploy scripts.
  'bun test scripts/cfn-deploy.test.ts',
  'bun --env-file=.env test scripts/cfn-deploy.ts',
  'bun --env-file .env test scripts/cfn-deploy.ts',
  "bun run --filter '*' test",
  'bun build scripts/*.ts --outdir out',
  'bun x oxlint scripts/cfn-deploy.ts',
  'awk NR==1 scripts/cfn-deploy.ts',
  'cat scripts/cfn-deploy.ts',
  'cat < scripts/cfn-deploy.ts',
  'sed -n 1,20p scripts/s3-publish.ts | grep -n deploy',
  'find . -name cfn-deploy.ts',
  'grep -rn "bun run deploy" README.md',
  'rg bun run deploy',
  'echo bun run deploy',
  'env echo bun run deploy',
  'bash -c "cat scripts/cfn-deploy.ts"',
  'git diff -- scripts/cfn-deploy.ts',
  'git commit -m "Say when; bun run deploy is for CI"',
  'git commit -m "Say when to use \\`bun run deploy\\`"',
  "git commit -m \"$(cat <<'EOF'\nIt's `bun run deploy`\nbun run deploy\nEOF\n)\"",
  'bunx oxlint scripts/cfn-deploy.ts',
  'if true; then echo bun run deploy; fi',
  "# don't\necho 'bun run deploy'",
  "cat > README.md <<'EOF'\nbun run deploy\nEOF",
  'cat <<EOF\nbun run deploy\nEOF',
  'bun run deployment',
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
  mock.env(on, { HOME: '/Users/me' })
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

test('commands that run a deploy script, in a Hugo site', async ($, on) => {
  hugoWorld(on)
  for (const command of DENIED) {
    expect([command, (await $.tool.call({ tool: 'Bash', command })).deny]).toEqual([command, HUGO_REASON])
  }
})

test('commands that do not, in a Hugo site', async ($, on) => {
  hugoWorld(on)
  for (const command of ALLOWED) {
    expect([command, (await $.tool.call({ tool: 'Bash', command })).deny]).toEqual([command, undefined])
  }
})

test('malformed input passes through', () => {
  expect(findDeploy(undefined)).toBeUndefined()
  expect(findDeploy(null)).toBeUndefined()
  expect(findDeploy(42)).toBeUndefined()
})

test('the deny reason has real newlines and does not suggest a push', () => {
  expect(HUGO_REASON.startsWith('BLOCKED: ')).toBe(true)
  expect(HUGO_REASON.includes('\\n')).toBe(false)
  for (const reason of [HUGO_REASON, UNKNOWN_DIR_REASON]) expect(/push|commit/iu.test(reason)).toBe(false)
})

test('200 kB adversarial inputs stay linear', () => {
  const inputs = [
    'deploy' + ' '.repeat(200000),
    'deploy ' + 'bun '.repeat(50000),
    'deploy ' + 'bun --x '.repeat(25000),
    'deploy ' + '<<A '.repeat(50000) + '\nx',
    'deploy "' + '\\'.repeat(200000),
    'x <<A\nA\n'.repeat(20000),
    Array.from({ length: 20000 }, (_, i) => `x <<A${i}`).join('\n'),
    "$'" + 'a\\n'.repeat(60000),
    '`a` $(b) '.repeat(20000),
  ]
  for (const input of inputs) {
    const t0 = performance.now()
    expect(findDeploy(input)).toBeUndefined()
    expect(performance.now() - t0).toBeLessThan(1000)
  }
})

test('commands nested too deep to follow count as a deploy', () => {
  const nest = (depth: number): string => (depth === 0 ? 'true' : `bash <<A${depth}\n${nest(depth - 1)}\nA${depth}`)
  expect(findDeploy(nest(10))).toBeUndefined()
  expect(findDeploy(nest(30))).toEqual([])
})

test('the directories a command names', () => {
  expect(findDeploy('cd a && bun --cwd=b run deploy; pushd c; cd')).toEqual(['a', 'b', 'c', '~'])
  expect(findDeploy('x/scripts/cfn-deploy.ts')).toEqual(['x/scripts/', 'x/scripts/..'])
  expect(resolvePath('/a/b', '../c/./d')).toBe('/a/c/d')
  expect(resolvePath('/a', '/x/../y')).toBe('/y')
  expect(placeDirs(['a', '../b'], '/w', undefined)).toEqual(['/w', '/w/a', '/b', '/w/b'])
  expect(placeDirs(['~/x'], '/w', '/Users/me')).toEqual(['/w', '/Users/me/x'])
  expect(placeDirs(['${HOME}/x'], '/w', '/Users/me')).toEqual(['/w', '/Users/me/x'])
  expect(placeDirs('abcdefg'.split(''), '/w', undefined)).toBeUndefined()
  for (const path of ['$D', '~other/x', 'a*', '~/x']) expect(placeDirs([path], '/w', undefined)).toBeUndefined()
})

// The plugin loads in every session, so the guard first checks that it is in a Hugo project.
describe('only in a Hugo project', () => {
  const outcome = async ($: Engine): Promise<'allow' | 'deny'> =>
    (await $.tool.call({ tool: 'Bash', command: 'bun run deploy' })).deny === undefined ? 'allow' : 'deny'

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

  // A command that names a directory is judged by that directory too.
  const SITE: Disk = { '/work/site/hugo/hugo.toml': '' }
  const elsewhere: readonly [string, string | undefined][] = [
    ['bun run deploy', undefined],
    ['cd /work/app && bun run deploy', undefined],
    ['cd app; npm run deploy', undefined],
    ['bun --cwd app run deploy', undefined],
    ['cd "$D"; bun run build', undefined],
    ['cd /work/site && bun run deploy', HUGO_REASON],
    ['cd site && bun run deploy', HUGO_REASON],
    ['cd app && cd ../site && bun run deploy', HUGO_REASON],
    ['pushd site; bun run deploy', HUGO_REASON],
    ['(cd site && bun run deploy)', HUGO_REASON],
    ['sh -c "cd site && bun run deploy"', HUGO_REASON],
    ['bun --cwd site run deploy', HUGO_REASON],
    ['npm --prefix=site run deploy', HUGO_REASON],
    ['bun site/scripts/cfn-deploy.ts', HUGO_REASON],
    ['bun site/scripts/cfn-deplo?.ts --plan', HUGO_REASON],
    ['bun s*/scripts/cfn-deploy.ts', UNKNOWN_DIR_REASON],
    ['bun run lint src/*.ts', undefined],
    ['/work/site/scripts/s3-publish.ts --bucket b', HUGO_REASON],
    ['cd /work && (cd app && pwd); cd site && bun run deploy', HUGO_REASON],
    ['cd app && bun run deploy; cd ../site', HUGO_REASON],
    ['cd "$D" && git push origin deploy', undefined],
    ['cd `pwd` && bun run deploy', UNKNOWN_DIR_REASON],
    ['cd "$D" && bun run deploy', UNKNOWN_DIR_REASON],
    ['cd $(pwd) && bun run deploy', UNKNOWN_DIR_REASON],
  ]
  for (const [command, expected] of elsewhere) {
    test(`${JSON.stringify(command)} from a plain folder: ${expected === undefined ? 'passed through' : 'guarded'}`, async ($, on) => {
      const seen = hugoWorld(on, SITE, { cwd: '/work' })
      expect((await $.tool.call({ tool: 'Bash', command })).deny).toBe(expected)
      expect(seen.reached).toBe(expected === undefined ? 1 : 0)
    })
  }

  test('a home directory path is resolved', async ($, on) => {
    hugoWorld(on, { '/Users/me/site/hugo.toml': '' }, { cwd: '/work' })
    expect((await $.tool.call({ tool: 'Bash', command: 'cd ~/site && bun run deploy' })).deny).toBe(HUGO_REASON)
    expect((await $.tool.call({ tool: 'Bash', command: 'cd ~/app && bun run deploy' })).deny).toBeUndefined()
  })

  test('a command the guard would allow checks nothing', async ($, on) => {
    const seen = hugoWorld(on, {})
    await $.tool.call({ tool: 'Bash', command: 'cat scripts/cfn-deploy.ts' })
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
