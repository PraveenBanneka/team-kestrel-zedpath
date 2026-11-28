// Journey and Groups are switched off for users before the public launch (Praveen 2026-11-28; shared/features.ts).
// The switch is enforced by the Worker, not only hidden in the app: every API path of a switched-off part answers 404,
// with or without a session, and nothing is written. The rest of the app keeps working.
import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import app from './index.ts';
import { createTestD1 } from './testing/d1-sqlite.ts';
import { FEATURES, FEATURE_PATHS } from '../shared/features.ts';
import { CONSENT_VERSION } from '../shared/contact.ts';

const CONTACT = { fullName: 'Test Student', email: 'student@example.com', mobile: '0712345678', birthDate: '2006-05-01' };
const PROFILE = { stream: 'PHYS', district: 'KUR', zE4: 14200, al: { CMATH: 'B', PHY: 'C', CHEM: 'C' } };
const key = (s: string) => createHash('sha256').update(s).digest('hex');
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

// Every endpoint of the two parts, as the app calls them (worker/my-journey.ts, worker/groups.ts, worker/index.ts).
const HIDDEN: [string, string, unknown?][] = [
  ['GET', '/journey'], ['GET', '/me/journey'],
  ['PUT', '/me/journey/courses/001A'], ['DELETE', '/me/journey/courses/001A'],
  ['PUT', '/me/journey/notices/R043'], ['DELETE', '/me/journey/notices/R043'],
  ['PUT', '/me/journey/notices/R043/applied', { applied: true }], ['PUT', '/me/journey/steps/RESULTS', { done: true }],
  ['GET', '/groups'], ['POST', '/groups/join', { kind: 'COURSE', key: '001A' }], ['GET', '/groups/1'], ['POST', '/groups/1/leave'],
  ['GET', '/groups/1/live'], ['GET', '/groups/1/members'], ['POST', '/groups/1/report', { messageId: 'x' }],
  ['GET', '/blocks'], ['POST', '/blocks', { username: 'someone' }], ['DELETE', '/blocks/someone'],
];

describe('Journey and Groups are switched off (shared/features.ts)', () => {
  it('TC-156 pinned default: both parts are off, and each has its API paths listed', () => {
    expect(FEATURES).toEqual({ journey: false, groups: false });
    expect(FEATURE_PATHS.journey).toEqual(['/journey', '/me/journey', '/me/journey/*']);
    expect(FEATURE_PATHS.groups).toEqual(['/groups', '/groups/*', '/blocks', '/blocks/*']);
  });

  it('TC-157 every Journey and Groups endpoint answers 404, signed out and signed in, and writes nothing', async () => {
    const r = await call('POST', '/auth/signup', { username: 'kasun01', key: key('kasun01'), profile: PROFILE,
      extras: { achievements: [], interests: [] }, contact: CONTACT, consent: CONSENT_VERSION });
    expect(r.status).toBe(201);
    const cookie = r.headers.get('set-cookie')!.split(';')[0];
    for (const ck of [undefined, cookie])
      for (const [method, p, body] of HIDDEN) {
        const res = await call(method, p, body, ck);
        expect(res.status, `${method} ${p} ${ck ? 'signed in' : 'signed out'}`).toBe(404);
        expect(await res.json()).toEqual({ error: 'Not found' });
      }
    for (const t of ['journey_course', 'journey_notice', 'journey_step', 'group_member', 'account_block', 'group_rules_acceptance'])
      expect(n(`SELECT count(*) AS n FROM ${t}`), t).toBe(0);
  });

  it('TC-158 the rest of the API is untouched: health, meta, routes and the account still answer', async () => {
    for (const p of ['/health', '/meta', '/routes']) expect((await call('GET', p)).status, p).toBe(200);
    const r = await call('POST', '/auth/signup', { username: 'nimali02', key: key('nimali02'), profile: PROFILE,
      extras: { achievements: [], interests: [] }, contact: CONTACT, consent: CONSENT_VERSION });
    expect((await call('GET', '/me', undefined, r.headers.get('set-cookie')!.split(';')[0])).status).toBe(200);
  });
});
