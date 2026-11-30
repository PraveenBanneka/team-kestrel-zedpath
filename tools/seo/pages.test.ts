// Search pages (tools/seo/pages.ts): every number is the rulebook's own, trust wording holds, no old or event names leak.
import { describe, expect, it } from 'vitest';
import rulebook from '../../worker/generated/rulebook-2025-2026.json' with { type: 'json' };
import type { Rulebook } from '../../shared/rulebook.ts';
import { buildAll, pathFor, SITE } from './pages.ts';

const book = rulebook as unknown as Rulebook;
const { pages, sitemap } = buildAll(book);

describe('search pages', () => {
  it('SEO-001 one page per offering plus the index, each path unique', () => {
    expect(pages.length).toBe(book.offerings.length + 1);
    expect(new Set(pages.map(p => p.path)).size).toBe(pages.length);
    for (const p of pages) expect(p.path).toMatch(/^\/courses\/([a-z0-9-]+\/)?$/);
  });
  it('SEO-002 every page has its own canonical, title and description', () => {
    for (const p of pages) {
      expect(p.html).toContain(`<link rel="canonical" href="${SITE}${p.path}" />`);
      expect(p.html).toMatch(/<title>[^<]{20,}<\/title>/);
      expect(p.html).toMatch(/<meta name="description" content="[^"]{50,}"/);
    }
  });
  it('SEO-003 the cut-off table shows the rulebook values for every district and year', () => {
    const o = book.offerings.find(x => x.uniCode === '001A')!;
    const html = pages.find(p => p.path === pathFor(o))!.html;
    for (const g of o.groups) for (const y of g.years) for (const v of y.zE4) expect(html).toContain(v === null ? 'NQC' : (v / 10000).toFixed(4));
    expect(html).toContain('p.50');                                  // handbook page of the requirement
  });
  it('SEO-004 trust wording: a guide, never a promise; independent of the UGC', () => {
    for (const p of pages) {
      expect(p.html).toContain('not affiliated with the University Grants Commission');
      expect(p.html).not.toMatch(/you will get in|guaranteed place|you will be selected/i);
    }
    const one = pages[1].html;
    expect(one).toContain('never a promise of a place');
  });
  it('SEO-005 no old product names, event names or people on public pages', () => {
    for (const p of pages) expect(p.html).not.toMatch(/ZedPath|FindMyWay|Kestrel|buildathon|IntelliCon|Kasun|Praveen/i);
  });
  it('SEO-006 the sitemap lists home and every page', () => {
    expect(sitemap).toContain(`<loc>${SITE}/</loc>`);
    for (const p of pages) expect(sitemap).toContain(`<loc>${SITE}${p.path}</loc>`);
  });
  it('SEO-007 course names and institutions are escaped as HTML text', () => {
    for (const p of pages) expect(p.html).not.toMatch(/<h1>[^<]*[&](?!amp;|lt;|gt;|quot;)[^<]*<\/h1>/);
  });
});
