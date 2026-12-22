# Claude Code Configuration

Personal Claude Code configuration with plugin-based architecture, custom hooks, and orchestrator-mode workflow.

## Features

- **Plugin System**: Modular plugins containing agents, skills, hooks, and commands
- **Portable core**: the `craig-core` plugin carries the global instructions, the Claude route agents, and the core skills, so they reach the Claude app (chat and Cowork) and cloud sessions as well as the local CLI
- **Orchestrator Mode**: the instructions configure Claude as a delegating orchestrator that spawns sub-agents for implementation work, and makes an edit itself only when that costs less context than briefing an agent, with a **Workflow engine** for large, opted-in, programmatically-enforced fan-out
- **Environment-adaptive routing**: cross-family (GPT, DeepSeek) agent routes are used only where the local utraque proxy serves them; everywhere else the routing falls back to Claude-only pairings
- **Custom Hooks**: hooks modules for everything that runs on tool calls, and shell hooks only at session start and end
- **Marketplace Integration**: This repo doubles as a plugin marketplace; plugins are *available* everywhere; the core ones and the language mixins are enabled in every session, the rest per project

## Installing via marketplace

```
/plugin marketplace add hughescr/claude-code-config
/plugin install craig-core@craigs-claude-plugins
/plugin install bluesky@craigs-claude-plugins
```

The marketplace manifest lives at `.claude-plugin/marketplace.json` and lists every plugin in `my-plugins/`. On claude.ai,
add the marketplace (`hughescr/claude-code-config`) with automatic sync to reach chat and Cowork.

Locally, `settings.json` registers this directory itself as the `craigs-claude-plugins`
marketplace (a `directory` source in `extraKnownMarketplaces`), so sessions read each plugin from its folder here.
That makes every plugin **available**; `settings.json` enables `craig-core`, `bluesky`, `git-guard`, `mods-probe`, `zellij`
and the four mixin plugins `generic-dev`, `javascript`, `typescript` and `hugo` in every session. A project enables
any other plugin of the marketplace in its own `.claude/settings.json`, for example
`"enabledPlugins": {"duckdb@craigs-claude-plugins": true}`. Plugin manifests carry no `version`: the commit SHA is the
version.

A mixin applies only in its kind of project, judged from the session's directory and its repository root:
`generic-dev` in a code project (the same markers that load craig-core's `CODE.md`), `javascript` with a
`package.json`, `typescript` with a `tsconfig.json` or a `typescript` dependency in `package.json`, `hugo` with a Hugo
configuration (`hugo.toml`, `hugo/hugo.toml`, `config/_default/hugo.toml` or `config/_default/config.toml`). Where it
does not apply, craig-core's hooks module hides its agent types and the typescript and hugo guards let commands
through. Its skills, the hugo commands, the generic-dev and javascript MCP servers and the TypeScript language server
are there in every session: nothing can hide a skill. A `.claude-mixins` file in the session's directory (one name per
line, `#` starts a comment) makes each of the four that it names apply there whatever the markers say, for example
`generic-dev` in a parent directory of real projects, which also loads `CODE.md`; other names in it are ignored.

## Surfaces

