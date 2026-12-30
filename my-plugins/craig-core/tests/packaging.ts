// Packaging rule for every plugin of this marketplace. Run: bun my-plugins/craig-core/tests/packaging.ts [repo root]
//
// Claude chat (claude.ai and the app, outside the Code tab) refuses a whole plugin that has any hook, whatever its
// kind: a command hook or a hooks module. Its skills and agents are refused with it. So a plugin that ships skills,
// agents or commands must ship no hooks. Hooks go in a plugin of their own.
//
// It also checks that both halves of Craig's setup are shipped, craig-core and craig-core-hooks, and that the
// repository's CLAUDE.md still links to the common instructions.

import { existsSync, readdirSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'

/** What chat needs from a plugin. Each is a folder of the plugin, or paths that a manifest names. */
const FOR_CHAT = ['skills', 'agents', 'commands'] as const
type Declares = { name: string; hooks?: unknown } & Partial<Record<(typeof FOR_CHAT)[number], unknown>>
type Marketplace = { plugins: (Declares & { source: string })[] }

/** Plugins that must be in the marketplace, with the files that each must ship. */
const REQUIRED: Record<string, readonly string[]> = {
  'craig-core': [
    'skills/my-writing-style/SKILL.md',
    'skills/chat-instructions/SKILL.md',
    'skills/gpt-briefing/SKILL.md',
    'skills/routing-refresh/SKILL.md',
    'agents/project-steward.md',
    'agents/worker.md',
  ],
  'craig-core-hooks': [
    'hooks/hooks.json',
    'hooks/register.ts',
    'hooks/inject-instructions.sh',
    'hooks/clean-session-env.sh',
    'instructions/COMMON-CLAUDE.md',
    'instructions/MAIN-CLAUDE.md',
    'instructions/SUBAGENT-CLAUDE.md',
    'instructions/ROUTING.md',
  ],
}
const COMMON = 'my-plugins/craig-core-hooks/instructions/COMMON-CLAUDE.md'

const root = resolve(process.argv[2] ?? join(import.meta.dir, '../../..'))
const readJson = async <T>(path: string): Promise<T> => (await Bun.file(path).json()) as T
const hasFiles = (dir: string): boolean => existsSync(dir) && readdirSync(dir).some(name => !name.startsWith('.'))

const problems: string[] = []
const marketplace = await readJson<Marketplace>(join(root, '.claude-plugin/marketplace.json'))
for (const entry of marketplace.plugins) {
  const dir = join(root, entry.source)
  const manifest = await readJson<Declares>(join(dir, '.claude-plugin/plugin.json'))
  if (manifest.name !== entry.name) problems.push(`${entry.name}: plugin.json names it ${manifest.name}`)
  const ships = (part: 'hooks' | (typeof FOR_CHAT)[number]): boolean =>
    hasFiles(join(dir, part)) || manifest[part] !== undefined || entry[part] !== undefined
  const forChat = FOR_CHAT.filter(ships)
  if (forChat.length > 0 && ships('hooks')) {
    problems.push(`${entry.name}: ships ${forChat.join(' and ')} together with hooks, so chat refuses all of it`)
  }
  for (const path of REQUIRED[entry.name] ?? []) {
    if (!existsSync(join(dir, path))) problems.push(`${entry.name}: ${path} is missing`)
  }
}
for (const name of Object.keys(REQUIRED)) {
  if (!marketplace.plugins.some(entry => entry.name === name)) problems.push(`${name}: not in marketplace.json`)
}

const hooksFile = join(root, 'my-plugins/craig-core-hooks/hooks/hooks.json')
if (existsSync(hooksFile) && !(await Bun.file(hooksFile).text()).includes('"./register.ts"')) {
  problems.push('craig-core-hooks: hooks.json does not name the module ./register.ts')
}
const link = join(root, 'CLAUDE.md')
if (!existsSync(link) || !existsSync(join(root, COMMON)) || realpathSync(link) !== realpathSync(join(root, COMMON))) {
  problems.push(`CLAUDE.md does not link to ${COMMON}`)
}

for (const problem of problems) console.error(`BAD  ${problem}`)
if (problems.length > 0) process.exit(1)
console.log(`packaging: ${marketplace.plugins.length} plugins, none mixes hooks with skills, agents or commands`)
