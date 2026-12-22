---
name: routing-refresh
description: Update Craig's model-routing rules when Anthropic, OpenAI, or DeepSeek ship or reprice models. Gathers benchmark, price, and effort evidence, then proposes edits to the routing and pairing tables in ROUTING.md and ~/.codex/AGENTS.md, the route agent files, the hook's route list, and EVIDENCE.md, and applies them after approval. Also checks memory notes and general-knowledge skills for content that is out of date.
disable-model-invocation: true
argument-hint: "[model names and/or URLs describing them]"
---

# Routing refresh

Procedure for changing which models the routes use. The facts live in `EVIDENCE.md` beside this file, never here. Paths below are relative to `~/.claude/my-plugins/craig-core/` unless absolute.

Arguments: $ARGUMENTS

## 1. Scope

- **With arguments**, focus on the models they name and fetch every URL they give (vendor announcements, Artificial Analysis model pages, docs).
- **With none**, discover. On Craig's Mac, compare these against the models in `EVIDENCE.md` and report what is new, renamed, or gone:
  - `GET http://127.0.0.1:8317/v1/models` (Claude, GPT, and DeepSeek rows) and `GET /healthz`.
  - The utraque Codex catalog cache, `~/Library/Caches/utraque/models_cache.json` (`supported_reasoning_levels`, `context_window` per model).
- The proxy exists on Craig's Mac only when `ANTHROPIC_BASE_URL` is `http://127.0.0.1:8317`. Otherwise do the Claude-only parts and say the proxy checks were skipped.

## 2. Gather

- Fetch each given URL, plus the Artificial Analysis release page for every new model (per-effort Intelligence Index, cost per index task, prices, output tokens, speed, context window) and the vendor announcement.
- Fetch through web-fetch or sub-agents so page dumps stay out of the main context.
- If a page returns 403, say so and ask Craig to paste it or open it in a browser. Do not work around it.
- Record the source URL and check date for every figure. Never present a chart reading as exact; mark it "~".

## 3. Probe (Craig's Mac only)

Keep probes tiny; they spend subscription quota.

- **Each new GPT or DeepSeek route:**
  - (a) Which efforts the catalog lists, and whether utraque clamps them (`effort_applied` in `~/Library/Logs/utraque/utraque.log`).
  - (b) A tool-call probe through the proxy with one required and two optional fields, a forced `tool_choice`, and 3 runs, to confirm the optional fields are left out.
  - (c) Image input, if the route should take images.
- **Each new Claude model:** the Agent `model` enum and the effort levels it accepts.

## 4. Decide

- Place each model and effort by matching its AA score and cost per index task against existing rows. Compare at equal scores, not equal effort names.
- When a vendor's "Nx cheaper" or "Nx faster" claim compares mismatched efforts, say so.
- A route's allowed efforts are those with a distinct use. Drop an effort that duplicates another or is dominated.
- Pick challengers by the pairing rule in ROUTING.md: cross-family, sized to the cost of being wrong.

## 5. Propose, then wait

Show Craig the planned diffs for:

- `instructions/ROUTING.md`: the routing table (one row per route: its default effort, its other allowed efforts, and the default use) and the pairing table for the default proposers. Keep that file short; it loads into every main session, and every sub-agent that delegates reads it. `instructions/budget.json` holds its budget.
- `~/.codex/AGENTS.md`: OpenAI routing/pairing tables and the single catalog-slug mapping line (no Claude or DeepSeek models). `~/.codex` is not under git: back up before editing and show its diff in the proposal.
- The route agent file(s): `~/.claude/agents/` for `gpt-*` and `deepseek-*`, `agents/` here for Claude routes. The description lists the allowed efforts.
- The `ROUTE_AGENTS` list in `hooks/loadout.ts` (the module's route-and-effort check), when a route is added or removed.
- `README.md`, if it lists routes.
- `skills/routing-refresh/EVIDENCE.md`, including its "Rows kept here, not in ROUTING.md" section (the uses of the other efforts and the pairing rows for the other proposers).

Flag every point where the evidence contradicts Craig's request. Do not edit anything until he approves.

## 6. Apply

- Delegate the edits to sub-agents per the ROUTING.md routing tables. Replace superseded facts; do not leave "previously" or "superseded" notes.
- Run these checks and report their results:
  - `bash "${CLAUDE_SKILL_DIR}/../../tests/routes.test.sh"` (the route list against the agent files and ROUTING.md)
  - `claude plugin test "${CLAUDE_SKILL_DIR}/../.."` (the module, the route-and-effort check included)
  - `bun "${CLAUDE_SKILL_DIR}/../../tests/budget.ts"` (the instruction budgets; ROUTING.md counts toward the main session's base)
- Get one cross-family check of the table edits (the pairing table especially), using the ROUTING.md pairing rule.
- Sweep for old-model pins: search the instruction files, agent files, skills, and docs for retired model names and IDs, and prefer floating aliases.
- Do not commit unless Craig asks.

## 7. Memory notes and skills

New models are also the time to find notes and skills that have gone out of date. Do these checks even if the routes stay the same. Show Craig the proposed changes and wait for approval before you edit.

- **Memory notes** (`~/.claude/projects/*/memory/`, not under git): find notes that describe finished work as pending, name retired models, or repeat or contradict a global instruction. Check each claim against its project first. Propose corrections and deletions as a list, and make a backup archive before you apply them.
- **Skills that teach general knowledge** (a language, tool or framework): for each one used since the last refresh, choose two or three tasks from past sessions. Tell Craig the number of runs before you start, because they use subscription quota. Use disposable copies of the inputs, leave out secrets, and simulate external actions. Run each task on the new default model with and without just that skill (skill-creator does this), keep everything else the same, and grade both results against the same requirements. Propose to delete a skill only if it made no difference. List unused skills separately.
- **Skills that hold Craig's own preferences or procedures**: do not test them for deletion. Check only that their facts are still true.

## 8. Report

State what changed, what was verified, and what is unverified (for example efforts never observed in the proxy log, or missing long-context scores). For each unverified item, say whether it needs Craig's action.
