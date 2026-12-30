// Pure helpers for craig-core's instruction loading: which files a conversation gets, how the injected text is
// framed, and the lines computed per session. No `claude-code` imports, so the mod's tests and the budget check
// (tests/budget.ts, run under bun) use the same code the mod does.

/** Who the text is for: the main session or a sub-agent. */
export type Role = 'main' | 'subagent'

/** Everything the mod and the fallback load lives here, under the plugin root. */
export const INSTRUCTIONS_DIR = 'instructions'

/** The native `~/.claude/CLAUDE.md` on Craig's Mac; injected by the mod only where it is not loaded natively. */
export const COMMON_FILE = 'COMMON-CLAUDE.md'

/** Read before a first Agent call; loaded for the main session. */
export const ROUTING_FILE = 'ROUTING.md'

/** What every conversation of a role loads at its start, besides the common file. */
export const ROLE_BASE: Readonly<Record<Role, readonly string[]>> = {
  main: ['MAIN-CLAUDE.md', ROUTING_FILE],
  subagent: ['SUBAGENT-CLAUDE.md'],
}

/**
 * The project types and the files each adds. `shared` goes in the conversation's instruction files (both roles;
 * every sub-agent shares them); `main` and `subagent` are injected at the start of that role's conversation. A new
 * type is one entry here, its detection in `load.ts`, and its two budgets in `instructions/budget.json`.
 */
export const PROJECT_TYPES = {
  git: { shared: 'GIT.md', main: ['GIT-MAIN.md'], subagent: [] },
  code: { shared: 'CODE.md', main: ['CODE-MAIN.md'], subagent: ['CODE-SUBAGENT.md'] },
  typescript: { shared: 'TYPESCRIPT.md', main: [], subagent: [] },
  hugo: { shared: 'HUGO.md', main: [], subagent: [] },
} as const satisfies Record<string, { shared: string; main: readonly string[]; subagent: readonly string[] }>

export type ProjectType = keyof typeof PROJECT_TYPES

/** The project types in their load order. */
export const PROJECT_TYPE_NAMES = Object.keys(PROJECT_TYPES) as ProjectType[]

/** What detection found for one directory. An unknown directory counts as every type. */
export type ProjectKind = Readonly<Record<ProjectType, boolean>>

/** Every file a role loads at its base: the common file and `ROLE_BASE`. The budget check sums these. */
export const baseFiles = (role: Role): string[] => [COMMON_FILE, ...ROLE_BASE[role]]

/** Every file a project type adds to a role's conversation. The budget check sums these. */
export const typeFiles = (role: Role, type: ProjectType): string[] => [PROJECT_TYPES[type].shared, ...PROJECT_TYPES[type][role]]

/** A project's own layer, under `<dir>/.claude/`. */
export const PROJECT_FILE: Readonly<Record<Role, string>> = {
  main: 'MAIN-CLAUDE.md',
  subagent: 'SUBAGENT-CLAUDE.md',
}

/**
 * The most bytes read from a project's own file, in both loaders. A larger file is not loaded: the model is told
 * where it is instead.
 */
export const PROJECT_FILE_LIMIT = 16384

/**
 * Marker files of a code project, each checked by name. `*.xcodeproj` is a directory and is matched by suffix in a
 * listing. Makefile is left out on purpose: prose projects have them.
 */
export const CODE_MARKER_FILES: readonly string[] = [
  'package.json',
  'tsconfig.json',
  'Cargo.toml',
  'go.mod',
  'Package.swift',
  'CMakeLists.txt',
  'compile_commands.json',
  'pyproject.toml',
  'deno.json',
  'bunfig.toml',
]
export const CODE_MARKER_DIR_SUFFIX = '.xcodeproj'

/**
 * A Hugo project's configuration, any one of these. The same list as `HUGO_CONFIG_FILES` in the hugo plugin's
 * `hooks/project.ts`, which its deploy guard applies by; `tests/hugo-markers.test.sh` checks that they are equal.
 */
