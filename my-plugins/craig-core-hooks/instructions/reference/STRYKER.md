# Stryker mutation testing

## Running it

1. Run it once, after the final full test pass on the same code, or when a brief asks. The tests must pass first.
2. Use the project's own command, `bun run mutate` by default, with `dangerouslyDisableSandbox: true`: the sandbox protects `stryker-incremental.json`.
3. Read the report at `reports/mutation/html/index.html`.
4. For each mutant that is left:
   - A test can kill it: write the test.
   - It is equivalent: disable it, with a comment that says why.
   - It is NoCoverage: find out whether the code path can be tested.
5. Do not chase a score of 100% at the expense of meaningful tests.

## Incremental cache

Stryker keeps results in `reports/stryker-incremental.json`, which saves dozens of minutes on a large project. Never delete it without first explaining why and getting my confirmation (AskUserQuestion): a deletion forces a full run. Reasons to ask: a major refactor that changes the file structure, a Stryker upgrade, or signs that a stale or corrupted cache gives false results.

## Disable comments

- `// Stryker disable next-line <MutatorName>` goes on the line before a whole **statement**. It fails silently before a property in an object literal, or before a method-chain continuation (`.then()`, `.map()`).
- `// Stryker disable <MutatorName>` ... `// Stryker restore <MutatorName>` covers a block. Do not nest blocks: an inner `restore <MutatorName>` turns mutation on again even inside an outer `disable all`.
- `// Stryker disable all` is for untestable I/O only (files, network, processes).

Mutator names: ArithmeticOperator, ArrayDeclaration, ArrowFunction, BlockStatement, BooleanLiteral, ConditionalExpression, EqualityOperator, LogicalOperator, MethodExpression, ObjectLiteral, OptionalChaining, StringLiteral, UnaryOperator, UpdateOperator.

## NoCoverage that is legitimate

- The default of `value ?? false`, `value ?? []` or `value ?? ''`, when upstream seldom gives a nullish value.
- The empty side of `...(condition ? { key: value } : {})`.
- I/O methods: use `// Stryker disable all`.
- The log text in a `catch` block.

## Survivors with a known answer

- The separator in `.join(', ')`: test with two or more elements. One element never shows the separator.
- An optimization guard such as `if (arr.length === 0) return []`, where the rest gives the same result for an empty array: equivalent, so `// Stryker disable next-line ConditionalExpression`.
- A wrapper around an external API, where the mutated call is equivalent: disable it, with a comment that explains the equivalence.
