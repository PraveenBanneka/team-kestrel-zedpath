// Display helpers shared by the app's screens: the UGC tables are in capitals and use compact codes.

/** "2024/2025" -> "24/25" */
import { locale } from './i18n/index.ts';

export function shortYear(y: string): string { return y.replace(/^\d{2}(\d{2})\/\d{2}(\d{2})$/, '$1/$2'); }

// Course and university names: shared with the search pages (tools/seo), so both always show the same names.
export { titleCase, shortInstitution, shortDuration } from '../shared/names.ts';

/** "2026-10-23" -> "23 Oct 2026" in the interface language (the date data was last checked against official sources). */
export function shortDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
}
