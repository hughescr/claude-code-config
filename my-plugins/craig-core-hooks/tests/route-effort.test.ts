import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'
import { describe, expect, mock, test } from 'claude-code/testing'
import { CLAUDE_MODELS, CROSS_FAMILY_AGENTS, routeCallProblem } from '../hooks/loadout'

// The route-and-effort check on Agent tool calls (the `tool.call` hook in hooks/register.ts). The test's own
// `tool.call` hook stands for the engine beneath the plugin: a call that reaches it ran.

type Seen = { ran: number; logs: string[] }

/** `envFails`: the environment cannot be read, which makes the check itself fail. */
function world(on: On, env: Record<string, string> = {}, envFails = false): Seen {
  const seen: Seen = { ran: 0, logs: [] }
  if (envFails) on('env.get', () => ({ deny: 'the environment is not readable' }))
  else mock.env(on, env)
  on('tool.call', () => {
    seen.ran += 1
    return { result: 'ran' } as never
  })
  on('ui.log', (_$, e) => {
    seen.logs.push(e.text)
    return { value: undefined }
  })
  return seen
}

type Outcome = { decision: 'allow' | 'deny'; reason: string }

/** Raises one Agent tool call (or another tool) and reports what the plugin decided. */
async function call($: Engine, seen: Seen, input: Record<string, unknown>, tool = 'Agent'): Promise<Outcome> {
  const before = seen.ran
  const out = (await $.tool.call({ tool, prompt: 'p', description: 'd', ...input } as never)) as {
    deny?: string
    text?: string
    isError?: boolean
  }
  if (seen.ran > before) return { decision: 'allow', reason: '' }
  return { decision: 'deny', reason: out.deny ?? out.text ?? '' }
}

function expectDeny(outcome: Outcome, ...parts: string[]): void {
  expect(outcome.decision).toBe('deny')
  for (const part of parts) expect(outcome.reason).toContain(part)
}

