---
name: hugo-sites
description: Use before editing content, templates or styles in one of Craig's Hugo sites. The site's own shortcodes and conventions replace generic Hugo patterns.
---
Do it the way this site does it, not the generic Hugo way.

1. Read the site's `.claude/CLAUDE.md` and README if present. They may not have loaded if the session started in another folder.
2. Look in `layouts/shortcodes/`, `layouts/_default/_markup/` and `archetypes/` where they exist, under `hugo/` if it holds `hugo.toml`. Read each shortcode that you use: shortcodes with the same name differ between sites.
3. Unless this site says otherwise, use `image` with `file=` and `alt=`, not `src=`, `![]()`, `<img>` or `figure`.
4. Before you write raw HTML or use a built-in shortcode, look for one of the site's own. Use a recent page of the same type as a pattern, with values for the new page.
5. If the configuration is `hugo/hugo.toml`, run Hugo from the repository root with `-s hugo`. Output goes to `src/`, not `public/`.
6. A push to the deploy branch deploys, through GitHub Actions. Never run the deploy scripts, plans included, and push only when Craig asks.

For a new site, start from the existing site that is most like it, and write the conventions in its `.claude/CLAUDE.md`.