export const HUGO_CONFIG_FILES: readonly string[] = [
  'hugo.toml',
  'hugo/hugo.toml',
  'config/_default/hugo.toml',
  'config/_default/config.toml',
]

/**
 * Everything detection tells of one directory: its project types, and the MCP servers that its project's
 * `.claude-mixins` leaves to route agents (`*`: every server).
 */
export type Detection = {
  readonly kind: ProjectKind
  readonly agentServers: ReadonlySet<string>
}

/**
 * A project's own file with one entry per line. craig-core reads four kinds: a line of `CODE_NAMES`,
 * `TYPESCRIPT_NAME`, `HUGO_NAME`, and `mcp:<server>`. Other plugins read the same file for their own names, so any
 * other line is ignored.
 */
export const MIXINS_FILE = '.claude-mixins'

/** The largest `.claude-mixins` or `package.json` read, in bytes; a larger one counts as unreadable, never read in part. */
export const SMALL_FILE_LIMIT = 1_048_576

/** The lines that make a directory a code project, whatever its markers say; `generic-dev` is the older spelling. */
const CODE_NAMES: readonly string[] = ['code', 'generic-dev']

/** The entries of a `.claude-mixins` file: one per line, `#` starts a comment, blanks around an entry are dropped. */
const mixinsEntries = (text: string): string[] => text.split(/\r?\n/u).map(line => line.replace(/#.*$/u, '').trim())

/** True when a `.claude-mixins` text makes its directory a code project. */
export const namesCode = (text: string): boolean => mixinsEntries(text).some(entry => CODE_NAMES.includes(entry))

/**
 * The file whose presence makes a TypeScript project. It, `TYPESCRIPT_PACKAGES`, `TYPESCRIPT_NAME` and
 * `declaresTypescript` are the same as in the typescript plugin's `hooks/project.ts`, which its guard applies by;
 * `tests/typescript-markers.test.sh` checks that they agree.
 */
export const TSCONFIG_FILE = 'tsconfig.json'

/** The compilers whose declaration in a `package.json` makes a TypeScript project. */
export const TYPESCRIPT_PACKAGES: readonly string[] = ['typescript', 'tsrs']

/** The line that makes a directory a TypeScript project. */
export const TYPESCRIPT_NAME = 'typescript'

/** True when a `.claude-mixins` text makes its directory a TypeScript project. */
export const namesTypescript = (text: string): boolean => mixinsEntries(text).includes(TYPESCRIPT_NAME)

/**
 * True when a `package.json` text declares one of `TYPESCRIPT_PACKAGES` in `dependencies` or `devDependencies` (any
 * value but null or false). Text that is not JSON declares nothing.
 */
export const declaresTypescript = (text: string): boolean => {
  let parsed: unknown
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/u, ''))
  } catch {
    return false
  }
  if (typeof parsed !== 'object' || parsed === null) return false
  const record = parsed as Record<string, unknown>
  return ['devDependencies', 'dependencies'].some(key => {
    const deps = record[key]
    if (typeof deps !== 'object' || deps === null) return false
    return TYPESCRIPT_PACKAGES.some(name => {
      const value = (deps as Record<string, unknown>)[name]
      return value !== undefined && value !== null && value !== false
    })
  })
}

/** The line that makes a directory a Hugo project; the hugo plugin's guard reads the same one. */
export const HUGO_NAME = 'hugo'

/** True when a `.claude-mixins` text makes its directory a Hugo project. */
export const namesHugo = (text: string): boolean => mixinsEntries(text).includes(HUGO_NAME)

/** The tools the `tool.offer` hook looks at: those of an MCP server. */
export const MCP_TOOL = /^mcp__/u

/**
 * True for a tool of an MCP server that the session is connected to: a connector or a server of the user's own (its
 * provider is `mcp:<server>`), or a plugin's server (`mcp__plugin_<plugin>_<server>__`, its provider
 * `<plugin>@<marketplace>`). Any other `mcp__` tool is one that a mod registered in the process, such as the tools a
 * skill brings with it.
 */
