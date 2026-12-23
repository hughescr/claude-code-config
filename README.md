# Claude Code Configuration

Personal Claude Code configuration with plugin-based architecture, custom hooks, and orchestrator-mode workflow.

## Features

- **Plugin System**: Modular plugins containing agents, skills, hooks, and commands
- **Portable core**: the `craig-core` plugin carries the global instructions, the Claude route agents, and the core skills, so they reach the Claude app (chat and Cowork) and cloud sessions as well as the local CLI
- **Orchestrator Mode**: the instructions configure Claude as a delegating orchestrator that spawns sub-agents for implementation work, and makes an edit itself only when that costs less context than briefing an agent, with a **Workflow engine** for large, opted-in, programmatically-enforced fan-out
- **Environment-adaptive routing**: cross-family (GPT, DeepSeek) agent routes are used only where the local utraque proxy serves them; everywhere else the routing falls back to Claude-only pairings
- **Custom Hooks**: hooks modules for everything that runs on tool calls, and shell hooks only at session start and end
- **Marketplace Integration**: This repo doubles as a plugin marketplace; plugins are *available* everywhere; the core and language ones are enabled in every session, the rest per project

## Installing via marketplace

```
/plugin marketplace add hughescr/claude-code-config
/plugin install zellij@craigs-claude-plugins
```

Do not install `craig-core`, `bluesky`, `typescript` or `hugo` this way where the claude.ai account already syncs them.

The marketplace manifest lives at `.claude-plugin/marketplace.json` and lists every plugin in `my-plugins/`. On claude.ai,
add the marketplace (`hughescr/claude-code-config`) with automatic sync to reach chat and Cowork.

Locally, `settings.json` registers this directory itself as the `craigs-claude-plugins`
marketplace (a `directory` source in `extraKnownMarketplaces`), so sessions read each plugin from its folder here.
That makes every plugin **available**. Each plugin is enabled in one place only. `craig-core`, `bluesky`, `typescript` and
`hugo` come from the claude.ai account on every surface, the Mac included, so `settings.json` sets their local copies to
`false`: an edit to them reaches new sessions only after a push to `develop` and a claude.ai sync. To try an edit first,
start `claude --plugin-dir ~/.claude/my-plugins/<name>`. `settings.json` enables only `mods-probe` and `zellij`, which
are for this Mac. A project enables any other plugin of the marketplace in its
own `.claude/settings.json`, for example `"enabledPlugins": {"duckdb@craigs-claude-plugins": true}`. Plugin manifests carry no `version`: the commit SHA is the
version.

