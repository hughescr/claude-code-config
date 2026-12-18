## Git

Destructive git commands are blocked by the git-guard plugin: `git checkout -- <path>`, `git restore` (except the pure `--staged` unstage form), `git reset --hard`, and `git clean` with a force flag (dry runs allowed); undo your own edits by editing.

In my own repositories, unless the project says otherwise: I use git flow; work lands on `develop` by local merge, without pull requests. Tags are signed and have no `v` prefix. For a push that I asked for, use `hubpush`. I run releases unless I ask you to. When the work is merged, or is abandoned or no longer needed, remove the disposable things that this task created and that your brief or my request covers (its branches, worktrees, build output, backup copies) once you have checked that nothing else depends on them; keep anything you are unsure of and tell me.
