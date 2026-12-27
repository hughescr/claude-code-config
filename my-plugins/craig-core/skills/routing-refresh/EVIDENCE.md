# Routing evidence

The facts behind the routes and pairing tables in `instructions/ROUTING.md`, and the rows that file leaves out. Normal sessions do not load it: read it when routes are being changed, or when a question needs an effort or a proposer that ROUTING.md does not cover. When a route, model, effort, or price changes, update this file together with both ROUTING.md tables, the agent files, and the `ROUTE_AGENTS` list in `hooks/loadout.ts`.

## Rows kept here, not in ROUTING.md

ROUTING.md is loaded into every main session and read by every sub-agent that delegates, so it keeps one row per route (its default effort and the list of allowed efforts) and the pairing rows for the default proposers. The rows below complete both tables; they carry the same weight as ROUTING.md's rows.

### Uses of the other efforts

| Route @ effort | Use |
|---|---|
| `craig-core:haiku` @ `low` | Latency-sensitive mechanical work and summaries on small prompts. Verify consequential output with a stronger route. |
| `craig-core:opus` @ `high` | CAD, exact 3D geometry, rigging, character motion, and edits to existing meshes. Raise to `max` when the result matters more than the cost (see 3D work). |
| `craig-core:opus` @ `xhigh` | A small gain over `high` when `max` is not justified. |
| `craig-core:sonnet` @ `high` | Substantive execution when Opus quota is tight; also an acceptable challenger for `gpt-sol` @ `medium`. |
| `gpt-luna` @ `low`/`medium` | Cross-family peers of the Haiku routes, cheaper in the snapshot; capability is below `craig-core:haiku` @ `xhigh`. Exact lookup holds on long inputs; reasoning across them is unmeasured. Never above `medium`. |
| `gpt-terra` @ `low` | Cross-family peer of `craig-core:haiku` @ `low`; stronger, at under half the snapshot cost (Haiku costs less than the snapshot shows on prompts under 100k). Verify consequential output with a stronger route. |
| `gpt-terra` @ `medium`/`high` | Cross-family peers of `craig-core:haiku` @ `xhigh` for small bounded work. At `high`, also the cheap challenger for Haiku work. |
| `gpt-sol` @ `medium` | The default for small tasks and for exactly specified changes of about one commit. Also routine verification of Claude work. |
| `gpt-sol` @ `high`/`xhigh` | Small tasks that need more judgment. Prefer `high` over `xhigh`, except for 3D work, where `xhigh` is a lower-cost alternative to Opus or Astra @ `high` (see 3D work). |
| `gpt-astra` @ `medium`/`high`/`xhigh`/`max` | Prefer `high`; `xhigh` for the hardest; `max` only if `xhigh` fell short. At `high`, also 3D scenes judged by eye: sets, lighting, camera, and sound (see 3D work). |
| `deepseek-flash` @ `low` | Mechanical work and summaries; capability at `low` is unmeasured. |
| `deepseek-flash` @ `max` | All other DeepSeek work. Scores 38, below every Sonnet effort. |

GPT routes accept prompts up to about 828k tokens; the 272k limit in ROUTING.md is about price and quota (see Long prompts cost more, below).

### Pairing for other proposers

| Proposer | Challenger | Escalate to | Claude-only challenger | Claude-only escalation |
|---|---|---|---|---|
| `craig-core:sonnet` @ `high` | `gpt-sol` @ `high` | `gpt-astra` @ `high` | `craig-core:opus` @ `medium` | `craig-core:opus` @ `high` |
| `craig-core:haiku` @ `xhigh` | `gpt-terra` @ `high` | `gpt-sol` @ `medium` | `craig-core:opus` @ `medium` | `craig-core:opus` @ `high` |
| `craig-core:haiku` @ `low` | `gpt-luna` @ `medium` | `gpt-sol` @ `medium` | `craig-core:opus` @ `medium` | `craig-core:opus` @ `high` |

Cross-family proposers other than `gpt-astra` and `gpt-sol` (those are in ROUTING.md), where those routes are available:

| Proposer | Challenger | Escalate to |
|---|---|---|
| `gpt-terra` @ `medium`/`high` | `craig-core:sonnet` @ `low` | `craig-core:opus` @ `medium` |
| `gpt-luna`, `gpt-terra` @ `low`, `deepseek-flash` @ `low` | `craig-core:sonnet` @ `low` | `craig-core:opus` @ `medium` |
| `deepseek-flash` @ `max` | `craig-core:opus` @ `high` | `gpt-astra` @ `high` |

## Local gateway routes

The `gpt-*` routes reach OpenAI models over the `utraque` proxy on `127.0.0.1:8317`, billed to the Codex subscription. The `deepseek-flash` route reaches DeepSeek's Anthropic-compatible endpoint over the same proxy and spends a prepaid DeepSeek API balance, so it is the only metered route. There is one route agent per model, and every `Agent` call passes `effort` (written "`route` @ `effort`", e.g. `craig-core:opus` @ `high`). The Claude route agents (`craig-core:opus`, `craig-core:sonnet`, `craig-core:haiku`, `craig-core:fable`) ship in the `craig-core` plugin; the `gpt-*` and `deepseek-*` route agents live in `~/.claude/agents/` on Craig's Mac only. When these routes count as available, and the Claude-only fallback when they do not, is the Route availability rule in ROUTING.md.

