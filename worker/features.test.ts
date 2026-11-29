// Parts of NowWhat switched off for users (shared/features.ts): Journey and Groups (Praveen 2026-11-28) and accounts
// (2026-11-29: "this is a simple site now"). Enforced by the Worker, not only hidden in the app: every API path of a
// switched-off part answers 404 before any handler or session check runs, and nothing is written. The rest keeps working.
import { beforeEach, describe, expect, it } from 'vitest';
import app from './index.ts';
import { createTestD1 } from './testing/d1-sqlite.ts';
import { FEATURES, FEATURE_PATHS } from '../shared/features.ts';
import { CONSENT_VERSION } from '../shared/contact.ts';

const PROFILE = { stream: 'PHYS', district: 'KUR', zE4: 14200, al: { CMATH: 'B', PHY: 'C', CHEM: 'C' } };
let env: Env, raw: ReturnType<typeof createTestD1>['raw'];
beforeEach(() => {
  const t = createTestD1(); raw = t.raw;
  const allow = { limit: async () => ({ success: true }) };
  env = { DB: t.d1, PEPPER: 'p', AUTH_LIMITER: allow, IP_LIMITER: allow } as unknown as Env;
});
const call = (method: string, p: string, body?: unknown, cookie?: string) => app.request(`/api${p}`, { method,
  headers: { 'Content-Type': 'application/json', Origin: 'http://localhost', ...(cookie ? { Cookie: cookie } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body) }, env);
const n = (sql: string) => (raw.prepare(sql).get() as { n: number }).n;

// Every endpoint of the three parts, as the app calls them (worker/account.ts, my-journey.ts, groups.ts, index.ts).
const HIDDEN: [string, string, unknown?][] = [
  ['GET', '/journey'], ['GET', '/me/journey'],
  ['PUT', '/me/journey/courses/001A'], ['DELETE', '/me/journey/courses/001A'],
  ['PUT', '/me/journey/notices/R043'], ['DELETE', '/me/journey/notices/R043'],
  ['PUT', '/me/journey/notices/R043/applied', { applied: true }], ['PUT', '/me/journey/steps/RESULTS', { done: true }],
  ['GET', '/groups'], ['POST', '/groups/join', { kind: 'COURSE', key: '001A' }], ['GET', '/groups/1'], ['POST', '/groups/1/leave'],
  ['GET', '/groups/1/live'], ['GET', '/groups/1/members'], ['POST', '/groups/1/report', { messageId: 'x' }],
  ['GET', '/blocks'], ['POST', '/blocks', { username: 'someone' }], ['DELETE', '/blocks/someone'],
  ['POST', '/auth/salt', { username: 'kasun01' }],
  ['POST', '/auth/signup', { username: 'kasun01', key: 'a'.repeat(64), profile: PROFILE, extras: { achievements: [], interests: [] }, consent: CONSENT_VERSION }],
  ['POST', '/auth/demo'], ['POST', '/auth/login', { username: 'kasun01', key: 'a'.repeat(64) }],
  ['POST', '/auth/recover', { username: 'kasun01', code: 'x' }], ['POST', '/auth/logout'], ['POST', '/auth/logout-all'],
  ['GET', '/me'], ['PUT', '/me', { profile: PROFILE }], ['PUT', '/me/contact', {}], ['PUT', '/me/avatar', { avatar: 'a01' }], ['DELETE', '/me'],
];

describe('Journey, Groups and accounts are switched off (shared/features.ts)', () => {
  it('TC-156 pinned default: all three parts are off, and each has its API paths listed', () => {
    expect(FEATURES).toEqual({ journey: false, groups: false, accounts: false });
    expect(FEATURE_PATHS.journey).toEqual(['/journey', '/me/journey', '/me/journey/*']);
    expect(FEATURE_PATHS.groups).toEqual(['/groups', '/groups/*', '/blocks', '/blocks/*']);
    expect(FEATURE_PATHS.accounts).toEqual(['/auth/*', '/me', '/me/*']);
  });

  it('TC-157 every endpoint of those parts answers 404, with or without a session cookie, and writes nothing', async () => {
    for (const ck of [undefined, 'zp_session=' + 'f'.repeat(64)])
      for (const [method, p, body] of HIDDEN) {
        const res = await call(method, p, body, ck);
        expect(res.status, `${method} ${p} ${ck ? 'with cookie' : 'no cookie'}`).toBe(404);
        expect(await res.json()).toEqual({ error: 'Not found' });
      }
    for (const t of ['account', 'session', 'journey_course', 'journey_notice', 'journey_step', 'group_member', 'account_block', 'group_rules_acceptance'])
      expect(n(`SELECT count(*) AS n FROM ${t}`), t).toBe(0);
  });

  it('TC-158 the simple site still works: health, meta, routes and results (no account needed)', async () => {
    for (const p of ['/health', '/meta', '/routes']) expect((await call('GET', p)).status, p).toBe(200);
    const r = await call('POST', '/results', PROFILE);
    expect(r.status).toBe(200);
    expect(((await r.json()) as { counts: Record<string, number> }).counts).toBeDefined();
  });
});