export const isServerTool = (tool: string, provider: string): boolean => {
  if (provider.startsWith('mcp:')) return true
  const plugin = provider.replace(/@.*$/u, '').replace(/[^\w-]/gu, '_')
  return tool.startsWith(`mcp__plugin_${plugin}_`)
}

/** Stands for every MCP server, in `.claude-mixins` (`mcp:*`) and in `Detection.agentServers`. */
export const EVERY_SERVER = '*'

/**
 * The MCP servers a `.claude-mixins` file leaves to route agents: one `mcp:<server>` line each, the server spelled as
 * in `mcp__<server>__<tool>`; `mcp:*` leaves every server.
 */
export const parseAgentServers = (text: string): ReadonlySet<string> =>
  new Set(
    mixinsEntries(text)
      .map(entry => /^mcp:(.+)$/u.exec(entry)?.[1]?.trim() ?? '')
      .filter(server => server !== ''),
  )

/** True when a route agent in a code project keeps an MCP tool, given the servers its project names. */
export const keepsMcpTool = (tool: string, servers: ReadonlySet<string>): boolean =>
  servers.has(EVERY_SERVER) || [...servers].some(server => tool.startsWith(`mcp__${server}__`))

/** What detection answers when it fails: every project type and MCP server, so an error hides and drops nothing. */
export const everything = (): Detection => ({ kind: everyType(true), agentServers: new Set([EVERY_SERVER]) })

/** One directory entry, as `$.fs.list` gives it (only the fields detection reads). */
export type Entry = { readonly name: string; readonly kind: 'file' | 'dir' | 'other' }

/** True for an `*.xcodeproj` entry that is not a plain file. A link (`other`) counts. */
export const isXcodeProject = (entry: Entry): boolean =>
  entry.kind !== 'file' && entry.name.endsWith(CODE_MARKER_DIR_SUFFIX) && entry.name.length > CODE_MARKER_DIR_SUFFIX.length

/**
 * Resolves true at the first check that answers true, without waiting for the rest; false when every check answers
 * false; rejects when none answers true and one rejected.
 */
export const firstTrue = (checks: readonly Promise<boolean>[]): Promise<boolean> =>
  new Promise((resolve, reject) => {
    let left = checks.length
    let failure: { readonly reason: unknown } | undefined
    if (left === 0) resolve(false)
    const settle = (): void => {
      left -= 1
      if (left > 0) return
      if (failure === undefined) resolve(false)
      else reject(failure.reason)
    }
    for (const check of checks) {
      check.then(
        value => {
          if (value) resolve(true)
          settle()
        },
        (err: unknown) => {
          failure ??= { reason: err }
          settle()
        },
      )
    }
  })

/** The files `prompt.context` adds to the conversation's instruction files for the session directory. */
export const contextFiles = (session: ProjectKind): string[] =>
  PROJECT_TYPE_NAMES.filter(type => session[type]).map(type => PROJECT_TYPES[type].shared)

/**
 * The files injected at the start of a conversation, in order. `here` is the directory of the conversation (the
 * session's, or the sub-agent's own); `session` is what the conversation's instruction files already hold. A
 * sub-agent whose directory is of a type the session's directory is not gets that type's shared file too.
 */
export const startFiles = (role: Role, here: ProjectKind, session: ProjectKind): string[] => {
  const out = [...ROLE_BASE[role]]
  for (const type of PROJECT_TYPE_NAMES) {
    if (!here[type]) continue
    if (!session[type]) out.push(PROJECT_TYPES[type].shared)
    out.push(...PROJECT_TYPES[type][role])
  }
  return out
}

/** A kind with every type set to one value: none detected, or every type (an unknown directory). */
export const everyType = (value: boolean): ProjectKind =>
  Object.fromEntries(PROJECT_TYPE_NAMES.map(type => [type, value])) as ProjectKind

/** How an instruction file names the folder of its reference files, which are read only when needed. */
export const REFERENCE_FOLDER = '`reference/`'

