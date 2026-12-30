# craig-core-hooks

Everything automatic in Craig's core Claude setup: his instructions, loaded by role and project type, and the checks on
sub-agents. It works in the Claude Code CLI, the Desktop Code tab and cloud sessions. Claude chat (claude.ai and the
app; Cowork is part of it) refuses any plugin that has hooks, so nothing here runs there, and the skills and agents are
in the hook-free `craig-core` plugin beside it. `../craig-core/README.md` says how chat gets Craig's rules instead.

The markers, notices and log lines of this plugin begin with `craig-core`, the name of the setup as a whole.

| Part | Contents |
|---|---|
| `instructions/` | `COMMON-CLAUDE.md` (the global CLAUDE.md), `MAIN-CLAUDE.md` (main session), `SUBAGENT-CLAUDE.md` (sub-agents), `ROUTING.md` (the routing and pairing tables), `GIT.md`, `GIT-MAIN.md` (git repositories), `CODE.md`, `CODE-MAIN.md`, `CODE-SUBAGENT.md` (code projects), `TYPESCRIPT.md` (TypeScript projects), `HUGO.md` (Hugo projects), and `budget.json` (their character budgets). `reference/` holds `LINT.md`, `TESTING.md` and `STRYKER.md`, the detail behind `TYPESCRIPT.md`: they never load by themselves, and `TYPESCRIPT.md` says when to read each. |
| `hooks/` | The hooks module `register.ts` (with `load.ts` and `loadout.ts`), which loads the instructions, checks every Agent call's model and effort, and hides MCP tools from route agents in code projects; `inject-instructions.sh`, the SessionStart fallback for sessions without mods; `clean-session-env.sh`, run at SessionEnd. Command hooks run only at session start and end. |
| `tests/` | `instructions.test.ts` (instructions and project detection), `agent-tools.test.ts` (the MCP servers of route agents), `route-effort.test.ts` and the other `*.test.ts` files (the module, under `claude plugin test`), `budget.ts` (the instruction budgets, under bun) and `budget.test.sh` (its checks of a broken budget file), `inject-instructions.test.sh`, `routes.test.sh` (the route list against the agent files and ROUTING.md), `hugo-markers.test.sh` (the Hugo detection list against the hugo plugin's), `typescript-markers.test.sh` (the TypeScript detection against the typescript plugin's, the reference files, and the one TypeScript line of `COMMON-CLAUDE.md`), `clean-session-env.test.sh`. |

A "route agent" below is a sub-agent started on a route of ROUTING.md: the built-in `general-purpose` agent with a
`model` (`opus`, `sonnet`, `haiku` or `fable`) for a Claude route, or a cross-family agent (`gpt-*`, `deepseek-*`).
The cross-family ones have files in `~/.claude/agents/` on Craig's Mac, because the Agent tool's `model` takes only
Claude models and they work only through the local utraque proxy. ROUTING.md's Route availability rule says when they may be
used; everywhere else the pairing table's Claude-only columns apply.

## How the instructions load

Each file is loaded only for the role and project type it applies to:

| File | Main session | Sub-agent | Where |
|---|---|---|---|
| `COMMON-CLAUDE.md` | yes | yes | every project |
| `MAIN-CLAUDE.md`, `ROUTING.md` | yes | no (a sub-agent reads `ROUTING.md` before its first Agent call) | every project |
| `SUBAGENT-CLAUDE.md` | no | yes | every project |
| `GIT.md` | yes | yes | in a git repository |
| `GIT-MAIN.md` | yes | no | in a git repository |
| `CODE.md` | yes | yes | in a code project |
| `CODE-MAIN.md` / `CODE-SUBAGENT.md` | main / sub-agent | | in a code project |
| `TYPESCRIPT.md` | yes | yes | in a TypeScript project |
| `HUGO.md` | yes | yes | in a Hugo project |

