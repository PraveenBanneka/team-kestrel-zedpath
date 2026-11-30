// Sign in with Google (migration 0015, worker/account.ts POST /auth/google + PUT /me/google), end to end on the real
// migrations (worker/testing/d1-sqlite.ts). Google itself is replaced by a locally generated RSA key: tokens are signed
// in-test and the JWKS fetch is stubbed, so nothing here talks to Google.
import { createHash } from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import app from './index.ts';
import { createTestD1 } from './testing/d1-sqlite.ts';
import { TEST_CLIENT_ID, jwksFetch, makeGoogleSigner, type GoogleSigner } from './testing/google-token.ts';
import { RECOVERY_RE, type GoogleNeedsSignup, type MeResponse, type SignupResponse } from '../shared/account.ts';
import { CONSENT_VERSION } from '../shared/contact.ts';

const state = vi.hoisted(() => ({ clientId: 'test-client.apps.googleusercontent.com' }));
vi.mock('../shared/google.ts', () => ({ get GOOGLE_CLIENT_ID() { return state.clientId; } }));
vi.mock('../shared/features.ts', async () => ({ ...(await vi.importActual<typeof import('../shared/features.ts')>('../shared/features.ts')),
  FEATURES: { journey: true, groups: true, accounts: true, demo: true } }));

const SUB = '110169484474386276334';
const CONTACT = { fullName: 'Test Student', email: 'student@example.com', mobile: '0712345678', birthDate: '2006-05-01' };
const key = (s: string) => createHash('sha256').update(s).digest('hex');      // stands in for the phone's PBKDF2 key
const counter = (limit: number) => { const n = new Map<string, number>();
  return { limit: async ({ key }: { key: string }) => { n.set(key, (n.get(key) ?? 0) + 1); return { success: n.get(key)! <= limit }; } }; };

let g: GoogleSigner, env: Env, raw: ReturnType<typeof createTestD1>['raw'];
beforeAll(async () => {
  g = await makeGoogleSigner('kid-e2e');
  vi.stubGlobal('fetch', jwksFetch(() => [g]));               // Google's JWKS endpoint, served locally
});
beforeEach(() => {
  state.clientId = TEST_CLIENT_ID;
  const t = createTestD1();
  raw = t.raw;
  env = { DB: t.d1, PEPPER: 'test-pepper', AUTH_LIMITER: counter(10), IP_LIMITER: counter(100) } as unknown as Env;
});

