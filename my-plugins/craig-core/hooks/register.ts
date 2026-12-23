import type { EngineInterface, InstructionFile, Register } from 'claude-code'
import {
  COMMON_FILE,
  type Detection,
  MCP_TOOL,
  MIXIN_AGENT,
  type ProjectKind,
  RECOVERY,
  ROUTE_AGENTS,
  ROUTING_FILE,
  composeStart,
  contextFiles,
  everyType,
  everything,
  isFallback,
  isServerTool,
  keepsMcpTool,
  mixinOfAgent,
  routeCallProblem,
  routingPathLine,
  startFiles,
} from './loadout'
import {
  type DetectCache,
  debug,
  describeKind,
  detect,
  detection,
  hasNativeCommon,
  instructionsDir,
  projectPart,
  readInstructions,
  sameKind,
  sectionOf,
  sessionLines,
  userHasNativeCommon,
  warnQuietly,
} from './load'
import { isClaudeRoute, shortenSkillList } from './skills'

/**
 * craig-core's instruction loading. The native `~/.claude/CLAUDE.md` (COMMON-CLAUDE.md) gives both roles the rules
 * that apply everywhere; this module adds the rest by role and project type, always detecting the session's project
 * root (`$.session.root()`) for the main session:
 *
 * - `prompt.context`: `GIT.md` / `CODE.md` as instruction files when the session root is in a git repository or a
 *   code project (shared with every sub-agent), and `COMMON-CLAUDE.md` where it is not loaded natively.
 * - `classic.SessionStart` (startup, clear, compact): MAIN, ROUTING, GIT-MAIN / CODE-MAIN and the session lines,
 *   then the project's own `.claude/MAIN-CLAUDE.md` as a text of its own. Also drops the shell fallback's text,
 *   which is there for sessions without mods.
 * - `classic.SubagentStart`: SUBAGENT, CODE-SUBAGENT and the shared files for the sub-agent's own directory that the
 *   conversation's instruction files are not known to hold, the session lines, ROUTING.md's path, and the project's
 *   own `.claude/SUBAGENT-CLAUDE.md` as a text of its own.
 * - `turn.start` (main loop): asks for `prompt.context` again once when what it delivered is unknown (a reload, a
 *   failed answer), and whenever the session root's project type changed (a `git init`, a new package.json). The
 *   start events detect afresh rather than trust the turn's cached answer.
 * - `prompt.attachment` (`skill_listing`): a Claude route agent gets the skill list as names, with few descriptions; it
 *   keeps the Skill tool and every skill. On any doubt it gets the engine's list.
 * - `tool.call` (Agent): denies a route agent called with `model`, or without `effort` on the CLI (cli/sdk-cli).
 * - `agent.offer`: hides the agent types of a mixin plugin (generic-dev, javascript, typescript, hugo) where that
 *   mixin does not apply in the session root; on any error it offers them.
 * - `tool.offer` (MCP tools, a loop's list only): a route agent whose own directory is a code project is shown only the coding servers'
 *   tools and those of the servers that the project's `.claude-mixins` names; on any error it is shown them all. The
 *   servers' instructions are not touched: the engine sends those of the servers whose tools the agent is offered.
 *
 * A hook that fails is skipped by the engine. Each `.catch` handler keeps what the hooks beneath it answered and adds
 * a short notice that names the files to read, so a failure never leaves a conversation without the instructions
 * and without saying so. A failed SessionStart keeps the shell fallback's text when there is one.
 */

/** What this load of the module knows; a reload starts again from nothing. */
type State = {
  /** The project type whose shared files the last completed `prompt.context` answer holds; undefined: unknown. */
  delivered: ProjectKind | undefined
  /**
   * A request for a new `prompt.context` answer that is still pending: for that project type, or for an unknown
   * state. Undefined when none is: a completed answer and a failed one both clear it, so a failure is asked again.
   */
  requested: ProjectKind | 'unknown' | undefined
  /** Detection answers for the current main-loop turn. */
  cache: DetectCache
}

/**
 * Asks for a new `prompt.context` answer, unless one is already pending for the same thing. Marks the request as
 * pending only once the engine took it.
 */
