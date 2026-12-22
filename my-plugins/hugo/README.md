# Hugo plugin

For Craig's Hugo sites (`misc.rungie.com`, `erica-s-hughes`, `pj-org`, `evanhughes-fish`). Each site's shortcodes, front matter and other conventions are in its own `.claude/CLAUDE.md`, because they differ between sites. The plugin holds only what is common.

| Part | Purpose |
|------|---------|
| Skill `hugo-sites` | Do it the way the site does, not the generic Hugo way; for new sites and for sessions started in another folder |
| `/hugo-preview` | Start the Hugo development server |
| `/hugo-build` | Validate and build a site locally, for inspection |
| Deploy guard (`hooks/`) | Denies a Bash command that runs a site's deploy scripts |

`~/.claude/settings.json` enables the plugin in every session, so the skill and commands are listed everywhere.

## Deploy guard

The sites reserve their deploy scripts for GitHub Actions, plans and dry runs included: a plan creates and deletes an AWS change set, and an upload dry run changes local file dates. Whatever flags follow, the guard denies a command that runs:

- a package script named `deploy` or `deploy:*`, through `bun`, `npm`, `pnpm`, `yarn` or `node --run`, also as one of several scripts or through a pattern such as `'deploy*'`
- `cfn-deploy.ts` or `s3-publish.ts`, through a runtime or directly

Commands that only read, test or mention these files go through.

The guard is not a shell parser. It splits a command into simple commands and words, and where it cannot tell it denies. So it can deny a harmless command that mixes a deploy script with other things (a pipe into a shell or `xargs`, for example); run the harmless part on its own. It guards against a mistake, not a disguise: a script name held in a variable or written to a file is not seen.

**Where it applies.** `bun run deploy` is an ordinary command elsewhere, so the guard applies only in a Hugo project: the command's directory, the session root, any directory that the command names (`cd`, `pushd`, `--cwd`, `-C`, `--dir`, `--prefix`, `--chdir`, or the script's own path), or the repository root of one of these, holds one of

- `hugo.toml`
- `hugo/hugo.toml`
- `config/_default/hugo.toml`
- `config/_default/config.toml`

A `.claude-mixins` file with the line `hugo` counts too, except at a repository root that is none of the other directories. When the command names a directory in a way that the guard cannot read (a variable, a substitution, a glob), it denies and asks for a literal path. It does not work out which `cd` applies to which part, so a command that names a Hugo site anywhere is judged as running there.

**How it runs.** It is a hooks module (`hooks/register.ts`; the parsing is in `hooks/guard.ts`, the project check in `hooks/project.ts`), declared under `modules` in `hooks/hooks.json`. The project check runs in-process, only for a command that runs a deploy script, once per set of directories per main-loop turn. When the check fails, `.claude-mixins` is over 1 MiB, or the hook throws, it denies. If the hook runs past the engine's time budget, the engine asks the hook's `.catch` handler, which denies; that answer stands if it comes within the engine's grace period, and otherwise the command goes through. A mod loads only while Claude Code's hooks-modules feature flag is on, so the guard is absent in a process where the flag is off.

Tests: `claude plugin test my-plugins/hugo`.

## How the plugin loads

`hugo@craigs-claude-plugins` is enabled in `~/.claude/settings.json`, and the `craigs-claude-plugins` marketplace is this working tree, so sessions read the plugin from `~/.claude/my-plugins/hugo`. Two repositories (`misc.rungie.com`, `erica-s-hughes`) enable it from the GitHub marketplace copy, which gets a change only after it is pushed and `claude plugin update hugo@craigs-claude-plugins` is run there. See `my-plugins/MODS-ACTIVATION.md`.
