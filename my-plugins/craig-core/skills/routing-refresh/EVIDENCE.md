# Routing evidence

The facts behind the routes and pairing tables in `instructions/ROUTING.md`, and the rows that file leaves out. Normal sessions do not load it: read it when routes are being changed, or when a question needs an effort or a proposer that ROUTING.md does not cover. When a route, model, effort, or price changes, update this file together with both ROUTING.md tables, the agent files, and the `ROUTE_AGENTS` list in `hooks/loadout.ts`.

## Rows kept here, not in ROUTING.md

ROUTING.md is loaded into every main session and read by every sub-agent that delegates, so it keeps one row per route (its default effort and the list of allowed efforts) and the pairing rows for the default proposers. The rows below complete both tables; they carry the same weight as ROUTING.md's rows.

### Uses of the other efforts

| Route @ effort | Use |
|---|---|
| `craig-core:haiku` @ `low` | Latency-sensitive mechanical work and summaries on small prompts. Verify consequential output with a stronger route. |
| `craig-core:haiku` @ `max` | A small task that needs a bit more than `xhigh`. |
| `craig-core:opus` @ `xhigh` | Above `high` when Fable's cost and latency are not justified. Never `max`. |
| `craig-core:fable` @ `high` | Escalation when Opus @ `high` or @ `xhigh` stalls. |
| `craig-core:fable` @ `max` | Only where `craig-core:fable` @ `high` fell short on the hardest problems. Never `xhigh`. |
| `craig-core:fable` @ `low`/`medium` | Slower, more tenacious alternative to `craig-core:opus` @ `medium`/`high`. |
| `gpt-luna` @ `low`/`medium` | Cross-family cost peers of the Haiku routes; capability is below `craig-core:haiku` @ `xhigh`. Exact lookup holds on long inputs; reasoning across them is unmeasured. Never above `medium`. |
| `gpt-terra` @ `low` | Cross-family peer of `craig-core:haiku` @ `low`; stronger, at about twice the cost. Verify consequential output with a stronger route. |
| `gpt-terra` @ `medium`/`high` | Cross-family peers of `craig-core:haiku` @ `xhigh` (at `medium`) and @ `max` (at `high`) for the same small bounded work. At `high`, also the cheap challenger for Haiku work. |
| `gpt-terra` @ `xhigh`/`max` | Visual, 3D, and geometry work; prefer `xhigh`. For other work use the Sol, Astra, or Claude rows. |
| `gpt-sol` @ `medium` | Alternative to `craig-core:sonnet` @ `high` for normal leaf work. Also routine verification. |
| `gpt-sol` @ `high`/`xhigh` | Prefer `high` over `xhigh`. |
| `gpt-astra` @ `medium`/`high`/`xhigh`/`max` | Peers `craig-core:opus` @ `xhigh` (`medium`), `craig-core:fable` @ `high` (`high`/`xhigh`). Prefer `high`; `xhigh` for the hardest; `max` only if `xhigh` fell short. |
| `deepseek-flash` @ `low`/`medium`/`high` | Third-family cost peers of Haiku, `craig-core:sonnet` @ `medium`, and @ `high`, respectively; capability at these efforts is unmeasured. Never above `high`. |
| `deepseek-v4-pro` @ `low`/`medium`/`high` | Third-family peers of `craig-core:sonnet` @ `medium`, `craig-core:opus` @ `medium`, and `craig-core:opus` @ `high`; for a need the intelligence index does not measure (otherwise prefer `deepseek-flash`). Never above `high`. |

GPT routes accept prompts up to about 828k tokens; the 272k limit in ROUTING.md is about price and quota (see Long prompts cost more, below).

### Pairing for other proposers

| Proposer | Challenger | Escalate to | Claude-only challenger | Claude-only escalation |
|---|---|---|---|---|
| `craig-core:opus` @ `medium` | `gpt-astra` @ `medium` | `gpt-astra` @ `high` | `craig-core:opus` @ `high` | `craig-core:opus` @ `xhigh` |
| `craig-core:sonnet` @ `medium` | `gpt-sol` @ `medium` | `gpt-sol` @ `high` | `craig-core:opus` @ `medium` | `craig-core:opus` @ `high` |
| `craig-core:haiku` @ `low` | `gpt-luna` @ `medium` | `gpt-sol` @ `medium` | `craig-core:opus` @ `medium` | `craig-core:opus` @ `high` |

Cross-family proposers other than `gpt-astra` and `gpt-sol` @ `high`/`xhigh` (those are in ROUTING.md), where those routes are available:

