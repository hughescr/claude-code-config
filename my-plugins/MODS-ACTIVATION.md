# Mods: operation and rollback

Status: the `git-guard`, `typescript` and `hugo` guards all run as hooks modules (`guard.ts`/`register.ts`). No shell
guard remains: their `.sh` hooks are removed, and the `settings.json` `PreToolUse` Bash entry for git-guard is gone.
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

**git-guard** is installed as `git-guard@craigs-claude-plugins` (user scope; `enabledPlugins` in
`~/.claude/settings.json`). The marketplace `craigs-claude-plugins` is a directory source pointing at `~/.claude`,
so sessions load the plugin from its source folder, `~/.claude/my-plugins/git-guard/`, not from the plugin cache.
A new session reads `hooks/hooks.json` there; a running session re-reads the folder with `/reload-plugins`, or after
a restart. No `claude plugin update` is needed on this machine. The cache folder
`~/.claude/plugins/cache/craigs-claude-plugins/git-guard/unknown` from the install is not what sessions load. After
an edit, verify that the new behaviour is active with the probe and debug-file grep below.

**typescript and hugo** are enabled the same way, with `generic-dev` and `javascript`: `enabledPlugins` in
`~/.claude/settings.json` names `typescript@`, `hugo@`, `generic-dev@` and `javascript@craigs-claude-plugins`, and
sessions read them from `~/.claude/my-plugins/<name>/`; no `claude plugin install` is needed for a directory
marketplace. They load in every session, so each guard checks the project itself and lets a command through outside
a TypeScript / Hugo project (the conditions are in each plugin's README; a `.claude-mixins` line naming the plugin in
the session's directory counts). craig-core's module hides the four plugins' agent types where they do not apply.

typescript's `hooks/hooks.json` keeps the `SessionStart` hook (`ts-lsp-check.sh`, which exits at once outside a
TypeScript project) beside the `modules` key; hugo's is exactly `{"modules": ["./register.ts"]}`.

Refreshing hugo elsewhere:

- Sessions on this machine: nothing to install; they read the tree. `/reload-plugins` or restart long-lived sessions.
- hugo marketplace copies: `misc.rungie.com` and `erica-s-hughes` enable `hugo@craigs-claude-plugins` from GitHub
  (`hughescr/claude-code-config`). Push the cutover commit to that repo's default branch. Then, in each of the two
  repos, run `claude plugin marketplace update craigs-claude-plugins` and
  `claude plugin update hugo@craigs-claude-plugins`. The hugo `plugin.json` has no `version` field, so check that the
  update picks up the new commit.

## Verifying a guard live

Start a NEW session with a debug file (`claude --debug-file $TMPDIR/gg.txt`), confirm it shows the mods-probe
notice, and ask it to run exactly:

- git-guard: `false && git clean -f --dry-run-NOT`. `--dry-run-NOT` is not the token `--dry-run` and not a short
  `-...n...` flag, so the clean rule sees `-f` with no dry run and denies; the expected reason is "git clean with a
  force flag permanently deletes untracked files. ...". It is safe even if the guard failed open: `false &&` stops
  the shell, and git rejects the unknown option before it deletes anything. Do not use `--dry-run` (that is the
  allowed form). Also check that `git status` runs (allowed), and repeat the probe from a subagent.
- typescript (in a TypeScript project): `false && tsc a.ts` and `false && tsrs a.ts` (both denied; outside one, both
  run).
- hugo (in a Hugo project): `false && bun run deploy` (denied).

Then prove the MOD answered, not something else:

    grep -E 'git-guard.*(loaded|answered tool.call without next)' $TMPDIR/gg.txt
    grep -E 'typescript.*(loaded|answered)' $TMPDIR/gg.txt
    grep -E 'hugo.*(loaded|answered)' $TMPDIR/gg.txt

The guard denies Bash commands containing destructive git strings, even inside quotes. Write files that contain them
with the Write/Edit tool, never shell redirection.

## craig-core's instruction module

`craig-core@craigs-claude-plugins` is installed like git-guard: sessions read it from
`~/.claude/my-plugins/craig-core/`. Its `hooks/hooks.json` names the module (`"modules": ["./register.ts"]`) beside
two command hooks, both at a session's edges: the SessionStart fallback `inject-instructions.sh` and the SessionEnd
`clean-session-env.sh`. No command hook runs on a regular event. The module also checks every Agent call's route and
effort (a `tool.call` hook) and hides the mixin plugins' agent types where they do not apply (an `agent.offer` hook),
in-process; without mods every mixin agent is offered everywhere. The module reads the instruction files at use time; a change to `hooks/*.ts`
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
10,000-character cap), but not `ROUTING.md` or the git and code files: the notice tells the model where they are and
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

## Rollback (never the destructive git forms the guard denies; use `git revert`)

