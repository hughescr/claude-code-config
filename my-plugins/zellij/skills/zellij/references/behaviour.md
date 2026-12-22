# Zellij behaviour

Measured on macOS with Zellij 0.46.1. After an upgrade, run `bun test my-plugins/zellij/tests` outside the sandbox and check again anything that you rely on here.

## Sessions

| Action | Result |
|---|---|
| `attach --create-background NAME -- CMD` | CMD is the only terminal pane, `terminal_0`. It starts in the caller's directory. |
| The same, NAME running | Prints `Session already exists`, exit 1, CMD does not run. |
| The same, NAME exited | CMD runs in a new session of that name. Without `-- CMD`, the old panes come back instead. |
| `list-panes` just after creation | Prints nothing, exit 0, for about 0.1 s. |
| `zellij run` just after creating an empty session | Does nothing and prints no pane ID (8 of 8 tries). |
| Any command on a missing session | Prints `not found` on stderr. Exit 1 with one other session running, **0 with two or more**. |
| `kill-session`, then `delete-session` | The second often reports `not found`. Use `delete-session --force` alone. |
| `delete-session --force` | Stops the command and its children, except one that ignores the hangup signal. Exit 2 if there is no such session. |
| `ZELLIJ` variables set in the caller | Creating a session still works. There is no need to unset them. |

A session created in the Bash sandbox uses another socket directory (it follows `TMPDIR`) and does not survive.

## Panes

- A finished command stays in its pane with `exited: true` and `exit_status`. A command killed by a signal has `exit_status: null`.
- A mistyped command has `exited: true`, status 2 and `Command not found` on the screen.
- `send-keys`, `write-chars`, `paste`, `dump-screen`, `close-pane` and `watch-pane` return 0 for a pane that does not exist. An unknown key name returns 2.
- Closing the last pane ends the session and removes it from the list. `--close-on-exit` does this as soon as the command exits, and the output is lost.
- `attach --create-background` gives 50 columns by 50 rows, less the bars; a second pane halves the width. After somebody attaches, the session keeps the size of their window. No option, variable or layout changes the 50: a layout pane with a larger fixed `size` makes the session fail to start, although `zellij` returns 0.
- A progress bar redraws by returning to the start of the row. If its line is longer than the pane, that is the last wrapped row, so every update adds rows. A wider window later joins those rows into one long line and does not repair them. `stty cols` changes only what the program is told, not where Zellij wraps.
- `dump-screen` joins lines that wrapped.

## A session with several panes

Only when one was asked for, or in a session that Craig pointed you to.

- Find the pane by command, not by position: `zellij -s NAME action list-panes --json --all`, fields `id`, `is_plugin`, `title`, `terminal_command`, `pane_cwd`, `exited`, `exit_status`. Terminal and plugin panes both count from 0, so filter on `is_plugin`.
- `zellij -s NAME action new-pane --name JOB --cwd DIR -- CMD` prints the new pane ID. Its environment is that of the call that created the session, so `AWS_PROFILE` and similar can be old.
- Remove it with `zellij -s NAME action close-pane --pane-id terminal_N`.

## Waiting without `wait.ts`

- `zellij -s NAME events --pane-id terminal_0` prints JSON lines: `initial_state` with the panes, then `pane_exited` with `exit_status`. It works with nobody attached. It never ends by itself, and for a missing pane it lists `"panes":[]` and hangs.
- `new-pane --block-until-exit` returns the command's exit code, but needs a session that already exists. `--block-until-exit-success` hangs if the command fails, and `--blocking` hangs until the pane is closed.
- `subscribe` sends one update and then nothing while nobody is attached. For a missing pane it exits 2.

## For Craig's side

- `zellij watch NAME` is read-only: keys do not reach the command and the window does not resize it. It needs a terminal, so you cannot use it.
- `zellij prompt` works only inside a pane, and exits 2 when nobody is attached.
- `--notify` and `watch-pane` mark a pane as needing attention in Zellij. Whether that reaches iTerm as a notification is not checked.
- `action set-resurrect-command --pane-id terminal_N -- CMD` changes the command that is saved for restoring an exited session.
- Saved commands are in `~/Library/Caches/org.Zellij-Contributors.Zellij/` until the session is deleted, also with `session_serialization false`.
