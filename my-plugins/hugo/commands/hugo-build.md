---
description: Build Hugo site for production with validation
allowed-tools: ["Bash", "Read", "Glob"]
---

# Hugo Production Build

Build the Hugo site for production with full validation and minification.

## Step 1: Detect Hugo Configuration Location

First, determine where the Hugo configuration is located.

Check for configuration files in this order:
1. Check if `hugo.toml` or `config.toml` exists in the current directory (root config)
2. Check if `config/_default/config.toml` or `config/_default/hugo.toml` exists: treat it as a root config, and run Hugo from the repository root without `-s`
3. Check if `hugo/hugo.toml` or `hugo/config.toml` exists (nested config)

```bash
# Check root config
ls hugo.toml config.toml config/_default/config.toml config/_default/hugo.toml 2>/dev/null

# Check nested config
ls hugo/hugo.toml hugo/config.toml 2>/dev/null
```

Based on findings:
- **Root config**: Hugo commands run without `-s` flag
- **Nested config**: Hugo commands need `-s hugo` flag

## Step 2: Run Content Validation

Validate all content before building. This catches issues like missing front matter, broken references, or draft content.

```bash
# For root config:
hugo list all

# For nested config:
hugo -s hugo list all
```

Review the output for:
- Warnings about missing fields
- Draft content that may need attention
- Future-dated posts
- Expired content

Report any warnings or errors to the user before proceeding.

## Step 3: Build Site with Minification

Run the production build with minification enabled for optimal output size.

```bash
# For root config:
hugo --minify

# For nested config:
hugo -s hugo --minify
```

## Step 4: Report Build Results

After the build completes, report:

1. **Pages generated and build time**: from Hugo's output
2. **Warnings**: every `WARN` line
3. **Output directory**: `publishDir` in the site's configuration, relative to the Hugo project root (the folder with `content/`, not `config/_default/`); Craig's sites write to `src/` at the repository root; `public/` when it is not set
4. **File statistics**: run a quick count on that directory

```bash
find src -type f | wc -l
du -sh src
```

This is a local build for inspection. Do not commit, push or deploy it: the sites are built and deployed by GitHub Actions.

## Error Handling

If the build fails:
1. Report the specific error message
2. Check for common issues:
   - Missing dependencies (`hugo mod get`)
   - Invalid front matter in content files
   - Broken shortcodes or partial references
   - Theme configuration issues
3. Suggest specific fixes based on the error type
