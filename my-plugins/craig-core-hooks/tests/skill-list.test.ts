import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'
import { describe, expect, mock, test } from 'claude-code/testing'
import { SKILL_NAMES_NOTE, isClaudeRoute, shortenSkillList } from '../hooks/skills'

// The skill list of the agents on a Claude route (the `prompt.attachment` hook in hooks/register.ts). LIST has the format
// of Claude Code 2.1.356: a lead line, `- name: description` entries, some over several lines, and a closing note.

const LEAD = 'The following skills are available for use with the Skill tool:'
const BRIEFING = '- craig-core:gpt-briefing: How to write the prompt for gpt-sol. Load before the first brief.'
const CHAT = '- craig-core:chat-instructions: Rules for Claude chat. Never load it in Claude Code or in a sub-agent.'
const SHIP ='- ship-local (ship): Commit and push. - Never call it yourself: only a line that the user types starts it.'
const LIST = [
  LEAD,
  '',
  '- zellij:zellij: Run long-lived commands in Zellij',
  BRIEFING,
  '- claude-api: Reference for the Claude API.',
  'TRIGGER — read FIRST: whenever the prompt names Claude.',
  '',
  'SKIP only when another provider is worked on.',
  CHAT,
  SHIP,
  '- apps/web:deploy: Deploy the web app',
  '- anthropic-skills:pdf: Read and write PDF files',
  '- bare',
  '',
  'This list is shortened to save room: a description that ends in … is cut there.',
].join('\n')
const SHORT = [LEAD, SKILL_NAMES_NOTE, 'zellij:zellij, claude-api, apps/web:deploy, anthropic-skills:pdf, bare', `${BRIEFING}\n${CHAT}\n${SHIP}`].join('\n\n')

// The synced skill is left out, as the engine's own command list leaves it out.
const COMMANDS = ['zellij:zellij', 'craig-core:gpt-briefing', 'craig-core:chat-instructions','claude-api', 'ship-local', 'apps/web:deploy', 'bare', 'a', 'b', 'c', 'help']
const shorten = (text: string): string | undefined => shortenSkillList(text, new Set(COMMANDS))

/** Agent types that run no Claude route: their list stays whole. */
const KEEP_DESCRIPTIONS = ['craig-core:project-steward', 'craig-core:worker', 'gpt-sol', 'deepseek-flash', 'web-fetch', 'Explore', 'Plan', 'claude', 'fork']

function world(on: On, listFails = false, commandsFail = false): string[] {
  const logs: string[] = []
  on('command.list', () => (commandsFail ? { deny: 'no commands' } : { value: COMMANDS.map(name => ({ name, description: '', source: 'user' })) }) as never)
  on('agent.list', () => {
    if (listFails) return { deny: 'no agents to list' } as never
    const types = ['general-purpose', ...KEEP_DESCRIPTIONS]
    const agents = types.map(type => ({ id: `id-${type}`, type }))
    return { value: [...agents, { id: 'mate-1', type: 'general-purpose' }, { id: 'mate-2', type: 'gpt-sol' }] } as never
  })
  on('prompt.attachment', (_$, e) => ({ text: e.text }))
  on('ui.log', (_$, e) => {
    logs.push(e.text)
    return { value: undefined }
  })
  return logs
}

async function attached($: Engine, agentId: string | undefined, text = LIST, type = 'skill_listing'): Promise<string | null> {
  const loop = agentId === undefined ? {} : { agentId }
  const out = await $.prompt.attachment({ type, text, origin: { kind: 'engine' }, ...loop } as never)
  return (out as { text: string | null }).text
}

/** What a sub-agent's start needs to end well: every instruction file has the same text. */
function startable(on: On): void {
  mock.env(on, { HOME: '/home/craig' })
  on('classic.SubagentStart', () => ({}))
  on('session.root', () => ({ value: '/work' }))
  on('vcs.detect', () => null)
  on('fs.list', () => ({ value: [] }))
  on('fs.exists', () => ({ value: false }))
  on('fs.stat', () => ({ value: { kind: 'file', size: 4, mtimeMs: 0, isLink: false, version: 1 } }) as never)
  on('fs.read', () => ({ value: 'text' }))
}

const start = ($: Engine, agent_id: string, agent_type: string): Promise<unknown> =>
  $.classic.SubagentStart({ hook_event_name: 'SubagentStart', session_id: 's', transcript_path: '/t', cwd: '/work', agent_id, agent_type } as never)