A git repository is any folder `$.vcs.detect` places in a git working copy (a subdirectory or a worktree too). A code
project has a marker file in the folder or at the repository root: `package.json`, `tsconfig.json`, `Cargo.toml`,
`go.mod`, `Package.swift`, `*.xcodeproj`, `CMakeLists.txt`, `compile_commands.json`, `pyproject.toml`, `deno.json`
or `bunfig.toml` (a directory of one of those names does not count), or the folder's own `.claude-mixins` file has the
line `code`. A TypeScript project has, in the folder or at the repository root, `tsconfig.json` or a `package.json`
that declares `typescript` or `tsrs` in `dependencies` or `devDependencies`, or the line `typescript` in the folder's
own `.claude-mixins`; the typescript plugin's compiler guard uses the same conditions. A Hugo project has `hugo.toml`,
`hugo/hugo.toml`, `config/_default/hugo.toml` or `config/_default/config.toml` in the folder or at the repository
root, or the line `hugo` in the folder's own `.claude-mixins`; the hugo plugin's deploy guard uses the same list. The
types are independent: a Hugo site, or a folder with only the line `typescript`, is a code project only if it also has
a code marker, and only a code project hides MCP tools. The fixed names are checked all at once and the first hit
answers; a folder is listed only to look for `*.xcodeproj`. Within a turn a folder is detected once, except that a
sub-agent's start and a session's start, clear or compaction detect afresh and keep that answer for the rebuilt
`prompt.context`. When detection fails (a `package.json` that cannot be read or is over 1 MiB included, unless
`tsconfig.json` or `.claude-mixins` answers), the folder counts as every type, so an error loads more, never less. For the main session the folder is always the session's project root
(`$.session.root()`), never the shell's current directory.

`.claude-mixins` holds one entry per line; `#` starts a comment and blanks around an entry are dropped. craig-core reads
four kinds: `code` (`generic-dev` is accepted as an older spelling), `typescript` and `hugo`, which count only in the
folder's own file, and `mcp:<server>` (see MCP servers and route agents below). It ignores every other line; the
`typescript` and `hugo` plugins read the same file for their own names. A folder's own file that cannot be read, or is over 1 MiB, makes
detection fail.

The hooks module (`hooks/register.ts`) does the loading. It reads every file from this plugin's `instructions/` at
use time, so an edited file reaches the next conversation without a reload. In a file's text it replaces
`` `reference/` `` with the absolute path of that folder, so the model can open the files there wherever the plugin is
installed.

- `COMMON-CLAUDE.md` loads natively on Craig's Mac: `~/.claude/CLAUDE.md` is a tracked symlink to it. In cloud sessions
  the module adds it to the conversation's instruction files at `prompt.context`, unless `~/.claude/CLAUDE.md` already
  is a craig-core common file (a link to any `*/craig-core-hooks/instructions/COMMON-CLAUDE.md`, or the same text).
- `prompt.context` adds the shared files (`GIT.md`, `CODE.md`, `TYPESCRIPT.md`, `HUGO.md`) as instruction files when the
  session's folder qualifies. They are shown with CLAUDE.md's weight, shared with every sub-agent, restored after compaction and `/clear`, and not repeated
  on resume.
- `classic.SessionStart` (startup, clear, compact; not resume or fork) adds `MAIN-CLAUDE.md`, `ROUTING.md`,
  `GIT-MAIN.md` and `CODE-MAIN.md` as detected, one line saying whether the cross-family routes are usable
  (`ANTHROPIC_BASE_URL` is `http://127.0.0.1:8317` and `~/.claude/agents/` holds `gpt-*` or `deepseek-*` agents), the
  effort fallback line on entrypoints other than `cli` and `sdk-cli`, then the project's own `.claude/MAIN-CLAUDE.md`
  as a separate text.
