## Hugo sites

Do it the way this site does it, not the generic Hugo way. Its `.claude/CLAUDE.md` holds its conventions; read that file only if the session started in another folder. Read its README if there is one.

- Before you edit content, templates or styles, look in `layouts/shortcodes/`, `layouts/_default/_markup/` and `archetypes/` where they exist, under `hugo/` if it holds `hugo.toml`. Read each shortcode that you use: shortcodes with the same name differ between sites.
- Unless this site says otherwise, use `image` with `file=` and `alt=`, not `src=`, `![]()`, `<img>` or `figure`.
- Before you write raw HTML or use a built-in shortcode, look for one of the site's own. Use a recent page of the same type as a pattern, with values for the new page.
- If the configuration is `hugo/hugo.toml`, run Hugo from the repository root with `-s hugo`. Output goes to `src/`, not `public/`.
- Preview: `hugo server -D --renderToMemory --minify --disableFastRender`, in the background. Without `--renderToMemory` it fills `src/` with localhost links. Check: `hugo list all`, then `hugo --minify`; report every `WARN` line.
- A push to the deploy branch deploys, through GitHub Actions. Never run the deploy scripts, plans included, and push only when I ask.

For a new site, start from the existing site that is most like it, and write the conventions in its `.claude/CLAUDE.md`.
