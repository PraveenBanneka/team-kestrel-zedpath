// Search pages (tools/seo): no host blocked by the web research safety protocol appears on any page, in any language.
// Kept here because BLOCKED_HOSTS is defined in a Worker module (worker/syllabi.ts).
import { describe, expect, it } from 'vitest';
import rulebook from './generated/rulebook-2025-2026.json';
import type { Rulebook } from '../shared/rulebook.ts';
import { BLOCKED_HOSTS } from './syllabi.ts';
import { buildAll } from '../tools/seo/pages.ts';

describe('search pages', () => {
  it('SEO-007 no blocked host appears on any page', () => {
    const { pages } = buildAll(rulebook as unknown as Rulebook);
    for (const p of pages) for (const h of BLOCKED_HOSTS) expect(p.html.includes(h), `${h} on ${p.path}`).toBe(false);
  }, 60_000);                                                   // builds all 1,170 pages: slow under a full parallel run
});
