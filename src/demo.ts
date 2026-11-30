// Demo mode for the Gate 3 recording (Praveen 2026-10-11): opening the app with ?demo=kasun prefills sign-up and
// About you with the sample student Kasun Perera, so the video shows the flow without minutes of typing. Off unless that
// link is used (safe default: every real student sees empty forms). Remembered on the phone (localStorage), so the installed app also gets it.
// The email and mobile are placeholders and are never contacted.
// Never a password (security audit run-1, lead 1/5): a prefilled password would be public. The student types their own.
export { DEMO_USERNAME, DEMO_CONTACT, DEMO_PROFILE, DEMO_EXTRAS } from '../shared/demo-data.ts';
import { FEATURES } from '../shared/features.ts';

const KEY = 'zedpath.demo';

export function demoOn(): boolean {
  // Praveen 2026-11-29 ("Remove the demo", then "Hide" for this link): the simple site (accounts off, shared/features.ts)
  // ignores ?demo=kasun entirely, so no visitor ever sees the sample student prefilled, even from an old saved link.
  // 2026-11-30: accounts are back on, but the demo has its own switch (FEATURES.demo, off), so this stays off.
  if (!FEATURES.demo) return false;
  try {
    if (/[?&#/]demo=kasun/i.test(location.href)) localStorage.setItem(KEY, '1');      // before or after the #
    return localStorage.getItem(KEY) === '1';
  } catch { return false; }                     // no browser storage (tests, private mode): demo stays off
}
