# Lint, suppressions and missing types

The gates and the plain suppression forms are in `TYPESCRIPT.md`.

## Which linter runs

- Oxlint is the standard. For a new project, or to move one from ESLint, follow the README of `@hughescr/oxlint-config-default`, which also gives the versions to install. Move a project only when I ask, as a change of its own.
- Until then the project's lint script and config file decide: `oxlint.config.ts` or `eslint.config.*`.
- Projects differ on running Oxlint under Node or Bun, each for a reason: Bun has cut long piped output, and Node sorts `bun:` type imports differently. Keep what the lint script does.
- To auto-fix, run `bun run lint:fix` if the script exists, then review the diff.
- Always pass `--deny-warnings` to Oxlint: warnings alone exit 0, and it reports unused disable directives as warnings.
- Type-aware Oxlint rules run through tsrs, with each file's nearest `tsconfig.json`. Lint does not report compiler diagnostics, so the typecheck gate stays separate.
- ast-grep holds the syntax bans and the lint-directive policy. Run it through the project's script where there is one, commonly `bun run check:ast-grep` (`ast-grep scan`).
- The one remaining use of ESLint is `package.json`, because Oxlint does not lint JSON. The shared config has a small ESLint config for it, which the lint script runs.

## Suppressing a rule

- Oxlint honours ESLint's directive syntax: `// eslint-disable-next-line <rule-id> -- <specific reason>`. The rule list and the reason are both required.
- Use the id that Oxlint reports. An ESLint-plugin rule loaded under an alias carries the alias prefix: `eslint-core/`, `unicorn-js/`, `import-x-js/`, `n-js/`, `jest-js/`.
- Use only `disable-next-line` or `disable-line`, for local exceptions. A whole-file disable goes in the file header, before any code.
- Never use `eslint-enable` or `oxlint-enable`, or inline `eslint`, `global`, `globals`, `exported` or `eslint-env` config comments.
- Delete a directive once it is no longer needed: an unused one fails the gate.
- ast-grep: `// ast-grep-ignore: <rule-id> -- <reason>`. The shared rule ids end in `-javascript` for `.js` and `.jsx` files and in `-tsx` for `.tsx` files.

## A package without types

Prefer types that the package bundles, then `@types/<package>` as a dev dependency with the package's own major version. If there is neither, in this order: a newer version of the package that has types, an `@types` package under another name, a local `.d.ts` with minimal declarations, and last `declare module '<package>';`.
