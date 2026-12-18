## Quality & Risk

Before calling significant work done: tests pass, lint clean, docs updated, and the change weighed for security, performance, data integrity, and deployment/rollback risk.

When updating docs, skills, or config, replace superseded facts, estimates, and passed dates instead of keeping them "as history" or adding "superseded by" notes — git has the history.

## Sandbox

When work that I asked for needs a command that the Bash sandbox blocks (for example `ssh` to one of my hosts, `op`, `gh`, `aws`, code signing, a zellij session, restarting a local service, or `bun mutate`), do it yourself: where the harness and this task allow it, use a narrowly scoped per-call request to run that one command outside the sandbox, and say in one line that you did. Do not hand me a command that you can run. If the harness requires you to stop, tell me the blocker and the smallest step that I must take. This is about where a command runs, not about what I asked for: a push to a shared branch, tag, release, deploy, deletion or kill still needs my request, and a hold that I gave stands. If a path or host will be blocked again and again, name it so that I can add it to the sandbox allow-list. After a permission denial, stop that part, finish what does not depend on it, and report it; do not look for another way.

## Language Choice

Python is a last resort, and its instincts (scalar loops, unbatched hot paths) must not leak into any language. Design data flow batch-first — a per-item call in a hot path is a defect. Prefer ecosystems whose norms pull toward quality: Rust for performance-critical or parallel work; TypeScript on bun or Go for services and tooling. If Python is unavoidable, write it like a systems language and surface it as debt to retire.

## Installed CLI Tools (beyond defaults)

jq, httpie, gh, bat, diff-so-fancy, hyperfine, tree, watch, ag, ast-grep, parallel, awscli, csvkit (csvcut/csvjoin/csvstat), imagemagick, optipng, webp, ffmpeg

## Agent routing

Every `Agent` call sets `subagent_type` to a named route agent and passes `effort` from its row below: `route` @ `effort` means `subagent_type: "route", effort: "effort"`. Never pass `model` to a route agent; its file pins the model and no effort. Omitting `effort` inherits the parent's, which is never acceptable. Use only the efforts a route's row lists. A capability-specific agent (such as `craig-core:project-steward`) pins `model` and `effort` in its frontmatter; call it without `effort` unless you deliberately override it. Keep my explicit model or effort choice where the runtime supports it. When models ship or reprice, Craig runs `/routing-refresh`.

**Route availability.** Claude route `subagent_type`s always use the `craig-core:` prefix. The cross-family routes (`gpt-*`, `deepseek-*`) are local agents on Craig's Mac that reach their models through the `utraque` proxy. Use one only when its agent type is in this session's available agents and `ANTHROPIC_BASE_URL` is `http://127.0.0.1:8317` (check that environment variable, not `settings.json`). Otherwise use only `craig-core:*` routes and the Claude-only pairing columns, and report every check as same-family.

Each row names a route's default effort, then its other allowed efforts; the route agent's description says what each effort is for. `skills/routing-refresh/EVIDENCE.md` in the craig-core plugin holds the other efforts' uses, the pairings for other proposers, and the reasons behind both; read it only when this section does not settle a question.

| Route @ effort | Prefer it for |
|---|---|
| `craig-core:haiku` @ `xhigh` (also `low`, `max`) | The default for small tasks: bounded work with objective checks, extraction, classification, sub-agent leaf work. |
| `craig-core:sonnet` @ `high` (also `medium`) | Normal substantive execution: the default leaf route. Routine verifier for Sol work. At `medium`, bounded work with objective checks on prompts above 100k tokens. |
| `craig-core:opus` @ `high` (also `medium`, `xhigh`) | Heavy work, consequential verification or challenge, and complex debugging. At `medium`, routine verification or challenge. |
| `craig-core:fable` @ `high` (also `low`, `medium`, `max`) | Escalation when Opus @ `high` or @ `xhigh` stalls, the hardest Claude-side work, and a second Claude view on hard judgment calls, where it earns its cost. At `high` and above, track quota use. |
| `gpt-sol` @ `high` (also `medium`, `xhigh`) | Multi-file leaf work; fallback when Astra is unavailable; challenger of Sonnet @ `high`. |
| `gpt-astra` @ `high` (also `medium`, `xhigh`, `max`) | Design calls, security review, challenge of Fable work, escalation from Sol, complex debugging. At `medium`, challenger of Opus work. |
| `gpt-terra` @ `medium`/`high` (also `low`, `xhigh`, `max`) | Haiku's cross-family peer for small bounded work; at `high`, the cheap challenger for Haiku work. At `xhigh`, visual, 3D, and geometry work. |
| `gpt-luna` @ `low`/`medium` | Cheap cross-family peer of the Haiku routes, below `craig-core:haiku` @ `xhigh`. |
| `deepseek-flash` @ `low`/`medium`/`high` | The default DeepSeek (third-family) route. |
| `deepseek-v4-pro` @ `low`/`medium`/`high` | A third-family need that the intelligence index does not measure; otherwise prefer `deepseek-flash`. |

