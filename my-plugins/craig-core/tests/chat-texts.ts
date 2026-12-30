// The copies of Craig's instructions that Claude chat uses. Run: bun my-plugins/craig-core/tests/chat-texts.ts [my-plugins]
//
// Chat runs no hooks, so it cannot load craig-core-hooks' instructions/. The chat-instructions skill (main agent) and
// the worker agent (sub-agents) hold copies of the parts that apply there. This checks that each copy still equals its
// source, that the worker leaves model and effort to the call, and that the skill's model table agrees with ROUTING.md.

import { join, resolve } from 'node:path'

const plugins = resolve(process.argv[2] ?? join(import.meta.dir, '../..'))
const read = (path: string): Promise<string> => Bun.file(join(plugins, path)).text()
const [main, common, subagent, routing, skill, worker] = await Promise.all([
  read('craig-core-hooks/instructions/MAIN-CLAUDE.md'),
  read('craig-core-hooks/instructions/COMMON-CLAUDE.md'),
  read('craig-core-hooks/instructions/SUBAGENT-CLAUDE.md'),
  read('craig-core-hooks/instructions/ROUTING.md'),
  read('craig-core/skills/chat-instructions/SKILL.md'),
  read('craig-core/agents/worker.md'),
])

const problems: string[] = []

/** The section under `heading`, up to the next heading of that level or a `---` line; empty when it is absent. */
const section = (text: string, heading: string): string => {
  const lines = text.split('\n')
  const start = lines.indexOf(`## ${heading}`)
  if (start === -1) return ''
  const length = lines.slice(start + 1).findIndex(line => line.startsWith('## ') || line === '---')
  return lines.slice(start, length === -1 ? undefined : start + 1 + length).join('\n').trim()
}
const same = (copy: string, copyName: string, source: string, sourceName: string, heading: string): void => {
  const wanted = section(source, heading)
  if (wanted === '') problems.push(`${sourceName} has no section "${heading}"`)
  else if (section(copy, heading) !== wanted) problems.push(`${copyName}: "${heading}" differs from ${sourceName}`)
}
same(skill, 'chat-instructions', main, 'MAIN-CLAUDE.md', 'Communication')
same(skill, 'chat-instructions', common, 'COMMON-CLAUDE.md', 'Quality & Risk')
same(worker, 'worker', common, 'COMMON-CLAUDE.md', 'Quality & Risk')

// The house rules are equal but for the one on nested agents, which names other agents in chat.
const HOUSE = 'Sub-agent house rules'
/** The section cut before each bullet, so that a bullet keeps its continuation lines. */
const rules = (text: string): string[] => section(text, HOUSE).split(/\n(?=- )/u).map(rule => rule.trim())
const withoutNested = (text: string, name: string, start: string): string => {
  const all = rules(text)
  const nested = all.filter(rule => rule.startsWith(start))
  if (nested.length !== 1) problems.push(`${name}: ${nested.length} rules begin "${start}", not 1`)
  return all.filter(rule => !rule.startsWith(start)).join('\n')
}
if (withoutNested(subagent, 'SUBAGENT-CLAUDE.md', '- Nested Agent calls') !== withoutNested(worker, 'worker', '- Start agents of your own')) {
  problems.push(`worker: "${HOUSE}" differs from SUBAGENT-CLAUDE.md`)
}

const frontmatter = /^---\n(.*?)\n---\n/su.exec(worker)?.[1]
if (frontmatter === undefined || !/^name: worker$/mu.test(frontmatter)) problems.push('worker has no frontmatter that names it')
else if (/^(?:model|effort):/mu.test(frontmatter)) problems.push('worker pins model or effort: each call chooses them')

/** The Claude models of the table under `header`, each with its allowed efforts: "| `opus` @ `medium` (also `high`) |". */
const efforts = (text: string, name: string, header: string): Map<string, string> => {
  const found = new Map<string, string>()
  const lines = text.split('\n')
  const start = lines.findIndex(line => line.startsWith(header))
  if (start === -1) problems.push(`${name} has no table "${header}"`)
  for (const line of start === -1 ? [] : lines.slice(start + 2)) {
    if (!line.startsWith('|')) break
    const [, model, cell] = /^\| `([^`]+)` @ ([^|]*)\|/u.exec(line) ?? []
    if (model === undefined || cell === undefined) problems.push(`${name}: unreadable table row: ${line}`)
    else if (found.has(model)) problems.push(`${name}: ${model} has two rows`)
    else if (!/^(?:gpt|deepseek)-/u.test(model)) found.set(model, [...cell.matchAll(/`(\w+)`/gu)].map(match => match[1]).sort().join(' '))
  }
  return found
}
const allowed = efforts(routing, 'ROUTING.md', '| Route @ effort |')
const listed = efforts(skill, 'chat-instructions', '| Model @ effort |')
if (allowed.size === 0) problems.push('ROUTING.md: no Claude route found')
for (const model of new Set([...allowed.keys(), ...listed.keys()])) {
  const [wanted, copied] = [allowed.get(model) ?? 'none', listed.get(model) ?? 'none']
  if (wanted !== copied) problems.push(`chat-instructions: ${model} lists efforts "${copied}", ROUTING.md "${wanted}"`)
}

for (const problem of problems) console.error(`BAD  ${problem}`)
if (problems.length > 0) process.exit(1)
console.log('chat texts: every copy equals its source')
