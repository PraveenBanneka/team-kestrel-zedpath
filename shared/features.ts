// Which parts of NowWhat are switched on (Praveen 2026-11-28, before the public launch: "hide journey and groups from users";
// 2026-11-29: "disable account creation/logins and stuff, this is a simple site now"; 2026-11-30: "account creation should be
// allowed again", optional: nobody is pushed to sign up, results still work on the phone alone). The demo (sample student
// Kasun, ?demo=kasun, POST /auth/demo) stays off on its own switch (2026-11-29: "Remove the demo").
// ONE source of truth for both sides: the Worker refuses the API of a switched-off part (404, enforced on the server) and
// the app leaves out its tab, screens, intro slides and buttons. The code and every saved row stay untouched, so turning a
// part back on is flipping its value here and redeploying. Tests that exercise a hidden part switch it on with vi.mock.
export type Feature = 'journey' | 'groups' | 'accounts' | 'demo';

export const FEATURES: Readonly<Record<Feature, boolean>> = { journey: false, groups: false, accounts: true, demo: false };

/** API paths (under /api) that belong to each part; the Worker answers 404 for them while the part is off. */
export const FEATURE_PATHS: Readonly<Record<Feature, readonly string[]>> = {
  journey: ['/journey', '/me/journey', '/me/journey/*'],
  groups: ['/groups', '/groups/*', '/blocks', '/blocks/*'],
  accounts: ['/auth/*', '/me', '/me/*'],   // sign-up, login, recovery, logout, profile sync, contact, avatar, delete
  demo: ['/auth/demo'],                      // the sample-student account (CR-007); checked after accounts, so it stays 404
};