| Proposer | Challenger | Escalate to |
|---|---|---|
| `gpt-sol` @ `medium`, `gpt-terra` @ `xhigh`/`max` | `craig-core:opus` @ `medium` | `craig-core:opus` @ `high` |
| `gpt-terra` @ `medium`/`high` | `craig-core:haiku` @ `max` | `craig-core:sonnet` @ `high` |
| `gpt-luna`, `gpt-terra` @ `low`, `deepseek-*` @ `low` | `craig-core:haiku` @ `xhigh` | `craig-core:sonnet` @ `high` |
| `deepseek-v4-pro` @ `high`, `deepseek-flash` @ `high` | `craig-core:opus` @ `high` | `gpt-astra` @ `high` |
| `deepseek-*` @ `medium` | `craig-core:sonnet` @ `high` | `craig-core:opus` @ `medium` |

## Local gateway routes

The `gpt-*` routes reach OpenAI models over the `utraque` proxy on `127.0.0.1:8317`, billed to the Codex subscription. The `deepseek-*` routes reach DeepSeek's Anthropic-compatible endpoint over the same proxy and spend a prepaid DeepSeek API balance, so they are the only metered routes. There is one route agent per model, and every `Agent` call passes `effort` (written "`route` @ `effort`", e.g. `craig-core:opus` @ `high`). The Claude route agents (`craig-core:opus`, `craig-core:sonnet`, `craig-core:haiku`, `craig-core:fable`) ship in the `craig-core` plugin; the `gpt-*` and `deepseek-*` route agents live in `~/.claude/agents/` on Craig's Mac only. When these routes count as available, and the Claude-only fallback when they do not, is the Route availability rule in ROUTING.md.

| Route | Model name sent | Peer Claude route | Allowed efforts |
|---|---|---|---|
| `gpt-astra` | `astra` (GPT-6.3 Astra) | `craig-core:opus` @ `xhigh` (at `medium`), `craig-core:fable` @ `high` (at `high`/`xhigh`), `craig-core:fable` @ `max` (at `max`) | `medium`, `high`, `xhigh`, `max` |
| `gpt-sol` | `sol` (GPT-6.2 Sol) | `craig-core:opus` @ `high` (at `medium`), `craig-core:opus` @ `xhigh` (at `high`/`xhigh`) by score; alternative to `craig-core:sonnet` @ `high` for leaf work | `medium`, `high`, `xhigh` |
| `gpt-luna` | `luna` (GPT-6 Luna) | `craig-core:haiku` @ `low` | `low`, `medium` |
| `gpt-terra` | `terra` (GPT-6.1 Terra) | `craig-core:haiku` @ `low`/`xhigh`/`max` (at `low`/`medium`/`high`) | `low`, `medium`, `high`, `xhigh`, `max` |
| `deepseek-flash` | `deepseek-flash` (V4.1 Flash 1017) | `craig-core:haiku` (at `low`), `craig-core:sonnet` @ `medium` (at `medium`), `craig-core:sonnet` @ `high` (at `high`) | `low`, `medium`, `high` |
| `deepseek-v4-pro` | `deepseek-v4-pro` (V4 Pro 0813); no image input | `craig-core:sonnet` @ `medium` (at `low`), `craig-core:opus` @ `medium` (at `medium`), `craig-core:opus` @ `high` (at `high`) | `low`, `medium`, `high` |

### Effort mechanics

Measured on Claude Code 2.1.306, 2026-10-21, except where dated otherwise.

