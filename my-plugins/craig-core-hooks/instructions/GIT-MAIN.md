## Git: main session

**Checkpoint before delegating.** Commit each phase (WIP if the project allows) before launching the next; squash into meaningful commits (`git reset --soft`, then recommit) before pushing. The checkpoint commits are yours.

**Isolate agents that break code.** Mutation testing, speculative refactors, anything editing code it doesn't own → `isolation: "worktree"`.

When a task ends or you stop for me, also state what is committed, merged and pushed. After a push, report its CI run's result.