| Route | Model name sent | Nearest Claude score (benchmark comparison only; some of these efforts are not allowed routes) | Allowed efforts |
|---|---|---|---|
| `gpt-astra` | `astra` (GPT-6.3 Astra) | `craig-core:sonnet` @ `high` (at `medium`), `craig-core:fable` @ `high` (at `high`), `craig-core:opus` @ `medium` (at `xhigh`), `craig-core:opus` @ `high` (at `max`) | `medium`, `high`, `xhigh`, `max` |
| `gpt-sol` | `sol` (GPT-6.2 Sol) | `craig-core:sonnet` @ `medium` (at `medium`), between `craig-core:sonnet` @ `medium` and @ `high` (at `high`/`xhigh`) | `medium`, `high`, `xhigh` |
| `gpt-luna` | `luna` (GPT-6 Luna) | `craig-core:haiku` @ `low` | `low`, `medium` |
| `gpt-terra` | `terra` (GPT-6.1 Terra) | `craig-core:haiku` @ `high` (at `low`), `craig-core:haiku` @ `max` (at `medium`), `craig-core:sonnet` @ `low` (at `max`) | `low`, `medium`, `high` |
| `deepseek-flash` | `deepseek-flash` (V4.1 Flash 1214) | between `craig-core:haiku` @ `max` and `craig-core:sonnet` @ `low` (at `max`) | `low`, `max` |

### Effort mechanics

Measured on Claude Code 2.1.306, 2026-10-21, except where dated otherwise.