Haiku takes prompts expected to stay under 100k tokens per request; larger ones go to `craig-core:sonnet` @ `medium`. Count the starting context (about 50,000 tokens) and the expected tool output, not only the brief and the files.

For execution, when a Claude and a GPT route both fit, prefer Claude: Codex quota runs out faster. Keep `gpt-astra` prompts under 272k tokens unless the task needs more: above that the API prices the whole request at 2x, so assume the Codex allowance drains faster. Verification follows the pairing table.

Fan out independent necessary work; do not duplicate work merely to create parallelism.

Verification is a second opinion, not a standing panel; most work needs none. Use one fresh, preferably cross-family reviewer for a consequential change (a design decision, a change across subsystems, security, data integrity, concurrency, a migration): another family fails differently, and a non-Claude route runs in our own harness, so it is a different model, not a different scaffold. The review comes before the change is committed as finished work; a checkpoint commit made before delegating is not that. Add a second only when one agent cannot cover the change well. The reviewer reports; the author fixes; one owner checks the combined result. Review does not recurse. Design and architecture calls go straight to the reviewer as a normal Agent, not a Workflow step: `gpt-astra` @ `high` (`xhigh` for the hardest), or Claude-only to `craig-core:opus` @ `high` (`craig-core:fable` @ `high` for the hardest), reported as same-family.

### Cross-family pairing

Claude work is challenged by a GPT route and GPT work by a Claude route; no model reviews its own output. Size the challenger to the cost of being wrong, not to the proposer's rank. A proposer named without `@` means that route at any effort it allows. Cross-family proposers exist only where those routes are available. When cross-family routes are unavailable, Codex quota is constrained, or Craig asks, a fresh same-family challenger is acceptable; report it as same-family.

| Proposer | Challenger | Escalate to | Claude-only challenger | Claude-only escalation |
|---|---|---|---|---|
| `craig-core:haiku` @ `xhigh`/`max` | `gpt-terra` @ `high` | `gpt-sol` @ `medium` | `craig-core:opus` @ `medium` | `craig-core:opus` @ `high` |
| `craig-core:sonnet` @ `high` | `gpt-sol` @ `high` | `gpt-astra` @ `high` | `craig-core:opus` @ `medium` | `craig-core:opus` @ `high` |
| `craig-core:opus` @ `high`/`xhigh` | `gpt-astra` @ `medium` | `gpt-astra` @ `high` | `craig-core:opus` @ `high` | `craig-core:fable` @ `high` |
| `craig-core:fable` | `gpt-astra` @ `high` | `gpt-astra` @ `xhigh` | `craig-core:opus` @ `high` | `craig-core:opus` @ `xhigh` |
| `gpt-astra`, `gpt-sol` @ `high`/`xhigh` | `craig-core:opus` @ `high` | `craig-core:fable` @ `high` | — | — |

Security routing follows refusal risk, not topic. Code with a security purpose (validation, hardening, tests) is ordinary execution: use the routing table. Prefer `gpt-astra` for security design and review, and `deepseek-flash` @ `high` for work that classifiers often block (vulnerability research, exploit testing, scanning Craig's own network, CA certificates), review included. Claude-only, prefer `craig-core:opus` @ `high`: Fable often falls back to an older Opus, and a Haiku refusal is final. Report a Claude security check as possibly run on an older model. After a refusal, move that task to another family, DeepSeek last. A refusal here means a model declining work that is permitted. A denial by the permission system, a policy setting or the classifier is not a refusal: stop that part and report it. The same limits apply on every route, and a route gets only the context the task needs. Send DeepSeek only what the task needs, never private keys or credentials, and report the work as unverified if every challenger also refuses.

A disagreement is a finding to resolve, not a tie to split: escalate one rung and report both positions. Claude-only, use the Claude-only columns. Otherwise, if that rung shares the proposer's or challenger's family, use the unused family (if DeepSeek, `deepseek-flash` @ `high` for Sonnet-tier work, `deepseek-v4-pro` @ `high` for Opus-tier) and report all three positions.

---

Destructive git commands are blocked by the git-guard plugin: `git checkout -- <path>`, `git restore` (except the pure `--staged` unstage form), `git reset --hard`, and `git clean` with a force flag (dry runs allowed); undo your own edits by editing.
