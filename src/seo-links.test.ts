import { afterEach, describe, expect, it } from 'vitest';
import { setLang } from './i18n/index.ts';
import { seoHref } from './seo-links.ts';

describe('seoHref', () => {
  afterEach(() => setLang('en'));
  it('English (the default) has no language prefix', () => {
    expect(seoHref('courses')).toBe('/courses/');
    expect(seoHref('paths')).toBe('/paths/');
  });
  it('Sinhala pages sit under /si/', () => { setLang('si'); expect(seoHref('courses')).toBe('/si/courses/'); expect(seoHref('paths')).toBe('/si/paths/'); });
  it('Tamil pages sit under /ta/', () => { setLang('ta'); expect(seoHref('paths')).toBe('/ta/paths/'); expect(seoHref('courses')).toBe('/ta/courses/'); });
});