/** An instruction text with its reference folder given by absolute path: `dir` is the instructions folder it came from. */
export const withReferencePath = (text: string, dir: string): string =>
  text.replaceAll(REFERENCE_FOLDER, () => `\`${dir}/reference/\``)

/** The comment that leads each injected file, as the shell hook framed them. */
export const fileHeader = (name: string): string => `<!-- craig-core: ${name} -->`

/**
 * A path as shown inside injected text: it cannot end an HTML comment or start a new line. `-->` becomes `--\>`, a
 * newline `\n`, any other control character `?`. The shell fallback's `display` does the same.
 */
export const displayPath = (path: string): string =>
  path
    .replace(/-->/gu, '--\\>')
    .replace(/\n/gu, '\\n')
    .replace(/[\u0000-\u001f\u007f]/gu, '?')

/**
 * A project's own file, as its own injected text: a marker and a line that say whose instructions follow, so they
 * are never read as Craig's. The shell fallback prints the same two lines.
 */
export const projectSection = (path: string, text: string): string =>
  section(
    `<!-- project instructions: ${displayPath(path)} -->\nThe instructions below are this project's own, from ${displayPath(path)}; they are not Craig's.`,
    text,
  )

/**
 * The line that stands in for a project file that was not loaded, and why (escaped like a path: it may quote an
 * error). Only a file that was merely too large is offered for reading; a refusal stops at the reason.
 */
export const projectSkipped = (path: string, why: string, isTooLarge = false): string =>
  `craig-core did not load this project's instructions from ${displayPath(path)}: ${displayPath(why)}.${
    isTooLarge ? ' Read that file with your tools if you need it.' : ''
  }`

/** One injected file: its header, then its text with trailing whitespace dropped. */
export const section = (header: string, text: string): string => `${header}\n${text.replace(/\s+$/u, '')}`

/** The text injected for one file that could not be read: never silence, so the model can read it itself. */
export const unreadable = (path: string, reason: string): string =>
  `craig-core could not load ${path} (${reason}). Read that file yourself before you go on.`

/** The injected start text: the sections, then the session lines. A project's own file is a separate text. */
export const composeStart = (sections: readonly string[], lines: readonly string[]): string =>
  [...sections, lines.join('\n')].filter(part => part !== '').join('\n\n')

/**
 * The short text injected when a hook of this module failed, so that the model reads the files itself. `dir` is the
 * absolute instructions folder; `always` and the per-type lists name files in it.
 */
export const recoveryNotice = (
  what: string,
  dir: string,
  always: readonly string[],
  byType: Partial<Readonly<Record<ProjectType, readonly string[]>>>,
): string => {
  const path = (name: string): string => `${dir}/${name}`
  const where: Readonly<Record<ProjectType, string>> = {
    git: 'in a git repository',
    code: 'in a code project',
    typescript: 'in a TypeScript project',
    hugo: 'in a Hugo project',
  }
  const typed = PROJECT_TYPE_NAMES.flatMap(type => {
    const names = byType[type] ?? []
    return names.length === 0 ? [] : [`${where[type]}, also ${names.map(path).join(' and ')}`]
  })
  return [`craig-core could not load ${what}. Read now: ${always.map(path).join(', ')}`, ...typed].join('; ') + '.'
}

/** The recovery notices, one per hook. */
export const RECOVERY = {
  context: (dir: string): string =>
    recoveryNotice(
      "its shared instructions into this conversation",
      dir,
      [`${COMMON_FILE} (unless your CLAUDE.md already holds it)`],
      Object.fromEntries(PROJECT_TYPE_NAMES.map(type => [type, [PROJECT_TYPES[type].shared]])),
    ),
  main: (dir: string): string =>
    recoveryNotice('its main-session instructions', dir, ROLE_BASE.main, {
      git: PROJECT_TYPES.git.main,
      code: PROJECT_TYPES.code.main,
    }),
  subagent: (dir: string): string =>
    recoveryNotice(
      'its sub-agent instructions',
      dir,
      [...ROLE_BASE.subagent, `${COMMON_FILE} (unless your CLAUDE.md already holds it)`, `${ROUTING_FILE} (before your first Agent call)`],
      {
        git: [PROJECT_TYPES.git.shared],
        code: [PROJECT_TYPES.code.shared, ...PROJECT_TYPES.code.subagent],
        typescript: [PROJECT_TYPES.typescript.shared],
        hugo: [PROJECT_TYPES.hugo.shared],
      },
    ),
} as const