- `classic.SubagentStart` detects the sub-agent's own folder and adds `SUBAGENT-CLAUDE.md`, `CODE-SUBAGENT.md` as
  detected, the shared files that the sub-agent's folder needs and that the last completed `prompt.context` answer did not hold, the same session lines, the absolute path of `ROUTING.md`, and the project's
  own `.claude/SUBAGENT-CLAUDE.md` (from the sub-agent's folder, else the session root) as a separate text. While no
  `prompt.context` answer has completed (after a reload, or when it failed) nothing is assumed delivered: the
  sub-agent gets every shared file its folder needs, and `COMMON-CLAUDE.md` unless `~/.claude/CLAUDE.md` is native.
  No process starts.
- `turn.start` (main loop) asks for `prompt.context` again once when no answer has completed since the module loaded
  or the last answer failed, and whenever the session root's project type no longer matches the last answer (a
  `git init`, a new `package.json`, `tsconfig.json` or `hugo.toml`), so the shared files arrive from the next request.
  A request counts as pending until an answer completes or fails, so it is not repeated while it waits; a sub-agent start in the session
  root and a session start, clear or compaction ask the same way when their fresh detection finds a change.
- `prompt.attachment` (`skill_listing`) shortens the skill list of `general-purpose` agents; see Skill list of the Claude
  route agents below.
