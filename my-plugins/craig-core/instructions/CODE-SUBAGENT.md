## Code: sub-agent rules

- After a batch of code edits, not each edit, run lint on the changed files, the project's typecheck or compile, the tests for the changed code, and any check your brief names. Zero tests, a skipped test or an unexpected error is not a pass. Unless reproducing a failure, skip pre-edit runs and reruns on unchanged code.
- Run the full suite when your brief or the project's instructions ask, or when you cannot tell what the change affects (dependencies, build or test config, shared fixtures); otherwise report it as not run. CLAUDE.md's "tests pass, lint clean" holds for the whole change, checked once by the agent assigned it.