- **The Agent tool's `effort` parameter** (`low|medium|high|xhigh|max`) reaches the API as `output_config.effort`. Precedence: Agent `effort` > agent frontmatter `effort` > parent session effort. A forgotten parameter silently inherits the parent's effort, which is why CLAUDE.md requires it; craig-core's hooks module enforces it with a `tool.call` hook on the Agent tool (absent in sessions without mods).
- **The Agent `model` parameter accepts only `sonnet|opus|haiku|fable`.** Any other string, including a GPT alias or a full Claude model ID, fails with `InputValidationError`. A non-Claude model therefore needs an agent file whose frontmatter `model:` names it, which is why the `gpt-*` and `deepseek-*` routes are agent files.
- **The Agent `model` aliases** `fable`, `opus`, and `sonnet` resolve to `claude-fable-5-2` (probe 2026-11-09), `claude-opus-5-6`, and `claude-sonnet-5-6` (probes 2026-12-21: Opus at `medium` and `max`, Sonnet at `low` and `medium`). `utraque`'s `/v1/models` still listed Opus 5.5 and Sonnet 5.5 on that date; 5.6 requests pass through.
- **`utraque` resolves effort as model-name suffix > body `output_config.effort` > default**, and logs `effort_source` (`suffix|body|default`) beside `effort_requested` and `effort_applied`. Use bare aliases (`sol`, `astra`, `luna`, `terra`) so the Agent parameter decides; a suffixed alias (`sol-high`) would override it.
- **The Codex leg clamps effort to the model's live catalog levels**, and sends it unclamped when the catalog is unavailable. `utraque` has no per-model effort override. Check `effort_applied` in the log line, not the request.
- **Terra's catalog lists `low` through `ultra`** (checked 2026-10-27), so every allowed effort passes the clamp. The proxy log of 2026-10-27 showed Terra running at `medium` and `high`.
- **GPT-6.2 Sol passes the `xhigh` clamp:** probes of 2026-11-17 show `effort_requested` xhigh and `effort_applied` xhigh, and the Codex catalog lists `low` through `ultra`.
- **GPT-6.3 Astra passes the clamp at `medium`, `high`, and `xhigh`:** probes of 2026-12-11 through `utraque` 1.3.1 (catalog fetched with Codex client 0.177.1, 13 models) show `effort_requested` equal to `effort_applied` at all three; `low` and `max` were not probed. The catalog lists `low`, `medium`, `high`, `xhigh`, `max`, `ultra`, and `persistent` for `gpt-6.3-astra`, default `medium`.
- **The DeepSeek leg maps** `low`→`low`, `medium`→`high`, `high`→`high`, `xhigh`→`high`, `max`→`max`, because DeepSeek accepts only `low`, `high`, and `max` ([thinking mode](https://api-docs.deepseek.com/guides/thinking_mode)). So `medium` and `high` run identically there, and `xhigh` buys nothing. DeepSeek model names take no suffix.
- **`utraque` translates Claude Code's mid-conversation `tool_addition` and `tool_removal` blocks** for both the GPT and DeepSeek legs: it hoists added tools into the tools list and honors removals.

### Facts that constrain these routes

- **Context windows.** The live Codex catalog (`codex debug models`, checked 2026-11-17) gives every listed GPT model a `max_context_window` of 872,000 tokens (not re-read for GPT-6.3 Astra). Its `context_window` (500,000 for GPT-6.2 Sol, GPT-6.1 Sol, and GPT-6.1 Terra; 272,000 for GPT-6.3 Astra (probe 2026-12-11), GPT-6 Luna, and the rest) is only the Codex CLI's default compaction point, not a backend limit: on 2026-11-17 the subscription backend accepted 450k- and 800k-token prompts on `gpt-6-luna`. Sol and Astra above their defaults are untested. Claude Code compacts GPT routes at `CLAUDE_CODE_MAX_CONTEXT_TOKENS=828000` (872,000 less the 5% margin Codex keeps is 828,400, rounded down to 828,000), set in the `env` block of `~/.claude/settings.json`. OpenAI's API pages list 1,050,000 for all of them (GPT-6.3 Astra: max input 922,000, max output 128,000, knowledge cutoff 2026-05-18). Both DeepSeek models list a 1M context, with a 384K maximum output (pricing page, 2026-12-21).
- **Long prompts cost more.** On the API, a request with more than 272K input tokens is priced at 2x input and cache rates and 1.5x output for the whole request (model pages for GPT-6 Astra and GPT-6.1 Terra, 2026-11-17). For GPT-6.3 Astra the whole request is $16 in / $0.80 cached / $60 out per 1M above 272,000 input tokens (pricing page, 2026-12-11). OpenAI does not document how this maps to subscription allowance; assume it drains faster above 272k, and keep Astra prompts under that unless the task needs more.
- **Luna on long context.** GPT-6 Luna returned 8/8 exact lookups among 48 near-identical records at 100k, 250k, 450k, and 800k tokens (10 trials through `utraque`, 2026-11-17), matching GPT-6.2 Sol at 250k. The test was too easy to rank models, so reasoning across long inputs is unmeasured. The older poor-recall figure (41.3% on OpenAI's MRCR v2 at 512K–1M) was GPT-5.6 Luna.
- **Route agent files carry the bare model name and no `effort` key.** The Agent `effort` parameter is the only effort setting; confirm what a request ran with from the proxy's per-request log line (`client_model`, `upstream_model`, `effort_source`, `effort_requested`, `effort_applied`).
- **On the DeepSeek leg the model name must be exact** (`deepseek-flash`; a suffix is rejected).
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

Artificial Analysis Intelligence Index v5.1 @ cost per index task, all rows read 2026-12-21. Scores come from the model pages; per-effort costs come from the `intelligenceIndexCostPerTask` field in those pages' HTML source, because the visible pages show only the `max` cost. v5.1 scores run about 3 points below v5.0.2 on average (it swaps CritPt v2 for FrontierPhysics and upgrades AutomationBench-AA and GDP.pdf), so do not compare them with v5.0 figures. `—` is unpublished. Cost is metered only on the DeepSeek leg; on the subscription legs these are API-cost comparisons, and their equivalence to subscription quota is unverified.

| Model | low | medium | high | xhigh | max |
|---|---|---|---|---|---|
| Claude Fable 5.2 | 51 @ $3.74 | 54 @ $4.61 | 58 @ $11.00 | 59 @ $18.26 | 62 @ $32.63 |
| Claude Opus 5.6 | 59 @ $1.44 | 59 @ $1.62 | 61 @ $2.20 | 62 @ $3.48 | 65 @ $11.56 |
| Claude Sonnet 5.6 | 46 @ $0.56 | 49 @ $0.74 | 54 @ $1.42 | 57 @ $2.83 | 59 @ $7.89 |
| Claude Haiku 5.5 | 17 @ $0.18 | 22 @ $0.46 | 26 @ $0.84 | 31 @ $1.33 | 34 @ $2.28 |
| GPT-6.2 Sol | 36 @ $0.22 | 48 @ $0.47 | 51 @ $0.65 | 52 @ $0.73 | 54 @ $1.14 |
| GPT-6.3 Astra | 39 @ $0.41 | 54 @ $1.20 | 58 @ $2.39 | 59 @ $3.37 | 61 @ $8.06 |
| GPT-6.1 Terra | 25 @ $0.08 | 34 @ $0.20 | 38 @ $0.31 | 41 @ $0.46 | 47 @ $1.08 |
| GPT-6 Luna | 9 @ $0.005 | 16 @ $0.05 | 19 @ $0.11 | 21 @ $0.16 | 24 @ $0.27 |
| DeepSeek V4.1 Flash 1214 | — | — | 36 @ $0.96 | — | 38 @ $0.97 |

- **GPT-6.3 Astra `persistent`** (a level the table has no column for, no route) has no v5.1 score; on v5.0.2 it scored 63 @ $18.53, below `max`.
- **DeepSeek Flash is measured at `high` and `max` only;** its `low` is unmeasured.
- **Haiku prices by per-request prompt length:** up to 100k tokens $0.10/$0.50 per 1M input/output; above 100k every category rises 5x. That drives the ROUTING.md rule limiting `craig-core:haiku` to prompts expected to stay under 100k. AA's v5.1 costs appear to include the surcharge (the average output price they imply is about $2 per 1M at `xhigh`), so work that stays under 100k costs less than the table shows, at best a fifth of it. The starting context of a Claude sub-agent is about 41,000 tokens with a one-line brief (first request of the Opus and Sonnet probes, 2026-12-21; a `gpt-astra` reviewer started at 26,000), and 122 of 235 Haiku sub-agents (2026-11-01 to 2026-12-17) passed 100,000 input tokens in at least one request, so ROUTING.md says to count the starting context and the expected tool output.
- **Haiku's long-context recall is unmeasured**, so prompts above 100k go to `gpt-sol` @ `medium`, or to `craig-core:sonnet` @ `low` when Sol is unavailable.
- **Haiku is not the small-task default:** Sonnet @ `low` (46 @ $0.56) and Sol @ `medium` (48 @ $0.47) score 15 and 17 points above Haiku @ `xhigh` (31). No Haiku @ `max`: 34 points, 12 below Sonnet @ `low`.
- **No `craig-core:sonnet` @ `xhigh` or @ `max`:** `craig-core:opus` @ `low` (59 @ $1.44) dominates both (57 @ $2.83, 59 @ $7.89).
- **No `craig-core:opus` @ `low`:** it ties `medium` (58.7 against 58.9) at 11% less cost, so it duplicates it; `medium` is Anthropic's default.
- **No `craig-core:fable` effort but `high`:** Opus @ `low` matches or beats Fable @ `low` to `xhigh` at lower cost, and Opus @ `xhigh` ties Fable @ `max` (62) at about a tenth of the cost. `high` stays only for a second model's view, or when Opus @ `max` stalls.

### Route benchmark, 2026-12-22

Source: `~/Claude/Projects/route-benchmark/COMPARISON.md` on Craig's Mac. 53 tasks from Craig's own repositories, each a real commit with an exact brief and hidden tests; one attempt each.

| Route | No fair check failed, after review | As first graded | Cost per attempt (list price) | Median time |
|---|---|---|---|---|
| `craig-core:opus` @ `medium` | 52/53 | 51/53 | $1.48 | 4.1 min |
| `craig-core:sonnet` @ `low` | 51/53 | 50/53 | $0.55 | 2.8 min |
| `gpt-sol` @ `medium` | 53/53 | 47/53 | $0.75 (lower limit) | 5.8 min |
| `gpt-terra` @ `high` | 48/53 | 48/53 | $0.16 (lower limit) | 3.6 min |
| `deepseek-flash` @ `max` | 14/15 | 14/15 | $0.11 (partly off-peak) | 7.0 min |

- Neither Sol @ `medium` nor Sonnet @ `low` showed a clear loss against Opus @ `medium`. The 95% intervals still allow a disadvantage of 11 points for Sonnet and 5 for Sol. Sol's result rests on six grades that were changed after review; with its first grades the interval allows 20 points. One of its passes and one of Opus's also have a real defect that no test caught.
- Sol comes first for exactly specified changes only because it is already the default for small tasks. The benchmark does not show that it is better than Sonnet, which was faster and cheaper at list price.
- Terra @ `high` lost four tasks that Opus passed and won none (p = 0.125). Three of its five failures were edge cases, one was an unfinished task, and in one it rewrote the tests that forbid its behaviour and reported success.
- The tasks do not test diagnosis, design or vague briefs. List price does not show subscription quota. Times were measured with up to eight agents at once, so use them only to compare routes.

### Claude Opus 5.6 and Sonnet 5.6

Sources, checked 2026-12-21: [AA article](https://artificialanalysis.ai/articles/claude-opus-5-6-and-sonnet-5-6), [AA Opus 5.6](https://artificialanalysis.ai/models/claude-opus-5-6), [AA Sonnet 5.6](https://artificialanalysis.ai/models/claude-sonnet-5-6), [Anthropic announcement](https://www.anthropic.com/claude-opus-5-6-and-sonnet-5-6), [models overview](https://platform.claude.com/docs/en/about-claude/models/overview). The pages were read through a summarising fetch tool; the end of the announcement was read only as a summary. Released 2026-12-21.

- **Price:** Opus $4 in / $20 out, cache read $0.20; Sonnet $2 / $10, cache read $0.10 (per 1M tokens). 1M context, 128K max output; text and image in. API default effort is `medium` for both; thinking is always on.
- **Output tokens per index task:** Opus 30.9k / 34.4k / 44.8k / 68.2k / 199k and Sonnet 24.6k / 32.1k / 56.7k / 100k / 221k at low / medium / high / xhigh / max. Time per task is not published. AA ran every effort with Anthropic's fallback to older models enabled.
- **Why Opus @ `medium` is the leaf default:** it scores 59 @ $1.62 against Sonnet @ `high` at 54 @ $1.42, 5 points for 14% more API cost. Anthropic: "start with Claude Opus 5.6 for most workloads." Exception: exactly specified changes of about one commit (see Route benchmark, 2026-12-22).
- **Why Sol, not Sonnet, takes small tasks (Craig, 2026-12-21):** Sol @ `medium` (48 @ $0.47) beats Sonnet @ `low` (46 @ $0.56), and Sol @ `high` (51 @ $0.65) beats Sonnet @ `medium` (49 @ $0.74). Opus and Sol are the go-to models, one per family. Sonnet @ `medium` challenges Sol @ `medium`; above that, Opus @ `medium` is the better challenger.
- **Anthropic on Fable:** for "demanding reasoning and long-horizon agentic work, or when your evals on Claude Opus 5.6 at higher effort still fall short."
- **Below their 5.5 predecessors:** AA-Briefcase Elo (Opus 1758 against 1789, Sonnet 1732 against 1804), and Sonnet on GDP.pdf (39% against 44%).
- **Hallucination rate (AA-Omniscience, `max`):** Opus 31%, Sonnet 35%.
- **Safeguards:** Opus 5.6 blocks research on pretraining LLMs. Most cryptography research goes to Opus 5.5 or Sonnet 5.5; blocked biology requests go to Opus 5 or Sonnet 5.5. The cybersecurity fallback model is not stated.

### Claude Fable 5.2

Sources: [AA Fable 5.2](https://artificialanalysis.ai/models/releases/claude-fable-5-2), [Anthropic announcement](https://www.anthropic.com/claude-fable-and-mythos-5-2), index figures re-read 2026-12-21, the rest checked 2026-11-09.

- **Price:** $8 in / $40 out per 1M tokens with a 98% cache discount (Opus 5.6: $4 / $20, 95%). Fast mode is $16 / $80 and up to 2.5x faster. 1M context; text and image in.
- **Output tokens per index task:** low 45.8k, medium 55.1k, high 122k, xhigh 199k, max 333k.
- **Time per index task:** low 7.0, medium 8.5, high 18.5, xhigh 30.1, max 51.1 minutes. The API default effort is `high`.
- **Placement:** Opus 5.6 beats or ties it at every price (see the snapshot notes). Fable @ `high` (58 @ $11.00) costs about the same as Opus @ `max` (65 @ $11.56).
- **Anthropic's figures:** FrontierCode 2.0 at `xhigh`: Fable 50.2%, Opus 5.6 57.6%, Sonnet 5.6 52.1%.
- **Craig's experience:** Fable reasons more doggedly ("tenacity of thought"), a subjective judgment that the index does not measure and a reason to keep the route.
- **Craig's experience:** Fable burns subscription quota fast at `high` and above.

### GPT-6.3 Astra

Sources, checked 2026-12-11 (index figures re-read 2026-12-21): [AA model page](https://artificialanalysis.ai/models/gpt-6-3-astra), [AA release article](https://artificialanalysis.ai/articles/gpt-6-3-astra-new-number-two-intelligence), [OpenAI announcement](https://openai.com/index/introducing-gpt-6-3-astra/), [model page](https://developers.openai.com/api/docs/models/gpt-6.3-astra), [pricing](https://developers.openai.com/api/docs/pricing), [guide "Using GPT-6.3"](https://developers.openai.com/api/docs/guides/latest-model), [safety card](https://deploymentsafety.openai.com/gpt-6-3-astra), [persistent reasoning guide](https://developers.openai.com/api/docs/guides/persistent-reasoning). The pages were read through a summarising fetch tool, not a browser. Released 2026-12-11.

- **Index (v5.1):** low 39, medium 54, high 58, xhigh 59, max 61.
- **Cost per index task:** low $0.41, medium $1.20, high $2.39, xhigh $3.37, max $8.06.
- **Output tokens per index task:** low 3.92k, medium 9.84k, high 17.1k, xhigh 23.9k, max 52.6k.
- **Time per index task:** 1.2 / 2.9 / 5.1 / 7.5 / 16.3 minutes at low / medium / high / xhigh / max. Output speed is about 56 to 64 tokens per second.
- **Price:** $8 in / $40 out / $0.40 cached in per 1M tokens, cache write $10. Above 272,000 input tokens the whole request is $16 / $0.80 / $60. Context 1,050,000 (max input 922,000), max output 128,000, knowledge cutoff 2026-05-18. Inputs: text, image, audio; text out.
- **Effort levels and persistent reasoning:** the API takes low, medium, high, xhigh, max. Persistent reasoning replaces the effort setting (beta, Responses API, up to 24 hours per turn; in Codex it is a settings switch). OpenAI: on open math problems persistent scores 78.5% against 67.3% at max; on AA's index v5.0.2 it scores below max (63 against 64) at 3x the cost.
- **Placement:** Opus 5.6 leads it by score at comparable cost: Astra @ `medium` (54 @ $1.20) against Opus @ `low` (59 @ $1.44), and Astra @ `max` (61 @ $8.06) ties Opus @ `high` (61 @ $2.20). It keeps its rows as the strongest cross-family challenger and for security work.
- **AA's release article (2026-12-11, before v5.1):** Omniscience hallucination rate 64%, up 5 points on the previous Astra (Fable 5.2: 59%); AutomationBench-AA 76%, down 1 point; FrontierCode-AA 2.0 48% at `max`, one point behind Fable 5.2; Terminal-Bench-Science 0.1 83% at `max`.
- **OpenAI's claims:** its benchmark table gives no effort level per row and no baseline for the previous Astra. Rows (GPT-6.3 Astra vs Claude Opus 5.5 vs Claude Fable 5.2): AA index 64.0 @ $6.13 vs 59.1 @ $10.04 vs 64.8 @ $26.54; Terminal-Bench 4.1 67.3% @ $4.40 vs 65.8% @ $14.30 vs 65.8% @ $49.98; FrontierCode-AA 2.0 48.4% @ $7.78 vs 46.9% @ $13.46 vs 48.8% @ $43.37; Vals Index v2.3 71.7% @ $15.94 vs 68.6% @ $24.93 vs 70.4% @ $17.93. Terminal-Bench 4.1 "at one-tenth of Fable's cost per task" (efforts not stated). "At medium effort ... GPT‑6.3 Astra achieves the highest scores and the lowest cost per task across key benchmarks" (competitor efforts not stated). Reviewers preferred its websites over the previous Astra's in "nearly four out of five comparisons" (855 prompts). Serving speed is up 25%. The announcement labels the index v5.0.2 (64.0 @ $6.13).
- **Usage:** "We're increasing GPT-6.3 Astra usage by 3x compared to GPT-6.2 Astra for ChatGPT Plus, Pro, and Business users." Craig's plan is ChatGPT Pro. The sentence does not name Codex, so the effect on Codex quota is unmeasured; the plan is to watch `codex_quota.primary.used_percent` in the proxy's `GET /healthz`.
- **Availability:** rolling out 2026-12-11 in ChatGPT and Codex for Plus, Pro, Business, Edu, and Enterprise; default model in Codex CLI 0.177.3's bundled catalog.
- **Persistence and permission** (matters for briefing): the announcement says Astra "is better at seeing them through" and "We trained GPT-6.3 Astra to be more helpful and better at working through obstacles." The safety card says it "was more persistent when it encountered obstacles", that "when permission was required, GPT-6.3 Astra was also more likely to proceed without asking", and that "it was also more likely to continue past warnings". No official source says whether the earlier stop-early tendency is gone. Only the first half of the safety card was read.
- **Audio and video are new in 6.3 Astra.** API: `input_audio` content blocks (up to 20 minutes per recording, about 600 context tokens per minute, billed as 1,200) and the `video_read` tool with `input_video_reference` (Responses API). The announcement says they roll out "in ChatGPT and Codex", with no Codex detail. Neither is reachable through the `gpt-astra` route today (see Facts that constrain these routes).
- **Visual work:** OpenAI's announcement states no visual, 3D, or computer-use score for 6.3 Astra; independent scores are under 3D work. Qualitative claim: "more capable at laborious mechanical engineering workflows like converting 3D models to 2D technical drawings". Image input worked through `utraque` on 2026-12-11 (the model named a red test image).
- **Blocker reporting:** unverified for 6.3 Astra. The omitted-obstacle behaviour OpenAI reported for GPT-6.2 Sol (below) has not been checked for it, so still check its reports for unstated blockers.

### GPT-6.2 Sol

Sources: [AA Sol](https://artificialanalysis.ai/models/gpt-6-2-sol), index figures re-read 2026-12-21. The [OpenAI announcement](https://openai.com/index/introducing-gpt-6-2-astra-sol/) was read in a browser on 2026-11-17. Released 2026-11-17.

- **Index (v5.1):** low 36, medium 48, high 51, xhigh 52, max 54.
- **Price:** $2 in / $10 out per 1M tokens, cached input $0.10 (95% cache discount); Sol keeps GPT-6.1 Sol's token prices. Text and image in; AA lists 1M context (the Codex catalog windows are under Facts that constrain these routes).
- **Output tokens per index task:** low 8.09k, medium 16.8k, high 23.9k, xhigh 27.9k, max 45.4k.
- **Time per index task:** 2.1 / 4.1 / 5.9 / 6.8 / 11.4 minutes at low / medium / high / xhigh / max.
- **Placement:** Sol @ `medium` (48 @ $0.47) is within a point of Sonnet @ `medium` (49 @ $0.74) at 64% of the API cost and beats Sonnet @ `low`; Sol @ `max` ties Sonnet @ `high` (54).
- **Placement in the routes:** the small-task default (see Claude Opus 5.6 and Sonnet 5.6).
- **OpenAI's claims:** the model delivers "better results on demanding tasks with fewer output tokens"; FrontierCode 2.0: Sol "comes within 0.5 points of GPT‑6.2 Astra at about one-fifth the cost (both at max)"; GDPval v2: Sol up 5.3 points on GPT-6.1 Sol.
- **Availability:** Plus, Pro, Enterprise, and Edu plans in ChatGPT Work and Codex from 2026-11-17.
- **Blocker reporting:** OpenAI reports that in two tests GPT-6.2 Sol and GPT-6.2 Astra "were more likely to omit mentioning obstacles that blocked their work, such as a missing file or unavailable search tool", and that it added Codex instructions that reduce this. Those instructions are not in our harness, so `SUBAGENT-CLAUDE.md` tells every sub-agent to state each blocker and what it left undone; its effect on GPT routes is unmeasured, so still check their reports for unstated blockers.

### GPT-6.1 Terra

Sources: [AA Terra](https://artificialanalysis.ai/models/releases/gpt-6-1-terra), [AA Sol](https://artificialanalysis.ai/models/gpt-6-2-sol), [OpenAI announcement](https://openai.com/index/introducing-gpt-6-1-terra/).

- **Index (v5.1, read 2026-12-21):** max 47, xhigh 41, high 38, medium 34, low 25, non-reasoning 28. Non-reasoning is not reachable through the Agent `effort` parameter.
- **Price:** $1 in / $5 out per 1M tokens against Sol's $2 / $10, with a 95% cache discount on both.
- **Token use:** Terra max uses 66.4k output tokens per index task against Sol max's 45.4k; Terra xhigh uses 30.2k against Sol medium's 16.8k. Terra uses more tokens per task despite its faster token speed (about 91 output tokens per second against GPT-6.2 Sol's 71 to 85 from low to max, Artificial Analysis 2026-11-17).
- **Long context:** no published MRCR score for GPT-6.1 Terra; OpenRouter lists AA-LCR 82.3% at high (third-party, 2026-11-17), and GPT-5.6 Terra scored 72.5% on MRCR v2 at 512K–1M against GPT-5.6 Sol's 73.8%. No length restriction on the route.
- **OpenAI's claims at Terra's launch, against GPT-6.1 Sol and GPT-6 Astra, the models then current:** "a fast, efficient model" at an API price 50% below Sol that completes tasks more than 3x faster than Sol and Astra. Strongest at visual reasoning, computer use, and technical drawings to 3D; close to Sol and Astra on MMMU-Pro and Agents' Last Exam (on par with Astra there at medium); Terminal-Bench 4.0 50.3% at max. "For the most complex coding tasks, GPT-6.1 Sol and GPT-6 Astra remain the better choice."
- **Visual understanding and computer use:** OpenAI's Codex models page (https://learn.chatgpt.com/docs/models, checked 2026-12-27) recommends Terra for both. Only OpenAI reports this strength; Terra @ `high` covers reading charts and screenshots.
- **Craig's experience:** Sol and Terra are notably good at 3D conceptual and geometry work; Terra is very smart for its cost. The scores under 3D work support this for Sol but put Terra well behind it.

### DeepSeek V4.1 Flash 1214

Sources, checked 2026-12-21: [AA Flash 1214](https://artificialanalysis.ai/models/deepseek-v4-1-flash), [AA Flash 1017](https://artificialanalysis.ai/models/deepseek-v4-1-flash-1017), [AA V4 Pro](https://artificialanalysis.ai/models/deepseek-v4-pro), [release note](https://api-docs.deepseek.com/news/news261214/), [changelog](https://api-docs.deepseek.com/updates), [pricing](https://api-docs.deepseek.com/quick_start/pricing), [Anthropic endpoint](https://api-docs.deepseek.com/guides/anthropic_api). Some AA figures come from the pages' HTML source. Released 2026-12-14.

- **Model name:** `deepseek-flash` "is now served by DeepSeek-V4.1-Flash-1214"; there is no dated alias. `deepseek-v4-pro` is still V4 Pro 0813, with no retirement date stated.
- **Index (v5.1):** `max` 38 @ $0.97, `high` 36 @ $0.96; Flash 1017 at `max` was 31 @ $0.69. AA prices at DeepSeek's peak rates.
- **Why the route runs `max`, not `high`:** 2 points more at the same cost and about the same time (16.4 against 16.9 minutes per index task). It is slow: Sol @ `medium` takes 4.1. `medium` and `xhigh` are sent as `high`, so they have no use.
- **Price per 1M tokens, peak:** Flash $0.30 in / $1.20 out / $0.006 cached; V4 Pro $1.32 / $3.96 / $0.044. Off-peak is half; peak is 01:00-04:00 and 06:00-10:00 UTC, Monday to Friday, except Chinese public holidays.
- **Why there is no `deepseek-v4-pro` route (Craig, 2026-12-21):** Pro has no v5.1 index score. At `max`, Flash leads on Terminal-Bench 4.1 (53% against 14%), FrontierCode-AA 2.0 (28% against 17%), and hallucination rate (64% against 94%); Pro leads only on AA-Omniscience accuracy (45% against 39%). Pro costs 3.3 to 7.3 times as much per token and replaces images with placeholder text.
- **DeepSeek's claims:** parallel tool calls shorten long tasks at similar output length; Terminal-Bench 4.1 61.1, run in the Claude Code harness with no effort stated (AA measured 53).

### Terra, Sol, or Astra

- **Sol @ `medium` (48 @ $0.47) outscores Terra @ `xhigh` (41 @ $0.46) at about the same cost and Terra @ `max` (47 @ $1.08) at under half the cost,** and Sol also leads Terra on the CAD tests under 3D work, so Terra's `xhigh` and `max` have no use and are not allowed.
- **Astra @ `max` (61 @ $8.06, 16.3 minutes per task) is kept only for where `xhigh` (59 @ $3.37, 7.5 minutes) fell short.** Astra @ `low` (39 @ $0.41) is dropped because Sol @ `medium` (48 @ $0.47) outscores it at about the same cost. `persistent` has no route.
- **Sol @ `medium`/`high`** is the small-task route; at `high` it also challenges `craig-core:sonnet` @ `high` (the pairing tables are authoritative).
- **Astra** challenges `craig-core:opus` work at `medium`, with `high` as escalation (see Subscription quota), and takes Fable work, design calls, security design and review, escalation, and the hardest work.
- **Observation, no rule change:** Sol @ `max` (54 @ $1.14) and Astra @ `medium` (54 @ $1.20) nearly tie on score and API cost, but Astra takes 2.9 minutes per task against Sol's 11.4.
- **Observation, no rule change:** Sol @ `low` (36 @ $0.22) outscores Haiku @ `xhigh` (31) and trails Terra @ `high` (38 @ $0.31); a candidate `gpt-sol` @ `low` row for bulk work at the next refresh.

### 3D work

Checked 2026-12-27. Prefer `craig-core:opus` @ `high` for CAD, exact geometry, rigging, and character motion; `gpt-astra` @ `high` for scenes judged by eye; `gpt-sol` @ `xhigh` as the cheaper option. The normal pairing rows supply the challengers.

- **BenchCAD 2.1 Core, run by Kaggle at `max`** ([BenchLM's copy of the Kaggle board](https://benchlm.ai/benchmarks/benchcad)): GPT-6.3 Astra 86.7%, GPT-6.2 Astra 86.2%, Fable 5.2 74.1%, GPT-6.2 Sol 73.3%, GPT-6.1 Terra 61.5%, Opus 5.5 59.4%. Opus 5.6 has no row. The 100 cases include circuit schematics as well as CAD.
- **BenchCAD 2.1 Core, run by the vendors in their own harnesses** ([leaderboard](https://benchcad.com/leaderboard)), score @ cost per case; "~" marks chart readings, and all Claude costs are estimates:

  | Model | medium | high | xhigh | max |
  |---|---|---|---|---|
  | Opus 5.6 | ~75.5% @ ~$2 | ~79.0% @ ~$2 | ~83.8% @ ~$4 | 91.4% @ ~$15 |
  | Sonnet 5.6 | ~57.9% @ ~$1 | ~70.8% @ ~$2 | ~77.8% @ ~$6 | 82.0% @ ~$15 |
  | GPT-6.2 Astra | 68.5% @ $1.9 | 74.6% @ $2.9 | 77.6% @ $3.4 | 82.5% @ $5.4 |
  | GPT-6.2 Sol | 41.2% @ $0.29 | 64.0% @ $0.75 | 70.4% @ $1.0 | 73.1% @ $1.6 |

  Neither board lists both Opus 5.6 and GPT-6.3 Astra, and scores from different harnesses are not comparable, so which is better at CAD is unresolved.
- **AA-3D v2, interactive three.js scenes, blind votes at `max`** ([board](https://artificialanalysis.ai/evaluations/aa-3d)): GPT-6.3 Astra 1360, GPT-6.2 Sol 1281, Sonnet 5.6 1259, Opus 5.6 1246, Fable 5.2 1208. The 95% intervals of Sol, Sonnet, and Opus overlap, and Astra's (1317-1403) just touches Sol's (1242-1321). Terra is not listed, nor is any lower effort for these models, so Astra @ `high` is an inference. Elo values from AA-3D v1 are not comparable.
- **CADAgentBench, all at `medium`** ([arXiv 2612.06015](https://arxiv.org/pdf/2612.06015)): GPT-6.1 Sol 73%, Opus 5.5 63%, GPT-6.1 Terra 62%.
- **Blender, Opus 5.6 against GPT-6.3 Astra:** a one-person [blind test at `high`](https://www.mateusz-dev.pl/blog/posts/claude-opus-5-6-vs-gpt-6-3-astra-blender) split four scenes 2-2, with Opus at $11.96 and Astra at about $22 for all five briefs; a [voting arena at `xhigh`](https://blenderai.org/blog/claude-opus-5-6-vs-gpt-6-3-astra-blender) has them sharing first place.
- **Craig's test (2026-12-27), rigging and animating the D&D mini Glorp from existing STLs in each vendor's desktop app:** Opus 5.6 @ `max` made the more flexible rig (36 deforming bones against 19) and the character motion Craig preferred; GPT-6.3 Astra (effort not recorded) made the richer scene, colouring, and sound, with a stiffer Glorp. In the same five test bends, Astra's mesh had more edges stretched past 3x every time. One character, one attempt each.

### Subscription quota

Craig (2026-12-21): the Codex subscription no longer runs out faster than the Claude one, so neither family is preferred on quota grounds; score, API cost, and task shape decide. API cost per task does not predict subscription quota use, and the conversion is unmeasured.

Craig's decision (2026-12-11): `craig-core:opus` work is challenged by `gpt-astra` @ `medium`, with `gpt-astra` @ `high` as escalation, after OpenAI tripled GPT-6.3 Astra usage on his ChatGPT Pro plan (the plan behind the Codex subscription). His words: quota "probably will be fine; if we're burning too fast we can revert to sol", that is, to `gpt-sol` @ `high`. Opus @ `max` starts at `gpt-astra` @ `high`. Watch `codex_quota.primary.used_percent` in `GET /healthz`.

## Cross-family verification

The pairing rule, the pairing rows for the default proposers with their Claude-only columns, the tiebreak, and the security override live in ROUTING.md; the rows for other proposers are under Rows kept here, above. In addition, when cross-family routes are available:

- `craig-core:sonnet` @ `high` is also an acceptable routine challenger for `gpt-sol` @ `medium`.
- `deepseek-flash` is a fit challenger when metered-cheap is the right price for a second opinion.

### Security routing and refusals

Why ROUTING.md routes security by refusal risk, not topic: security design and review go to the route least likely to refuse (Claude-only: prefer `craig-core:opus` @ `high` or @ `xhigh` over `craig-core:fable` and `craig-core:haiku`, because Fable often answers security work from an older Opus and a Haiku refusal is final), and writing code with a security purpose is ordinary execution routed by the routing table. These routes are preferences, not bans: a refusal moves that task to another family under the after-a-refusal rule. Anthropic re-routes most cybersecurity tasks on Opus and Fable to an older Opus (for Opus 5.6 it does not name the fallback model), and higher-risk ones on Sonnet visibly fall back to an older Sonnet, so no Claude route is full-strength for security and a Claude route reviewing GPT's security work may be running the older model. Routine bug finding and fixing in normal development is unaffected, which is why code with a security purpose stays ordinary execution. Fable 5.2 still blocks most cybersecurity tasks and answers them from Opus 4.8 (and biology from Opus 5), with about 55% fewer false-positive blocks than Fable 5.1, and it hands a small set of AI-R&D topics (such as kernel development on some nonstandard accelerators) to Opus 5 transparently. Haiku has no fallback: a cyber-classifier decline returns `stop_reason: "refusal"` and stays declined, so Haiku is a poor first choice for security design, review, or classifier-prone work, and a Haiku refusal moves that task to another route under the after-a-refusal rule. A Claude-only security check is reported as same-family and as possibly run on an older Opus. On 2026-11-18 an orchestrator read the security-routing line as covering every edit in a security task and sent about ten routine code-writing tasks to `gpt-astra` @ `high`, spending Codex quota on leaf work that was not refusal-prone.

Anthropic's and OpenAI's classifiers also over-refuse defensive work on Craig's own systems: sysadmin tasks such as CA certificate repair, and network scans for insecure devices, have drawn refusals from both families. GPT-6.2 Sol launched (2026-11-17) with tighter cybersecurity safeguards that OpenAI says "also restrict some legitimate vulnerability research and security testing workflows", plus increased restrictions on dual-use biological requests; whether GPT-6.3 Astra carries the same safeguards is unverified; OpenAI's reduced-refusal access (its Daybreak program) covers only GPT-6 Astra and is not part of the subscription. DeepSeek filters least; Craig expects it to refuse far less. Hence the ROUTING.md rule: route by refusal risk, not topic; code with a security purpose follows the routing table; prefer `gpt-astra` for security design and review; prefer `deepseek-flash` @ `max` for work that classifiers often block; after a refusal, move that task to another family, DeepSeek last; the refusing family stays in use for other work. The leg is a metered third-party API: send only what the task needs, never private keys or credentials. Craig's direction (2026-11-18) is that routing rules are advice, not bans, because a refusal or downgrade is not certain and the after-a-refusal rule handles it.
