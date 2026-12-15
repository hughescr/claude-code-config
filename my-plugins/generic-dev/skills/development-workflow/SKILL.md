---
name: development-workflow
description: Use when the user needs language-agnostic code navigation or symbol-level editing (LSP lookups, symbol renames, before/after-change quality checks), or wants guidance on development workflow and quality gates for a codebase. Covers built-in LSP tools and MCP symbol modification tools.
---

# Development Workflow Standards

## Symbol-Based Editing

When working with LSP-supported languages (TypeScript, JavaScript, Python, Go, Rust, Java, C++, etc.), prefer symbol-based editing using built-in LSP tools for navigation and MCP tools for modification.

### Built-in LSP Tools (Navigation)

Use the `LSP` tool for semantic code navigation. All operations require:
- `filePath` - Path to the file
- `line` - Line number (1-based, as shown in editors)
- `character` - Character offset (1-based, as shown in editors)

**Available Operations:**

| Operation | Description |
|-----------|-------------|
| `goToDefinition` | Find where a symbol is defined |
| `findReferences` | Find all references to a symbol |
| `hover` | Get documentation and type information |
| `documentSymbol` | List all symbols in a file (functions, classes, variables) |
| `workspaceSymbol` | Search for symbols across the entire workspace |
| `goToImplementation` | Find implementations of an interface or abstract method |
| `incomingCalls` | Find all functions/methods that call the function at position |
| `outgoingCalls` | Find all functions/methods called by the function at position |

**Why Prefer LSP Over Grep/Glob:**
- **Semantic understanding** - LSP understands code structure, not just text patterns
- **Accurate references** - Finds actual symbol references, not string matches
- **Scope awareness** - Distinguishes between local variables with the same name
- **Import tracking** - Understands module imports and re-exports
- **Type hierarchy** - Navigates inheritance and interface implementations

### MCP Tools (Modification)

Use MCP tools for symbol-based code modification:

- `insert_before_symbol` - Insert code before a symbol definition
- `insert_after_symbol` - Insert code after a symbol definition
- `replace_symbol_body` - Replace entire symbol body
- `rename_symbol` - Rename symbol across codebase

*Note: These are MCP tool calls - invoke them through your MCP client.*

### Example Workflow

When modifying a function in a file:

```
1. LSP documentSymbol     → See file structure (functions, classes, etc.)
2. LSP goToDefinition     → Navigate to the function you want to modify
3. LSP findReferences     → Understand all usages before changing
4. MCP replace_symbol_body → Update the function implementation
5. LSP findReferences     → Verify changes didn't break callers
```

**When to use symbol-based editing:**
- Adding new functions, classes, methods
- Modifying existing function bodies
- Refactoring with confidence about impact
- Want to preserve file organization

**When to use Edit tool instead:**
- Files without LSP support (JSON, markdown, config files)
- Complex multi-line string replacements
- Precise line-by-line edits needed

## Quality Workflow

### Before Making Changes
1. Read and understand existing code patterns
2. Use `LSP documentSymbol` to understand file structure
3. Use `LSP findReferences` to understand symbol usage
4. Run a baseline lint or build only to reproduce a failure

### After Making Changes
1. After a batch of edits, run lint on the changed files, typecheck/compile (Go, Rust, C++, Java, etc.), and the tests for the changed code
   - **Tip:** Use the project's lint fix script (e.g. `bun run lint:fix`) to automatically fix formatting issues; review its diff
2. For final validation, require one passing project lint, typecheck/build, and full test suite on the combined change
3. Verify no new errors introduced
4. Follow project's code style conventions

## Research Tools

Use documentation tools to understand libraries:
- `resolve-library-id` - Find library documentation IDs
- `query-docs` - Get documentation for a library

## Language-Specific Standards

This skill provides generic workflow patterns. For language-specific commands and conventions, load the appropriate language skill (e.g., bun-runtime for JavaScript/TypeScript).