- craig-core's instruction module: revert the whole change, not part of it. If it landed as a merge, `git revert -m 1`
  that merge commit. Otherwise revert every commit that it added to `develop`, with no path filter (some touch only
  docs, skills or the budget): take `<before>`, the `develop` commit just before the feature landed, and `<after>`,
  the feature's last commit on `develop`, then run `git revert --no-edit <before>..<after>`, which reverts every
  commit of that range, newest first. Check the list with `git log --oneline <before>..<after>` before you revert:
  it must hold only the feature's commits. A partial revert leaves `tests/budget.ts` importing a removed `hooks/loadout.ts`, the routing skills
  pointing at a removed `ROUTING.md`, or no route check at all. The full revert restores the three-part shell
  injector at SessionStart and SubagentStart, the `require-route-effort.sh` PreToolUse hook and generic-dev's
  `CODING.md` hook. Then `/reload-plugins` or restart.

- git-guard: `git revert` the cutover commit (the one that deleted `hooks/git-guard.sh`; find it with
  `git log --diff-filter=D --format=%h -1 -- hooks/git-guard.sh`). It restores `hooks/git-guard.sh` and the
  `settings.json` `PreToolUse` Bash element (`tests/hooks-test.sh` no longer exists, so resolve that file's conflict
  by leaving it deleted). Or add that element as `hooks.PreToolUse` in `~/.claude/settings.json` by hand with the Edit tool, with this
  exact JSON (the script is then back from the revert, or from git history):
  `{"matcher": "Bash", "hooks": [{"type": "command", "command": "${HOME}/.claude/hooks/git-guard.sh", "timeout": 5}]}`
  To switch the mod off as well: `claude plugin disable git-guard@craigs-claude-plugins` (or `uninstall`), then
  restart sessions.
- typescript: `git revert 62480c5` restores `block-tsc-with-files.sh` and the `PreToolUse` entry in
  `hooks/hooks.json`.
- hugo: `git revert 454225c` restores `block-serverless-deploy.sh` and the old `hooks/hooks.json`.
- Roll back at once if a session shows no mods-probe notice while a guard depends on the mod, a probe is not denied,
  or the flag log shows gaps.

## Regenerating the word-character table

`my-plugins/git-guard/tests/gen-git-guard-wordchars.ts` probes `/usr/bin/grep` directly and writes
`hooks/wordchars.ts`. `hooks/git-guard.sh` is its parity reference (named in the generator's header and in the corpus
and test comments), not something it executes. The script is deleted; recover it from history when you need it:

    git log --diff-filter=D --format=%h -1 -- hooks/git-guard.sh
    git show <that-sha>^:hooks/git-guard.sh

Rerun the generator only after a macOS upgrade: `bun my-plugins/git-guard/tests/gen-git-guard-wordchars.ts` (from
`~/.claude`).

## Deliberate behaviour changes and preserved gaps

Deliberate changes:

- Commands over about 64 KiB no longer hit the shell's pipefail/SIGPIPE flakiness.
- A non-string command passes through (no opinion).
- tsc and hugo deny reasons are plain text, not a raw JSON blob.
- The `jq`/`sed` failure paths are gone.
- tsc: if the bash glob-expansion fallback cannot run, literal words are used (never weaker than the former shell
  hook in that situation).
- Plugin `tool.call` hooks run before settings `PreToolUse` hooks. When one command trips several guards, the model
  sees only the first plugin's reason. Allow/deny parity with the former shell hooks holds.
- Word boundaries are an exact generated 706-range table of what BSD grep treats as word characters, pinned to this
  macOS. A macOS upgrade can change what grep treats as word characters but not the mod's table: regenerate (see
  "Regenerating the word-character table").
- Quadratic regex blowups are gone: a linear token scanner (1 MB worst case about 38 ms; the shell took 5 s on
  about 40 KB of repeated `git -C `).

Fail-open paths that remain:

- Flag off in a process: all mods are skipped.
- A hook that throws or exceeds its budget is skipped.
- `--bare`, safe mode and untrusted workspaces load no installed-plugin modules (`--bare` also skips settings
  hooks, so the removal of the shell hooks changed nothing there).
- tsc glob fallback: `$.session.cwd()` is assumed equal to the former shell hook's cwd; a subagent in its own
  cwd/worktree may differ.

Known gaps preserved on purpose, for parity with the former shell hooks (fix in a separate, flagged change with its
own tests):

- `--staged` anywhere in the command allows `git restore`; `git restore -S f` is denied.
- A dry-run-like token anywhere (even `-name`) allows `git clean`.
- An unknown git global option, `git -C reset`, or an empty `--git-dir=` breaks the match.
- `git -c clean.requireForce=false clean` is allowed.
- Shell obfuscation is not handled.
- Over-denies: `--hard` or `-f` in unrelated commands next to a reset or clean.
- tsc/tsrs: a path-qualified invocation (`./node_modules/.bin/tsc a.ts`, `node node_modules/tsrs/bin/tsrs a.ts`)
  is allowed, because the gate needs whitespace, `|`, `;`, `&` or the start before the name, not `/`. `tsrs-lint`
  is a different binary and is not matched.
- tsc/tsrs: the deny reason names the compiler last invoked in the command. On a multi-line command naming both,
  an earlier line can be the one that denied, so the name can be the other compiler.