describe('Claude routes: the built-in general-purpose agent with a model and an effort', () => {
  // The Agent tool runs general-purpose when a call names no type; the engine may hand that over in any of these forms.
  const types: readonly [string, Record<string, unknown>][] = [
    ['general-purpose', { subagent_type: 'general-purpose' }],
    ['no subagent_type', {}],
    ['subagent_type null', { subagent_type: null }],
    ['empty subagent_type', { subagent_type: '' }],
  ]
  for (const model of CLAUDE_MODELS) {
    test(`${model} with effort -> allow`, async ($, on) => {
      const seen = world(on)
      expect((await call($, seen, { subagent_type: 'general-purpose', model, effort: 'high' })).decision).toBe('allow')
    })
  }
  for (const [label, type] of types) {
    test(`${label}, model and effort -> allow`, async ($, on) => {
      const seen = world(on)
      expect((await call($, seen, { ...type, model: 'opus', effort: 'medium' })).decision).toBe('allow')
    })
    test(`${label}, no effort -> deny naming only the effort`, async ($, on) => {
      const seen = world(on)
      const outcome = await call($, seen, { ...type, model: 'opus' })
      expectDeny(outcome, 'no effort', '"subagent_type": "general-purpose"', '"model": "opus"', '"effort": "medium"', 'ROUTING.md routing table')
      expect(outcome.reason).not.toContain('no model')
    })
    test(`${label}, no model -> deny naming only the model`, async ($, on) => {
      const seen = world(on)
      const outcome = await call($, seen, { ...type, effort: 'medium' })
      expectDeny(outcome, 'no model', '"model": "opus"')
      expect(outcome.reason).not.toContain('no effort')
    })
    test(`${label}, neither -> deny naming both`, async ($, on) => {
      const seen = world(on)
      expectDeny(await call($, seen, type), 'no model', 'no effort')
    })
    test(`${label}, neither, off the CLI -> deny naming only the model`, async ($, on) => {
      const seen = world(on, { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' })
      const outcome = await call($, seen, type)
      expectDeny(outcome, 'no model', '"model": "opus"', 'omit effort only if')
      expect(outcome.reason).not.toContain('no effort:')
    })
    test(`${label}, a model and no effort, off the CLI -> allow`, async ($, on) => {
      const seen = world(on, { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' })
      expect((await call($, seen, { ...type, model: 'opus' })).decision).toBe('allow')
    })
  }
  for (const empty of [null, '']) {
    test(`model and effort ${JSON.stringify(empty)} count as absent`, async ($, on) => {
      const seen = world(on)
      expectDeny(await call($, seen, { subagent_type: 'general-purpose', model: empty, effort: empty }), 'no model', 'no effort')
    })
  }
  for (const entrypoint of ['', 'cli', 'sdk-cli']) {
    test(`entrypoint "${entrypoint}" is judged`, async ($, on) => {
      const seen = world(on, { CLAUDE_CODE_ENTRYPOINT: entrypoint })
      expectDeny(await call($, seen, { subagent_type: 'general-purpose', model: 'sonnet' }), 'no effort')
    })
  }
  test('remote_cowork with a model, no effort -> allow', async ($, on) => {
    const seen = world(on, { CLAUDE_CODE_ENTRYPOINT: 'remote_cowork' })
    expect((await call($, seen, { subagent_type: 'general-purpose', model: 'opus' })).decision).toBe('allow')
  })
})

describe('craig-core:worker, the sub-agent type for Claude chat', () => {
  for (const entrypoint of ['', 'cli', 'sdk-cli', 'claude-desktop', 'remote']) {
    test(`entrypoint "${entrypoint}" -> deny naming general-purpose`, async ($, on) => {
      const seen = world(on, { CLAUDE_CODE_ENTRYPOINT: entrypoint })
      const outcome = await call($, seen, { subagent_type: 'craig-core:worker', model: 'opus', effort: 'high' })
      expectDeny(outcome, '"craig-core:worker"', 'Claude chat', '"subagent_type": "general-purpose"')
    })
  }
  test('in chat -> allow', async ($, on) => {
    const seen = world(on, { CLAUDE_CODE_ENTRYPOINT: 'remote_cowork' })
    expect((await call($, seen, { subagent_type: 'craig-core:worker', model: 'opus' })).decision).toBe('allow')
  })
})

describe('cross-family route agents', () => {
  for (const route of CROSS_FAMILY_AGENTS) {
    test(`${route} without effort -> deny`, async ($, on) => {
      const seen = world(on)
      expectDeny(await call($, seen, { subagent_type: route }), `"${route}"`, 'no effort', '"effort": "<effort>"', 'ROUTING.md routing table')
    })
    test(`${route} with effort -> allow`, async ($, on) => {
      const seen = world(on)
      expect((await call($, seen, { subagent_type: route, effort: 'high' })).decision).toBe('allow')
    })
    test(`${route} with effort and model -> deny`, async ($, on) => {
      const seen = world(on)
      expectDeny(await call($, seen, { subagent_type: route, effort: 'high', model: 'opus' }), `"${route}"`, 'model passed', 'no "model"')
    })
  }

  test('route with model, no effort -> deny naming both', async ($, on) => {
    const seen = world(on)
    expectDeny(await call($, seen, { subagent_type: 'gpt-terra', model: 'haiku' }), 'no effort', 'model passed')
  })
  test('route with effort null -> deny', async ($, on) => {
    const seen = world(on)
    expectDeny(await call($, seen, { subagent_type: 'gpt-luna', effort: null }), 'no effort')
  })
  test('route with empty effort -> deny', async ($, on) => {
    const seen = world(on)
    expectDeny(await call($, seen, { subagent_type: 'deepseek-flash', effort: '' }), 'no effort')
  })
  test('route with effort and empty model -> allow', async ($, on) => {
    const seen = world(on)
    expect((await call($, seen, { subagent_type: 'gpt-astra', effort: 'medium', model: '' })).decision).toBe('allow')
  })
  test('route with effort and extra optional fields, no model -> allow', async ($, on) => {
    const seen = world(on)
    const outcome = await call($, seen, { subagent_type: 'gpt-sol', effort: 'medium', isolation: 'worktree' })
    expect(outcome.decision).toBe('allow')
  })
  test('the denial text is the shell hook’s, exactly', async ($, on) => {
    const seen = world(on)
    expect((await call($, seen, { subagent_type: 'gpt-sol' })).reason).toBe(
      'Agent call to route agent "gpt-sol" denied (no effort: route agents pin only the model, so a call without effort inherits the parent session effort). Fix: call it as {"subagent_type": "gpt-sol", "effort": "<effort>", ...} with the effort from the ROUTING.md routing table row for this route, and no "model".',
    )
  })
})

describe('entrypoints, cross-family: missing effort is enforced only where the Agent tool takes it; model always', () => {
  test('remote_cowork without effort -> allow', async ($, on) => {
    const seen = world(on, { CLAUDE_CODE_ENTRYPOINT: 'remote_cowork' })
    expect((await call($, seen, { subagent_type: 'gpt-sol' })).decision).toBe('allow')
  })
  test('remote_cowork with model -> deny, without flagging effort', async ($, on) => {
    const seen = world(on, { CLAUDE_CODE_ENTRYPOINT: 'remote_cowork' })
    const outcome = await call($, seen, { subagent_type: 'gpt-sol', model: 'opus' })
    expectDeny(outcome, 'model passed', 'no "model"', 'omit effort if')
    expect(outcome.reason).not.toContain('no effort:')
  })
  for (const [label, env] of [
    ['cli', { CLAUDE_CODE_ENTRYPOINT: 'cli' }],
    ['sdk-cli', { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' }],
    ['unset entrypoint', {}],
    ['empty entrypoint', { CLAUDE_CODE_ENTRYPOINT: '' }],
  ] as const) {
    test(`${label} without effort -> deny`, async ($, on) => {
      const seen = world(on, env)
      expectDeny(await call($, seen, { subagent_type: 'gpt-sol' }), 'no effort')
    })
  }
  test('claude-desktop without effort -> allow (unverified surface fails open)', async ($, on) => {
    const seen = world(on, { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' })
    expect((await call($, seen, { subagent_type: 'gpt-sol' })).decision).toBe('allow')
  })
})

describe('not route agents: allowed whatever they pass', () => {
  const cases: readonly [string, Record<string, unknown>][] = [
    ['capability agent without effort', { subagent_type: 'craig-core:project-steward' }],
    ['capability agent with effort override', { subagent_type: 'craig-core:project-steward', effort: 'xhigh' }],
    ['another built-in agent with model', { subagent_type: 'claude', model: 'sonnet' }],
    ['Explore', { subagent_type: 'Explore' }],
    ['Plan', { subagent_type: 'Plan' }],
    ['fork', { subagent_type: 'fork' }],
    ['a model name, which is no agent type', { subagent_type: 'opus' }],
    ['route-name prefix only', { subagent_type: 'gpt-solx' }],
  ]
  for (const [label, input] of cases) {
    test(`${label} -> allow`, async ($, on) => {
      const seen = world(on)
      expect((await call($, seen, input)).decision).toBe('allow')
    })
  }
  test('another tool -> not judged', async ($, on) => {
    const seen = world(on)
    expect((await call($, seen, { subagent_type: 'gpt-sol', command: 'ls' }, 'Bash')).decision).toBe('allow')
  })
})

describe('when the check fails', () => {
  test('the call goes on, and the failure is told in the transcript', async ($, on) => {
    const seen = world(on, {}, true)
    expect((await call($, seen, { subagent_type: 'gpt-sol' })).decision).toBe('allow')
    expect(seen.logs.some(l => l.includes('the route-and-effort check failed, so this Agent call was not checked'))).toBe(true)
  })
})

describe('the rule itself, for input the engine would not send', () => {
  test('a non-string subagent_type is not judged', () => {
    expect(routeCallProblem({ subagent_type: 7 }, 'cli')).toBeUndefined()
  })
  test('a non-empty non-string effort counts as present, as jq read it', () => {
    expect(routeCallProblem({ subagent_type: 'gpt-sol', effort: 3 }, 'cli')).toBeUndefined()
  })
})
