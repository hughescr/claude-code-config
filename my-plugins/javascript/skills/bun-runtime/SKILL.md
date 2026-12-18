---
name: bun-runtime
description: Use for any JavaScript/TypeScript package management, script execution, testing, or bundling task, or when the user's command uses npm/node/yarn/pnpm tooling instead of Bun. Provides Bun-first runtime standards - all npm/node commands should use Bun equivalents.
---

# JavaScript Runtime Standards

## Runtime & Tooling Requirements

### Bun Runtime

Use Bun instead of Node.js or npm for all JavaScript and TypeScript work (see Exception Cases below).

#### Package Management
```bash
# CORRECT - Use Bun
bun install
bun add <package>
bun remove <package>
bun update <package>

# INCORRECT - Do NOT use npm/yarn/pnpm
npm install
npm add <package>
yarn install
pnpm install
```

#### Script Execution
```bash
# CORRECT - Use Bun
bun run script-name
bun run dev
bun run build
bun run start

# INCORRECT - Do NOT use npm
npm run script-name
```

#### Prefer package.json Scripts

**If a script exists in package.json, always use it instead of running the tool directly.**

```bash
# CORRECT - Use the project's configured scripts
bun run lint          # Instead of bunx oxlint
bun run typecheck     # Instead of bunx tsrs or bunx tsc
bun run format        # Instead of bunx prettier
bun run test          # Instead of bunx jest

# INCORRECT - Running tools directly bypasses project configuration
bunx oxlint src/
bunx tsrs --noEmit
bunx tsc --noEmit
bunx prettier --write .
```

**Why this matters:**
- Scripts include project-specific flags and configuration
- Scripts may run multiple tools in sequence (e.g., lint + typecheck)
- Scripts ensure consistent behavior across team members
- Direct tool invocation may miss config files or use wrong options

**Bun "run" shorthand:** You can omit `run` when the script name doesn't conflict with a bun command:
```bash
bun lint              # Works - "lint" is not a bun command
bun typecheck         # Works - "typecheck" is not a bun command
bun format            # Works - "format" is not a bun command
bun test              # Runs bun's built-in test runner, NOT the "test" script
bun run test          # Use this to run the package.json "test" script
bun build             # Runs bun's bundler, NOT a "build" script
bun run build         # Use this to run the package.json "build" script
```

Common bun verbs to watch out for: `test`, `run`, `install`, `add`, `remove`, `update`, `init`, `create`, `build`

#### Executable Tools
```bash
# CORRECT - Use bunx
bunx <command>
bunx prettier
bunx ast-grep scan

# INCORRECT - Do NOT use npx
npx <command>
```

**Oxlint is the exception:** run it under Node from the repo root, never through bun or bunx:
```bash
node node_modules/oxlint/bin/oxlint --deny-warnings <paths>
```
Bun truncates piped output at 64 KiB, and some rules resolve globs against the working directory.

#### Direct Execution
```bash
# CORRECT - Use bun
bun script.js
bun index.js
bun --watch dev.js

# INCORRECT - Do NOT use node
node script.js
```

#### Testing
```bash
# CORRECT - Use bun test
bun test
bun test --watch
bun test --coverage

# Iteration feedback only: the project's test script is the gate, and a run that selects no tests proves nothing
bun test <file>
bun test -t '<name>'
bun test --changed=<base>

# INCORRECT - Do NOT use other test runners via npm
npm test
npm run jest
```

#### Timer Tests

For tests involving `setTimeout`, `setInterval`, or `Date`, follow the timer policy and patterns in the **testing-standards** skill.

## Build Step

Bun runs source files directly: it executes TypeScript natively, JavaScript runs as-is, and development needs no bundling. `bun build` is a bundler for creating distributable files.

Run the project's configured checks, including its build where it has one.

## Mutation Testing

If the project has a `mutate` script in package.json, run `bun run mutate` once, after the final full test pass on the finished change, to verify test quality.

## Bun Installation

If Bun is not installed: `curl -fsSL https://bun.sh/install | bash`

## REPL & Debugging
```bash
# CORRECT - Use bun
bun repl
bun --inspect script.js

# INCORRECT - Do NOT use node
node --inspect script.js
```

## Why Bun?

- **Performance**: 3-4x faster than Node.js for most operations
- **Built-in TypeScript**: Native TS support without transpilation
- **All-in-one**: Runtime, package manager, bundler, and test runner
- **npm Compatible**: Works with existing npm packages and package.json
- **Modern Defaults**: ESM, top-level await, JSX support out of the box

## Migration Notes

When working with existing projects:
- Bun respects `package.json` scripts and dependencies
- `bun install` reads `package-lock.json` and creates `bun.lock`
- All npm packages work with Bun (npm registry compatible)
- Replace `node` with `bun` in shebang lines: `#!/usr/bin/env bun`

## Exception Cases

The ONLY time to use Node.js/npm is when:
- Explicitly debugging Node.js-specific compatibility issues
- Working with tools that have hard Node.js version dependencies
- User explicitly requests npm/node for a specific reason
- Running Oxlint directly from the repo root under Node (see Executable Tools)

**In all other cases, default to Bun.**
