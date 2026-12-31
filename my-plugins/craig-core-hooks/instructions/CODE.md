## Language Choice

Python is a last resort, and its instincts (scalar loops, unbatched hot paths) must not leak into any language. Design data flow batch-first — a per-item call in a hot path is a defect. Prefer ecosystems whose norms pull toward quality: Rust for performance-critical or parallel work; TypeScript on bun or Go for services and tooling. If Python is unavoidable, write it like a systems language and surface it as debt to retire.

Use current versions of tools and dependencies and do not pin them. Do not commit design or planning documents; put them in the issue.

Unit tests never wait in real time: use a fake clock or signal the event. Do not write or keep a test that is skipped, accepts an unexpected error, or cannot fail. Fix it so that it runs and fails when the behaviour is wrong; delete it if it tests nothing or duplicates other coverage. If that is outside your brief, report it.

When a test is awkward to write, or a mutant survives mutation testing, do the first of these that applies:

1. The code is wrong: fix it, and test the correct behaviour.
2. The code is more complicated than its job needs: simplify it. You may drop an edge case that cannot happen or does not matter; say so in the commit message.
3. A real input or failure, however rare, would give a different result outside the module: test that.
4. None of these: write no test. Suppress that one mutant with its specific reason, and have a different model review the reason before the commit.

Never write a test that needs an input that cannot occur, or that requires behaviour we do not want.

## Code search

Text search (`grep`, the Grep tool) is right for names and strings. Use `ast-grep` (`ast-grep run -p '<pattern>' -l <lang> <path>`) when the question is about code shape: it matches syntax nodes, ignores comments and strings, and prints the whole matching node. Reach for it instead of:

- `grep -A`/`-B`, or `grep` then `sed -n` line ranges, to read a definition and its body (`fn $NAME($$$) { $$$ }`);
- a regex with escaped parentheses to find call sites or member accesses of one shape (`app.get($$$)`, `$OBJ[$KEY]`);
- `grep -v` chains that drop comments, tests, or declarations from the matches;
- a hand-built list of call sites to change: `ast-grep` finds, previews and can rewrite them.

Where a language server is running, use the LSP tool for "where is this defined" and "what references this".