async function call(method: string, p: string, body?: unknown, cookie?: string, headers: Record<string, string> = {}) {
  return app.request(`/api${p}`, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body) }, env);
}
const cookieOf = (r: Response) => r.headers.get('set-cookie')!.split(';')[0];
const count = (table: string, where = '1', ...a: (string | number)[]) =>
  Number((raw.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${where}`).get(...a) as { n: number }).n);
const ACCOUNT_TABLES = ['account', 'password_login', 'google_login', 'recovery_code', 'session', 'student_contact', 'student_profile'];
const counts = () => Object.fromEntries(ACCOUNT_TABLES.map(t => [t, count(t)]));
const google = async (sub = SUB, signup?: Record<string, unknown>, over: Record<string, unknown> = {}) =>
  call('POST', '/auth/google', { credential: await g.token(sub, over), ...(signup ? { signup } : {}) });
async function googleSignup(username = 'kasun_g', sub = SUB, extra: Record<string, unknown> = {}) {
  const r = await google(sub, { username, consent: CONSENT_VERSION, ...extra });
  return { r, body: await r.json() as SignupResponse & { error?: string; field?: string }, cookie: r.status === 201 ? cookieOf(r) : '' };
}

describe('Google sign-in: switched off', () => {
  it('GGE-001 404 on both endpoints while GOOGLE_CLIENT_ID is empty (the default), nothing written', async () => {
    state.clientId = '';
    const before = counts();
    expect((await google()).status).toBe(404);
    expect((await call('PUT', '/me/google', { credential: 'x' })).status).toBe(404);   // 404 even without a session
    expect(counts()).toEqual(before);
  });
});

describe('Google sign-in: sign-up and sign-in', () => {
  it('GGE-002 a cross-site POST is refused (403) before anything is checked', async () => {
    const r = await call('POST', '/auth/google', { credential: await g.token(SUB) }, undefined, { Origin: 'https://evil.example' });
    expect(r.status).toBe(403);
  });
  it('GGE-003 a bad or expired token answers 401 with the agreed wording', async () => {
    for (const r of [await call('POST', '/auth/google', { credential: 'not.a.token' }), await google(SUB, undefined, { exp: 1000 }),
      await google(SUB, undefined, { aud: 'other' }), await call('POST', '/auth/google', {})]) {
      expect(r.status).toBe(401);
      expect(await r.json()).toEqual({ error: 'Google sign-in failed or expired. Try again' });
    }
  });
  it('GGE-004 an unknown Google account without a sign-up form: {needsSignup, prefill}, nothing written', async () => {
    const before = counts();
    const r = await google();
    expect(r.status).toBe(200);
    expect(r.headers.get('set-cookie')).toBeNull();
    expect(await r.json()).toEqual({ needsSignup: true, prefill: { fullName: 'Nimal Perera', email: `${SUB}@gmail.example` } } satisfies GoogleNeedsSignup);
    expect(counts()).toEqual(before);
  });
  it('GGE-005 sign-up (username + consent only) creates account, password_login, google_login, recovery_code, session; google_login holds only the subject', async () => {
    const before = counts();
    const { r, body, cookie } = await googleSignup();
    expect(r.status).toBe(201);
    expect(Object.keys(body).sort()).toEqual(['recoveryCode', 'username']);
    expect(body.username).toBe('kasun_g');
    expect(body.recoveryCode).toMatch(RECOVERY_RE);
    expect(cookie).toMatch(/^zp_session=[0-9a-f]{64}$/);
    const after = counts();
    for (const t of ['account', 'password_login', 'google_login', 'recovery_code', 'session']) expect(after[t] - before[t], t).toBe(1);
    expect(after.student_contact).toBe(before.student_contact);              // contact optional and not sent: none stored
    const row = raw.prepare('SELECT * FROM google_login').get() as Record<string, unknown>;
    expect(Object.keys(row).sort()).toEqual(['account_id', 'google_sub', 'linked_at']);
    expect(row.google_sub).toBe(SUB);
    const acc = raw.prepare('SELECT auth_subject FROM account WHERE account_id = ?').get(row.account_id as number) as { auth_subject: string };
    expect(acc.auth_subject).toMatch(/^google:[0-9a-f]{32}$/);               // opaque: not the Google subject
    const dump = JSON.stringify(raw.prepare('SELECT * FROM account a JOIN password_login USING (account_id)').all());
    expect(dump).not.toContain(SUB);
    expect(dump).not.toContain('gmail.example');
    const me = await (await call('GET', '/me', undefined, cookie)).json() as MeResponse;
    expect(me).toMatchObject({ username: 'kasun_g', google: true, contact: null, demo: false, role: 'STUDENT' });
  });
  it('GGE-006 sign-up with contact and results saves them; an invalid contact or missing consent is refused', async () => {
    expect((await googleSignup('a_user', SUB, { consent: 'no' })).r.status).toBe(400);
    const badContact = await googleSignup('a_user', SUB, { contact: { ...CONTACT, mobile: '123' } });
    expect([badContact.r.status, badContact.body.field]).toEqual([400, 'mobile']);
    expect((await googleSignup('Bad Name!')).body.field).toBe('username');
    expect(count('account')).toBe(0);
    const ok = await googleSignup('a_user', SUB, { contact: CONTACT,
      profile: { stream: 'PHYS', district: 'KUR', zE4: 14821, al: { CMATH: 'B', PHY: 'C', ICT: 'A' } } });
    expect(ok.r.status).toBe(201);
    const me = await (await call('GET', '/me', undefined, ok.cookie)).json() as MeResponse;
    expect(me.contact).toEqual({ ...CONTACT, mobile: '+94712345678' });
    expect(me.profile?.district).toBe('KUR');
  });
  it('GGE-007 a second Google sign-in reaches the same account (new session, MeResponse)', async () => {
    const first = await googleSignup();
    const r = await google();
    expect(r.status).toBe(200);
    const me = await r.json() as MeResponse;
    expect(me).toMatchObject({ username: 'kasun_g', google: true });
    expect(cookieOf(r)).not.toBe(first.cookie);
    expect(count('account')).toBe(1);
    expect(count('session')).toBe(2);
  });
  it('GGE-008 username taken: 409 on field username, nothing written', async () => {
    await call('POST', '/auth/signup', { username: 'taken_1', key: key('pw'), profile: null, extras: {}, contact: CONTACT, consent: CONSENT_VERSION });
    const before = counts();
    const { r, body } = await googleSignup('taken_1');
    expect([r.status, body.field]).toEqual([409, 'username']);
    expect(counts()).toEqual(before);
  });
  it('GGE-009 the same Google account signing up twice: second is a login, a forced duplicate insert is 409', async () => {
    await googleSignup('first_one');
    // With the account known, a sign-up form is ignored: the student is simply logged in (no second account).
    const again = await googleSignup('second_one');
    expect(again.r.status).toBe(200);
    expect(count('account')).toBe(1);
    // The race (two sign-ups in flight): google_sub UNIQUE aborts the second batch with the agreed message.
    const realFirst = env.DB.prepare.bind(env.DB);
    let hide = true;                                            // make the "known" lookup miss once, as in a race
    (env.DB as unknown as { prepare: typeof env.DB.prepare }).prepare = (sql: string) =>
      hide && sql.includes('FROM google_login g JOIN password_login') ? (hide = false, realFirst(sql.replace('g.google_sub = ?', 'g.google_sub = ? AND 0'))) : realFirst(sql);
    const raced = await googleSignup('second_one');
    expect([raced.r.status, raced.body.error]).toEqual([409, 'This Google account already has a NowWhat account']);
    expect(count('account')).toBe(1);
    expect(count('password_login', "username = 'second_one'")).toBe(0);
  });
  it('GGE-010 a Google-only account cannot log in with a password', async () => {
    await googleSignup('g_only');
    for (const pw of ['', 'password', 'g_only']) {
      const r = await call('POST', '/auth/login', { username: 'g_only', key: key(pw) });
      expect(r.status).toBe(401);
    }
  });
  it('GGE-011 recovery code -> new password -> password login works; Google still works too', async () => {
    const { body } = await googleSignup('g_rec');
    const salt = await (await call('POST', '/auth/salt', { username: 'g_rec' })).json() as { salt: string };
    expect(salt.salt).toMatch(/^[0-9a-f]{32}$/);
    const rec = await call('POST', '/auth/recover', { username: 'g_rec', code: body.recoveryCode, key: key('new-password') });
    expect(rec.status).toBe(200);
    expect((await rec.json() as SignupResponse).recoveryCode).toMatch(RECOVERY_RE);
    const login = await call('POST', '/auth/login', { username: 'g_rec', key: key('new-password') });
    expect(login.status).toBe(200);
    expect((await login.json() as MeResponse).google).toBe(true);
    expect((await google()).status).toBe(200);
  });
  it('GGE-012 Google limiter: the 11th try in a minute for one Google account answers 429', async () => {
    await googleSignup();
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await google()).status);
    expect(statuses.slice(0, 9).every(s => s === 200)).toBe(true);        // sign-up used 1 of the 10
    expect(statuses.at(-1)).toBe(429);
  });
});

describe('Google sign-in: linking and deleting', () => {
  async function passwordAccount(username = 'pw_user') {
    const r = await call('POST', '/auth/signup', { username, key: key('pw-1'), profile: null, extras: {}, contact: CONTACT, consent: CONSENT_VERSION });
    expect(r.status).toBe(201);
    return cookieOf(r);
  }
  const link = async (cookie: string, sub = SUB) => call('PUT', '/me/google', { credential: await g.token(sub) }, cookie);

  it('GGE-013 a password account links Google; then a Google sign-in reaches it; linking again is a no-op', async () => {
    const cookie = await passwordAccount();
    expect((await (await call('GET', '/me', undefined, cookie)).json() as MeResponse).google).toBe(false);
    const r = await link(cookie);
    expect(r.status).toBe(200);
    expect((await r.json() as MeResponse)).toMatchObject({ username: 'pw_user', google: true });
    const g2 = await google();
    expect(g2.status).toBe(200);
    expect((await g2.json() as MeResponse).username).toBe('pw_user');
    expect((await link(cookie)).status).toBe(200);
    expect(count('google_login')).toBe(1);
    expect((await call('POST', '/auth/login', { username: 'pw_user', key: key('pw-1') })).status).toBe(200);   // password still works
  });
  it('GGE-014 linking a Google account used elsewhere: 409; a second, different Google account: 409', async () => {
    await googleSignup('owner_g');
    const cookie = await passwordAccount();
    const r = await link(cookie);
    expect(r.status).toBe(409);
    expect((await r.json() as { error: string }).error).toBe('This Google account is already linked to another NowWhat account');
    expect((await link(cookie, '222')).status).toBe(200);
    expect((await link(cookie, '333')).status).toBe(409);
    expect(count('google_login')).toBe(2);
  });
  it('GGE-015 linking needs a session (401) and a valid token (401)', async () => {
    expect((await call('PUT', '/me/google', { credential: await g.token(SUB) })).status).toBe(401);
    const cookie = await passwordAccount();
    expect((await call('PUT', '/me/google', { credential: 'junk' }, cookie)).status).toBe(401);
    expect(count('google_login')).toBe(0);
  });
  it('GGE-016 a demo account cannot link Google (403)', async () => {
    const d = await call('POST', '/auth/demo');
    expect(d.status).toBe(201);
    const r = await link(cookieOf(d));
    expect(r.status).toBe(403);
    expect(count('google_login')).toBe(0);
  });
  it('GGE-017 DELETE /me removes the google_login row (cascade); the Google account can then sign up afresh', async () => {
    const { cookie } = await googleSignup();
    expect((await call('DELETE', '/me', undefined, cookie)).status).toBe(204);
    for (const t of ['account', 'password_login', 'google_login', 'recovery_code', 'session']) expect(count(t), t).toBe(0);
    expect(await (await google()).json()).toMatchObject({ needsSignup: true });
  });
});
