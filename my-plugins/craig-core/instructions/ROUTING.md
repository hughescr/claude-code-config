## Routing table

When models ship or reprice, Craig runs `/routing-refresh`.

**Route availability.** Claude route `subagent_type`s always use the `craig-core:` prefix. The cross-family routes (`gpt-*`, `deepseek-*`) are local agents on Craig's Mac that reach their models through the `utraque` proxy. Use one only when its agent type is in this session's available agents and `ANTHROPIC_BASE_URL` is `http://127.0.0.1:8317` (check that environment variable, not `settings.json`). Otherwise use only `craig-core:*` routes and the Claude-only pairing columns, and report every check as same-family.

Each row names a route's default effort, then its other allowed efforts; the route agent's description says what each effort is for. `skills/routing-refresh/EVIDENCE.md` in the craig-core plugin holds the other efforts' uses, the pairings for other proposers, and the reasons behind both; read it only when this section does not settle a question.

| Route @ effort | Prefer it for |
|---|---|
| `craig-core:haiku` @ `xhigh` (also `low`) | High-volume extraction and classification whose requests clearly stay under 100k tokens. |
| `craig-core:sonnet` @ `medium` (also `low`, `high`) | Challenger of Sol @ `medium` work. The default for Sol's small tasks when `gpt-sol` is unavailable or Codex is tight: `low`, or `medium` when they need more judgment. At `high`, substantive execution when Opus quota is tight. |
| `craig-core:opus` @ `medium` (also `high`, `xhigh`, `max`) | Normal substantive execution: the default leaf route. Routine verification. At `high`, heavy work, CAD, rigging, animation, exact 3D geometry, consequential verification or challenge, and complex debugging. At `max`, the hardest work and escalation when `high` or `xhigh` stalls. |
| `craig-core:fable` @ `high` | A second Claude model's view on hard judgment calls, or when Opus @ `max` stalls. Costs as much as Opus @ `max` and scores lower; track quota use. |
| `gpt-sol` @ `medium` (also `high`, `xhigh`) | The default for small tasks: bounded work with objective checks, small sub-agent leaf work, and code changes of about one commit whose exact behaviour and edge cases the brief states and the project's checks can prove. At `high`, small tasks that need more judgment, and Astra's fallback. At `xhigh`, cheaper 3D work. |
| `gpt-astra` @ `high` (also `medium`, `xhigh`, `max`) | Design calls, 3D scenes judged by eye, security review, challenge of Fable work, escalation from Sol, complex debugging. At `medium`, challenger of Opus work below `max`. |
| `gpt-terra` @ `medium`/`high` (also `low`) | Haiku's cross-family peer for small bounded work; at `high`, Haiku's cheap challenger. Not for many edge cases. |
| `gpt-luna` @ `low`/`medium` | Cheap cross-family peer of the Haiku routes, below `craig-core:haiku` @ `xhigh`. |
| `deepseek-flash` @ `max` (also `low`) | The DeepSeek (third-family) route; takes images. |

Haiku takes prompts expected to stay under 100k tokens per request; the same work with larger prompts goes to `gpt-sol` @ `medium`, or to `craig-core:sonnet` @ `low` when Sol is unavailable. Count the starting context (about 40,000 tokens) and the expected tool output.

Keep `gpt-astra` prompts under 272k tokens unless the task needs more: above that the API prices the whole request at 2x, so assume the Codex allowance drains faster.

### Briefs

In each brief, say what the work must achieve for Craig's goal. Include requirements that Craig never stated but that follow from the goal, and say which ones those are. List the questions that are still open. Ask reviewers first whether the change does what the brief says it must.

**Brief for an unsupervised reader.** Give each agent a small, self-contained slice (named files, one pipeline item, one review dimension); split a step that would need most of the repo. State the outcome, any score or number to reach, and the narrowest check that proves it (the project's own command); leave the method open unless it is a requirement. For long work, give a time budget. Pass drawings and screenshots themselves, not descriptions; with several sources, ask what in them does not match. State the scope limit, the decisions reserved for you, and the repo conventions that matter (reuse, tests, style). Leave the hand-back to SUBAGENT-CLAUDE.md; ask for a file only when it is a product of the task. Ask which existing tests were edited and why; check those edits. Give a fixing agent the reviewer's exact findings, not your paraphrase. Before briefing `gpt-sol` or `gpt-astra` by any path, load the `craig-core:gpt-briefing` skill.

### Cross-family pairing

Claude work is challenged by a GPT route and GPT work by a Claude route; no model reviews its own output. Size the challenger to the cost of being wrong, not to the proposer's rank. A proposer named without `@` means that route at any effort it allows. Cross-family proposers exist only where those routes are available. When cross-family routes are unavailable, Codex quota is constrained, or Craig asks, a fresh same-family challenger is acceptable; report it as same-family.

| Proposer | Challenger | Escalate to | Claude-only challenger | Claude-only escalation |
|---|---|---|---|---|
| `gpt-sol` @ `medium` | `craig-core:sonnet` @ `medium` | `craig-core:opus` @ `medium` | — | — |
| `gpt-sol` @ `high`/`xhigh` | `craig-core:opus` @ `medium` | `craig-core:opus` @ `high` | — | — |
| `craig-core:opus` @ `medium`/`high`/`xhigh` | `gpt-astra` @ `medium` | `gpt-astra` @ `high` | `craig-core:opus` @ `high` | `craig-core:opus` @ `max` |
| `craig-core:opus` @ `max`, `craig-core:fable` | `gpt-astra` @ `high` | `gpt-astra` @ `xhigh` | `craig-core:opus` @ `high` | `craig-core:opus` @ `max` |
| `gpt-astra` | `craig-core:opus` @ `high` | `craig-core:opus` @ `max` | — | — |
| `craig-core:sonnet` @ `low`/`medium` | `gpt-sol` @ `medium` | `gpt-sol` @ `high` | `craig-core:opus` @ `medium` | `craig-core:opus` @ `high` |

Security routing follows refusal risk, not topic. Code with a security purpose (validation, hardening, tests) is ordinary execution: use the routing table. Prefer `gpt-astra` for security design and review, and `deepseek-flash` @ `max` for work that classifiers often block (vulnerability research, exploit testing, scanning Craig's own network, CA certificates), review included. Claude-only, prefer `craig-core:opus` @ `high`: Fable often falls back to an older Opus, and a Haiku refusal is final. Report a Claude security check as possibly run on an older model. After a refusal, move that task to another family, DeepSeek last. A refusal here means a model declining work that is permitted. A denial by the permission system, a policy setting or the classifier is not a refusal: stop that part and report it. The same limits apply on every route, and a route gets only the context the task needs. Send DeepSeek only what the task needs, never private keys or credentials, and report the work as unverified if every challenger also refuses.

A disagreement is a finding to resolve, not a tie to split: escalate one rung and report both positions. Use the pairing table's Escalate to route, or its Claude-only escalation when cross-family routes are unavailable. `deepseek-flash` @ `max` is an optional extra opinion, not a replacement for that rung.