function askAgain($: EngineInterface, state: State, wanted: ProjectKind | 'unknown', why: string): void {
  const asked = state.requested
  if (asked !== undefined && (wanted === 'unknown' || (asked !== 'unknown' && sameKind(asked, wanted)))) return
  $.ui.invalidate('prompt.context')
  state.requested = wanted
  debug($, `${why}; prompt.context asked again`)
}

/** Asks again when `kind`, freshly detected for the session root, is not what the last answer delivered. */
function askIfChanged($: EngineInterface, state: State, kind: ProjectKind, where: string): void {
  if (state.delivered === undefined) askAgain($, state, 'unknown', `${where}: what prompt.context delivered is unknown`)
  else if (!sameKind(kind, state.delivered)) askAgain($, state, kind, `${where}: the session root is now ${describeKind(kind)}`)
}

export const register: Register = on => {
  const state: State = { delivered: undefined, requested: undefined, cache: new Map() }
  // The type each sub-agent started with, by its id. Only for agents that $.agent.list() leaves out, a Workflow's: a
  // teammate starts under its name, not its type.
  const startedAs = new Map<string, string>()

  on('prompt.context', async ($, e, next) => {
    const below = await next(e)
    const dir = await $.session.root()
    const kind = await detect($, dir, state.cache)
    const names = contextFiles(kind)
    const [common, ...added] = await readInstructions($, [COMMON_FILE, ...names])
    if (common === undefined) throw new Error('the common file was not read')
    const files = below.instructionFiles ?? e.instructionFiles
    const extra = added.map(f => ({ path: f.path, kind: 'user' as const, content: f.text }))
    let answer: typeof below
    if (files === undefined) {
      // A hook above rewrote the CLAUDE.md text, so no file can be added: send the text as a block instead.
      const text = [common, ...added].map(sectionOf).join('\n\n')
      debug($, `prompt.context: ${dir} ${describeKind(kind)}; instruction files unknown, sent as a block`)
      answer = { ...below, blocks: [...below.blocks, { name: 'craigCoreInstructions', text }] }
    } else {
      const native = await hasNativeCommon($, files, common)
      const commonFile: InstructionFile[] = native ? [] : [{ path: common.path, kind: 'user', content: common.text }]
      debug($, `prompt.context: ${dir} ${describeKind(kind)} common=${native ? 'native' : 'added'} files=${names.join(',')}`)
      answer = { ...below, instructionFiles: [...files, ...commonFile, ...extra] }
    }
    // Only a completed answer counts as delivered.
    state.delivered = kind
    state.requested = undefined
    return answer
  }).catch(async ($, e, next) => {
    // Nothing is delivered, and the request that led here (if any) has failed: the next turn asks again.
    state.delivered = undefined
    state.requested = undefined
    const below = await next(e)
    warnQuietly($, 'could not add the shared instructions; the model was told which files to read')
    return { ...below, blocks: [...below.blocks, { name: 'craigCoreRecovery', text: RECOVERY.context(instructionsDir($)) }] }
  })

  on('classic.SessionStart', async ($, e, next) => {
    const below = await next(e)
    const kept = (below.additionalContext ?? []).filter(text => !isFallback(text))
    if (e.source === 'resume' || e.source === 'fork') {
      // The conversation already holds the text; the instruction files are restored by the engine.
      debug($, `SessionStart ${e.source}: nothing injected`)
      return { ...below, additionalContext: kept }
    }
    const root = await $.session.root()
    // Fresh: a marker may have appeared since the turn started. The answer is kept for the context rebuild.
    const kind = await detect($, root, state.cache, true)
    if (state.delivered !== undefined && !sameKind(kind, state.delivered)) {
      askAgain($, state, kind, `SessionStart ${e.source}: the session root is now ${describeKind(kind)}`)
    }
    const names = startFiles('main', kind, kind)
    const [files, lines, project] = await Promise.all([
      readInstructions($, names),
      sessionLines($),
      projectPart($, 'main', [root]),
    ])
    debug($, `SessionStart ${e.source}: ${root} ${describeKind(kind)} files=${names.join(',')}`)
    const mine = [composeStart(files.map(sectionOf), lines), ...(project === undefined ? [] : [project])]
    return { ...below, additionalContext: [...mine, ...kept] }
  }).catch(async ($, e, next) => {
    const below = await next(e)
    const contexts = below.additionalContext ?? []
    if (e.source === 'resume' || e.source === 'fork' || contexts.some(isFallback)) return below
    warnQuietly($, 'could not load the main-session instructions; the model was told which files to read')
    return { ...below, additionalContext: [...contexts, RECOVERY.main(instructionsDir($))] }
  })

  // What each sub-agent's own directory was when it started. Its MCP tools are judged by this one answer to its end:
  // another agent's start, a new turn or a changed file must not hide a tool that it was told it has.
  const agentDetections = new Map<string, Promise<Detection>>()
  /** The sub-agents whose hidden MCP tools the log already names. */
  const toldHidden = new Set<string>()

  on('classic.SubagentStart', async ($, e, next) => {
    // Fresh: a marker may have appeared since the turn started. Kept before anything is awaited.
    const found = detection($, e.cwd, state.cache, true)
    agentDetections.set(e.agent_id, found)
    const below = await next(e)
    const root = await $.session.root()
    const here = (await found).kind
    if (e.cwd === root) askIfChanged($, state, here, `SubagentStart ${e.agent_id}`)
    // Only what a completed prompt.context answer holds is left out; while that is unknown, nothing is.
    const session = state.delivered ?? everyType(false)
    const role = startFiles('subagent', here, session)
    const [roleFiles, lines, project, commonFiles] = await Promise.all([
      readInstructions($, role),
      sessionLines($),
      projectPart($, 'subagent', [e.cwd, root]),
      state.delivered === undefined ? readInstructions($, [COMMON_FILE]) : Promise.resolve([]),
    ])
    const [common] = commonFiles
    const needsCommon = common !== undefined && !(await userHasNativeCommon($, common))
    const files = needsCommon ? [common, ...roleFiles] : roleFiles
    const names = files.map(f => f.name)
    const routing = routingPathLine(`${instructionsDir($)}/${ROUTING_FILE}`)
    const delivered = state.delivered === undefined ? 'unknown' : describeKind(state.delivered)
    debug($, `SubagentStart ${e.agent_type} ${e.agent_id}: ${e.cwd} ${describeKind(here)} shared=${delivered} files=${names.join(',')}`)
    const mine = [composeStart(files.map(sectionOf), [...lines, routing]), ...(project === undefined ? [] : [project])]
    startedAs.set(e.agent_id, e.agent_type)
    return { ...below, additionalContext: [...(below.additionalContext ?? []), ...mine] }
  }).catch(async ($, e, next) => {
    startedAs.set(e.agent_id, e.agent_type)
    const below = await next(e)
    warnQuietly($, `could not load the sub-agent instructions for ${e.agent_type}; it was told which files to read`)
    return { ...below, additionalContext: [...(below.additionalContext ?? []), RECOVERY.subagent(instructionsDir($))] }
  })

  // A sub-agent re-reads the skill list on every request, and Claude route agents seldom use a skill that no brief or
  // instruction names. Names are enough to call one.
  on('prompt.attachment', { type: 'skill_listing' }, async ($, e, next) => {
    const below = await next(e)
    if (e.agentId === undefined || below.text === null) return below
    const type = (await $.agent.list()).find(a => a.id === e.agentId)?.type ?? startedAs.get(e.agentId)
    if (type === undefined) {
      debug($, `skill_listing ${e.agentId}: agent type unknown, list left whole`)
      return below
    }
    if (!isClaudeRoute(type)) return below
    const commands = new Set((await $.command.list()).map(command => command.name))
    const short = shortenSkillList(below.text, commands)
    if (short === undefined || short.length >= below.text.length) {
      debug($, `skill_listing ${type} ${e.agentId}: not a list to shorten, left as it is`)
      return below
    }
    debug($, `skill_listing ${type} ${e.agentId}: ${below.text.length} -> ${short.length} characters`)
    return { ...below, text: short }
  }).catch(($, e, next) => {
    // Fail open: the whole list costs tokens and loses nothing.
    warnQuietly($, 'could not shorten the skill list of a sub-agent, so it is whole')
    return next(e)
  })

  // The route calling convention, checked on every Agent tool call (the main loop's and every sub-agent's). A
  // Workflow's agent() is no tool call and is not checked here, as it was not by the shell hook this replaces.
  on('tool.call', { tool: 'Agent' }, async ($, e, next) => {
    // A refused read fails the check (the call goes on), rather than guess the surface.
    const entrypoint = await $.env.get('CLAUDE_CODE_ENTRYPOINT')
    const problem = routeCallProblem(e, entrypoint)
    if (problem === undefined) return next(e)
    debug($, `tool.call Agent ${String(e.subagent_type)}: denied`)
    return { deny: problem }
  }).catch(($, e, next) => {
    // A broken check must not block all delegation: the call goes on, and the failure is told.
    warnQuietly($, 'the route-and-effort check failed, so this Agent call was not checked')
    return next(e)
  })

  // The mixin plugins load in every session; an agent type of one is offered only where that mixin applies, judged
  // by the session root. An offer to resume an agent is never refused. Skills cannot be hidden this way.
  on('agent.offer', { agent: MIXIN_AGENT }, async ($, e, next) => {
    const mixin = mixinOfAgent(e.agent)
    const offer = await next(e)
    if (mixin === undefined || !offer.isOffered || e.agentId !== undefined) return offer
    const root = await $.session.root()
    const { mixins } = await detection($, root, state.cache)
    if (mixins[mixin]) return offer
    debug($, `agent.offer ${e.agent}: hidden, ${mixin} does not apply in ${root}`)
    return { isOffered: false }
  }).catch(($, e, next) => {
    // Fail open: a broken check must not take agents away.
    warnQuietly($, `could not tell whether ${e.agent} applies here, so it is offered`)
    return next(e)
  })

  // Every sub-agent inherits every MCP server of the session and re-reads the tool names on every request. Only the
  // list is shaped, never a call: a tool that was shown must keep working.
  on('tool.offer', { tool: MCP_TOOL, for: 'list' }, async ($, e, next) => {
    const offer = await next(e)
    if (e.agentId === undefined || !offer.isOffered || !ROUTE_AGENTS.includes(e.subagentType ?? '')) return offer
    // A skill's own tools must stay: a brief may name the skill.
    if (!isServerTool(e.tool, e.provider.plugin)) return offer
    let found = agentDetections.get(e.agentId)
    if (found === undefined) {
      // Its start was not seen (the module was loaded again since): inside this hook the directory is the agent's own.
      found = $.session.cwd().then(dir => detection($, dir)).catch(() => {
        warnQuietly($, `could not tell where ${e.subagentType ?? 'an agent'} ${e.agentId ?? ''} runs, so it is offered every MCP tool`)
        return everything()
      })
      agentDetections.set(e.agentId, found)
    }
    const { kind, agentServers } = await found
    if (!kind.code || keepsMcpTool(e.tool, agentServers)) return offer
    if (!toldHidden.has(e.agentId)) {
      toldHidden.add(e.agentId)
      const named = agentServers.size === 0 ? 'none' : [...agentServers].join(',')
      debug($, `tool.offer ${e.subagentType} ${e.agentId}: MCP tools hidden; servers the project names: ${named}`)
    }
    return { ...offer, isOffered: false }
  }).catch(($, e, next) => {
    // Fail open: a broken check must not take tools away.
    warnQuietly($, `could not tell whether ${e.subagentType ?? 'this agent'} needs ${e.tool}, so it is offered`)
    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    state.cache.clear()
    if (state.delivered === undefined) {
      askAgain($, state, 'unknown', 'turn.start: what prompt.context delivered is unknown')
      return next(e)
    }
    const kind = await detect($, await $.session.root(), state.cache)
    askIfChanged($, state, kind, 'turn.start')
    return next(e)
  }).catch(async ($, e, next) => {
    warnQuietly($, 'could not check whether the project type changed; the shared instructions are asked for again')
    state.delivered = undefined
    try {
      $.ui.invalidate('prompt.context')
      state.requested = 'unknown'
    } catch {
      // Not taken: no request is pending, so the next turn asks again.
      state.requested = undefined
    }
    return next(e)
  })
}
