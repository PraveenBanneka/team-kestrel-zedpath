# Third-party SEO skills (installed 2026-11-30, Praveen: "use this skill")

Source: github.com/AgriciDaniel/claude-seo, MIT licence (LICENSE.txt in each folder), pinned commit
5d7d85ef32ade08dd4265cb678af8357ca6e6098. Only these 8 skills' Markdown instructions were copied, into this project only:
seo, seo-programmatic, seo-technical, seo-schema, seo-sitemap, seo-geo, seo-page, seo-plan.

Deliberately NOT installed: the global installer (it writes 26 skills + 19 agents into ~/.claude for every project),
the PostToolUse hook (runs Python on every Edit/Write), the bundled Python scripts and extensions. Scanned before install:
Markdown only, no injection-style text, commands are reference examples. The skills mention
`${CLAUDE_PLUGIN_ROOT}/scripts/claude-seo`; it is absent here on purpose, so its script steps are skipped, never improvised.
To update: re-review the new commit the same way before copying.
