// Which parts of NowWhat are switched on (Praveen 2026-11-28, before the public launch: "hide journey and groups from users";
// 2026-11-29: "disable account creation/logins and stuff, this is a simple site now"). With accounts off, results, list and
// settings live only on the phone; "Try the demo" loads the labelled example student on the phone, with no server account.
// ONE source of truth for both sides: the Worker refuses the API of a switched-off part (404, enforced on the server) and
// the app leaves out its tab, screens, intro slides and buttons. The code and every saved row stay untouched, so turning a
// part back on is flipping its value here and redeploying. Tests that exercise a hidden part switch it on with vi.mock.
export type Feature = 'journey' | 'groups' | 'accounts';

export const FEATURES: Readonly<Record<Feature, boolean>> = { journey: false, groups: false, accounts: false };

/** API paths (under /api) that belong to each part; the Worker answers 404 for them while the part is off. */
export const FEATURE_PATHS: Readonly<Record<Feature, readonly string[]>> = {
  journey: ['/journey', '/me/journey', '/me/journey/*'],
  groups: ['/groups', '/groups/*', '/blocks', '/blocks/*'],
  accounts: ['/auth/*', '/me', '/me/*'],   // sign-up, login, demo account, recovery, logout, profile sync, contact, avatar, delete
};
