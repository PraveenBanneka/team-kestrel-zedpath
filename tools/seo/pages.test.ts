// Search pages (tools/seo/pages.ts): every number is the rulebook's own, trust wording holds in all three languages,
// no old or event names leak, and every internal link points at a page that exists.
import { describe, expect, it } from 'vitest';
import rulebook from '../../worker/generated/rulebook-2025-2026.json' with { type: 'json' };
import type { Rulebook } from '../../shared/rulebook.ts';
import { buildAll, esc, pathFor, SITE } from './pages.ts';
import { S, LANGS } from './strings.ts';

const book = rulebook as unknown as Rulebook;
const { pages, sitemap } = buildAll(book);
const perLang = 1 + book.offerings.length + book.districts.length + 1 + book.routes.length;
const page = (path: string) => pages.find(p => p.path === path)!.html;

describe('search pages', () => {
  it('SEO-001 every page type in all three languages, each path unique', () => {
    expect(pages.length).toBe(perLang * 3);
    expect(new Set(pages.map(p => p.path)).size).toBe(pages.length);
    for (const p of pages) expect(p.path).toMatch(/^(\/(si|ta))?\/(courses|cutoffs|paths)\/([a-z0-9-]+\/)?$/);
  });

  it('SEO-002 own canonical, title, description, html lang, and hreflang to all three versions', () => {
    for (const p of pages) {
      expect(p.html).toContain(`<link rel="canonical" href="${SITE}${p.path}" />`);
      expect(p.html).toContain(`<html lang="${p.lang}">`);
      expect(p.html).toMatch(/<title>[^<]{20,}<\/title>/);
      expect(p.html).toMatch(/<meta name="description" content="[^"]{50,}"/);
      const base = p.path.replace(/^\/(si|ta)/, '');
      for (const l of LANGS) expect(p.html).toContain(`hreflang="${l}" href="${SITE}${l === 'en' ? '' : `/${l}`}${base}"`);
    }
  });

  it('SEO-003 the course cut-off table shows the rulebook values for every district and year', () => {
    const o = book.offerings.find(x => x.uniCode === '001A')!;
    const html = page(pathFor(o));
    for (const g of o.groups) for (const y of g.years) for (const v of y.zE4) expect(html).toContain(v === null ? 'NQC' : (v / 10000).toFixed(4));
    expect(html).toContain('p.50');
  });

  it('SEO-004 the district page shows each course value for that district (Gampaha, Medicine Colombo)', () => {
    const gi = book.districts.findIndex(d => d.code === 'GAM'), o = book.offerings.find(x => x.uniCode === '001A')!;
    const html = page('/cutoffs/gampaha/');
    expect(html).toContain((o.groups[0].years[0].zE4[gi]! / 10000).toFixed(4));
    expect(html).toContain(`href="${pathFor(o)}"`);
    expect(page('/si/cutoffs/gampaha/')).toContain('ගම්පහ');
    expect(page('/ta/cutoffs/gampaha/')).toContain('கம்பஹா');
  });

  it('SEO-005 trust wording in every language: a guide, never a promise; independent of the UGC', () => {
    for (const p of pages) {
      expect(p.html).toContain(esc(S[p.lang].footer));
      expect(p.html).not.toMatch(/you will get in|guaranteed place|you will be selected/i);
    }
    for (const p of pages.filter(x => x.lang === 'en')) expect(p.html).toContain('not affiliated with the University Grants Commission');
    for (const p of pages.filter(x => /\/(courses|cutoffs)\/[a-z]/.test(x.path))) expect(p.html).toContain(esc(S[p.lang].cutoffNote));
  });

  it('SEO-006 no old product names, event names or people on public pages', () => {
    for (const p of pages) expect(p.html).not.toMatch(/ZedPath|FindMyWay|Kestrel|buildathon|IntelliCon|Kasun|Praveen/i);
  });

  // SEO-007 (no blocked host) lives in worker/seo-pages.test.ts: BLOCKED_HOSTS is defined in a Worker module.

  it('SEO-008 every internal link points at a generated page or the app', () => {
    const known = new Set(['/', ...pages.map(p => p.path)]);
    for (const p of pages) for (const m of p.html.matchAll(/href="(\/[^"#]*)"/g))
      if (!/\.(svg|png|webmanifest)$/.test(m[1])) expect(known.has(m[1]), `${m[1]} on ${p.path}`).toBe(true);
  });

  it('SEO-009 the sitemap lists home and every page', () => {
    expect(sitemap).toContain(`<loc>${SITE}/</loc>`);
    for (const p of pages) expect(sitemap).toContain(`<loc>${SITE}${p.path}</loc>`);
  });

  it('SEO-010 external links are only ugc.ac.lk or the official and source addresses already in the rulebook', () => {
    const allowed = new Set(['https://ugc.ac.lk/', ...book.routes.flatMap(x => [x.officialUrl, x.sourceUrl]).filter((u): u is string => !!u)]);
    const external = new Set(pages.flatMap(p => [...p.html.matchAll(/href="(https?:[^"]+)"/g)].map(m => m[1].replace(/&amp;/g, '&'))));
    for (const u of external) expect(allowed.has(u) || u.startsWith(`${SITE}/`) || u.startsWith('https://ugc.ac.lk/downloads/'), u).toBe(true);
    const r = book.routes.find(x => x.officialUrl)!;
    expect(pages.find(p => p.lang === 'en' && p.path.endsWith(`-${r.id.toLowerCase()}/`))!.html).toContain(`href="${esc(r.officialUrl!)}"`);
  });
});
