// Parts of NowWhat switched off for users (shared/features.ts): Journey and Groups (Praveen 2026-11-28) and the demo
// (2026-11-29). Accounts were off from 2026-11-29 and are back on, optional, from 2026-11-30. Enforced by the Worker, not only hidden in the app: every API path of a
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

// Every endpoint of the switched-off parts, as the app calls them (worker/account.ts, my-journey.ts, groups.ts, index.ts).
const HIDDEN: [string, string, unknown?][] = [
  ['GET', '/journey'], ['GET', '/me/journey'],
  ['PUT', '/me/journey/courses/001A'], ['DELETE', '/me/journey/courses/001A'],
  ['PUT', '/me/journey/notices/R043'], ['DELETE', '/me/journey/notices/R043'],
  ['PUT', '/me/journey/notices/R043/applied', { applied: true }], ['PUT', '/me/journey/steps/RESULTS', { done: true }],
  ['GET', '/groups'], ['POST', '/groups/join', { kind: 'COURSE', key: '001A' }], ['GET', '/groups/1'], ['POST', '/groups/1/leave'],
  ['GET', '/groups/1/live'], ['GET', '/groups/1/members'], ['POST', '/groups/1/report', { messageId: 'x' }],
  ['GET', '/blocks'], ['POST', '/blocks', { username: 'someone' }], ['DELETE', '/blocks/someone'],
  ['POST', '/auth/demo'],
];

describe('Journey, Groups and the demo are switched off; accounts are on (shared/features.ts)', () => {
  it('TC-156 pinned default: Journey, Groups and the demo are off, accounts on; each part has its API paths listed', () => {
    expect(FEATURES).toEqual({ journey: false, groups: false, accounts: true, demo: false });
    expect(FEATURE_PATHS.demo).toEqual(['/auth/demo']);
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

  it('TC-160 accounts are reachable again (sign-up, log in, /me), while the demo login stays 404 and creates nothing', async () => {
    const salt = await call('POST', '/auth/salt', { username: 'kasun01' });
    expect(salt.status).toBe(200);
    expect((await call('GET', '/me')).status).toBe(401);
    const signup = await call('POST', '/auth/signup', { username: 'student01', key: 'a'.repeat(64), profile: PROFILE,
      extras: { achievements: [], interests: [] }, consent: CONSENT_VERSION,
      contact: { fullName: 'Test Student', email: 'student@example.com', mobile: '0712345678', birthDate: '2006-05-01' } });
    expect(signup.status).toBe(201);
    const cookie = (signup.headers.get('set-cookie') ?? '').split(';')[0];
    expect((await call('GET', '/me', undefined, cookie)).status).toBe(200);
    const demo = await call('POST', '/auth/demo', undefined, cookie);
    expect(demo.status).toBe(404);
    expect(n("SELECT count(*) AS n FROM account WHERE demo_expires_at IS NOT NULL")).toBe(0);
  });
});