- **The Agent tool's `effort` parameter** (`low|medium|high|xhigh|max`) reaches the API as `output_config.effort`. Precedence: Agent `effort` > agent frontmatter `effort` > parent session effort. A forgotten parameter silently inherits the parent's effort, which is why CLAUDE.md requires it; craig-core's hooks module enforces it with a `tool.call` hook on the Agent tool (absent in sessions without mods).
- **The Agent `model` parameter accepts only `sonnet|opus|haiku|fable`.** Any other string, including a GPT alias or a full Claude model ID, fails with `InputValidationError`. A non-Claude model therefore needs an agent file whose frontmatter `model:` names it, which is why the `gpt-*` and `deepseek-*` routes are agent files.
- **The Agent `model` alias `fable` resolves to `claude-fable-5-2`** (probe 2026-11-09).
- **`utraque` resolves effort as model-name suffix > body `output_config.effort` > default**, and logs `effort_source` (`suffix|body|default`) beside `effort_requested` and `effort_applied`. Use bare aliases (`sol`, `astra`, `luna`, `terra`) so the Agent parameter decides; a suffixed alias (`sol-high`) would override it.
- **The Codex leg clamps effort to the model's live catalog levels**, and sends it unclamped when the catalog is unavailable. `utraque` has no per-model effort override. Check `effort_applied` in the log line, not the request.
- **Terra's catalog lists `low` through `ultra`** (checked 2026-10-27), so `xhigh` and `max` pass the clamp. The proxy log of 2026-10-27 showed Terra running only at `medium` and `high`; `xhigh` and `max` are catalog-supported but not yet observed.
- **GPT-6.2 Sol passes the `xhigh` clamp:** probes of 2026-11-17 show `effort_requested` xhigh and `effort_applied` xhigh, and the Codex catalog lists `low` through `ultra`.
- **GPT-6.3 Astra passes the clamp at `medium`, `high`, and `xhigh`:** probes of 2026-12-11 through `utraque` 1.3.1 (catalog fetched with Codex client 0.177.1, 13 models) show `effort_requested` equal to `effort_applied` at all three; `low` and `max` were not probed. The catalog lists `low`, `medium`, `high`, `xhigh`, `max`, `ultra`, and `persistent` for `gpt-6.3-astra`, default `medium`.
- **The DeepSeek leg maps** `low`→`low`, `medium`→`high`, `high`→`high`, `xhigh`→`high`, `max`→`max`, because DeepSeek accepts only `low`, `high`, and `max` ([thinking mode](https://api-docs.deepseek.com/guides/thinking_mode)). So `medium` and `high` run identically there, and `xhigh` buys nothing. DeepSeek model names take no suffix.
- **`utraque` translates Claude Code's mid-conversation `tool_addition` and `tool_removal` blocks** for both the GPT and DeepSeek legs: it hoists added tools into the tools list and honors removals.

### Facts that constrain these routes

- **Context windows.** The live Codex catalog (`codex debug models`, checked 2026-11-17) gives every listed GPT model a `max_context_window` of 872,000 tokens (not re-read for GPT-6.3 Astra). Its `context_window` (500,000 for GPT-6.2 Sol, GPT-6.1 Sol, and GPT-6.1 Terra; 272,000 for GPT-6.3 Astra (probe 2026-12-11), GPT-6 Luna, and the rest) is only the Codex CLI's default compaction point, not a backend limit: on 2026-11-17 the subscription backend accepted 450k- and 800k-token prompts on `gpt-6-luna`. Sol and Astra above their defaults are untested. Claude Code compacts GPT routes at `CLAUDE_CODE_MAX_CONTEXT_TOKENS=828000` (872,000 less the 5% margin Codex keeps is 828,400, rounded down to 828,000), set in the `env` block of `~/.claude/settings.json`. OpenAI's API pages list 1,050,000 for all of them (GPT-6.3 Astra: max input 922,000, max output 128,000, knowledge cutoff 2026-05-18). DeepSeek windows are unverified.
- **Long prompts cost more.** On the API, a request with more than 272K input tokens is priced at 2x input and cache rates and 1.5x output for the whole request (model pages for GPT-6 Astra and GPT-6.1 Terra, 2026-11-17). For GPT-6.3 Astra the whole request is $16 in / $0.80 cached / $60 out per 1M above 272,000 input tokens (pricing page, 2026-12-11). OpenAI does not document how this maps to subscription allowance; assume it drains faster above 272k, and keep Astra prompts under that unless the task needs more.
- **Luna on long context.** GPT-6 Luna returned 8/8 exact lookups among 48 near-identical records at 100k, 250k, 450k, and 800k tokens (10 trials through `utraque`, 2026-11-17), matching GPT-6.2 Sol at 250k. The test was too easy to rank models, so reasoning across long inputs is unmeasured. The older poor-recall figure (41.3% on OpenAI's MRCR v2 at 512K–1M) was GPT-5.6 Luna.
- **Route agent files carry the bare model name and no `effort` key.** The Agent `effort` parameter is the only effort setting; confirm what a request ran with from the proxy's per-request log line (`client_model`, `upstream_model`, `effort_source`, `effort_requested`, `effort_applied`).
- **On the DeepSeek leg the model name must be exact** (`deepseek-flash`, `deepseek-v4-pro`; a suffix is rejected).
- **No `ultra` or `persistent` route.** The Agent `effort` enum stops at `max`, and both are catalog levels. Reaching `ultra`, if ever, needs a dedicated agent file whose `model:` is the suffixed name `sol-ultra` (unverified for GPT-6.2 Sol). `persistent` replaces the effort setting on GPT-6.3 Astra (see its section) and has no route.
- **Audio and video input are not reachable through the `gpt-astra` route.** GPT-6.3 Astra accepts them in the API (see its section), but Claude Code's Agent path carries text and images only and `utraque` has no audio or video translation. Adding it to `utraque` is on hold (Craig, 2026-12-11): he does not want an `ffmpeg` transcoding step, and prefers to wait and see whether Anthropic adds audio and video input to its own API. A 2026-12-11 read of the open-source Codex CLI found that it sends inline `input_audio` parts and lists audio as an input for `gpt-6.3-astra`, and found no `video_read` support; neither was probed against the live backend.
- **Bare aliases float to the newest model with that codename:** `astra` → `gpt-6.3-astra` (probe 2026-12-11) and `sol` → `gpt-6.2-sol` (proxy log 2026-11-17); pinned names such as `astra-6.2`, `astra-6`, and `sol-6.1` still route to the older models (`astra-6.2` probed 2026-12-11). The backend withholds new models from older Codex CLI clients, so check `/v1/models` before assuming which model a route runs.
- Do not route to `gpt-5.3-codex-spark` or `codex-auto-review`.

### Proxy availability

These routes work only when `ANTHROPIC_BASE_URL` is `http://127.0.0.1:8317`. The `env` block of `~/.claude/settings.json` sets it for every session on Craig's Mac, with no health check, and a session's `--settings` can override it, so check the environment variable, not `settings.json`. Without it the model name reaches `api.anthropic.com` and is rejected. See `~/.claude/UTRAQUE-SETTINGS-DELTA.md`.

For availability prefer the proxy's own state: `GET /healthz` reports Codex auth, catalog state and model count, transport, and quota, and `GET /v1/models` lists what is routable now (DeepSeek rows only when a DeepSeek key is configured). When the proxy is down, every request of a session routed through it fails, Claude routes included; only a session whose `--settings` points `ANTHROPIC_BASE_URL` back at `https://api.anthropic.com` keeps its Claude routes, and its `gpt-*` and `deepseek-*` routes fail. The GPT leg uses the Codex subscription credential, so fix a stale one with `codex login`, not by rerouting. The DeepSeek leg answers `503` when no prepaid key is configured.

### Tool schemas

`utraque` sends `"strict": false` on every Responses function tool (since utraque 1.1.1+25507e7). Without it the API treats tools as strict and forces GPT models to fill every optional field, so GPT route agents passed `model` and `isolation` on Agent calls and the craig-core hook denied them. If GPT agents start passing optional Agent fields again, check this first. On 2026-11-17, forced tool calls with one required and two optional fields left the optional fields out in 3 of 3 runs on GPT-6.2 Sol; the same probe on GPT-6.3 Astra on 2026-12-11 did too.

## Intelligence-cost snapshot

Artificial Analysis Intelligence Index @ cost per index task, as of 2026-12-11 for the GPT-6.3 Astra row (AA's index version label on that date was v5.0.2; the other rows are recorded as v5.0.1 and were not re-read for the label), 2026-11-17 for the GPT-6.2 Sol row, and 2026-11-09 for the rest (Claude rows and Terra `max` re-confirmed 2026-11-17). `~` marks a chart reading; `—` is unpublished. AA's effort names are its own settings. Cost is metered only on the DeepSeek leg; on the subscription legs these are API-cost comparisons, and their equivalence to subscription quota is unverified.

| Model | low | medium | high | xhigh | max |
|---|---|---|---|---|---|
| Claude Fable 5.2 | 54 @ $3.10 | 56 @ $3.80 | 62 @ $9.08 | 62 @ $14.83 | 65 @ $26.54 |
| Claude Opus 5.5 | 35 @ $0.98 | 48 @ $2.45 | 52 @ $3.46 | 57 @ $6.05 | 59 @ $10.04 |
| Claude Sonnet 5.5 | 26 @ $0.51 | 31 @ $0.78 | 42 @ $1.64 | 50 @ $4.09 | 55 @ $10.02 |
| Claude Haiku 5.5 | 19 @ $0.04 | 25 @ $0.09 | 30 @ $0.16 | 35 @ $0.25 | 36 @ $0.41 |
| GPT-6.2 Sol | 41 @ $0.18 | 53 @ $0.41 | 55 @ $0.56 | 56 @ $0.65 | 57 @ $1.01 |
| GPT-6.3 Astra | 43 @ $0.39 | 57 @ $1.01 | 61 @ $1.95 | 62 @ $2.74 | 64 @ $6.13 |
| GPT-6.1 Terra | 29 @ $0.07 | 38 @ $0.17 | 42 @ $0.26 | 45 @ $0.40 | 51 @ $0.96 |
| GPT-6 Luna | 10 @ $0.01 | 18 @ $0.04 | 21 @ $0.07 | 23 @ $0.10 | 28 @ $0.15 |
| DeepSeek V4.1 Flash 1017 | — | — | — | — | 45 @ $0.26 |
| DeepSeek V4 Pro 0813 | — | — | — | — | ~36 @ ~$0.68 |

- **GPT-6.3 Astra `persistent`** (a level the table has no column for, no route) scores 63 @ $18.53.
- **The DeepSeek rows are v4-era scores,** not rescored on v5.0.1 as of 2026-11-09, so they are not comparable with the rows above.
- **DeepSeek Flash is measured only at `max`,** which the route never runs (the DeepSeek leg sends `low` or `high`), so its capability at the route's efforts is unmeasured.
- **Haiku prices by per-request prompt length:** up to 100k tokens $0.10/$0.50 per 1M input/output; above 100k every category rises 5x. That drives the ROUTING.md rule sending prompts expected to stay under 100k to `craig-core:haiku`. The starting context alone is about 50,000 tokens, and 122 of 235 Haiku sub-agents (2026-11-01 to 2026-12-17) passed 100,000 input tokens in at least one request, so ROUTING.md says to count the starting context and the expected tool output; no failure was tied to this, so the route is unchanged.
- **Haiku's long-context recall is unmeasured**, so prompts above 100k stay on `craig-core:sonnet` @ `medium` until it is measured.
- **No `craig-core:sonnet` @ `xhigh` or @ `max`:** `craig-core:opus` @ `high` (52 @ $3.46) dominates Sonnet xhigh (50 @ $4.09); Sonnet max (55 @ $10.02) is dominated by `craig-core:opus` @ `xhigh` (57 @ $6.05).
- **No `craig-core:opus` @ `max`:** `craig-core:fable` @ `high` (62 @ $9.08) beats Opus max (59 @ $10.04) at lower cost.

### Claude Fable 5.2

Sources: [AA Fable 5.2](https://artificialanalysis.ai/models/releases/claude-fable-5-2), [Anthropic announcement](https://www.anthropic.com/claude-fable-and-mythos-5-2), checked 2026-11-09.

- **Price:** $8 in / $40 out per 1M tokens with a 98% cache discount (Opus 5.5: $4 / $20, 95%). Fast mode is $16 / $80 and up to 2.5x faster. 1M context; text and image in.
- **Output tokens on the index:** low 34.9M, medium 41M, high 85.3M, xhigh 144M, max 275M (Opus 5.5: medium 42.5M, high 56.1M, xhigh 101M, max 218M).
- **Time per index task:** low 6.5, medium 8.3, high 17.7, xhigh 26.3, max 44.1 minutes. Medium is the default effort in Claude apps and Claude Code.
- **Placement:** Fable @ `low` dominates Opus @ `high` (54 vs 52, $3.10 vs $3.46). Fable @ `medium` nearly ties Opus @ `xhigh` (56 vs 57) at about 63% of the cost. Fable @ `high` beats Opus @ `max` at lower cost. Fable @ `xhigh` is dominated by `high` (both 62, 1.6x the cost), so the route drops `xhigh`.
- **Anthropic's claims:** Fable @ `high` matches Opus 5.5's best FrontierCode score (45.3% vs 45.5%) "for roughly half the cost per task"; at `xhigh` it scores 49.1%, the highest of any released model they tested. Anthropic still recommends Opus 5.5 as the daily driver, with Fable for "the most ambitious, open-ended technical work".
- **Why Opus stays the heavy-work default:** Anthropic's recommendation, Fable's latency, and the subscription quota burn relative to Opus is unmeasured (all costs here are API prices).
- **Craig's experience:** Fable reasons more doggedly ("tenacity of thought"), a subjective judgment and the basis for the `low`/`medium` situational row.
- **Craig's experience:** Fable burns subscription quota fast, especially at `high` and above (it uses 85M–275M output tokens on the index at $40 per 1M output).

### GPT-6.3 Astra

Sources, all checked 2026-12-11: [AA model page](https://artificialanalysis.ai/models/gpt-6-3-astra), [AA release article](https://artificialanalysis.ai/articles/gpt-6-3-astra-new-number-two-intelligence), [OpenAI announcement](https://openai.com/index/introducing-gpt-6-3-astra/), [model page](https://developers.openai.com/api/docs/models/gpt-6.3-astra), [pricing](https://developers.openai.com/api/docs/pricing), [guide "Using GPT-6.3"](https://developers.openai.com/api/docs/guides/latest-model), [safety card](https://deploymentsafety.openai.com/gpt-6-3-astra), [persistent reasoning guide](https://developers.openai.com/api/docs/guides/persistent-reasoning). The pages were read through a summarising fetch tool, not a browser. Released 2026-12-11.

- **Index (AA Intelligence Index, label v5.0.2 on 2026-12-11):** low 43, medium 57, high 61, xhigh 62, max 64, persistent 63. AA ranks it #2 of 111 models.
- **Cost per index task:** low $0.39, medium $1.01, high $1.95, xhigh $2.74, max $6.13, persistent $18.53.
- **Output tokens per index task** (AA now shows per-task counts, not index totals): low 3.13k, medium 7.94k, high 14k, xhigh 20.2k, max 44.6k, persistent 83.5k.
- **Time per index task:** 0.9 / 2.2 / 4.0 / 5.5 / 11.7 minutes at low / medium / high / xhigh / max. Output speed is about 56 to 64 tokens per second.
- **Price:** $8 in / $40 out / $0.40 cached in per 1M tokens, cache write $10. Above 272,000 input tokens the whole request is $16 / $0.80 / $60. Context 1,050,000 (max input 922,000), max output 128,000, knowledge cutoff 2026-05-18. Inputs: text, image, audio; text out.
- **Effort levels and persistent reasoning:** the API takes low, medium, high, xhigh, max. Persistent reasoning replaces the effort setting (beta, Responses API, up to 24 hours per turn; in Codex it is a settings switch). OpenAI: on open math problems persistent scores 78.5% against 67.3% at max; on AA's index it scores below max (63 against 64) at 3x the cost.
- **Placement:** Astra @ `medium` (57 @ $1.01) ties Opus @ `xhigh` (57 @ $6.05) at 17% of the API cost. Astra @ `high` (61) passes Opus @ `max` (59). Astra @ `xhigh` (62 @ $2.74) ties Fable @ `high` (62 @ $9.08) at 30% of the API cost. Astra @ `max` (64 @ $6.13) is 1 point under Fable @ `max` (65 @ $26.54) at 23% of the API cost.
- **AA's release article:** Omniscience hallucination rate 64%, up 5 points on the previous Astra (Fable 5.2: 59%); AutomationBench-AA 76%, down 1 point; FrontierCode-AA 2.0 48% at `max`, one point behind Fable 5.2; Terminal-Bench-Science 0.1 83% at `max`.
- **OpenAI's claims:** its benchmark table gives no effort level per row and no baseline for the previous Astra. Rows (GPT-6.3 Astra vs Claude Opus 5.5 vs Claude Fable 5.2): AA index 64.0 @ $6.13 vs 59.1 @ $10.04 vs 64.8 @ $26.54; Terminal-Bench 4.1 67.3% @ $4.40 vs 65.8% @ $14.30 vs 65.8% @ $49.98; FrontierCode-AA 2.0 48.4% @ $7.78 vs 46.9% @ $13.46 vs 48.8% @ $43.37; Vals Index v2.3 71.7% @ $15.94 vs 68.6% @ $24.93 vs 70.4% @ $17.93. Terminal-Bench 4.1 "at one-tenth of Fable's cost per task" (efforts not stated). "At medium effort ... GPT‑6.3 Astra achieves the highest scores and the lowest cost per task across key benchmarks" (competitor efforts not stated). Reviewers preferred its websites over the previous Astra's in "nearly four out of five comparisons" (855 prompts). Serving speed is up 25%. The announcement labels the index v5.0.2 (64.0 @ $6.13).
- **Usage:** "We're increasing GPT-6.3 Astra usage by 3x compared to GPT-6.2 Astra for ChatGPT Plus, Pro, and Business users." Craig's plan is ChatGPT Pro. The sentence does not name Codex, so the effect on Codex quota is unmeasured; the plan is to watch `codex_quota.primary.used_percent` in the proxy's `GET /healthz`.
- **Availability:** rolling out 2026-12-11 in ChatGPT and Codex for Plus, Pro, Business, Edu, and Enterprise; default model in Codex CLI 0.177.3's bundled catalog.
- **Persistence and permission** (matters for briefing): the announcement says Astra "is better at seeing them through" and "We trained GPT-6.3 Astra to be more helpful and better at working through obstacles." The safety card says it "was more persistent when it encountered obstacles", that "when permission was required, GPT-6.3 Astra was also more likely to proceed without asking", and that "it was also more likely to continue past warnings". No official source says whether the earlier stop-early tendency is gone. Only the first half of the safety card was read.
- **Audio and video are new in 6.3 Astra.** API: `input_audio` content blocks (up to 20 minutes per recording, about 600 context tokens per minute, billed as 1,200) and the `video_read` tool with `input_video_reference` (Responses API). The announcement says they roll out "in ChatGPT and Codex", with no Codex detail. Neither is reachable through the `gpt-astra` route today (see Facts that constrain these routes).
- **Visual work:** OpenAI states no visual, 3D, or computer-use score for 6.3 Astra and no comparison with Terra; its Codex models page (https://learn.chatgpt.com/docs/models) still names Terra for visual understanding and computer use, so the Terra visual, 3D, and geometry row is unchanged. Qualitative claim: "more capable at laborious mechanical engineering workflows like converting 3D models to 2D technical drawings". Image input worked through `utraque` on 2026-12-11 (the model named a red test image).
- **Blocker reporting:** unverified for 6.3 Astra. The omitted-obstacle behaviour OpenAI reported for GPT-6.2 Sol (below) has not been checked for it, so still check its reports for unstated blockers.

### GPT-6.2 Sol

Sources: [AA Sol](https://artificialanalysis.ai/models/gpt-6-2-sol), checked 2026-11-17. The [OpenAI announcement](https://openai.com/index/introducing-gpt-6-2-astra-sol/) was read in a browser on 2026-11-17. Released 2026-11-17.

- **Index (AA Intelligence Index v5.0.1):** low 41, medium 53, high 55, xhigh 56, max 57.
- **Price:** $2 in / $10 out per 1M tokens, cached input $0.10 (95% cache discount); Sol keeps GPT-6.1 Sol's token prices. Text and image in; AA lists 1M context (the Codex catalog windows are under Facts that constrain these routes).
- **Output tokens on the index:** low 7.21M, medium 14.6M, high 22.7M, xhigh 33.3M, max 60.9M.
- **Time per index task:** 1.4 / 3.1 / 4.3 / 5.1 / 7.9 minutes at low / medium / high / xhigh / max.
- **Placement:** Sol @ `medium` (53) edges Opus @ `high` (52) at 12% of the API cost. Sol @ `max` ties Opus @ `xhigh` (57).
- **Placement in the routes:** API cost does not predict subscription quota use, so these scores did not change Claude effort assignments; see Subscription quota for the resulting defaults.
- **OpenAI's claims:** the model delivers "better results on demanding tasks with fewer output tokens"; FrontierCode 2.0: Sol "comes within 0.5 points of GPT‑6.2 Astra at about one-fifth the cost (both at max)"; GDPval v2: Sol up 5.3 points on GPT-6.1 Sol; AA-3D Elo: Sol 1,259 against Claude Fable 5.2's 1,271.
- **Availability:** Plus, Pro, Enterprise, and Edu plans in ChatGPT Work and Codex from 2026-11-17.
- **Blocker reporting:** OpenAI reports that in two tests GPT-6.2 Sol and GPT-6.2 Astra "were more likely to omit mentioning obstacles that blocked their work, such as a missing file or unavailable search tool", and that it added Codex instructions that reduce this. Those instructions are not in our harness, so `SUBAGENT-CLAUDE.md` tells every sub-agent to state each blocker and what it left undone; its effect on GPT routes is unmeasured, so still check their reports for unstated blockers.

### GPT-6.1 Terra

Sources: [AA Terra](https://artificialanalysis.ai/models/releases/gpt-6-1-terra), [AA Sol](https://artificialanalysis.ai/models/gpt-6-2-sol), [OpenAI announcement](https://openai.com/index/introducing-gpt-6-1-terra/).

- **Index (AA Intelligence Index v5.0.1):** max 51, xhigh 45, high 42, medium 38, low 29, non-reasoning 31. Non-reasoning is not reachable through the Agent `effort` parameter.
- **Price:** $1 in / $5 out per 1M tokens against Sol's $2 / $10, with a 95% cache discount on both.
- **Token use:** Terra max uses 99.4M output tokens on the index against Sol max's 60.9M; Terra xhigh uses 34.7M against Sol medium's 14.6M. Terra uses more tokens per task despite its faster token speed (about 91 output tokens per second against GPT-6.2 Sol's 71 to 85 from low to max, Artificial Analysis 2026-11-17).
- **Long context:** no published MRCR score for GPT-6.1 Terra; OpenRouter lists AA-LCR 82.3% at high (third-party, 2026-11-17), and GPT-5.6 Terra scored 72.5% on MRCR v2 at 512K–1M against GPT-5.6 Sol's 73.8%. No length restriction on the route.
- **OpenAI's claims at Terra's launch, against GPT-6.1 Sol and GPT-6 Astra, the models then current:** "a fast, efficient model" at an API price 50% below Sol that completes tasks more than 3x faster than Sol and Astra. Strongest at visual reasoning, computer use, and technical drawings to 3D; close to Sol and Astra on MMMU-Pro and Agents' Last Exam (on par with Astra there at medium); Terminal-Bench 4.0 50.3% at max. "For the most complex coding tasks, GPT-6.1 Sol and GPT-6 Astra remain the better choice."
- **Craig's experience:** Sol and Terra are notably good at 3D conceptual and geometry work; Terra is very smart for its cost.

### Terra, Sol, or Astra

- **Sol @ `medium` (53 @ $0.41) outscores Terra @ `xhigh` (45 @ $0.40) at about the same cost and Terra @ `max` (51 @ $0.96) at under half the cost,** so Terra's `xhigh`/`max` are kept only for visual, 3D, and geometry work.
- **Astra @ `max` (64 @ $6.13, 11.7 minutes per task) is kept only for where `xhigh` (62 @ $2.74, 5.5 minutes) fell short.** Astra @ `low` (43 @ $0.39) is dropped because Sol @ `medium` (53 @ $0.41) outscores it at about the same cost. `persistent` (63 @ $18.53) has no route.
- **Sol @ `medium`/`high`** is the alternative leaf route (normal and multi-file work); at `high` it challenges `craig-core:sonnet` @ `high` (the ROUTING.md pairing table is authoritative).
- **Astra** challenges `craig-core:opus` work at `medium`, with `high` as escalation (see Subscription quota), and takes Fable work, design calls, security design and review, escalation, and the hardest work.
- **Observation, no rule change:** Sol @ `max` (57 @ $1.01) and Astra @ `medium` (57 @ $1.01) tie on score and API cost, but Astra takes 2.2 minutes per task against Sol's 7.9, so Astra @ `medium` dominates Sol @ `max` on time.
- **Observation, no rule change:** Sol @ `low` (41 @ $0.18) trails Terra @ `high` (42 @ $0.26) and Sonnet @ `high` (42 @ $1.64) by one point at lower cost; a candidate `gpt-sol` @ `low` row for the next refresh.

### Subscription quota

Craig's observation (2026-11-17): the Codex subscription runs out much faster than the Claude one. API cost per task does not predict subscription quota use, and the conversion is unmeasured. The benchmarks did not change any Claude effort assignment; the quota observation set the defaults: for execution the Claude route wins when both fit, and `gpt-sol` is an alternative for leaf work.

Craig's decision (2026-12-11): OpenAI tripled GPT-6.3 Astra usage on his ChatGPT Pro plan (the plan behind the Codex subscription) and 6.3 Astra costs less per index task at `medium` than 6.2 Astra did, so `craig-core:opus` work at any effort is challenged by `gpt-astra` @ `medium` (57 @ $1.01), with `gpt-astra` @ `high` (61 @ $1.95) as escalation. His words: quota "probably will be fine; if we're burning too fast we can revert to sol". Revert condition: if Codex quota burns too fast, return Opus challenges to `gpt-sol` @ `high` (55 @ $0.56). The 3x statement does not name Codex, so the effect on Codex quota is unmeasured; watch `codex_quota.primary.used_percent` in `GET /healthz`. `craig-core:sonnet` @ `high` work stays challenged by `gpt-sol` @ `high`, and `gpt-astra` stays for Fable work, design calls, security design and review, and escalation.

## Cross-family verification

The pairing rule, the pairing rows for the default proposers with their Claude-only columns, the tiebreak, and the security override live in ROUTING.md; the rows for other proposers are under Rows kept here, above. In addition, when cross-family routes are available:

- `craig-core:sonnet` @ `high` is also an acceptable routine challenger for `gpt-sol` @ `medium`.
- `deepseek-flash` is a fit challenger when metered-cheap is the right price for a second opinion.

### Security routing and refusals

Why ROUTING.md routes security by refusal risk, not topic: security design and review go to the route least likely to refuse (Claude-only: prefer `craig-core:opus` @ `high` or @ `xhigh` over `craig-core:fable` and `craig-core:haiku`, because Fable often answers security work from an older Opus and a Haiku refusal is final), and writing code with a security purpose is ordinary execution routed by the routing table. These routes are preferences, not bans: a refusal moves that task to another family under the after-a-refusal rule. Anthropic re-routes most cybersecurity tasks on Opus and Fable to an older Opus, and higher-risk ones on Sonnet visibly fall back to an older Sonnet, so no Claude route is full-strength for security and a Claude route reviewing GPT's security work may be running the older model. Routine bug finding and fixing in normal development is unaffected, which is why code with a security purpose stays ordinary execution. Fable 5.2 still blocks most cybersecurity tasks and answers them from Opus 4.8 (and biology from Opus 5), with about 55% fewer false-positive blocks than Fable 5.1, and it hands a small set of AI-R&D topics (such as kernel development on some nonstandard accelerators) to Opus 5 transparently. Haiku has no fallback: a cyber-classifier decline returns `stop_reason: "refusal"` and stays declined, so Haiku is a poor first choice for security design, review, or classifier-prone work, and a Haiku refusal moves that task to another route under the after-a-refusal rule. A Claude-only security check is reported as same-family and as possibly run on an older Opus. On 2026-11-18 an orchestrator read the security-routing line as covering every edit in a security task and sent about ten routine code-writing tasks to `gpt-astra` @ `high`, spending Codex quota on leaf work that was not refusal-prone.

Anthropic's and OpenAI's classifiers also over-refuse defensive work on Craig's own systems: sysadmin tasks such as CA certificate repair, and network scans for insecure devices, have drawn refusals from both families. GPT-6.2 Sol launched (2026-11-17) with tighter cybersecurity safeguards that OpenAI says "also restrict some legitimate vulnerability research and security testing workflows", plus increased restrictions on dual-use biological requests; whether GPT-6.3 Astra carries the same safeguards is unverified; OpenAI's reduced-refusal access (its Daybreak program) covers only GPT-6 Astra and is not part of the subscription. DeepSeek filters least; Craig expects it to refuse far less. Hence the ROUTING.md rule: route by refusal risk, not topic; code with a security purpose follows the routing table; prefer `gpt-astra` for security design and review; prefer `deepseek-flash` @ `high` for work that classifiers often block; after a refusal, move that task to another family, DeepSeek last; the refusing family stays in use for other work. Flash rather than `deepseek-v4-pro`, because Flash 1017 is the stronger DeepSeek model (AA index 45 vs 36, both `max`-effort scores, which the route never runs). The leg is a metered third-party API: send only what the task needs, never private keys or credentials. Craig's direction (2026-11-18) is that routing rules are advice, not bans, because a refusal or downgrade is not certain and the after-a-refusal rule handles it.
