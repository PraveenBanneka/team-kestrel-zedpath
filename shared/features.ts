// Which parts of FindMyWay are switched on (Praveen 2026-11-28, before the public launch: "hide journey and groups from users").
// ONE source of truth for both sides: the Worker refuses the API of a switched-off part (404, enforced on the server) and
// the app leaves out its tab, screens, intro slides and buttons. The code and every saved row stay untouched, so turning a
// part back on is flipping its value here and redeploying. Tests that exercise a hidden part switch it on with vi.mock.
export type Feature = 'journey' | 'groups';

export const FEATURES: Readonly<Record<Feature, boolean>> = { journey: false, groups: false };

/** API paths (under /api) that belong to each part; the Worker answers 404 for them while the part is off. */
export const FEATURE_PATHS: Readonly<Record<Feature, readonly string[]>> = {
  journey: ['/journey', '/me/journey', '/me/journey/*'],
  groups: ['/groups', '/groups/*', '/blocks', '/blocks/*'],
};
