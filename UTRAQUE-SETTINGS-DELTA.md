# utraque settings

Claude Code reaches the `utraque` proxy (`127.0.0.1:8317`) through four variables in the `env` block of
`settings.json`, so every CLI session sends its model requests through it (checked live). Desktop Code reads the same
file but ignores its base URL: the app manages provider routing for the sessions it starts, so those go to Anthropic
directly. The proxy makes
Claude models bill the Max subscription and lets the `gpt-*` routes reach OpenAI on the Codex subscription. There is no
health check: while the proxy is down, every model request of the session fails, Claude routes included. On a machine
without the proxy, install it, or remove or override the `env` entries. `hooks/utraque-health.sh`, once wired, says
so at session start and how to start the proxy.

The `env` block wins over the shell's environment: exporting `ANTHROPIC_BASE_URL` before starting `claude` changes
nothing. A `--settings` file or JSON given at launch wins over `settings.json`, so it can set other values for one
session; with the `claude` alias it also replaces `~/.config/claude/settings.private.json` for that session (see the
README). Such an override covers only that process: a `claude` started from inside it reads `settings.json` again and
goes through the proxy.

| Variable | Value | Effect |
|---|---|---|
| `ANTHROPIC_BASE_URL` | `http://127.0.0.1:8317` | The on/off switch. Claude requests pass through untouched; Codex names (`gpt-*` and the bare aliases the route agents pin: `sol`, `astra`, `luna`, `terra`) and `deepseek-*` names route to the Codex and DeepSeek legs. The route agents set no effort; the Agent call's `effort` reaches the proxy as `output_config.effort`. |
| `CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY` | `1` | Queries the gateway's `/v1/models` for the `/model` picker. Only tried when an API key or auth token is present; agent frontmatter routes work without it. |
| `_CLAUDE_CODE_ASSUME_FIRST_PARTY_BASE_URL` | `1` | Required; see below. |
| `CLAUDE_CODE_MAX_CONTEXT_TOKENS` | `828000` | Context window for models whose name does not start with `claude-`, so it sizes the `gpt-*` routes and never touches the Claude models. 828000 is the Codex catalog's `max_context_window` (872000) less the 5% margin the Codex CLI keeps; the backend accepted 800k-token prompts on `gpt-6-luna`. Above 272k input the API prices a request at 2x, so long GPT sessions probably drain the Codex allowance faster, most of all on astra. |

## Why `_CLAUDE_CODE_ASSUME_FIRST_PARTY_BASE_URL` is required

Claude Code grants a model its native context window only when the base URL is
Anthropic's own host. With `ANTHROPIC_BASE_URL` pointing anywhere else, Claude Code treats every model as third-party,
and every Claude model falls from its native 1M window to the 200,000-token default. A session whose live
context is already past that limit then loops: auto-compact must summarise a history
larger than the limit it compacts to, the request fails, the context never shrinks, and
compaction re-fires forever (observed on Opus).

The variable tells the client to treat the base URL as first-party, which restores
native window detection from the built-in model table. That is accurate: utraque forwards the Anthropic leg to
`api.anthropic.com` with the client's own credential. It does not apply to Remote Control
sessions.

It does not defeat a second, server-side clamp that applies when 1M context needs credits
the plan does not cover; that clamp happens without the proxy too. Run `/context`: 1M
means the base-URL cause is handled; 200k means the server-side clamp. The only local
override sets that window for every model, `gpt-*` included, and turns off auto-compact, so use it only to diagnose:
`claude --settings '{"env":{"DISABLE_COMPACT":"1","CLAUDE_CODE_MAX_CONTEXT_TOKENS":"1000000"}}'`. A shell prefix
does not work: the `env` block of `settings.json` wins over it.

## Open actions

- **Proxy auth is off.** The proxy runs unauthenticated, so any local process can spend
  both subscriptions through `127.0.0.1:8317`. To turn it on, set `UTRAQUE_LOCAL_TOKEN` on
  the proxy (`deploy/install.sh --local-token-file`) and give Claude Code
  `ANTHROPIC_CUSTOM_HEADERS="X-Utraque-Token: <token>"` from `~/.config/claude/settings.private.json`'s `env`, never
  from the tracked `settings.json`. `/healthz` is exempt from the token.
- **The health hook is not wired.** `hooks/utraque-health.sh` (proxy, Codex credential,
  catalog, and quota state at session start; fails soft) runs only once added to
  `hooks.SessionStart` in `settings.json` with `"timeout": 5`.

## Reverting

- One session: `claude --settings '{"env":{"ANTHROPIC_BASE_URL":"https://api.anthropic.com"}}'` sends it straight to
  Anthropic. Every `gpt-*` and `deepseek-*` route then fails to resolve; Claude routes work. The other three variables
  stay set, and only `ANTHROPIC_BASE_URL` changes. That session also lacks the private auto mode entries, because its
  `--settings` replaces the alias's file. Killing the proxy is not enough
  while launchd holds its socket. If the proxy dies mid-session, every request of a session routed through it fails
  until it is back.
- Permanently: remove the four entries from the `env` block of `settings.json`, remove the health-hook
  entry if it was wired, and uninstall the launchd agent with
  `deploy/uninstall.sh --unload` in the utraque repo. Then start new sessions from a fresh shell: a session passes the
  proxy variables to every process it starts, so a shell opened from it still carries them.
