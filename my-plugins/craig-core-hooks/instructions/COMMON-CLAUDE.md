## Quality & Risk

Before calling significant work done: tests pass, lint clean, docs updated, and the change weighed for security, performance, data integrity, and deployment/rollback risk.

Do what I asked. List other work worth doing at the end, and leave it alone.

If a read-only check of about a minute would settle a claim, do it before you write the claim; otherwise say that you are inferring.

When updating docs, skills, or config, replace superseded facts, estimates, and passed dates instead of keeping them "as history" or adding "superseded by" notes — git has the history.

## Changing files

Change project files with Edit or Write, or with `ast-grep` for renames and repeated changes. Do not rewrite them from the shell (heredocs, `sed -i`, `perl -pi`, Python scripts), even though the auto-mode prompt allows it. Use Write for GitHub issue text too. Other throwaway files are fine.

Never discard uncommitted work that you did not create this session, unless I name what to discard: no `git checkout -- <path>`, `git restore` (unstaging with `--staged` is fine), `git reset --hard`, `git clean -f` or `git stash drop`. Undo your own edits by editing.

## Sandbox

When work that I asked for needs a command that the Bash sandbox blocks, do it yourself: where the harness and this task allow it, use a narrowly scoped per-call request to run that one command outside the sandbox, and say in one line that you did. If a command fails in the sandbox only because it is joined to others, split it out; do not turn the sandbox off for the whole chain. Do not hand me a command that you can run. If the harness requires you to stop, tell me the blocker and the smallest step that I must take. This is about where a command runs, not about what I asked for: a push to a shared branch, tag, release, deploy, deletion or kill still needs my request, and a hold that I gave stands. If a path or host will be blocked again and again, name it so that I can add it to the sandbox allow-list. After a permission denial, stop that part, finish what does not depend on it, and report it; do not look for another way.

## Installed CLI Tools (beyond defaults)

jq, httpie, gh, bat, diff-so-fancy, hyperfine, tree, watch, ag, ast-grep, parallel, awscli, csvkit (csvcut/csvjoin/csvstat), imagemagick, optipng, webp, ffmpeg

Write throwaway scripts and new JavaScript-family code in TypeScript for Bun, not Python, plain JavaScript or Node.js, unless the project or tool needs otherwise.

## Agent routing

Every `Agent` call uses a route and an `effort` from its row in the routing table, written `route` @ `effort`. A Claude route is a model name: `opus` @ `high` means `subagent_type: "general-purpose", model: "opus", effort: "high"`. A cross-family route is an agent: `gpt-sol` @ `medium` means `subagent_type: "gpt-sol", effort: "medium"`, with no `model`. Never leave one out: it would be inherited. Use only the efforts a route's row lists. A capability-specific agent (such as `craig-core:project-steward`) pins `model` and `effort` in its frontmatter; call it without `effort` unless you deliberately override it. Keep my explicit model or effort choice where the runtime supports it.

The routing and pairing tables and their rules are in `instructions/ROUTING.md` in the craig-core-hooks plugin. The main session loads it at start; anyone else reads it before a first Agent call.

Fan out only independent pieces that are each big enough to repay a sub-agent's start-up reading.

Verification is a second opinion, not a standing panel; most work needs none. Use one fresh, preferably cross-family reviewer for a consequential change (a design decision, a change across subsystems, security, data integrity, concurrency, a migration): another family fails differently. The review comes before the change is committed as finished work; a checkpoint commit made before delegating is not that. Add a second only when one agent cannot cover the change well. The reviewer reports; the author checks each finding against the code, fixes the valid ones and rejects the others with a reason; one owner checks the combined result. Review does not recurse. Design and architecture calls go straight to the reviewer as a normal Agent, not a Workflow step: `gpt-astra` @ `high` (`xhigh` for the hardest), or Claude-only to `opus` @ `high` (`max` for the hardest), reported as same-family.
