# Mods: operation and rollback

Status: the `typescript` and `hugo` guards run as hooks modules (`guard.ts`/`register.ts`), with no shell fallback.
craig-core's instruction loading also runs as a hooks module (`my-plugins/craig-core-hooks/hooks/register.ts`), with one
shell fallback for sessions without mods; see "craig-core's instruction module" below.

None of this runs in Claude chat (claude.ai and the app, outside the Code tab; Cowork is part of it): chat refuses every
plugin that has hooks, command hooks included, so neither a module nor its fallback runs, and nothing warns.

## Why a guard can be absent

Hooks modules load only while the server-side GrowthBook flag `tengu_plugin_hooks_modules` is ON for the process.
While it is off, every module is silently skipped, so the guard is **absent** in that process. The flag has flapped.
`mods-probe` (installed and enabled) exists to measure that. Installed-plugin modules also do not load under
`--bare`, safe mode or an untrusted workspace.

To check:

- `bun ~/.claude/hooks/mods-flag-reconcile.ts --report` prints starts, on and off per day plus the last transition.
  The hook writes a `start` line to `~/.claude/mods-flag.log` for every session and, 2 minutes later, an
  `inferred off` for any start that never got an `on` (see `my-plugins/mods-probe/README.md`). `tail -n 30
  ~/.claude/mods-flag.log` shows the raw lines.
- `jq '.cachedGrowthBookFeatures.tengu_plugin_hooks_modules' ~/.claude.json` prints the cached flag. It is written
  by whichever process last refreshed it: a hint, not proof.
- Every new session shows `mods-probe: hooks modules are ON in this process` at launch. No notice means mods are
  off in that session.

Never set `DISABLE_GROWTHBOOK=1` in a launcher or in settings; use it only as a one-off prefix on
`claude plugin test` (or `validate`). `claude plugin test`/`validate` need network and may need the sandbox off; a
sandboxed run falsely says "turned off".

## How each guard loads

Sessions get typescript and hugo from the claude.ai account on every surface, not from `~/.claude/my-plugins/<name>/`:
`enabledPlugins` in `~/.claude/settings.json` sets the local copies to `false`, and no project enables its own. An edit
reaches sessions after a push to `develop`, a claude.ai sync and a restart. To try an edit first, start
`claude --plugin-dir ~/.claude/my-plugins/<name>`. After an edit, verify that the new behaviour is active with the probe
and debug-file grep below.

Both load in every session, so each guard checks the project itself and lets a command through outside a TypeScript /
Hugo project (the conditions are in each plugin's README; a `.claude-mixins` line naming the plugin in the session's
directory counts).

typescript's `hooks/hooks.json` keeps the `SessionStart` hook (`ts-lsp-check.sh`, which exits at once outside a
TypeScript project) beside the `modules` key; hugo's is exactly `{"modules": ["./register.ts"]}`.

## Verifying a guard live

Start a NEW session with a debug file (`claude --debug-file $TMPDIR/guard.txt`), confirm it shows the mods-probe
notice, and ask it to run exactly the lines below. `false &&` stops the shell, so nothing runs even if a guard failed
open.

- typescript (in a TypeScript project): `false && tsc a.ts` and `false && tsrs a.ts`. Both are denied; the expected
  reason starts "BLOCKED: tsc should not be run with individual file arguments" (or "tsrs"). Outside a TypeScript
  project both run. Also check that `tsc --noEmit` is allowed, and repeat the probe from a subagent.
- hugo (in a Hugo project): `false && bun run deploy` (denied).

Then prove the MOD answered, not something else:

    grep -E 'typescript.*(loaded|answered)' $TMPDIR/guard.txt
    grep -E 'hugo.*(loaded|answered)' $TMPDIR/guard.txt

## craig-core's instruction module

Sessions get craig-core-hooks from the claude.ai account, not from `~/.claude/my-plugins/craig-core-hooks/`: an edit reaches them
after a push to `develop` and a sync. To try an edit first, start `claude --plugin-dir ~/.claude/my-plugins/craig-core-hooks`. Its `hooks/hooks.json` names the module (`"modules": ["./register.ts"]`) beside
two command hooks, both at a session's edges: the SessionStart fallback `inject-instructions.sh` and the SessionEnd
`clean-session-env.sh`. No command hook runs on a regular event. The module also checks every Agent call's model and
effort (a `tool.call` hook) in-process. The module reads the instruction files at use time; a change to `hooks/*.ts`
needs `/reload-plugins` or a restart. `my-plugins/craig-core-hooks/README.md` says which file loads where.

