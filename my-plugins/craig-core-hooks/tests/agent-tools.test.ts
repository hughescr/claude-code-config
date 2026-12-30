import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'
import { describe, expect, mock, test } from 'claude-code/testing'
import { ROUTE_AGENT_TYPES, isServerTool, keepsMcpTool, parseAgentServers } from '../hooks/loadout'

// What a route agent is shown of the session's MCP servers (the `tool.offer` hook in hooks/register.ts). The test's
// own hooks stand for the engine beneath, which offers every tool.

const CODE = '/work/code'
const PLAIN = '/work/plain'
const CONNECTOR = 'mcp__claude_ai_Notion__notion-search'
/** A tool of a plugin's own server, and the provider the engine names for it. */
const PLUGIN_TOOL = 'mcp__plugin_my-design_figma__authenticate'
const PLUGIN = 'my-design@synced'

type World = {
  /** The session's root, and the folder of an agent whose start was not seen. */
  root?: string
  mainRoot?: string
  /** `.claude-mixins` texts by directory. */
  mixins?: Record<string, string>
  repoRoot?: string
  rootFails?: boolean
  vcsFails?: boolean
  /** Paths whose existence cannot be checked. */
  unreadable?: string[]
  /** Files over the size limit. */
  huge?: string[]
  beneath?: boolean
}

function world(on: On, w: World = {}): { logs: string[]; world: World } {
  const seen = { logs: [] as string[], world: w }
  const files = (): Record<string, string> => ({
    [`${CODE}/package.json`]: '{"name":"code"}',
    ...Object.fromEntries(Object.entries(w.mixins ?? {}).map(([dir, text]) => [`${dir}/.claude-mixins`, text])),
  })
  mock.env(on, { HOME: '/home/craig' })
  on('session.cwd', () => (w.rootFails === true ? { deny: 'no directory' } : { value: w.root ?? CODE }))
  on('classic.SubagentStart', () => ({}))
  on('session.root', () => (w.rootFails === true ? { deny: 'no session root' } : { value: w.root ?? CODE }))
  on('vcs.detect', () => {
    if (w.vcsFails === true) throw new Error('no version control')
    if (w.repoRoot === undefined) return null
    return { vcs: 'git', root: w.repoRoot, mainRoot: w.mainRoot ?? null, branch: 'main', defaultBranch: null, revision: null, remote: null }
  })
  on('fs.list', () => ({ value: [] }))
  on('fs.exists', (_$, e) =>
    (w.unreadable ?? []).includes(e.path) ? { deny: 'EPERM' } : { value: files()[e.path] !== undefined },
  )
  on('fs.stat', (_$, e) => {
    const size = (w.huge ?? []).includes(e.path) ? 1_048_577 : (files()[e.path]?.length ?? 0)
    return { value: { kind: 'file', size, mtimeMs: 0, isLink: false, version: 1 } } as never
  })
  on('fs.read', (_$, e) => (files()[e.path] === undefined ? { deny: 'ENOENT' } : { value: files()[e.path] as string }))
  on('ui.log', (_$, e) => {
    seen.logs.push(e.text)
    return { value: undefined }
  })
  on('tool.offer', () => ({ isOffered: w.beneath ?? true }))
  on('prompt.attachment', (_$, e) => ({ text: e.text }))
  return seen
}

type Asked = { type?: string | null; agentId?: string; for?: 'list' | 'call'; provider?: string }

async function offered($: Engine, tool: string, asked: Asked = {}): Promise<boolean> {
  const type = asked.type === undefined ? 'general-purpose' : asked.type
  const loop = type === null ? {} : { agentId: asked.agentId ?? 'a1', subagentType: type }
  const out = await $.tool.offer({ tool, provider: { plugin: asked.provider ?? `mcp:${tool.split('__')[1]}`, tier: 'user' }, for: asked.for ?? 'list', ...loop } as never)
  return (out as { isOffered: boolean }).isOffered
}

/** Starts an agent in a folder, as the engine does before it offers the agent any tool. */
async function start($: Engine, agent_id: string, cwd: string, agent_type = 'general-purpose'): Promise<void> {
  await $.classic.SubagentStart({ hook_event_name: 'SubagentStart', session_id: 's', transcript_path: '/t', cwd, agent_id, agent_type } as never)
}

describe("the agent's own folder decides", () => {
  test('a plain folder in a code session: nothing hidden', async ($, on) => {
    world(on)
    await start($, 'a1', PLAIN)
    expect(await offered($, CONNECTOR)).toBe(true)
  })
  test('a code folder in a plain session: connectors hidden', async ($, on) => {
    world(on, { root: PLAIN })
    await start($, 'a1', CODE)
    expect(await offered($, CONNECTOR)).toBe(false)
  })
  test("the agent's folder names the server", async ($, on) => {
    world(on, { root: '/work/other', mixins: { [CODE]: 'mcp:claude_ai_Notion' } })
    await start($, 'a1', CODE)
    expect(await offered($, CONNECTOR)).toBe(true)
  })
  test("a worktree keeps what the main checkout's untracked file names", async ($, on) => {
    const tree = `${CODE}/.claude/worktrees/x`
    world(on, { repoRoot: tree, mainRoot: CODE, mixins: { [tree]: 'code', [CODE]: 'mcp:claude_ai_Notion' } })
    await start($, 'a1', tree)
    expect(await offered($, CONNECTOR)).toBe(true)
    expect(await offered($, 'mcp__claude_ai_Box__who_am_i')).toBe(false)
  })
})

