## TypeScript

Use Bun for packages, scripts, tests and tools (`bunx`, not `npx`). Use Node.js or npm only for a tool that needs them, a Node.js compatibility bug, a project script that calls them, or when I ask.

**Scripts first.** If package.json has a script for the job, run it, not the tool: it carries the project's flags and may chain tools. `bun test` and `bun build` are Bun's own test runner and bundler; the scripts are `bun run test` and `bun run build`. The check of the finished change runs every configured check, build included; the test script is the gate. `bun test <file>`, `-t` and `--changed=<base>` are only feedback, and a run that selects no tests proves nothing.

**Types.** `bun run typecheck`. Without that script, use the compiler that package.json declares: `bunx tsrs --noEmit` (a Rust port of tsc with its flags), else `bunx tsc --noEmit`. Check the whole project, never single files: given files, both ignore tsconfig.json, and on my Mac a guard blocks it. Editor diagnostics are not proof. Strict mode always: no implicit `any`; no `@ts-ignore` without exceptional need and a comment that says why; no `!` without a safety check or a comment. Exported functions, classes and types get TSDoc.

**Lint** with Oxlint and `@hughescr/oxlint-config-default`; never set up ESLint for code. Where a project still uses ESLint, keep its gate and suggest moving it. `bun run lint` is the gate, with zero warnings; it does not replace the typecheck. To run Oxlint directly, use the command in the lint script, from the repository root, with `--deny-warnings`: warnings alone exit 0.

**Suppressions** are local, on the line above, with rule and reason: `// eslint-disable-next-line <rule-id> -- <reason>` (Oxlint too) or `// ast-grep-ignore: <rule-id> -- <reason>`. Never use enable comments or inline config comments. Delete unused ones.

**Tests** use `bun:test`. For timers and dates use `jest.useFakeTimers()`, with `jest.useRealTimers()` in `afterEach`; real time only in an integration test that needs it.

**Mutation testing.** If package.json has a `mutate` script, that check ends with one `bun run mutate`. Never delete Stryker's incremental file without asking me.

Details are in `reference/` in this file's folder. Read there:
- `LINT.md` before you suppress a lint finding, or when a package has no types
- `TESTING.md` before you write or review tests that use timers, dates, the DOM or concurrency
- `STRYKER.md` before you run Stryker or work on its mutants
