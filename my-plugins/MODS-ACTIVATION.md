# Mods: operation and rollback

Status: the `typescript` and `hugo` guards run as hooks modules (`guard.ts`/`register.ts`), with no shell fallback.
craig-core's instruction loading also runs as a hooks module (`my-plugins/craig-core/hooks/register.ts`), with one
shell fallback for sessions without mods; see "craig-core's instruction module" below.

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

`enabledPlugins` in `~/.claude/settings.json` names `typescript@craigs-claude-plugins` and
`hugo@craigs-claude-plugins`. The marketplace `craigs-claude-plugins` is a directory source pointing at `~/.claude`, so
sessions load each plugin from its source folder, `~/.claude/my-plugins/<name>/`, not from the plugin cache, and need no
`claude plugin install` or `update` on this machine. A new session reads `hooks/hooks.json` there; a running session
re-reads the folder with `/reload-plugins`, or after a restart. After an edit, verify that the new behaviour is active
with the probe and debug-file grep below.

Both load in every session, so each guard checks the project itself and lets a command through outside a TypeScript /
Hugo project (the conditions are in each plugin's README; a `.claude-mixins` line naming the plugin in the session's
directory counts).

typescript's `hooks/hooks.json` keeps the `SessionStart` hook (`ts-lsp-check.sh`, which exits at once outside a
TypeScript project) beside the `modules` key; hugo's is exactly `{"modules": ["./register.ts"]}`.

Refreshing hugo elsewhere:

- Sessions on this machine: nothing to install; they read the tree. `/reload-plugins` or restart long-lived sessions.
- hugo marketplace copies: `misc.rungie.com` and `erica-s-hughes` enable `hugo@craigs-claude-plugins` from GitHub
  (`hughescr/claude-code-config`). After a change to the plugin is pushed to that repo's default branch, in each of the two
  repos, run `claude plugin marketplace update craigs-claude-plugins` and
  `claude plugin update hugo@craigs-claude-plugins`. The hugo `plugin.json` has no `version` field, so check that the
  update picks up the new commit.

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

Sessions get craig-core from the claude.ai account, not from `~/.claude/my-plugins/craig-core/`: an edit reaches them
after a push to `develop` and a sync. To try an edit first, start `claude --plugin-dir ~/.claude/my-plugins/craig-core`. Its `hooks/hooks.json` names the module (`"modules": ["./register.ts"]`) beside
two command hooks, both at a session's edges: the SessionStart fallback `inject-instructions.sh` and the SessionEnd
`clean-session-env.sh`. No command hook runs on a regular event. The module also checks every Agent call's route and
effort (a `tool.call` hook) in-process. The module reads the instruction files at use time; a change to `hooks/*.ts`
needs `/reload-plugins` or a restart. `my-plugins/craig-core/README.md` says which file loads where.

**Verifying it live.** Start a new session with a debug file, in a git repository with a `package.json` (for example
`claude --debug-file $TMPDIR/ci.txt`), and ask, with no tools: "quote every line that begins with `<!-- craig-core:`,
and any line containing `Mods are off` or `craig-core could not`". Expected: `MAIN-CLAUDE.md`, `ROUTING.md`,
`GIT-MAIN.md` and `CODE-MAIN.md`, and neither of the other two. Then have it start a route agent that answers, with no
tools: "quote every line that begins with `<!-- craig-core:`, the line that begins `The routing table for this
session`, and any line containing `craig-core could not`". Expected: `SUBAGENT-CLAUDE.md` and `CODE-SUBAGENT.md`, the
routing line with the absolute path of `ROUTING.md`, no `MAIN-CLAUDE.md` and no recovery notice. Prove the module
answered:

    grep -E 'craig-core.*instructions \(' $TMPDIR/ci.txt     # one line per event: folder, project type, files
    grep -E 'hooks module craig-core.*loaded' $TMPDIR/ci.txt
    grep -c 'Hooks: SubagentStart' $TMPDIR/ci.txt            # 0: no process starts for a sub-agent

In a TypeScript project the `prompt.context` line of that log has `typescript=true` and `TYPESCRIPT.md` among its files,
in a Hugo site `hugo=true` and `HUGO.md`; elsewhere it has `typescript=false` and `hugo=false`. Both are instruction
files like `GIT.md` and `CODE.md`, so they have no `<!-- craig-core:` line in the main session.

The `instructions (<folder>)` lines name the copy of the plugin that answered: with `--plugin-dir`, that copy
overrides the installed one ("Plugin "craig-core" from --plugin-dir overrides installed version").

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
craig-core. The route-and-effort check is absent too: an Agent call to a route agent without `effort`, or with
`model`, goes through unchecked. To simulate it, load a copy of the plugin whose `hooks/hooks.json` has no `modules` key with
`--plugin-dir`.

**Plugin off.** `--bare`, safe mode and an untrusted workspace turn off user-installed plugins, so neither the module
nor the fallback runs: such a session has only the native `~/.claude/CLAUDE.md` (COMMON-CLAUDE.md, on Craig's Mac)
and no craig-core text at all. Nothing in the plugin can recover that; start the session normally.

What has been proven live, with nested `claude -p` runs on Craig's Mac: the module in a plain folder, in a git code
project, for a sub-agent of it and for a sub-agent whose own directory is a repository; the route check allowing a route call with `effort` and
denying one without it (the model received the denial text); and, with the module removed, the fallback, and a route
call without `effort` going through unchecked. Neither the sub-agent path nor the route check has been run on the
Claude app, Cowork or cloud sessions.

## Rollback (use `git revert`, never a git command that discards uncommitted work)

- craig-core: revert the commit that broke it, push to `develop` and sync. The change that introduced the module can no
  longer be reverted cleanly.
- typescript or hugo: revert the commit that broke it, or set the plugin's `enabledPlugins` entry in
  `~/.claude/settings.json` to `false` (typescript's language server goes with it). Then restart sessions.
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
