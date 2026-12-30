// The short skill list of the agents on a Claude route: pure helpers for the `prompt.attachment` hook in register.ts.

import { GENERAL_PURPOSE } from './loadout'

/** True for the agent that the Claude routes run as, whose skill list is shortened. */
export const isClaudeRoute = (type: string): boolean => type === GENERAL_PURPOSE

/** Leads the shortened skill list; a text that holds it is never shortened again. */
export const SKILL_NAMES_NOTE =
  "Most skills below are listed by name only, to save context. Call the Skill tool with a skill's exact name when your brief, the project's instructions or a file that you follow names it, or when its name plainly fits your task: the call loads its full text."

/**
 * Skills whose description stays: an agent on a Claude route must find gpt-briefing before its first gpt-* Agent call,
 * and must see that chat-instructions is not for it.
 */
const DESCRIBED_SKILLS: readonly string[] = ['craig-core:gpt-briefing', 'craig-core:chat-instructions']

/** A description with this phrase, Claude Code's own for a skill that only the user may start, stays too. */
const FORBIDS_CALL = /never call it yourself/iu

/** The first line of one entry of the engine's skill list: `- name: description`, or `- name` alone. */
const SKILL_ENTRY = /^- ([^\s:]+(?::[^\s:]+)*)(?: \([^()]*\))?(?::\s|$)/u

/** Skills synced from claude.ai: in the skill list, but not among the commands that `$.command.list()` gives. */
const SYNCED_SKILL = /^anthropic-skills:/u

/** Claude Code's own commands that are no skills, seen in 2.1.356: a description's list item may have such a name. */
const NO_SKILL: ReadonlySet<string> = new Set(
  `advisor agents autocompact clear color compact config context cost doctor effort exit export extra-usage fast focus goal
  heapdump help hooks import insights list-agents login logout mcp memory model output-style permissions plugin
  recap reload-plugins reload-skills rename resume skills status tasks usage usage-credits`.split(/\s+/u),
)

/** A line that starts a list item, whatever its bullet. */
const LIST_ITEM = /^\s*(?:[-*+•]|\d+[.)])\s/u

type Entry = { name: string; lines: string[] }

/**
 * The engine's skill list with names in place of most descriptions, or undefined when the text is not the list this
 * knows (another format, or one already shortened), which is then left alone. `commands` are the names of the session's
 * commands: a line starts an entry only when it names one of them that can be a skill, or a synced skill. An entry that holds any other list
 * item stays whole, since that item may be part of its description or a skill that this cannot tell. What leads the
 * entries stays, and so does a closing paragraph, unless it is the engine's note about cut descriptions.
 */
export const shortenSkillList = (text: string, commands: ReadonlySet<string>): string | undefined => {
  if (text.includes(SKILL_NAMES_NOTE)) return undefined
  const nameOf = (line: string): string | undefined => {
    const name = SKILL_ENTRY.exec(line)?.[1]
    return name !== undefined && ((commands.has(name) && !NO_SKILL.has(name)) || SYNCED_SKILL.test(name)) ? name : undefined
  }
  const end = text.lastIndexOf('\n\n')
  const lastPart = end === -1 ? '' : text.slice(end + 2)
  const hasClosing = lastPart !== '' && !lastPart.split('\n').some(line => LIST_ITEM.test(line))
  const lines = (hasClosing ? text.slice(0, end) : text).split('\n')
  const first = lines.findIndex(line => nameOf(line) !== undefined)
  if (first === -1) return undefined
  const entries: Entry[] = []
  for (const line of lines.slice(first)) {
    const name = nameOf(line)
    if (name === undefined) entries.at(-1)?.lines.push(line)
    else entries.push({ name, lines: [line] })
  }
  const staysWhole = (entry: Entry): boolean =>
    DESCRIBED_SKILLS.includes(entry.name) ||
    FORBIDS_CALL.test(entry.lines.join('\n')) ||
    entry.lines.slice(1).some(line => LIST_ITEM.test(line))
  const names = entries.filter(entry => !staysWhole(entry)).map(entry => entry.name)
  if (names.length === 0) return undefined
  const lead = lines.slice(0, first).join('\n').trimEnd()
  const whole = entries.filter(staysWhole).map(entry => entry.lines.join('\n').trimEnd())
  const closing = hasClosing && !lastPart.startsWith('This list is shortened') ? [lastPart] : []
  return [
    ...(lead === '' ? [] : [lead]),
    SKILL_NAMES_NOTE,
    names.join(', '),
    ...(whole.length === 0 ? [] : [whole.join('\n')]),
    ...closing,
  ].join('\n\n')
}
