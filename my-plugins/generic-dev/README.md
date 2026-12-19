# Generic Development Plugin

Generic development tools for any coding project using Claude Code.

## Agents

| Agent | Model | Description |
|-------|-------|-------------|
| **feature-developer** | sonnet | Feature implementation with LSP navigation and Edit-or-Write changes |
| **debugger-optimizer** | sonnet | Debugging and performance optimization |
| **documentation-platform** | sonnet | Technical documentation creation |

## Skills

- **development-workflow**: Generic development patterns, LSP code navigation, and quality gates

## Coding Instructions

The coding instructions (code search with `ast-grep` and LSP, language choice, tests and review) live in craig-core's `instructions/CODE.md`, `CODE-MAIN.md` and `CODE-SUBAGENT.md`. craig-core's hooks module loads them in every code project, whether or not this plugin is loaded; this plugin has no hooks.

## Built-in LSP Tools

Code navigation is handled via Claude Code's built-in LSP integration:

- `goToDefinition` - Jump to where a symbol is defined
- `findReferences` - Find all references to a symbol
- `hover` - Get documentation and type info for a symbol
- `documentSymbol` - List all symbols in a document
- `workspaceSymbol` - Search for symbols across the workspace
- `goToImplementation` - Find implementations of interfaces/abstract methods
- `incomingCalls` - Find functions that call a given function
- `outgoingCalls` - Find functions called by a given function

## MCP Tools (via DevTools)

- Symbol editing tools (`insert_before_symbol`, `insert_after_symbol`, `replace_symbol_body`, `rename_symbol`) are offered but not used: tracked files change only through Edit or Write
- Documentation: `resolve-library-id`, `query-docs`
- Security: `get-github-advisory`, `get-package-advisories`, `search-github-advisories`

## Usage

`~/.claude/settings.json` enables this plugin in every session. It applies in a code project: the session's directory, or its repository root, holds any of `package.json`, `tsconfig.json`, `Cargo.toml`, `go.mod`, `Package.swift`, `*.xcodeproj`, `CMakeLists.txt`, `compile_commands.json`, `pyproject.toml`, `deno.json` or `bunfig.toml`. Elsewhere craig-core's hooks module hides its agents; its skill and its MCP server are there in every session. A `.claude-mixins` file in the session's directory with the line `generic-dev` makes that directory a code project, for these agents and for craig-core's code instructions; use it in a parent directory of real projects.