describe('the skill list', () => {
  test('general-purpose gets the names', async ($, on) => {
    const logs = world(on)
    expect(await attached($, 'id-general-purpose')).toBe(SHORT)
    expect(logs.some(l => l.includes('skill_listing general-purpose'))).toBe(true)
  })
  for (const type of KEEP_DESCRIPTIONS) {
    test(`${type} keeps the descriptions`, async ($, on) => {
      world(on)
      expect(await attached($, `id-${type}`)).toBe(LIST)
    })
  }
  test('the main session keeps the descriptions', async ($, on) => {
    world(on)
    expect(await attached($, undefined)).toBe(LIST)
  })
  test('other attachments are left alone', async ($, on) => {
    world(on)
    expect(await attached($, 'id-general-purpose', LIST, 'mcp_instructions_delta')).toBe(LIST)
  })
  test("a Workflow's agent, which is not listed, gets the names by the type it started with", async ($, on) => {
    world(on)
    startable(on)
    await start($, 'wf-1', 'general-purpose')
    await start($, 'wf-2', 'gpt-sol')
    expect(await attached($, 'wf-1')).toBe(SHORT)
    expect(await attached($, 'wf-2')).toBe(LIST)
  })
  test("a Workflow's agent whose instructions could not be loaded gets the names too", async ($, on) => {
    world(on)
    on('classic.SubagentStart', () => ({}))
    on('session.root', () => ({ deny: 'no session root' }) as never)
    await start($, 'wf-3', 'general-purpose')
    expect(await attached($, 'wf-3')).toBe(SHORT)
  })
  test('a teammate starts under its name: its listed type decides', async ($, on) => {
    world(on)
    startable(on)
    await start($, 'mate-1', 'scout')
    await start($, 'mate-2', 'general-purpose')
    expect(await attached($, 'mate-1')).toBe(SHORT)
    expect(await attached($, 'mate-2')).toBe(LIST)
  })
  test('an agent that is not listed keeps the descriptions, and the log says so', async ($, on) => {
    const logs = world(on)
    expect(await attached($, 'id-unknown')).toBe(LIST)
    expect(logs.some(l => l.includes('agent type unknown'))).toBe(true)
  })
  test('when the agents cannot be listed the descriptions stay, and the log says so', async ($, on) => {
    const logs = world(on, true)
    expect(await attached($, 'id-general-purpose')).toBe(LIST)
    expect(logs.some(l => l.includes('could not shorten'))).toBe(true)
  })
  test('when the commands cannot be listed the descriptions stay, and the log says so', async ($, on) => {
    const logs = world(on, false, true)
    expect(await attached($, 'id-general-purpose')).toBe(LIST)
    expect(logs.some(l => l.includes('could not shorten'))).toBe(true)
  })
  test('an unknown format is left alone, and the log says so', async ($, on) => {
    const logs = world(on)
    expect(await attached($, 'id-general-purpose', 'Skills: a, b')).toBe('Skills: a, b')
    expect(logs.some(l => l.includes('not a list to shorten'))).toBe(true)
  })
  test('a list already shortened is sent again as it is', async ($, on) => {
    world(on)
    expect(await attached($, 'id-general-purpose', SHORT)).toBe(SHORT)
  })
})

describe('shortenSkillList', () => {
  test('a closing paragraph that is not the note about cut descriptions stays', () => {
    expect(shorten(`${LEAD}\n\n- a: ${'x'.repeat(400)}\n\nMore skills: ask.`)).toBe(`${LEAD}\n\n${SKILL_NAMES_NOTE}\n\na\n\nMore skills: ask.`)
  })
  test('a list without a closing paragraph loses no entry', () => {
    expect(shorten(`${LEAD}\n\n- a: one\n- b: two`)).toBe(`${LEAD}\n\n${SKILL_NAMES_NOTE}\n\na, b`)
  })
  const LONG = `- a: ${'x'.repeat(400)}`
  test('a list item in a description is not taken for a skill: that entry stays whole', () => {
    const b = '- b: see the following:\n- Inputs: specification'
    expect(shorten(`${LEAD}\n\n${LONG}\n${b}\n- c: last`)).toBe(`${LEAD}\n\n${SKILL_NAMES_NOTE}\n\na, c\n\n${b}`)
  })
  test("a list item named like one of Claude Code's plain commands is not taken for a skill either", () => {
    const b = '- b: takes these:\n- help: specification'
    expect(shorten(`${LEAD}\n\n${LONG}\n${b}\n- c: last`)).toBe(`${LEAD}\n\n${SKILL_NAMES_NOTE}\n\na, c\n\n${b}`)
  })
  test('an entry in another format, or a skill that is not known, is not lost', () => {
    const out = shorten(`${LEAD}\n\n${LONG}\n- b: two\n* added: still offered\n- c: three\n- newcomer: also offered`)
    expect(out).toBe(`${LEAD}\n\n${SKILL_NAMES_NOTE}\n\na\n\n- b: two\n* added: still offered\n- c: three\n- newcomer: also offered`)
  })
  test('nothing to shorten: undefined', () => {
    expect(shorten('')).toBe(undefined)
    expect(shorten(`${LEAD}\n\n${BRIEFING}`)).toBe(undefined)
  })
  test('the general-purpose agent only', () => {
    expect(['general-purpose', 'craig-core:project-steward', 'gpt-sol', 'opus'].map(isClaudeRoute)).toEqual([true, false, false, false])
  })
})