describe('one answer holds for the whole life of an agent', () => {
  test('failed detection, then another agent starts after the recovery', async ($, on) => {
    const seen = world(on, { unreadable: [`${CODE}/.claude-mixins`] })
    await start($, 'a1', CODE)
    seen.world.unreadable = []
    await start($, 'a2', CODE)
    expect(await offered($, CONNECTOR, { agentId: 'a1' })).toBe(true)
    expect(await offered($, CONNECTOR, { agentId: 'a2' })).toBe(false)
  })
  test('a server that joins late follows the first answer', async ($, on) => {
    const seen = world(on, { mixins: { [CODE]: 'mcp:claude_ai_Notion' } })
    await start($, 'a1', CODE)
    expect(await offered($, CONNECTOR)).toBe(true)
    seen.world.mixins = {}
    await start($, 'a2', CODE)
    expect(await offered($, 'mcp__claude_ai_Notion__notion-fetch', { agentId: 'a1' })).toBe(true)
    expect(await offered($, CONNECTOR, { agentId: 'a2' })).toBe(false)
  })
  test('an agent whose start was not seen: a failure holds too, and is told once', async ($, on) => {
    const seen = world(on, { rootFails: true })
    expect(await offered($, CONNECTOR)).toBe(true)
    seen.world.rootFails = false
    expect(await offered($, 'mcp__claude_ai_Notion__notion-fetch')).toBe(true)
    expect(seen.logs.filter(l => l.includes('so it is offered every MCP tool'))).toHaveLength(1)
  })
})

describe('a route agent in a code project', () => {
  for (const type of ROUTE_AGENT_TYPES) {
    test(`${type}: every MCP server hidden, built-in tools kept`, async ($, on) => {
      world(on)
      expect(await offered($, CONNECTOR, { type })).toBe(false)
      expect(await offered($, 'mcp__claude-artifacts__publish_version', { type })).toBe(false)
      expect(await offered($, 'mcp__DevTools__query-docs', { type })).toBe(false)
      expect(await offered($, 'Bash', { type })).toBe(true)
      expect(await offered($, 'Skill', { type })).toBe(true)
    })
  }
  test("a plugin's own server is hidden like any other", async ($, on) => {
    world(on)
    expect(await offered($, PLUGIN_TOOL, { provider: PLUGIN })).toBe(false)
  })
  test('a tool that a mod or a skill brings with it stays', async ($, on) => {
    world(on)
    const provider = 'cc-plugin-plugin-authoring@builtin'
    expect(await offered($, 'mcp__plugin-authoring__scan_secrets', { provider })).toBe(true)
  })
  test('only the list is shaped: a call is never refused', async ($, on) => {
    world(on)
    expect(await offered($, CONNECTOR, { for: 'call' })).toBe(true)
  })
  test('the server instructions reach the agent whole', async ($, on) => {
    world(on)
    await offered($, CONNECTOR)
    const input = { type: 'mcp_instructions_delta', text: 'SERVERS', origin: { kind: 'engine' }, agentId: 'a1' }
    const out = await $.prompt.attachment(input as never)
    expect((out as { text: string | null }).text).toBe('SERVERS')
  })
  test('a tool that something beneath hid stays hidden', async ($, on) => {
    world(on, { beneath: false, mixins: { [CODE]: 'mcp:*' } })
    expect(await offered($, CONNECTOR)).toBe(false)
  })
  test('the debug log says it once for each agent', async ($, on) => {
    const seen = world(on)
    await offered($, CONNECTOR)
    await offered($, 'mcp__claude-artifacts__guide')
    await offered($, CONNECTOR, { agentId: 'a2' })
    expect(seen.logs.filter(l => l.includes('MCP tools hidden'))).toHaveLength(2)
  })
})

