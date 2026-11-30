// Writes the search pages (tools/seo/pages.ts) into public/ before `vite build` copies public/ into the app bundle.
// public/courses/ is generated (gitignored); public/sitemap.xml is generated too and committed so its changes are visible.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import rulebook from '../../worker/generated/rulebook-2025-2026.json' with { type: 'json' };
import type { Rulebook } from '../../shared/rulebook.ts';
import { buildAll } from './pages.ts';

const pub = join(dirname(fileURLToPath(import.meta.url)), '../../public');
const { pages, sitemap } = buildAll(rulebook as unknown as Rulebook);
rmSync(join(pub, 'courses'), { recursive: true, force: true });
for (const p of pages) {
  const dir = join(pub, p.path);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), p.html);
}
writeFileSync(join(pub, 'sitemap.xml'), sitemap);
console.log(`seo: ${pages.length} pages + sitemap`);