- `tool.call` (matcher `Agent`) checks the route calling convention; see Model and effort enforcement below.
- `tool.offer` (tools named `mcp__*`, a loop's list only) hides MCP tools from route agents in a code project; see
  MCP servers and route agents below.
- A project's own file is read only when it is a regular file of at most 16,384 bytes (`PROJECT_FILE_LIMIT`) that
  lands inside the project's `.claude` folder, itself inside the project; a link to the plugin's own file is skipped.
  Otherwise one line names it and says why; only a file that is merely too large is offered for reading. Both loaders
  keep this policy.
- Each HTML comment `<!-- craig-core: <file> -->` marks where an injected file starts. A project's own file starts
  with `<!-- project instructions: <path> -->` and a line saying these are the project's instructions, not Craig's;
  paths in injected text are shown with `-->` and line breaks escaped. The debug log has one line per event, naming
  the folder the plugin runs from.
- Every hook has a failure handler. It keeps what other plugins answered and adds a short notice that names the
  absolute paths of the files to read; a failed SessionStart keeps the shell fallback's text when there is one, and a
  failed `turn.start` asks for `prompt.context` again. A failed route check lets the Agent call go on and says so in
  the transcript: a broken checker must not block all delegation.

### Without mods

Hooks modules load only while mods are on in the process (see `../MODS-ACTIVATION.md`). Where the plugin's command
hooks run without its module, `hooks/inject-instructions.sh` runs at SessionStart: one command that injects a notice
that mods are off (naming the folder of the files not loaded, and telling the orchestrator which files each sub-agent's
brief must name: `SUBAGENT-CLAUDE.md`, `COMMON-CLAUDE.md` where it is not native, and the project types' files by the
sub-agent's own folder), the two session lines, `MAIN-CLAUDE.md`, `COMMON-CLAUDE.md` where it is not native, and the
project's `.claude/MAIN-CLAUDE.md` under the same read policy and marker as the module's. Claude Code caps a hook's
`additionalContext` at 10,000 characters, so a part that would pass the cap is replaced by one line naming its path,
and when even those lines do not fit a short last-resort text names the folder. Where CLAUDE.md is
not native, `MAIN-CLAUDE.md` and `COMMON-CLAUDE.md` never fit together. In the tightest case (no proxy, no agents, an
entrypoint with the effort line) a plugin folder with a path of up to about 150 characters gets `MAIN-CLAUDE.md` in
full and `COMMON-CLAUDE.md` by path; a longer path (the desktop app's synced copy can have one) gets `COMMON-CLAUDE.md`
in full and `MAIN-CLAUDE.md` by path. A project's own file often fits only by path. Sub-agents get nothing from
craig-core in such a session, and no Agent call's model or effort is checked: that check is in the module, and no
command hook stands in for it. Where the plugin is off (Claude chat, `--bare`, safe mode, an untrusted workspace)
neither runs, so the fallback is no safety net for chat. When
the module is loaded it drops this command's output (the text that starts with `FALLBACK_MARKER`) and keeps every
other plugin's SessionStart text. The script is POSIX `sh` with no `jq`, so it runs on macOS and the Linux cloud VMs.

### Context budget

`instructions/budget.json` gives each role a budget in characters for its base (`COMMON-CLAUDE.md` plus
`MAIN-CLAUDE.md` and `ROUTING.md`, or plus `SUBAGENT-CLAUDE.md`) and for what each project type adds; `tests/budget.ts`
checks every component against it and prints the whole table, worst case included. The budget is deliberate: to add a
rule, cut one, or raise the number in the same commit and say why in the commit message.

## MCP servers and route agents

A sub-agent inherits every MCP server of its session (the claude.ai connectors, the user's own servers, the plugins'),
and re-reads their tool names on every request. When the folder that a route agent (any `general-purpose` agent, or a cross-family one) starts in is a code
project (the detection above, on the agent's own folder), it is shown only the MCP tools of the servers that
`.claude-mixins`, in that folder, at its repository root or in a worktree's main checkout, names: one `mcp:<server>`
line each, spelled as in `mcp__<server>__<tool>`, such as `mcp:claude_ai_alphaXiv`. `mcp:*` keeps every server.

Tools that are named `mcp__*` but come from a mod in the process, not from a server, stay too (`isServerTool`): a skill
can bring some with it, as `plugin-authoring` does.

The main session, every other agent type and agents in folders that are no code project keep everything. The answer is
taken once, when the agent starts, and holds to its end, so a file that changes later cannot take a tool away. When any
part of the detection fails, or the hook does, nothing is hidden and the log says so. This saves context; it is no
access control: only the list is shaped and no call is refused, but ToolSearch does not find a hidden tool, so a model
cannot normally call it. An agent that a route agent starts is judged by its own type and folder.

The module never touches the servers' **instructions**. Claude Code (seen live in 2.1.356) sends an agent the instructions
of the servers whose tools it is offered, and of no other, so tools and instructions stay in step by themselves.

## Model and effort enforcement

The caller picks the model and effort from the ROUTING.md routing table. An Agent call that leaves one out would
silently inherit the parent session's. The module's `tool.call` hook (matcher `Agent`, in `hooks/register.ts`; the rule
is `routeCallProblem` in `hooks/loadout.ts`) denies:

- a `general-purpose` call (also one with no `subagent_type`, which means the same) without `model`;
- a cross-family agent (`gpt-sol`, `gpt-astra`, `gpt-luna`, `gpt-terra`, `deepseek-flash`, whose files pin the model and
  no effort) with `model`;
- `craig-core:worker`, which is for Claude chat only: here the hooks give every sub-agent its rules;
- either kind of route without `effort`, but only when `CLAUDE_CODE_ENTRYPOINT` is `cli` or `sdk-cli`, or unset/empty.

Absent, null and empty count alike. A missing effort passes on other entrypoints, because it is not known that the
Agent tool of Desktop Code and cloud sessions takes one; the effort fallback line injected there tells the model what
to do when it does not. The hook allows every other Agent call; the model receives the denial text as the call's error
result. It runs in-process for the main loop's and every sub-agent's Agent calls. A
Workflow's `agent()` step is no tool call, so it is not checked (neither was it by the PreToolUse command hook this
replaced). Add newly verified entrypoints to `EFFORT_ENTRYPOINTS` in `hooks/loadout.ts`. Without mods the check is
absent.

## Skill list of the Claude route agents

A sub-agent carries the list of all skills, about 30,000 characters, in every request. In the month to 22 December 2026
only 17 of 1,389 Claude route agents called a skill. For `general-purpose` agents the module's
`prompt.attachment` hook therefore replaces the descriptions with the bare names (`shortenSkillList` in
`hooks/skills.ts`). The Skill tool and every skill stay, so a brief that names a skill works as before.

Three kinds of entry stay whole: `craig-core:gpt-briefing`, which an agent must find before its first `gpt-sol` or
`gpt-astra` call; a skill whose description has Claude Code's phrase "Never call it yourself"; and an entry that holds a
list item which is no known skill, since that could be part of the description or a skill that the module cannot tell.
A name counts as known when `$.command.list()` has it and it is none of Claude Code's plain commands (`NO_SKILL`), or
when it starts with `anthropic-skills:` (synced from claude.ai).

What is lost: a Claude route agent no longer sees when a skill is meant to be used, only its name, so a brief should name
a skill that the work needs. Whether results get worse without the descriptions has not been measured.

The GPT and DeepSeek routes keep the whole list, because they do pick skills by description. So do the main session,
every other agent type, an agent whose type cannot be told, and a list in a format that the module does not know (a
Claude Code update could change it); the debug log says so in the last two cases, and for each list it shortens.
`tests/skill-list.test.ts` holds the format; run it after an update.

## Session-env cleanup

Claude Code makes one directory per session under `${CLAUDE_CONFIG_DIR:-~/.claude}/session-env` and never removes them.
`hooks/clean-session-env.sh` runs at SessionEnd (timeout 5 seconds) and removes empty directories only, each with `rmdir`:

1. The ending session's own directory, when its `session_id` is a strict UUID (8-4-4-4-12 hex digits, nothing else).
2. Every other direct child whose name is a strict UUID, is empty, is not the `sessionId` of any `sessions/*.json` record
   (a running session; compared case-insensitively), and was not modified in the last 60 minutes.

A directory that holds a file survives. Symlinks are never followed or removed, and `sessions/*.key` files are never read.
A malformed or unreadable record protects nothing.

Step 2 is skipped when `jq` is absent, the sessions directory is missing, it holds no `*.json` records, or none of them
yields a `sessionId`. Step 1 still runs without `jq`, reading `session_id` with `sed`. The script never fails the session:
it prints nothing and exits 0.

## Editing

Edit the files in `instructions/`, never `~/.claude/CLAUDE.md` directly (it is the symlink). Put a rule in the one file
whose role and project type it applies to (the table above). On Craig's Mac, an edit of `COMMON-CLAUDE.md`
reaches the next session through the symlink. Every other edit reaches sessions after a push to `develop` and a
claude.ai sync, because they load the synced copy of this plugin. With `--plugin-dir` the module reads these files at
use time, so an edit reaches the next conversation; a change to the module itself (`hooks/*.ts`) needs
`/reload-plugins` or a restart.

Claude chat cannot load these files, so the craig-core plugin holds copies of three sections: Communication, Quality &
Risk, and the sub-agent house rules. After you edit one of them, edit the copy too; craig-core's `tests/chat-texts.ts`
fails until they agree.

When a route changes, update the agent file in `~/.claude/agents/` (cross-family routes only), both tables in
`ROUTING.md` (one row per route, and the pairings for the default proposers), the route lists in
`hooks/loadout.ts` (`tests/routes.test.sh` checks them against both), and craig-core's
`skills/chat-instructions/SKILL.md` and `skills/routing-refresh/EVIDENCE.md`, which holds the facts
behind the routes and the rows that `ROUTING.md` leaves out. `/routing-refresh` runs the update.

## Tests

Use `command claude` for `plugin test` and `plugin validate`: Craig's `claude` shell alias breaks the plain form.

```bash
command claude plugin test my-plugins/craig-core-hooks               # the hooks module, Agent-call check included (tests/*.test.ts)
bun my-plugins/craig-core-hooks/tests/budget.ts                      # instruction budgets; prints the table
bash my-plugins/craig-core-hooks/tests/budget.test.sh                # the budget check rejects broken budget files
bash my-plugins/craig-core-hooks/tests/inject-instructions.test.sh   # fallback, under sh, dash, ksh and bash
bash my-plugins/craig-core-hooks/tests/routes.test.sh                # route lists against agent files and ROUTING.md
bash my-plugins/craig-core-hooks/tests/hugo-markers.test.sh          # Hugo detection list equals the hugo plugin's
bash my-plugins/craig-core-hooks/tests/typescript-markers.test.sh    # TypeScript detection equals the typescript plugin's; reference files
bash my-plugins/craig-core-hooks/tests/clean-session-env.test.sh     # SessionEnd cleanup, same shells, with and without jq
bun my-plugins/craig-core/tests/packaging.ts                         # no plugin mixes hooks with skills, agents or commands
bun my-plugins/craig-core/tests/chat-texts.ts                        # craig-core's copies of these instructions are current
```