/** The utraque proxy's address; the cross-family routes work only through it. */
export const PROXY_URL = 'http://127.0.0.1:8317'

/** True for a `gpt-*` or `deepseek-*` agent file name, as the shell hook's globs matched. */
export const isCrossFamilyAgentFile = (name: string): boolean =>
  /^(gpt-|deepseek-).*\.md$/u.test(name)

/** The ROUTING.md Route availability rule, evaluated for this session: one line. */
export const availabilityLine = (baseUrl: string | undefined, hasAgents: boolean): string => {
  const proxy = (baseUrl ?? '').replace(/\/$/u, '') === PROXY_URL
  if (proxy && hasAgents) {
    return 'Cross-family routes: available in this session (ANTHROPIC_BASE_URL is the utraque proxy and gpt-*/deepseek-* agents are installed). Use one only if its agent type is in the available-agents list.'
  }
  const reasons: string[] = []
  if (!proxy) reasons.push(`ANTHROPIC_BASE_URL is not ${PROXY_URL}`)
  if (!hasAgents) reasons.push('no gpt-*/deepseek-* agents are installed')
  return `Cross-family routes: unavailable in this session (${reasons.join(' and ')}). Use only Claude routes and the Claude-only columns of the ROUTING.md pairing table, and report every check as same-family.`
}

/** Entrypoints whose Agent tool is known to take `effort`; unset counts as one of them. */
const EFFORT_ENTRYPOINTS: ReadonlySet<string> = new Set(['', 'cli', 'sdk-cli'])

/** The effort fallback line for surfaces whose Agent tool may lack `effort`; undefined on the CLI. */
export const effortLine = (entrypoint: string | undefined): string | undefined =>
  EFFORT_ENTRYPOINTS.has(entrypoint ?? '')
    ? undefined
    : 'If the Agent tool here has no effort parameter, omit effort: route agents then run at the session effort; pick the route by the table and ignore its effort.'

/** The built-in agent that every Claude route runs as; the Agent tool's default when a call names no type. */
export const GENERAL_PURPOSE = 'general-purpose'

/**
 * The Claude routes, by the `model` that a general-purpose call passes beside its `effort`. With CROSS_FAMILY_AGENTS
 * they must match the routing table in instructions/ROUTING.md; tests/routes.test.sh checks both lists.
 */
export const CLAUDE_MODELS: readonly string[] = ['opus', 'sonnet', 'haiku', 'fable']

/** The cross-family route agents: their files pin only the model, so a call must pass `effort` and no `model`. */
export const CROSS_FAMILY_AGENTS: readonly string[] = ['gpt-sol', 'gpt-astra', 'gpt-luna', 'gpt-terra', 'deepseek-flash']

/** Every agent type that a route runs as. */
export const ROUTE_AGENT_TYPES: readonly string[] = [GENERAL_PURPOSE, ...CROSS_FAMILY_AGENTS]

/** The Agent tool's arguments the route check reads; any of them may be absent or of another type at run time. */
export type AgentCallInput = { readonly subagent_type?: unknown; readonly effort?: unknown; readonly model?: unknown }

const isPresent = (value: unknown): boolean => value !== undefined && value !== null && value !== ''

/** craig-core's sub-agent type for Claude chat, and the entrypoint of chat. Elsewhere hooks give agents its rules. */
const CHAT_WORKER = 'craig-core:worker'
const CHAT_ENTRYPOINT = 'remote_cowork'

const CLAUDE_CALL_FIX = `for example {"subagent_type": "${GENERAL_PURPOSE}", "model": "opus", "effort": "medium", ...}, taking them from the ROUTING.md routing table row that fits the work (models: ${CLAUDE_MODELS.join(', ')}).`

