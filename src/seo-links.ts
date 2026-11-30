// Links from the app to the static search pages (tools/seo builds them at real paths, not hash routes):
// English at /courses/ and /paths/, Sinhala and Tamil under /si/ and /ta/. The link follows the interface language.
import { getLang } from './i18n/index.ts';

export type SeoKind = 'courses' | 'paths';

/** The address of the static search page of `kind` in the current interface language. */
export function seoHref(kind: SeoKind): string {
  const lang = getLang();
  return lang === 'en' ? `/${kind}/` : `/${lang}/${kind}/`;
}
