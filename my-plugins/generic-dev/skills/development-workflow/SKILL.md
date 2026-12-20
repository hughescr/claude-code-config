---
name: development-workflow
description: Use for language-agnostic code navigation with the LSP tools (definitions, references before a change) and for a codebase's workflow and quality gates.
---

# Development Workflow Standards

## Code Navigation

When working with LSP-supported languages (TypeScript, JavaScript, Python, Go, Rust, Java, C++, etc.), prefer the built-in LSP tools for navigation. For symbol-level changes, such as a rename across files, the DevTools symbol tools (`rename_symbol`, `replace_symbol_body`, `insert_before_symbol`, `insert_after_symbol`) are available.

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

### Example Workflow

When modifying a function in a file:

```
1. LSP documentSymbol     → See file structure (functions, classes, etc.)
2. LSP goToDefinition     → Navigate to the function you want to modify
3. LSP findReferences     → Understand all usages before changing
4. Edit                   → Update the function implementation
5. LSP findReferences     → Verify changes didn't break callers
```

For code shape rather than names, `ast-grep run -p '<pattern>' -l <lang> <path>` searches and previews matches; apply the changes with Edit.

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