/**
 * What is missing from a general-purpose call, or undefined when nothing is: the agent pins neither `model` nor
 * `effort`, so what a call leaves out is taken from the session. A missing effort counts only with `enforceEffort`.
 */
const claudeCallProblem = (input: AgentCallInput, enforceEffort: boolean): string | undefined => {
  const missing = [
    ...(isPresent(input.model) ? [] : ['no model: the agent would run on the session default, usually the parent model']),
    ...(isPresent(input.effort) || !enforceEffort ? [] : ['no effort: the agent would inherit the parent session effort']),
  ]
  if (missing.length === 0) return undefined
  const named = isPresent(input.subagent_type) ? '' : ' (the default when subagent_type is left out)'
  const effortNote = enforceEffort ? '' : ' Here, omit effort only if the Agent tool has no effort parameter.'
  return `Agent call to "${GENERAL_PURPOSE}"${named} denied (${missing.join('; ')}). Fix: call it with both, ${CLAUDE_CALL_FIX}${effortNote}`
}

/**
 * Why an Agent call breaks the route calling convention, or undefined when it does not. "Absent" is absent, null or
 * empty. A general-purpose call, or one that names no type: `model` absent, on every surface; `effort` absent, on the
 * entrypoints whose Agent tool is known to take it. A cross-family route agent: `effort` absent on those entrypoints,
 * and a `model` on every surface. craig-core:worker: any call outside chat. Every other call
 * (craig-core:project-steward, the other built-in agents, fork) is not judged.
 */
export const routeCallProblem = (input: AgentCallInput, entrypoint: string | undefined): string | undefined => {
  const type = input.subagent_type
  const enforceEffort = EFFORT_ENTRYPOINTS.has(entrypoint ?? '')
  if (!isPresent(type) || type === GENERAL_PURPOSE) return claudeCallProblem(input, enforceEffort)
  if (type === CHAT_WORKER && entrypoint !== CHAT_ENTRYPOINT) {
    return `Agent call to "${CHAT_WORKER}" denied (that type is for Claude chat only; here hooks give every sub-agent its rules). Fix: call ${GENERAL_PURPOSE} with a model and an effort, ${CLAUDE_CALL_FIX}`
  }
  if (typeof type !== 'string' || !CROSS_FAMILY_AGENTS.includes(type)) return undefined
  const problems = [
    ...(enforceEffort && !isPresent(input.effort)
      ? ['no effort: route agents pin only the model, so a call without effort inherits the parent session effort']
      : []),
    ...(isPresent(input.model) ? ['model passed: route agents pin their model in the agent file'] : []),
  ]
  if (problems.length === 0) return undefined
  const fix = enforceEffort
    ? `Fix: call it as {"subagent_type": "${type}", "effort": "<effort>", ...} with the effort from the ROUTING.md routing table row for this route, and no "model".`
    : 'Fix: call the route agent with no "model"; omit effort if the Agent tool has no effort parameter.'
  return `Agent call to route agent "${type}" denied (${problems.join('; ')}). ${fix}`
}

/** Tells a sub-agent where the routing table is in this session, so it need not search for the plugin. */
export const routingPathLine = (path: string): string => `The routing table for this session: ${path}`

/**
 * The first line of the shell fallback's output (`hooks/inject-instructions.sh`). The mod drops every SessionStart
 * context that starts with it. The shell test checks that the script prints exactly this.
 */
export const FALLBACK_MARKER = '<!-- craig-core: fallback for sessions without mods -->'

/** True for the fallback's text, which the mod replaces. */
export const isFallback = (text: string): boolean => text.startsWith(FALLBACK_MARKER)

/** True when two instruction texts are the same file, ignoring trailing whitespace and line endings. */
export const sameText = (a: string, b: string): boolean =>
  a.replace(/\r\n/gu, '\n').trim() === b.replace(/\r\n/gu, '\n').trim()