describe('.claude-mixins keeps a server', () => {
  test('the one it names, and no other', async ($, on) => {
    world(on, { mixins: { [CODE]: 'mcp:claude-in-safari # live tests\n' } })
    expect(await offered($, 'mcp__claude-in-safari__navigate')).toBe(true)
    expect(await offered($, CONNECTOR)).toBe(false)
  })
  test("a plugin's server, spelled as in its tool names", async ($, on) => {
    world(on, { mixins: { [CODE]: 'mcp:plugin_my-design_figma' } })
    expect(await offered($, PLUGIN_TOOL, { provider: PLUGIN })).toBe(true)
    expect(await offered($, 'mcp__DevTools__query-docs')).toBe(false)
  })
  test("the repository root's file counts from a folder below it, beside the folder's own", async ($, on) => {
    const sub = `${CODE}/packages/x`
    world(on, { root: sub, repoRoot: CODE, mixins: { [CODE]: 'mcp:claude_ai_Notion', [sub]: 'mcp:claude-in-safari' } })
    expect(await offered($, CONNECTOR)).toBe(true)
    expect(await offered($, 'mcp__claude-in-safari__navigate')).toBe(true)
    expect(await offered($, 'mcp__claude_ai_Box__who_am_i')).toBe(false)
  })
  test('mcp:* keeps every server', async ($, on) => {
    world(on, { mixins: { [CODE]: 'mcp:*' } })
    expect(await offered($, CONNECTOR)).toBe(true)
  })
  for (const [name, isKept] of [['code', false], ['generic-dev', false], ['codex', true], ['generic-devx', true], ['hugo', true], ['typescript', true]] as const) {
    test(`the line ${name} ${isKept ? 'does not make' : 'makes'} a folder a code project here too`, async ($, on) => {
      world(on, { root: PLAIN, mixins: { [PLAIN]: name } })
      expect(await offered($, CONNECTOR)).toBe(isKept)
    })
  }
})

describe('everyone else keeps everything', () => {
  test('the main session', async ($, on) => {
    world(on)
    expect(await offered($, CONNECTOR, { type: null })).toBe(true)
  })
  for (const type of ['web-fetch', 'Explore', 'Plan', 'claude', 'fork', 'craig-core:project-steward', 'craig-core:worker']) {
    test(`${type}, which is no route agent`, async ($, on) => {
      world(on)
      expect(await offered($, CONNECTOR, { type })).toBe(true)
    })
  }
  test('a route agent outside a code project', async ($, on) => {
    world(on, { root: PLAIN })
    expect(await offered($, CONNECTOR)).toBe(true)
  })
})

describe('on failure nothing is hidden, and the log says so', () => {
  const cases: [string, World, string][] = [
    ['the folder cannot be told', { rootFails: true }, 'so it is offered every MCP tool'],
    ['version control cannot be asked', { vcsFails: true }, 'could not detect the project type'],
    ['.claude-mixins cannot be read', { unreadable: [`${CODE}/.claude-mixins`] }, 'could not detect the project type'],
    [
      'a code marker cannot be checked in a folder that .claude-mixins makes a code project',
      { root: PLAIN, mixins: { [PLAIN]: 'code' }, unreadable: [`${PLAIN}/Cargo.toml`] },
      'could not tell which MCP servers',
    ],
    ['package.json is over 1 MiB', { huge: [`${CODE}/package.json`] }, 'could not detect the project type'],
    ['a Hugo configuration cannot be checked', { unreadable: [`${CODE}/hugo.toml`] }, 'could not detect the project type'],
    [
      '.claude-mixins is over 1 MiB',
      { mixins: { [CODE]: 'code' }, huge: [`${CODE}/.claude-mixins`] },
      'could not detect the project type',
    ],
    [
      "the repository root's .claude-mixins cannot be read",
      { root: `${CODE}/x`, repoRoot: CODE, unreadable: [`${CODE}/.claude-mixins`] },
      'could not tell which MCP servers',
    ],
  ]
  for (const [label, w, line] of cases) {
    test(label, async ($, on) => {
      const seen = world(on, w)
      expect(await offered($, CONNECTOR)).toBe(true)
      expect(await offered($, 'mcp__claude-artifacts__guide')).toBe(true)
      expect(seen.logs.filter(l => l.includes(line))).toHaveLength(1)
    })
  }
})

describe('the helpers', () => {
  test('parseAgentServers takes mcp: lines only', () => {
    expect([...parseAgentServers('code\n mcp:memory \r\nmcp:\nmcp: \n# mcp:no\nxmcp:no\nmcp:discord # yes')]).toEqual(['memory', 'discord'])
  })
  test('isServerTool tells a server from a mod', () => {
    expect(isServerTool('mcp__claude_ai_Box__who_am_i', 'mcp:claude.ai Box')).toBe(true)
    expect(isServerTool('mcp__plugin_design_figma__authenticate', 'design@synced')).toBe(true)
    expect(isServerTool(PLUGIN_TOOL, PLUGIN)).toBe(true)
    expect(isServerTool('mcp__plugin__run', 'plugin@local')).toBe(false)
    expect(isServerTool('mcp__easel__chart', 'cc-plugin-easel@builtin')).toBe(false)
  })
  test('a server name matches whole, not as a prefix', () => {
    expect(keepsMcpTool('mcp__memory-old__view', new Set(['memory']))).toBe(false)
    expect(keepsMcpTool('mcp__memory__view', new Set(['memory']))).toBe(true)
  })
})