- **Mac CLI and Desktop Code** load `~/.claude` directly, so both read `settings.json`. In the CLI its `env` block sends model requests through the utraque proxy (see `UTRAQUE-SETTINGS-DELTA.md`), checked live. Desktop Code ignores a base URL that settings supply and talks to Anthropic directly: the app manages provider routing for the sessions it starts (`CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST`), and the binary's own message says "settings-sourced provider/auth configuration does not apply". So Desktop Code has no `gpt-*` or `deepseek-*` routes. The `settings.json` SessionStart hook and permission rules (which allow the two Hugo commands that declare `allowed-tools`; skills without it need no approval) apply only on these two; the git-guard mod loads from the installed plugin when the hooks-modules flag is on. On the Mac, an installed plugin shadows its `@synced` copy from claude.ai, so nothing loads twice.
- **Claude app** (chat and Cowork) gets only plugins synced to the claude.ai account. Where it loads craig-core's hooks module, the module injects the instructions as on the Mac. Where it runs only command hooks, craig-core's SessionStart fallback injects `MAIN-CLAUDE.md`, `COMMON-CLAUDE.md` and a notice that names the other files to read; sub-agents then get no craig-core text, and Agent calls are not checked for route and effort. Agents and hook context can arrive a moment after the session starts, so check again before assuming they are missing. Skills arrive through the sync, not uploads (`syncClaudeAiSkills: false` stops the upload sync). The app has no shell on the Mac, and its Mac-side tools (local MCP servers, granted folders, browser, computer use) work only while the Claude Desktop app is open. Make Mac changes in Claude Code (CLI, Desktop Code, or Remote Control from the phone). Do not enable `mods-probe` in the Claude app; it is a Mac-only diagnostic.
- **Cloud sessions** (claude.ai/code) get the cloned repo's committed `.claude/`, the environment's variables and setup script, and the account's synced plugins. They cannot reach the proxy, which listens on the Mac's `127.0.0.1`, and `ANTHROPIC_BASE_URL` must be set before Claude Code starts, so routing there is Claude-only.
- **Untested:** craig-core's hooks module (instruction loading and the route-and-effort check) on Desktop Code, cloud and the Claude app, and `routing-refresh` on the Claude app and cloud. The module, its sub-agent path and its route check are verified on the Mac CLI only; the shell hooks that it replaced were verified on more surfaces, and that does not carry over to it.
- **After changing instructions, hooks or plugins,** check a fresh session on each surface: instructions appear once, every `craig-core:*` agent is listed, and each skill loads once. The Claude app and cloud need Craig to check.

## Plugin Structure

Plugins live in `my-plugins/` and can contain:

```
my-plugins/<plugin-name>/
├── .claude-plugin/     # Plugin metadata
├── agents/             # Specialized agent configurations
├── commands/           # Custom slash commands
├── hooks/              # SessionStart hook scripts
├── skills/             # Invokable skills
└── README.md           # Plugin documentation
```

Current plugins:
- **craig-core** - Craig's instructions (the global CLAUDE.md, and a hooks module that loads the main-session, sub-agent, routing, git and code instructions by role and project type), the Claude route agents (`craig-core:<route>`), and the my-writing-style and routing-refresh skills; see `my-plugins/craig-core/README.md`
- **bluesky** - Read Bluesky posts, threads, profiles and search; draft in Craig's voice and post as @craig.rungie.com after a preview and explicit confirmation (a Node CLI plus the `bluesky` and `bluesky-voice` skills); see `my-plugins/bluesky/README.md`
- **generic-dev** - General development agents and skills
- **hugo** - Craig's Hugo sites: a skill that points agents to each site's own conventions, build and preview commands, and a guard against deploying from this machine
- **javascript** - JavaScript development agents and skills
- **typescript** - TypeScript hooks and skills, plus a language-server launcher that runs the server the project's package.json declares (`tsc --lsp` including an npm alias of TypeScript 7, `tsgo`, `tsrs` or `typescript-language-server`; undeclared binaries in node_modules are ignored) and a SessionStart notice when only a fallback is available; see `my-plugins/typescript/README.md`
- **duckdb** - DuckDB integration
- **resin-print-prep** - Prep 3D meshes for resin printing in Blender (via Blender MCP)
- **git-guard** - Blocks destructive git commands (in-process mod)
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
- `hooks/` - Global SessionStart hook scripts (mods flag reconcile, utraque health)
- Tests live with each plugin: craig-core's hook, module and budget tests are in `my-plugins/craig-core/tests/`
- `UTRAQUE-SETTINGS-DELTA.md` - How the utraque proxy is wired in through `settings.json`