Their skills and commands are listed in every session, because nothing can hide a skill. Rules that should load only in
one kind of project are therefore craig-core instructions, not skills: `TYPESCRIPT.md` loads only in a TypeScript project
and `HUGO.md` only in a Hugo project. The typescript plugin is a guard and a language server, the hugo plugin only a
guard. The two guards act only in their own kind of project (each plugin's README gives the conditions) and let commands through elsewhere.

A `.claude-mixins` file in the session's directory (one name per line, `#` starts a comment) overrides what the
project's files say: `code` loads craig-core's code instructions, for example in a parent directory of real projects,
and `typescript` or `hugo` loads its TypeScript or Hugo instructions and turns on that plugin's guard. A line
`mcp:<server>` keeps that MCP server's tools visible to route agents in a code project. Other names are ignored.

## Surfaces

- **Mac CLI and Desktop Code** load `~/.claude` directly, so both read `settings.json`. In the CLI its `env` block sends model requests through the utraque proxy (see `UTRAQUE-SETTINGS-DELTA.md`), checked live. Desktop Code ignores a base URL that settings supply and talks to Anthropic directly: the app manages provider routing for the sessions it starts (`CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST`), and the binary's own message says "settings-sourced provider/auth configuration does not apply". So Desktop Code has no `gpt-*` or `deepseek-*` routes. The `settings.json` SessionStart hook and permission rules apply only on these two; the typescript and hugo guards load only while the hooks-modules flag is on. On the Mac, an enabled local plugin shadows its `@synced` copy from claude.ai, so do not enable `craig-core`, `bluesky`, `typescript` or `hugo` locally.
- **Claude app** (chat and Cowork) gets only plugins synced to the claude.ai account. Where it loads craig-core's hooks module, the module injects the instructions as on the Mac. Where it runs only command hooks, craig-core's SessionStart fallback injects `MAIN-CLAUDE.md`, `COMMON-CLAUDE.md` and a notice that names the other files to read; sub-agents then get no craig-core text, and Agent calls are not checked for route and effort. Agents and hook context can arrive a moment after the session starts, so check again before assuming they are missing. Skills arrive through the sync, not uploads (`syncClaudeAiSkills: false` stops the upload sync). The app has no shell on the Mac, and its Mac-side tools (local MCP servers, granted folders, browser, computer use) work only while the Claude Desktop app is open. Make Mac changes in Claude Code (CLI, Desktop Code, or Remote Control from the phone). Do not enable `mods-probe` in the Claude app; it is a Mac-only diagnostic.
- **Cloud sessions** (claude.ai/code) get the cloned repo's committed `.claude/`, the environment's variables and setup script, and the account's synced plugins. They cannot reach the proxy, which listens on the Mac's `127.0.0.1`, and `ANTHROPIC_BASE_URL` must be set before Claude Code starts, so routing there is Claude-only.
- **Tested:** craig-core's hooks module is verified in full on the Mac CLI. In a cloud session on a Hugo site with TypeScript, the main session got every instruction file that applies (`HUGO.md` and `TYPESCRIPT.md` included). The typescript and hugo guards deny their probe commands on Desktop Code, from their claude.ai copies.
- **Untested:** the module on the Claude app; its sub-agent path and route-and-effort check on Desktop Code, cloud and the Claude app; the two guards in cloud sessions; and `routing-refresh` on the Claude app and cloud.
- **After changing instructions, hooks or plugins,** check a fresh session on each surface: instructions appear once, every `craig-core:*` agent is listed, and each skill loads once. The Claude app and cloud need Craig to check.

## Plugin Structure

Plugins live in `my-plugins/` and can contain:

```
my-plugins/<plugin-name>/
├── .claude-plugin/     # Plugin metadata
├── agents/             # Specialized agent configurations
├── commands/           # Custom slash commands
├── hooks/              # Hooks modules, and SessionStart and SessionEnd scripts
├── skills/             # Invokable skills
└── README.md           # Plugin documentation
```

Current plugins:
- **craig-core** - Craig's instructions (the global CLAUDE.md, and a hooks module that loads the main-session, sub-agent, routing, git, code, TypeScript and Hugo instructions by role and project type), the Claude route agents (`craig-core:<route>`), and the my-writing-style, routing-refresh and gpt-briefing skills; see `my-plugins/craig-core/README.md`
- **bluesky** - Read Bluesky posts, threads, profiles and search; draft in Craig's voice and post as @craig.rungie.com after a preview and explicit confirmation (a Node CLI plus the `bluesky` and `bluesky-voice` skills); see `my-plugins/bluesky/README.md`
- **hugo** - A guard against deploying Craig's Hugo sites from this machine (the rules for the sites are craig-core's `HUGO.md`); see `my-plugins/hugo/README.md`
- **typescript** - A guard against `tsc` and `tsrs` runs on single files (the rules for TypeScript work are craig-core's `TYPESCRIPT.md`), a language-server launcher that runs the server the project's package.json declares (`tsc --lsp` including an npm alias of TypeScript 7, `tsgo`, `tsrs` or `typescript-language-server`; undeclared binaries in node_modules are ignored) and a SessionStart notice when only a fallback is available; see `my-plugins/typescript/README.md`
- **duckdb** - DuckDB integration
- **resin-print-prep** - Prep 3D meshes for resin printing in Blender (via Blender MCP)
- **zellij** - Run watchable, interactive and long-lived commands in Zellij (a skill and a wait helper); only for machines that have Zellij, so not for the claude.ai account; see `my-plugins/zellij/README.md`
- **mods-probe** - Flag probe for hooks modules

(`plugins/` still exists but holds only Claude Code's own install machinery —
`config.json` and `.install-manifests/` — plus runtime state on the live machine;
no plugin sources live there anymore.)

## Starting a session

The CLI is the natively installed binary (`~/.local/bin/claude`), started through one shell alias:

```zsh
alias claude='nocorrect claude --settings ~/.config/claude/settings.private.json'
```

`~/.config/claude/settings.private.json` lives outside this public repository. It holds the private auto mode
`environment` entries, and its `environment` list must begin with `"$defaults"`. A session started without it (the
bare binary, `command claude`, Desktop Code) lacks those entries: both the extra trust details and the extra
protections (the list of private repositories and the sensitive data locations). The alias needs that file: where it
is missing (a fresh machine), `claude` stops with `Error: Settings file not found`, so use `command claude` until it
exists. A second `--settings` on the command line replaces the alias's file for that session rather than adding to
it; a value it sets wins over `settings.json`.

Everything else comes from `settings.json`: the plugins (see above) and the utraque proxy variables in `env`, which win
over the shell's own values. There is no health check: while the proxy is down every model request fails. On a
machine without the proxy, install it, or remove the `env` entries (or override them with `--settings`) before
starting a session. `UTRAQUE-SETTINGS-DELTA.md` says what each variable does and how to back out.

## Contents

- `CLAUDE.md` - Symlink to `my-plugins/craig-core/instructions/COMMON-CLAUDE.md`, so the local CLI loads the global instructions natively (session, sub-agents and Workflow agents)
- `settings.json` - Permissions, hooks, the utraque proxy environment, model preferences, marketplace registration, enabled plugins
- `my-plugins/` - Plugin sources (agents, skills, hooks, commands) served via the marketplace
- `agents/` - The cross-family route agents (`gpt-*`, `deepseek-*`); local only, they need the utraque proxy
- `hooks/` - Scripts that `settings.json` runs in every session: `mods-flag-reconcile.ts` at SessionStart and `compress-old-sessions.sh` at SessionEnd. `utraque-health.sh` is there too, but no hook runs it
- Tests live with each plugin: craig-core's hook, module and budget tests are in `my-plugins/craig-core/tests/`
- `UTRAQUE-SETTINGS-DELTA.md` - How the utraque proxy is wired in through `settings.json`
