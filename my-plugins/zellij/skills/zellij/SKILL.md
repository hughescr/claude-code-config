---
name: zellij
description: "Run commands in Zellij so that Craig can watch them live and they have a real terminal. Use before running a test suite, build, deploy, dev server, watcher, training run or any other command whose output is worth observing while it runs, instead of piping it to tail or redirecting it to a file and polling the file. Also use for commands that prompt, need keypresses or a TTY (logins, REPLs, publish prompts, a held ssh), and before touching any existing Zellij session: sending keys, reading its screen, waiting, or cleaning up."
compatibility: Needs Zellij on this machine. Checked on macOS with Zellij 0.46.1.
---

# Zellij

One job is one named session, whose only pane is the command itself. Craig opens it from iTerm while it runs.

**Use it** when the output is worth watching, the command prompts or needs a TTY, or it must outlive a call. **Do not use it** for a quick command whose output you simply read, or when you need exact stdout for a pipeline.

## Rules

1. **Start the command as the session.** `zellij attach --create-background NAME -- CMD`. Never create an empty session and then use `zellij run`, `new-pane` or typed input: that leaves a spare shell, and sent too early it silently does nothing.
2. **Stay out of the sandbox.** Only a Bash call made of nothing but `zellij` commands (`&&` between them is fine) is exempt. A pipe, a variable, `cd`, `sleep` or anything else puts the whole call in the sandbox, where live sessions show as `EXITED` and a new session returns 0 but does not exist. For a mixed call, and for `wait.ts`, set `dangerouslyDisableSandbox: true`.
3. **Check that it started** before you say that it is running. A mistyped command also returns 0.
4. **Always name the session and the pane**: `-s NAME` and `--pane-id terminal_0`. Without a pane ID, input goes to whatever has focus, or nowhere.
5. **Do not trust exit codes from `zellij`.** Sending to or reading from a missing pane returns 0, and a missing session can too. `wait.ts` checks properly.
6. **Only touch sessions that you created**, unless Craig asked for that session. Never add a pane to a session that Craig created, and never run `kill-all-sessions` or `delete-all-sessions`.
7. **Never sleep and then look.** Wait with `wait.ts`, which has a time limit.
8. **No secrets in the command.** Zellij saves it to disk. Use `op run` or `op://` references.
9. **Clean up** every session you started, in the same task, apart from the two exceptions under Clean up.

## Start

```sh
zellij attach --create-background cc-myapp-test -- bash -c 'cd /path/to/myapp && exec bun test'
```

- Name it `cc-<project>-<job>`, and tell Craig the name: `zellij watch NAME` to look, `zellij attach NAME` to type.
- `Session already exists` (exit 1) means that your command did **not** run. Look at that session, then choose another name or delete your old one.
- Aliases do not apply, and there is no `--cwd`: use `cd` inside `bash -c`.
- An unattached pane is 50 columns wide, and Zellij has no option to change that. A longer progress bar piles up instead of redrawing until Craig attaches; exit status and waiting are not affected. Do not set a width with `stty`: Zellij still wraps at 50.
- A second job gets its own session, not a second pane.

## Wait

```sh
bun "${CLAUDE_PLUGIN_ROOT}/scripts/wait.ts" NAME --timeout 600                       # until it exits
bun "${CLAUDE_PLUGIN_ROOT}/scripts/wait.ts" NAME --timeout 30 --text 'Listening on'  # until a regex matches
bun "${CLAUDE_PLUGIN_ROOT}/scripts/wait.ts" NAME --timeout 60 --idle 3              # until the output stops changing
```

Always with `dangerouslyDisableSandbox: true`. For a wait of more than about a minute add `run_in_background: true`; you are notified when it ends, so do not poll. It prints a result line and the last 20 lines of the pane (`--lines N`).

| Exit | Meaning |
|---|---|
| 0 | The command exited 0, the text appeared, or the output went quiet |
| 1 | The command failed; the result line has its status. `status=unknown` means that a signal ended it, which is normal after you send Ctrl-C |
| 2 | Bad usage, or run inside the sandbox |
| 3 | The command exited before the text appeared or the output went quiet. With `status=0` the command itself succeeded, which is normal after the last answer to a prompt |
| 4, 5 | No such pane; no such session (or it went away) |
| 124 | Time limit; the command is still running |

- For a server, wait for its ready line straight after starting it. That is also the check for rule 3.
- `--text` searches the whole scrollback, so it also matches old output and text that you typed. Choose text that only the next step prints. `^` and `$` match at each line.
- If you do not know what a prompt or ready line will say, use `--idle 3` and read what it prints. Quiet is not proof of a prompt: a slow step is quiet too.
- If the last lines do not show why a command failed, save the full scrollback (see Read) and search it.
- A pipe hides a failure: with `CMD | tee log`, the status is tee's. Drop the log, because the pane keeps the output, or put `set -o pipefail;` first. That does not reach a pipe inside a package.json or Makefile target, so look at the target before you trust its 0, and run its command yourself if it has one.

## Send input

Wait for the prompt first, then send the text and Enter:

```sh
zellij -s NAME action write-chars --pane-id terminal_0 -- 'yes' && zellij -s NAME action send-keys --pane-id terminal_0 Enter
```

- **Leave out Enter for a single-key prompt** ("press y", "press any key"): the extra Enter goes to the next prompt, or runs a finished command again. If you cannot tell, send the key alone, wait, and send Enter only if the command is still waiting.
- Then wait for what the answer causes. That is the only proof that it arrived.
- Keys: `Enter`, `Esc`, `Tab`, `Up`, `"Ctrl c"`.
- **In a finished pane, Enter or Space runs the command again, and Ctrl-C closes the pane** (and the session with it). Check that the command is still running before you send any of them.

## Read

```sh
zellij -s NAME action dump-screen --pane-id terminal_0                               # the screen
zellij -s NAME action dump-screen --pane-id terminal_0 --full --path /abs/file.txt   # all scrollback, then search the file
```

`--path` is a flag, not a position. Empty output can mean that the pane does not exist. A program that clears the screen, or a rerun, loses earlier lines.

## `op` and `aws`

A job that uses `op`, directly or through `aws` or `op run`, can stop silently until Craig approves the 1Password prompt. Tell Craig before you start it, and suspect this first when a job prints nothing. If you do not know what a script calls, search it for `op` and `aws` first. The session has the environment of the call that created it, so set `AWS_PROFILE` inside `bash -c`.

## Clean up

First see whether Craig is attached. A line under the header means yes, so ask before you delete:

```sh
zellij -s NAME action list-clients
```

Then, in a separate call:

```sh
zellij delete-session --force NAME
zellij list-sessions --no-formatting  # yours must be gone
```

This also stops the command. To stop a server gently, send `"Ctrl c"` once and wait for it to exit first. A finished command keeps its session open until you delete it.

Two kinds of session may stay up: one that must keep running, and the finished session of a job that Craig asked to watch, so that its output is still there to read. In your report, give the name of each and the command that deletes it. Delete it once Craig has finished with it.

Exact behaviour, version differences and the features left out here: [references/behaviour.md](references/behaviour.md). Read it when something here does not behave as described, when working in a session with several panes, or after a Zellij upgrade.
