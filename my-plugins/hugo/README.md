# Hugo Plugin for Claude Code

A comprehensive plugin for Hugo static site development, providing specialized agents, skills, commands, and hooks for efficient Hugo project workflows.

## Purpose

This plugin provides Claude Code with deep knowledge of Hugo static site generator patterns, including:

- Go template syntax and layout hierarchy
- Content organization and frontmatter management
- Asset pipeline (SCSS, JavaScript, images via Hugo Pipes)
- AWS deployment via Serverless Framework (S3 + CloudFront)
- JavaScript testing with bun and happy-dom

## Where it applies

`~/.claude/settings.json` enables this plugin in every session. It applies in a Hugo project: the session's directory, or its repository root, holds one of

- `hugo.toml`
- `hugo/hugo.toml`
- `config/_default/hugo.toml`
- `config/_default/config.toml`

or the session's directory has a `.claude-mixins` file with the line `hugo`. Elsewhere craig-core's hooks module hides the agents below and the serverless-deploy guard lets commands through; the skills and the `/hugo-build` and `/hugo-preview` commands are listed in every session.

## Complements JavaScript Plugin

When both Hugo and JavaScript plugins load (common for Hugo projects with `package.json`), this plugin provides Hugo-specific corrections:

- **Asset Pipeline**: Hugo projects DO have a build step via Hugo Pipes, unlike pure client-side JS projects
- **Testing**: Hugo client-side JS requires DOM mocking with happy-dom since it interacts with the browser

---

## Components

### Agents (4)

| Agent | Model | Color | Purpose |
|-------|-------|-------|---------|
| `hugo-template-developer` | sonnet | green | Go templates, layouts, partials, shortcodes |
| `hugo-content-manager` | sonnet | cyan | Content creation, frontmatter, taxonomies, archetypes |
| `hugo-asset-specialist` | sonnet | yellow | SCSS, JavaScript, images, Hugo Pipes, fingerprinting |
| `hugo-deployment` | haiku | magenta | Local preview, builds, AWS deployment via CI |

### Skills (6)

| Skill | Triggers |
|-------|----------|
| `hugo-fundamentals` | hugo basics, hugo config, project structure, hugo commands |
| `hugo-templating` | go template, partial, shortcode, layout, template syntax |
| `hugo-content-structure` | content organization, frontmatter, taxonomy, archetype |
| `hugo-asset-pipeline` | scss, css, javascript, images, fingerprint, hugo pipes |
| `hugo-deployment-aws` | deploy, serverless, cloudfront, s3, github actions, ci/cd |
| `hugo-testing` | test javascript, bun test, unit test, happy-dom |

### Commands (2)

| Command | Description |
|---------|-------------|
| `/hugo-preview` | Start Hugo development server with optimal flags |
| `/hugo-build` | Build Hugo site for production with validation |

### Hooks (1)

| Hook | Event | Purpose |
|------|-------|---------|
| Serverless deploy guard (mod) | `tool.call` on Bash | Prevents manual `serverless deploy` / `sls deploy` - all deployments must go through GitHub CI |

The guard is a hooks module (`hooks/register.ts`, with the logic in `hooks/guard.ts`), declared under `modules` in `hooks/hooks.json`. A mod loads only while Claude Code's hooks-modules feature flag is on, so the guard is absent in a process where the flag is off.

The guard applies only in a Hugo project (see "Where it applies"; the command's directory and the repository root of either directory count too). A command that may run elsewhere (the word `cd` or `pushd` anywhere, also inside quotes as in `sh -c "cd site && ..."`, or a `-C`, `--cwd`, `--prefix`, `--dir`, `--chdir`, `--project`, `--filter` or `-F` flag) is always denied. It checks in-process, only for a command it would deny, once per main-loop turn; when the check fails, `.claude-mixins` is over 1 MiB, or the hook throws, it denies. If the hook runs past the engine's time budget, the engine asks the hook's `.catch` handler, which denies; that answer stands if it comes within the engine's grace period, and otherwise the command goes through.

How the plugin loads: `hugo@craigs-claude-plugins` is enabled in `~/.claude/settings.json`, and the `craigs-claude-plugins` marketplace is this working tree, so sessions read the plugin from `~/.claude/my-plugins/hugo`. Two other repos (`misc.rungie.com`, `erica-s-hughes`) enable `hugo@craigs-claude-plugins` from the GitHub marketplace copy, which gets a change only after it is pushed and `claude plugin update hugo@craigs-claude-plugins` is run there. See `my-plugins/MODS-ACTIVATION.md`.

---

## Agent Details

### hugo-template-developer

Handles all Go template syntax, layout hierarchy, and component development:

- Template syntax (`{{ }}`, `range`, `with`, `if`, `partial`)
- Layout hierarchy (`baseof.html`, `_default`, content-type layouts)
- Partial creation and organization
- Shortcode development
- Hugo functions and variables (`.Page`, `.Site`, `.Params`)

### hugo-content-manager

Manages content creation and organization:

- Content files (`index.md` for page bundles, `_index.md` for sections)
- Frontmatter schema adherence
- Taxonomy management (tags, categories, custom)
- Archetype templates
- Draft/future content handling

### hugo-asset-specialist

Handles all asset processing via Hugo Pipes:

- SCSS/CSS architecture
- JavaScript bundling
- Hugo module mounts for npm packages
- Image processing (resize, WebP, fingerprinting)
- Development vs production asset handling

### hugo-deployment

Manages local development and deployment workflows:

- Local server (`hugo serve` with appropriate flags)
- Build commands and validation
- AWS architecture (S3, CloudFront, Route53)
- GitHub Actions CI/CD pipeline

**Critical Rule**: Never runs `serverless deploy` manually - all deployments go through GitHub CI via push to develop branch.

---

## Directory Structure

```
~/.claude/plugins/hugo/
├── .claude-plugin/
│   └── plugin.json
├── README.md
├── agents/
│   ├── hugo-template-developer.md
│   ├── hugo-content-manager.md
│   ├── hugo-asset-specialist.md
│   └── hugo-deployment.md
├── commands/
│   ├── hugo-preview.md
│   └── hugo-build.md
├── hooks/
│   ├── guard.ts
│   ├── hooks.json
│   └── register.ts
└── skills/
    ├── hugo-fundamentals/
    │   └── SKILL.md
    ├── hugo-templating/
    │   └── SKILL.md
    ├── hugo-content-structure/
    │   └── SKILL.md
    ├── hugo-asset-pipeline/
    │   └── SKILL.md
    ├── hugo-deployment-aws/
    │   └── SKILL.md
    └── hugo-testing/
        └── SKILL.md
```

---

## Usage Notes

- Project-specific details (custom shortcodes, frontmatter schemas) should remain in project `.claude/` folders
- This plugin provides generic Hugo patterns applicable to any Hugo project
- Both config locations (root and nested `hugo/`) are supported
- Chrome MCP tools are available for ad-hoc browser verification during development
