# zellij

Teaches Claude to run watchable, interactive and long-lived commands in Zellij, one named session per job.

- `skills/zellij/` - the skill (`zellij:zellij`), with measured behaviour in `references/behaviour.md`.
- `scripts/wait.ts` - waits, with a time limit, for a command to exit, print some text or go quiet. Its exit codes tell success, failure, timeout, a missing pane, a missing session and an early exit apart. Run it without arguments for usage.
- `tests/wait.test.ts` - runs the helper against real throwaway sessions. Run it outside the Bash sandbox: `bun test my-plugins/zellij/tests`.

Enable it only where Zellij is installed: this Mac's `settings.json` does. A skill cannot hide itself, so do not install this plugin in the claude.ai account, whose chat, Cowork and cloud sessions cannot reach the Mac's Zellij.
