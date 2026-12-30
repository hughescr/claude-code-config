# craig-core

Craig's core skills and agents, for every surface that loads plugins: the Claude Code CLI and Desktop Code tab, Claude
chat (claude.ai and the app; Cowork is part of it), and cloud sessions. It has **no hooks**, on purpose. Craig's
instructions and everything automatic are in the `craig-core-hooks` plugin beside it.

| Part | Contents |
|---|---|
| `skills/` | `my-writing-style` (invoked as `craig-core:my-writing-style`), `routing-refresh` (Craig runs `/routing-refresh`; its `EVIDENCE.md` holds the facts behind the routes), `gpt-briefing` (how to brief `gpt-sol` and `gpt-astra`), and `chat-instructions` (Craig's working rules for chat) |
| `agents/` | `craig-core:project-steward` (a reviewer; pins model and effort) and `craig-core:worker` (the sub-agent type for chat; pins neither, so each call passes both) |
| `tests/` | `packaging.ts` (no plugin mixes hooks with skills, agents or commands; craig-core and craig-core-hooks ship all their parts) and `chat-texts.ts` (the chat copies of the instructions equal their sources) |

## Why it has no hooks

Chat refuses a whole plugin that has any hook, command hook or hooks module alike. Its skills fail with "this plugin
entry is off here: it or its plugin comes with hooks other than the ones this session registered", its agents with
"could not be loaded from its plugin", and nothing warns at the start of the conversation. Tested on 2026-12-29 in new
chats (Claude Code 2.1.358, entrypoint `remote_cowork`): plugins without hooks loaded, and four test plugins with a
SessionStart command, SessionStart and SessionEnd commands, a module, or both, were all refused.

So never add a `hooks/` folder here. `tests/packaging.ts` checks that for every plugin in the marketplace.

## Craig's rules in chat

No hook runs in chat, so it gets no instructions by itself. Three parts replace them:

1. Craig's **personal preferences** on claude.ai (Settings) hold this text. It reaches the main agent only. It tests for
   the hook's instructions because an agent cannot tell by itself that it is in chat:

   > If no hook has given you Craig's MAIN-CLAUDE.md instructions in this conversation, you are in Claude chat (claude.ai or the Claude app), not Claude Code. Then load the skill `craig-core:chat-instructions` before your first reply, and start every sub-agent as `craig-core:worker`, with a model and an effort.

2. **`chat-instructions`** holds the rules for the main agent.
3. **`worker`** holds the rules for sub-agents in its own text. In chat, a sub-agent does not get the preferences.

This is weaker than a hook: it works only when Claude follows that text. Outside chat, use neither: the hooks load
the full instructions, and sub-agents are `general-purpose` with a `model` and an `effort`. craig-core-hooks denies an
Agent call to `craig-core:worker` there.

Both files copy parts of `craig-core-hooks/instructions/`. After an edit there, make the same edit here;
`tests/chat-texts.ts` fails until the copies agree. When a Claude route or its efforts change, change the table in
`chat-instructions` too.

## Tests

```bash
bun my-plugins/craig-core/tests/packaging.ts     # no plugin mixes hooks with skills, agents or commands
bun my-plugins/craig-core/tests/chat-texts.ts    # the chat copies equal their sources
```

When OpenAI revises its prompting guidance for Sol or Astra, update `skills/gpt-briefing/SKILL.md`, the only copy of
that guidance.