**Verifying it live.** Start a new session with a debug file, in a git repository with a `package.json` (for example
`claude --debug-file $TMPDIR/ci.txt`), and ask, with no tools: "quote every line that begins with `<!-- craig-core:`,
and any line containing `Mods are off` or `craig-core could not`". Expected: `MAIN-CLAUDE.md`, `ROUTING.md`,
`GIT-MAIN.md` and `CODE-MAIN.md`, and neither of the other two. Then have it start a `general-purpose` agent (with a `model` and an `effort`) that answers, with no
tools: "quote every line that begins with `<!-- craig-core:`, the line that begins `The routing table for this
session`, and any line containing `craig-core could not`". Expected: `SUBAGENT-CLAUDE.md` and `CODE-SUBAGENT.md`, the
routing line with the absolute path of `ROUTING.md`, no `MAIN-CLAUDE.md` and no recovery notice. Prove the module
answered:

    grep -E 'craig-core.*instructions \(' $TMPDIR/ci.txt     # one line per event: folder, project type, files
    grep -E 'hooks module craig-core-hooks.*loaded' $TMPDIR/ci.txt
    grep -c 'Hooks: SubagentStart' $TMPDIR/ci.txt            # 0: no process starts for a sub-agent

In a TypeScript project the `prompt.context` line of that log has `typescript=true` and `TYPESCRIPT.md` among its files,
in a Hugo site `hugo=true` and `HUGO.md`; elsewhere it has `typescript=false` and `hugo=false`. Both are instruction
files like `GIT.md` and `CODE.md`, so they have no `<!-- craig-core:` line in the main session.

The `instructions (<folder>)` lines name the copy of the plugin that answered: with `--plugin-dir`, that copy
overrides the installed one ("Plugin "craig-core-hooks" from --plugin-dir overrides installed version").

**When a hook of the module fails**, the engine skips it. The module's failure handlers keep what other plugins
answered and add a short notice beginning `craig-core could not load` that names the absolute paths of the files to
read, so the model reads them itself; the transcript gets a `craig-core instructions:` line. A failed SessionStart keeps
the shell fallback's text when the fallback ran.

**Module off, plugin on.** Where craig-core's command hooks run but its module does not (the mods flag off in that
process, an organization policy, or a host that runs command hooks and loads no modules), there is no mods-probe
notice, and the model's context starts with `<!-- craig-core: fallback for sessions without mods -->` and the notice
"Mods are off, so craig-core loaded only what follows. The rest is in <folder>/...". It has `MAIN-CLAUDE.md`, the
session lines, and `COMMON-CLAUDE.md` where it is not native (each named by path instead when it would pass the
10,000-character cap), but not `ROUTING.md` or the project types' files: the notice tells the model where they are and
to read them, and to tell every sub-agent in its brief which files to read, because sub-agents get nothing from
craig-core. The check of Agent calls is absent too: a `general-purpose` call without `model` or `effort` goes through
unchecked. To simulate it, load a copy of the plugin whose `hooks/hooks.json` has no `modules` key with
`--plugin-dir`.

**Plugin off.** `--bare`, safe mode and an untrusted workspace turn off user-installed plugins, so neither the module
nor the fallback runs: such a session has only the native `~/.claude/CLAUDE.md` (COMMON-CLAUDE.md, on Craig's Mac)
and no craig-core text at all. Nothing in the plugin can recover that; start the session normally.

**Claude chat** turns the plugin off too, always: it refuses any plugin that has hooks. The error shows only when
something of the plugin is used ("this plugin entry is off here: it or its plugin comes with hooks other than the ones
this session registered"). That is why the skills and agents are in craig-core, which has no hooks;
`my-plugins/craig-core/README.md` says how chat gets Craig's rules.

What has been proven live, with nested `claude -p` runs on Craig's Mac: the module in a plain folder, in a git code
project, for a sub-agent of it and for a sub-agent whose own directory is a repository; the check of Agent calls
(the model received the denial text); and, with the module removed, the fallback. Neither the sub-agent path nor the
check of Agent calls has been run on Desktop Code or in cloud sessions.

## Rollback (use `git revert`, never a git command that discards uncommitted work)

- craig-core or craig-core-hooks: revert the commit that broke it, push to `develop` and sync. The change that introduced
  the module can no longer be reverted cleanly.
- The split into craig-core and craig-core-hooks: revert all of it together, `CLAUDE.md` symlink included. Before the
  push, remove the chat text (it names `craig-core:chat-instructions`) from the personal preferences on claude.ai and turn craig-core-hooks off there,
  because a combined craig-core beside it would load everything twice. Then start new sessions: a resumed one keeps
  the routing table that it began with.
- typescript or hugo: revert the commit that broke it, push to `develop` and sync, or turn the plugin off on claude.ai
  (typescript's language server goes with it). Then restart sessions.
- Roll back at once if a session shows no mods-probe notice while a guard depends on the mod, a probe is not denied,
  or the flag log shows gaps.

## Behaviour and known gaps of the guards

- A command that is not a string passes through (no opinion).
- tsc/tsrs: if bash cannot expand a glob in the arguments, the guard judges the literal words.
- Plugin `tool.call` hooks run before settings `PreToolUse` hooks. When one command trips several guards, the model
  sees only the first plugin's reason.

Ways for a command to get past a guard:

- Flag off in a process: all mods are skipped.
- A guard whose hook and `.catch` handler both fail or exceed their time budget is skipped.
- `--bare`, safe mode and untrusted workspaces load no installed-plugin modules.
- tsc/tsrs: a glob is expanded in `$.session.cwd()`; a subagent in its own cwd/worktree may differ.

Known gaps, kept on purpose (fix one in a separate change with its own tests):

- Shell obfuscation is not handled.
- tsc/tsrs: a path-qualified invocation (`./node_modules/.bin/tsc a.ts`, `node node_modules/tsrs/bin/tsrs a.ts`)
  is allowed, because the gate needs whitespace, `|`, `;`, `&` or the start before the name, not `/`. `tsrs-lint`
  is a different binary and is not matched.
- tsc/tsrs: the deny reason names the compiler last invoked in the command. On a multi-line command naming both,
  an earlier line can be the one that denied, so the name can be the other compiler.
