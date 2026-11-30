// Student accounts API (CR-001, approved 2026-10-05). Mounted under /api by worker/index.ts.
//   POST /auth/salt     {username}             -> {salt, kdf}   (same answer shape for unknown usernames)
//   POST /auth/signup   {username, key, profile, extras, inviteCode?} -> 201 {username, recoveryCode} + session cookie
//                       (with a valid senior invite code: a SENIOR account, verified for the invite's institution, CR-002)
//   POST /auth/login    {username, key}        -> MeResponse + session cookie
//   POST /auth/recover  {username, code, key}  -> {username, recoveryCode} + session cookie (all other sessions end)
//   POST /auth/logout | /auth/logout-all       -> 204
//   GET /me | PUT /me {profile, extras} | DELETE /me (deletes the account and every row under it)
//   PUT /me/contact {contact, consent}       -> MeResponse (CR-003: completes or edits the compulsory contact details)
//   POST /auth/google {credential, signup?}  -> 200 MeResponse | 200 {needsSignup, prefill} | 201 {username, recoveryCode}
//   PUT /me/google {credential}              -> MeResponse (links Google to the signed-in account)
//   Both answer 404 while shared/google.ts GOOGLE_CLIENT_ID is '' (Google sign-in off, the default). ZP-DOC-06.
// CR-003: sign-up also requires {contact, consent}: full name, email, Sri Lankan mobile, date of birth, agreed wording.
// Security model: the password never reaches the server (the phone sends key = PBKDF2(password, salt, 600000));
// the server stores SHA-256(key), so a login costs microseconds of CPU (Free plan: 10 ms per request).
// Which account a request acts on comes ONLY from the session cookie, never from the request body.
import { Hono, type Context, type Next } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { ApiError, ProfileInput } from '../shared/api.ts';
import {
  ACHIEVEMENT_KINDS, ACTIVITY_MAX, INTERESTS, KDF, KEY_HEX_RE, LEVELS, MAX_ACHIEVEMENTS, PLACES, RECOVERY_RE, SESSION_DAYS,
  USERNAME_RE, isAvatar, normaliseUsername, type Achievement, type Extras, type GoogleNeedsSignup, type MeResponse, type SaltResponse,
  type SignupResponse,
} from '../shared/account.ts';
import { parseProfile } from './rulebook.ts';
import { CONSENT_VERSION, parseContact, type Contact } from '../shared/contact.ts';
import { DEMO_CONTACT, DEMO_EXTRAS, DEMO_PROFILE } from '../shared/demo-data.ts';
import { GOOGLE_CLIENT_ID } from '../shared/google.ts';
import { googleKeys, verifyGoogleIdToken } from './google.ts';


export type AppEnv = { Bindings: Env; Variables: { accountId: number; username: string; tokenHash: string } };
type C = Context<AppEnv>;

const COOKIE = 'zp_session';
const COOKIE_OPTS = { httpOnly: true, secure: true, sameSite: 'Lax', path: '/api' } as const;
const enc = new TextEncoder();
const hex = (b: ArrayBuffer | Uint8Array) => [...(b instanceof Uint8Array ? b : new Uint8Array(b))].map(x => x.toString(16).padStart(2, '0')).join('');
const fromHex = (h: string) => new Uint8Array((h.match(/../g) ?? []).map(x => parseInt(x, 16)));
const randomHex = (bytes: number) => hex(crypto.getRandomValues(new Uint8Array(bytes)));
export const sha256Hex = async (data: Uint8Array) => hex(await crypto.subtle.digest('SHA-256', data));
const nowIso = () => new Date().toISOString();
async function hmacHex(secret: string, msg: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
/** Constant-time comparison of two hex strings of equal length. */
function sameHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
/** 80 random bits as XXXX-XXXX-XXXX-XXXX (RFC 4648 base32: letters A-Z and digits 2-7 only). */
function newRecoveryCode(): string {
  let bits = 0, val = 0, out = '';
  for (const x of crypto.getRandomValues(new Uint8Array(10))) {
    val = ((val << 8) | x) & 0xfff; bits += 8;
    while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; }
  }
  return out.match(/.{4}/g)!.join('-');
}
/** Typed-back codes: case, spaces and dashes do not matter, and the digits 0, 1 and 8 (never in a code) are read as
 *  the letters they get mistaken for: O, I and B. */
export const normaliseCode = (s: string) => (s.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/0/g, 'O').replace(/1/g, 'I')
  .replace(/8/g, 'B').match(/.{1,4}/g) ?? []).join('-');
const saltFor = async (pepper: string, username: string) => (await hmacHex(pepper, `salt:${username}`)).slice(0, 32);
export const err = (c: C, status: 400 | 401 | 403 | 404 | 409 | 429 | 503, error: string, field?: string) =>
  c.json({ error, ...(field ? { field } : {}) } satisfies ApiError, status);
const body = async (c: C) => (await c.req.json().catch(() => null)) as Record<string, unknown> | null;

export const accountRoutes = new Hono<AppEnv>();

// The feature is off until the database and the server secret exist (safe default: the app works without accounts).
export const ready = async (c: C, next: Next) => {
  if (!c.env.DB || !c.env.PEPPER) return err(c, 503, 'Accounts are not available yet');
  await next();
};
// Writes from other websites are refused (browsers always send Origin on cross-site POST/PUT/DELETE).
/** True when the request carries an Origin from another site; "null" or malformed counts as cross-site (never a 500). */
export function crossSite(c: Context): boolean {
  const origin = c.req.header('Origin');
  if (!origin) return false;
  try { return new URL(origin).host !== new URL(c.req.url).host; } catch { return true; }
}
export const sameOrigin = async (c: C, next: Next) => {
  if (!['GET', 'HEAD'].includes(c.req.method) && crossSite(c)) return err(c, 403, 'Cross-site request refused');
  await next();
};
/** Two limits: 10/min per action + IP + username (guessing one account) and 100/min per IP (floods). Never per IP
 *  alone at the low limit: a school lab or a home Wi-Fi puts many students behind one IP. */
const limited = async (c: C, action: string, username: string) => {
  const checks = [c.env.AUTH_LIMITER?.limit({ key: `${action}:${ip(c)}:${username}` }), c.env.IP_LIMITER?.limit({ key: `ip:${ip(c)}` })];
  return (await Promise.all(checks)).some(r => r && !r.success);
};
/** The client network for limits: an IPv4 address, or an IPv6 /64 (one home or phone network; audit lead 12). */
export const ipBucket = (raw: string) => raw.includes(':') ? raw.split(':').slice(0, 4).join(':') + '::/64' : raw;
const ip = (c: C) => ipBucket(c.req.header('CF-Connecting-IP') ?? 'local');

export const requireSession = async (c: C, next: Next) => {
  const token = getCookie(c, COOKIE);
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return err(c, 401, 'Please log in');
  const tokenHash = await sha256Hex(fromHex(token));
  const row = await c.env.DB.prepare(`SELECT s.account_id AS accountId, p.username AS username FROM session s
      JOIN password_login p USING (account_id) WHERE s.token_hash = ? AND s.expires_at > ?`)
    .bind(tokenHash, nowIso()).first<{ accountId: number; username: string }>();
  if (!row) { deleteCookie(c, COOKIE, COOKIE_OPTS); return err(c, 401, 'Please log in'); }
  c.set('accountId', row.accountId); c.set('username', row.username); c.set('tokenHash', tokenHash);
  await next();
};

// Google sign-in is off until its public client id is set (shared/google.ts): 404 before anything else, like a feature switch.
const googleOn = async (c: C, next: Next) => GOOGLE_CLIENT_ID ? next() : err(c, 404, 'Not found');
for (const p of ['/auth/google', '/me/google']) accountRoutes.use(p, googleOn);
for (const p of ['/auth/*', '/me']) accountRoutes.use(p, ready, sameOrigin);
accountRoutes.use('/auth/logout', requireSession);
accountRoutes.use('/auth/logout-all', requireSession);
accountRoutes.use('/me', requireSession);
accountRoutes.use('/me/*', ready, sameOrigin, requireSession);
/** Audit lead 8: a signed-in account may write at most 100 times a minute (profile, Journey, groups, blocks). */
export const accountBudget = async (c: C, next: Next) => {
  if (!['GET', 'HEAD'].includes(c.req.method) && c.env.IP_LIMITER && !(await c.env.IP_LIMITER.limit({ key: `acct:${c.get('accountId')}` })).success)
    return err(c, 429, 'Too many changes. Wait a minute and try again');
  await next();
};
accountRoutes.use('/me', accountBudget);
accountRoutes.use('/me/*', accountBudget);

// ---------------------------------------------------------------- validation
export function parseExtras(x: unknown): Extras | ApiError {
  const e = (x ?? {}) as Partial<Extras>;
  const ach = e.achievements ?? [], ints = e.interests ?? [];
  if (!Array.isArray(ach) || !Array.isArray(ints)) return { error: 'Achievements and interests must be lists' };
  if (ach.length > MAX_ACHIEVEMENTS) return { error: `At most ${MAX_ACHIEVEMENTS} achievements`, field: 'achievements' };
  const achievements: Achievement[] = [];
  for (const a of ach as Partial<Achievement>[]) {
    const activity = typeof a?.activity === 'string' ? a.activity.trim() : '';
    if (!activity || activity.length > ACTIVITY_MAX) return { error: `Each achievement needs a name of up to ${ACTIVITY_MAX} characters`, field: 'achievements' };
    if (!(ACHIEVEMENT_KINDS as readonly unknown[]).includes(a.kind) || !(LEVELS as readonly unknown[]).includes(a.level)
      || !(PLACES as readonly unknown[]).includes(a.place) || !Number.isInteger(a.year) || a.year! < 2000 || a.year! > 2100)
      return { error: 'An achievement has an unknown type, level, result or year', field: 'achievements' };
    achievements.push({ id: '', activity, kind: a.kind!, level: a.level!, place: a.place!, year: a.year! });
  }
  if (!ints.every(i => (INTERESTS as readonly unknown[]).includes(i)) || new Set(ints).size !== ints.length)
    return { error: 'Unknown interest', field: 'interests' };
  return { achievements, interests: ints as string[] };
}

/** Statements that replace the student's profile and extras. `id` is SQL yielding the account_id plus its args. */
function saveStatements(db: D1Database, id: { sql: string; args: unknown[] }, p: ProfileInput | null, e: Extras, now: string) {
  const s = (sql: string, ...args: unknown[]) => db.prepare(sql).bind(...id.args, ...args);
  const out: D1PreparedStatement[] = [];
  if (p) {
    out.push(s(`INSERT INTO student_profile (account_id, stream_code, district_code, z_e4, updated_at) VALUES (${id.sql}, ?, ?, ?, ?)
      ON CONFLICT (account_id) DO UPDATE SET stream_code = excluded.stream_code, district_code = excluded.district_code,
      z_e4 = excluded.z_e4, updated_at = excluded.updated_at`, p.stream, p.district, p.zE4, now));
    out.push(s(`DELETE FROM student_subject WHERE account_id = ${id.sql}`));
    Object.entries(p.al).forEach(([code, grade], i) =>
      out.push(s(`INSERT INTO student_subject (account_id, position, subject_code, grade) VALUES (${id.sql}, ?, ?, ?)`, i + 1, code, grade)));
  }
  out.push(s(`DELETE FROM student_achievement WHERE account_id = ${id.sql}`));
  e.achievements.forEach((a, i) => out.push(s(`INSERT INTO student_achievement (account_id, position, activity, kind, level, place, year)
    VALUES (${id.sql}, ?, ?, ?, ?, ?, ?)`, i + 1, a.activity, a.kind, a.level, a.place, a.year)));
  out.push(s(`DELETE FROM student_interest WHERE account_id = ${id.sql}`));
  e.interests.forEach(t => out.push(s(`INSERT INTO student_interest (account_id, interest) VALUES (${id.sql}, ?)`, t)));
  return out;
}

async function loadMe(db: D1Database, accountId: number, username: string): Promise<MeResponse> {
  const [acc, p, subs, ach, ints, ct] = await db.batch([
    db.prepare(`SELECT a.role, a.avatar, a.demo_expires_at, c.name_en AS course, i.name_en AS institution, v.study_year AS year,
      EXISTS (SELECT 1 FROM google_login g WHERE g.account_id = a.account_id) AS google FROM account a
      LEFT JOIN senior_invite v ON v.redeemed_by = a.account_id LEFT JOIN course c ON c.course_code = v.course_code
      LEFT JOIN institution i ON i.letter = v.institution_letter WHERE a.account_id = ?`).bind(accountId),
    db.prepare('SELECT stream_code, district_code, z_e4 FROM student_profile WHERE account_id = ?').bind(accountId),
    db.prepare('SELECT subject_code, grade FROM student_subject WHERE account_id = ? ORDER BY position').bind(accountId),
    db.prepare('SELECT achievement_id, activity, kind, level, place, year FROM student_achievement WHERE account_id = ? ORDER BY position').bind(accountId),
    db.prepare('SELECT interest FROM student_interest WHERE account_id = ?').bind(accountId),
    db.prepare('SELECT full_name, email, mobile, birth_date FROM student_contact WHERE account_id = ?').bind(accountId),
  ]);
  const c = (ct.results as { full_name: string; email: string; mobile: string; birth_date: string }[])[0];
  const prof = (p.results as { stream_code: ProfileInput['stream']; district_code: string; z_e4: number }[])[0];
  const al = Object.fromEntries((subs.results as { subject_code: string; grade: string }[]).map(r => [r.subject_code, r.grade]));
  const order = (t: string) => (INTERESTS as readonly string[]).indexOf(t);
  const a = (acc.results as { role: string; avatar: string | null; demo_expires_at: string | null; course: string | null; institution: string | null; year: number | null; google: number }[])[0];
  return {
    username,
    role: a?.role === 'SENIOR' ? 'SENIOR' : 'STUDENT',
    senior: a?.role === 'SENIOR' && a.course && a.institution && a.year ? { course: a.course, institution: a.institution, year: a.year } : null,
    contact: c ? { fullName: c.full_name, email: c.email, mobile: c.mobile, birthDate: c.birth_date } : null,
    avatar: isAvatar(a?.avatar) ? a.avatar : null,
    demo: !!a?.demo_expires_at,
    google: !!a?.google,
    profile: prof ? { stream: prof.stream_code, district: prof.district_code, zE4: prof.z_e4, al: al as ProfileInput['al'] } : null,
    extras: {
      achievements: (ach.results as (Omit<Achievement, 'id'> & { achievement_id: number })[])
        .map(({ achievement_id, ...a }) => ({ id: `a${achievement_id}`, ...a })),
      interests: (ints.results as { interest: string }[]).map(r => r.interest).sort((a, b) => order(a) - order(b)),
    },
  };
}

/** Inserts or replaces the account's contact details (CR-003). `id` is SQL yielding the account_id plus its args. */
function contactStatement(db: D1Database, id: { sql: string; args: unknown[] }, c: Contact, now: string) {
  return db.prepare(`INSERT INTO student_contact (account_id, full_name, email, mobile, birth_date, consent_version, consent_at, updated_at)
      VALUES (${id.sql}, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (account_id) DO UPDATE SET full_name = excluded.full_name, email = excluded.email, mobile = excluded.mobile,
        birth_date = excluded.birth_date, consent_version = excluded.consent_version, consent_at = excluded.consent_at, updated_at = excluded.updated_at,
        email_verified_at = CASE WHEN student_contact.email = excluded.email THEN student_contact.email_verified_at END,
        mobile_verified_at = CASE WHEN student_contact.mobile = excluded.mobile THEN student_contact.mobile_verified_at END`)
    .bind(...id.args, c.fullName, c.email, c.mobile, c.birthDate, CONSENT_VERSION, now, now);
}

function sessionStatement(db: D1Database, idSql: string, idArgs: unknown[], tokenHash: string) {
  const now = new Date(), exp = new Date(now.getTime() + SESSION_DAYS * 86_400_000);
  return db.prepare(`INSERT INTO session (token_hash, account_id, created_at, expires_at) VALUES (?, ${idSql}, ?, ?)`)
    .bind(tokenHash, ...idArgs, now.toISOString(), exp.toISOString());
}
const setSessionCookie = (c: C, token: string) => setCookie(c, COOKIE, token, { ...COOKIE_OPTS, maxAge: SESSION_DAYS * 86_400 });

// ---------------------------------------------------------------- routes
accountRoutes.post('/auth/salt', async c => {
  const b = await body(c);
  const username = normaliseUsername(String(b?.username ?? ''));
  if (!USERNAME_RE.test(username)) return err(c, 400, 'Usernames are 3 to 24 characters: letters, numbers, dot or underscore', 'username');
  if (await limited(c, 'salt', username)) return err(c, 429, 'Too many tries. Wait a minute and try again');
  const derived = await saltFor(c.env.PEPPER, username);                  // computed every time: same cost either way
  const row = await c.env.DB.prepare('SELECT salt FROM password_login WHERE username = ?').bind(username).first<{ salt: string }>();
  return c.json({ salt: row?.salt ?? derived, kdf: KDF } satisfies SaltResponse);
});

/** What a sign-up form carries besides the credential: username, results/extras or a senior invite, contact + consent.
 *  Shared by /auth/signup (contact compulsory, CR-003) and /auth/google (contact optional: owner 2026-11-30). */
interface SignupFields { username: string; profile: ProfileInput | null; extras: Extras; contact: Contact | null; invite: string | null }
function parseSignupFields(b: Record<string, unknown> | null, contactRequired: boolean): SignupFields | ApiError {
  const username = normaliseUsername(String(b?.username ?? ''));
  if (!USERNAME_RE.test(username)) return { error: 'Usernames are 3 to 24 characters: letters, numbers, dot or underscore', field: 'username' };
  const profile = b?.profile == null ? null : parseProfile(b.profile, true);
  if (profile && 'error' in profile) return profile;
  const extras = parseExtras(b?.extras);
  if ('error' in extras) return extras;
  let contact: Contact | null = null;
  if (contactRequired || b?.contact != null) {
    const r = parseContact(b?.contact, b?.consent, nowIso().slice(0, 10));
    if (!r.ok) return { error: r.error, field: r.field };
    contact = r.contact;
  } else if (b?.consent !== CONSENT_VERSION) return { error: 'Please read and agree to how NowWhat uses your details', field: 'consent' };
  const invite = b?.inviteCode == null || b.inviteCode === '' ? null : normaliseCode(String(b.inviteCode));
  if (invite !== null && !RECOVERY_RE.test(invite)) return { error: 'That invite code is not in the right format', field: 'inviteCode' };
  return { username, profile, extras, contact, invite };
}

/**
 * Creates the account and everything under it in ONE batch (all or nothing), sets the session cookie and answers 201
 * {username, recoveryCode}. `subject` is the opaque account.auth_subject ('local:' or 'google:' + random hex); `verifier`
 * is SHA-256 of the password key (or of random bytes for a Google-only account: password login impossible until a
 * recovery code sets one); `more` adds sign-in rows (google_login) for the same account.
 */
async function createAccount(c: C, f: SignupFields, subject: string, verifier: string,
  more: (id: { sql: string; args: unknown[] }, now: string) => D1PreparedStatement[] = () => []) {
  const db = c.env.DB, now = nowIso();
  const inviteHash = f.invite ? await sha256Hex(enc.encode(f.invite)) : null;
  if (inviteHash && !(await db.prepare('SELECT 1 FROM senior_invite WHERE code_hash = ? AND redeemed_by IS NULL AND expires_at > ?').bind(inviteHash, now).first()))
    return err(c, 400, 'That invite code is not valid, already used or expired', 'inviteCode');
  const id = { sql: '(SELECT account_id FROM account WHERE auth_subject = ?)', args: [subject] };
  const code = newRecoveryCode(), token = randomHex(32);
  try {
    await db.batch([
      // A senior account takes its institution from the invite; if the invite stopped being valid meanwhile (another
      // sign-up used it), no account row is inserted and the next statement's foreign key aborts the whole batch.
      inviteHash
        ? db.prepare(`INSERT INTO account (auth_subject, role, verified_for_letter, created_at) SELECT ?, 'SENIOR', institution_letter, ?
            FROM senior_invite WHERE code_hash = ? AND redeemed_by IS NULL AND expires_at > ?`).bind(subject, now, inviteHash, now)
        : db.prepare(`INSERT INTO account (auth_subject, role, created_at) VALUES (?, 'STUDENT', ?)`).bind(subject, now),
      db.prepare(`INSERT INTO password_login (account_id, username, salt, verifier, kdf, updated_at) VALUES (${id.sql}, ?, ?, ?, ?, ?)`)
        .bind(subject, f.username, await saltFor(c.env.PEPPER, f.username), verifier, KDF, now),
      ...more(id, now),
      db.prepare(`INSERT INTO recovery_code (account_id, code_hash, created_at) VALUES (${id.sql}, ?, ?)`)
        .bind(subject, await sha256Hex(enc.encode(code)), now),
      sessionStatement(db, id.sql, id.args, await sha256Hex(fromHex(token))),
      ...(f.contact ? [contactStatement(db, id, f.contact, now)] : []),
      ...(inviteHash
        ? [db.prepare(`UPDATE senior_invite SET redeemed_by = ${id.sql}, redeemed_at = ? WHERE code_hash = ? AND redeemed_by IS NULL`)
            .bind(subject, now, inviteHash)]                     // seniors keep no student data (0003 triggers)
        : saveStatements(db, id, f.profile, f.extras, now)),
    ]);
  } catch (e) {
    if (String(e).includes('password_login.username')) return err(c, 409, 'That username is taken. Try another', 'username');
    if (String(e).includes('google_login.google_sub')) return err(c, 409, 'This Google account already has a NowWhat account');
    if (inviteHash) return err(c, 400, 'That invite code is not valid, already used or expired', 'inviteCode');
    throw e;
  }
  setSessionCookie(c, token);
  return c.json({ username: f.username, recoveryCode: code } satisfies SignupResponse, 201);
}

accountRoutes.post('/auth/signup', async c => {
  const b = await body(c);
  const username = normaliseUsername(String(b?.username ?? ''));
  const key = String(b?.key ?? '');
  if (!USERNAME_RE.test(username)) return err(c, 400, 'Usernames are 3 to 24 characters: letters, numbers, dot or underscore', 'username');
  if (!KEY_HEX_RE.test(key)) return err(c, 400, 'Malformed sign-up request', 'key');
  const f = parseSignupFields(b, true);
  if ('error' in f) return c.json(f, 400);
  // Audit lead 9 (per-username key is caller-chosen): NOT tightened per network, because a school lab shares one IP
  // (test: whole class behind one IP). The network-wide 100/min still applies; a human check (Turnstile) is the planned fix.
  if (await limited(c, 'signup', username)) return err(c, 429, 'Too many tries. Wait a minute and try again');
  return createAccount(c, f, `local:${randomHex(16)}`, await sha256Hex(fromHex(key)));
});

// ---------------------------------------------------------------- Google sign-in (website only, owner 2026-11-30)
// The browser gets an ID token from Google's button and posts it here; the Worker checks it (worker/google.ts) and uses
// ONLY its subject id. Accounts are never linked by email: a Google account reaches a NowWhat account only through a
// google_login row made at a Google sign-up or by PUT /me/google from a signed-in session.
const GOOGLE_FAILED = 'Google sign-in failed or expired. Try again';
const verifyGoogle = (credential: unknown) => verifyGoogleIdToken(credential, GOOGLE_CLIENT_ID, Math.floor(Date.now() / 1000), googleKeys);

accountRoutes.post('/auth/google', async c => {
  const b = await body(c);
  const g = await verifyGoogle(b?.credential);
  if (!g.ok) return err(c, 401, GOOGLE_FAILED);
  if (await limited(c, 'google', g.sub)) return err(c, 429, 'Too many tries. Wait a minute and try again');
  const db = c.env.DB;
  const known = await db.prepare(`SELECT g.account_id, p.username FROM google_login g JOIN password_login p USING (account_id)
    WHERE g.google_sub = ?`).bind(g.sub).first<{ account_id: number; username: string }>();
  if (known) {                                                          // returning student: log in, as /auth/login does
    const token = randomHex(32);
    await db.batch([
      db.prepare('DELETE FROM session WHERE account_id = ? AND expires_at <= ?').bind(known.account_id, nowIso()),
      sessionStatement(db, '?', [known.account_id], await sha256Hex(fromHex(token))),
    ]);
    setSessionCookie(c, token);
    return c.json(await loadMe(db, known.account_id, known.username));
  }
  if (b?.signup == null) {                                              // first time: the app asks for a username; nothing saved
    const prefill: GoogleNeedsSignup['prefill'] = {};
    if (g.name) prefill.fullName = g.name;
    if (g.email) prefill.email = g.email;
    return c.json({ needsSignup: true, prefill } satisfies GoogleNeedsSignup);
  }
  if (typeof b.signup !== 'object' || Array.isArray(b.signup)) return err(c, 400, 'Malformed sign-up request');
  const f = parseSignupFields(b.signup as Record<string, unknown>, false);
  if ('error' in f) return c.json(f, 400);
  // The verifier is the hash of 32 random bytes nobody knows: no password can match it (as CR-007 demo accounts).
  return createAccount(c, f, `google:${randomHex(16)}`, await sha256Hex(fromHex(randomHex(32))), (id, now) => [
    db.prepare(`INSERT INTO google_login (account_id, google_sub, linked_at) VALUES (${id.sql}, ?, ?)`).bind(...id.args, g.sub, now),
  ]);
});

accountRoutes.put('/me/google', async c => {
  const b = await body(c);
  const g = await verifyGoogle(b?.credential);
  if (!g.ok) return err(c, 401, GOOGLE_FAILED);
  const db = c.env.DB, id = c.get('accountId');
  if (await isDemo(db, id)) return err(c, 403, 'Demo accounts cannot link a Google account');
  const linked = (await db.prepare('SELECT account_id, google_sub FROM google_login WHERE account_id = ? OR google_sub = ?')
    .bind(id, g.sub).all<{ account_id: number; google_sub: string }>()).results;
  const mine = linked.find(r => r.account_id === id);
  if (mine && mine.google_sub === g.sub) return c.json(await loadMe(db, id, c.get('username')));   // already linked: no change
  if (mine) return err(c, 409, 'This NowWhat account is already linked to a different Google account');
  if (linked.length) return err(c, 409, 'This Google account is already linked to another NowWhat account');
  try {
    await db.prepare('INSERT INTO google_login (account_id, google_sub, linked_at) VALUES (?, ?, ?)').bind(id, g.sub, nowIso()).run();
  } catch (e) {
    if (/UNIQUE|PRIMARY/i.test(String(e))) return err(c, 409, 'This Google account is already linked to another NowWhat account');
    throw e;
  }
  return c.json(await loadMe(db, id, c.get('username')));
});

/** Close open group-chat sockets (security audit run-1, lead 2): one device on logout (session), every device on logout
 *  everywhere, recovery or leaving. Best effort: a room that cannot be reached closes the socket on its next message. */
export async function kickFromRooms(env: Env, accountId: number, session?: string, only?: number[]) {
  if (!env.GROUP_ROOM) return;
  const ids = only ?? ((await env.DB.prepare('SELECT group_id FROM group_member WHERE account_id = ?').bind(accountId).all<{ group_id: number }>()).results.map(r => r.group_id));
  await Promise.allSettled(ids.map(g => env.GROUP_ROOM.get(env.GROUP_ROOM.idFromName(`group:${g}`))
    .fetch('https://room/kick', { method: 'POST', body: JSON.stringify({ accountId, session }) })));
}

// CR-007: "Try the demo". Each tap makes a private throwaway account with the sample student (shared/demo-data.ts) and
// logs it in; it expires after DEMO_HOURS and is deleted on a later demo tap (no cron on the free plan). Nobody can log in
// to it with a password (random verifier). Demo accounts read groups but cannot post, report or create groups.
const DEMO_HOURS = 24, DEMO_MAX_LIVE = 500;   // at most 500 demo accounts at once (audit lead 11)
/** The sample contact, normalised exactly as a sign-up would be (+94 mobile etc.). */
const demoContact = (now: string) => { const r = parseContact(DEMO_CONTACT, CONSENT_VERSION, now.slice(0, 10)); if (!r.ok) throw new Error(`demo contact: ${r.error}`); return r.contact; };
export const isDemo = async (db: D1Database, accountId: number) =>
  !!(await db.prepare('SELECT 1 FROM account WHERE account_id = ? AND demo_expires_at IS NOT NULL').bind(accountId).first());
accountRoutes.post('/auth/demo', async c => {
  if (await limited(c, 'demo', 'demo')) return err(c, 429, 'Too many tries. Wait a minute and try again');
  const db = c.env.DB, now = nowIso(), expires = new Date(Date.now() + DEMO_HOURS * 3_600_000).toISOString();
  try {                                                         // bounded clean-up (audit lead 11): 50 expired demos per tap
    await db.prepare(`DELETE FROM account WHERE account_id IN (SELECT account_id FROM account
      WHERE demo_expires_at IS NOT NULL AND demo_expires_at < ? LIMIT 50)`).bind(now).run();   // cascades to every child row
  } catch { /* clean-up never blocks a demo; the next tap retries */ }
  const live = await db.prepare('SELECT count(*) AS n FROM account WHERE demo_expires_at IS NOT NULL').first<{ n: number }>();
  if ((live?.n ?? 0) >= DEMO_MAX_LIVE) return err(c, 503, 'The demo is busy. Try again later or create an account');
  const subject = `demo:${randomHex(16)}`, username = `demo_${randomHex(4)}`, token = randomHex(32);
  const id = { sql: '(SELECT account_id FROM account WHERE auth_subject = ?)', args: [subject] };
  await db.batch([
    db.prepare(`INSERT INTO account (auth_subject, role, created_at, demo_expires_at) VALUES (?, 'STUDENT', ?, ?)`).bind(subject, now, expires),
    db.prepare(`INSERT INTO password_login (account_id, username, salt, verifier, kdf, updated_at) VALUES (${id.sql}, ?, ?, ?, ?, ?)`)
      .bind(subject, username, randomHex(16), await sha256Hex(fromHex(randomHex(32))), KDF, now),
    db.prepare(`INSERT INTO session (token_hash, account_id, created_at, expires_at) VALUES (?, ${id.sql}, ?, ?)`)
      .bind(await sha256Hex(fromHex(token)), subject, now, expires),
    contactStatement(db, id, demoContact(now), now),
    ...saveStatements(db, id, DEMO_PROFILE, DEMO_EXTRAS, now),
  ]);
  setCookie(c, COOKIE, token, { ...COOKIE_OPTS, maxAge: DEMO_HOURS * 3600 });
  const accountId = (await db.prepare(`SELECT account_id FROM account WHERE auth_subject = ?`).bind(subject).first<{ account_id: number }>())!.account_id;
  return c.json(await loadMe(db, accountId, username), 201);
});

accountRoutes.post('/auth/login', async c => {
  const b = await body(c);
  const username = normaliseUsername(String(b?.username ?? ''));
  const key = String(b?.key ?? '');
  if (!USERNAME_RE.test(username) || !KEY_HEX_RE.test(key)) return err(c, 401, 'Wrong username or password');
  if (await limited(c, 'login', username)) return err(c, 429, 'Too many tries. Wait a minute and try again');
  const row = await c.env.DB.prepare('SELECT account_id, verifier FROM password_login WHERE username = ?').bind(username)
    .first<{ account_id: number; verifier: string }>();
  const given = await sha256Hex(fromHex(key));
  const ok = sameHex(given, row?.verifier ?? '0'.repeat(64)) && !!row;   // compare even when unknown: same timing
  if (!ok || !row) return err(c, 401, 'Wrong username or password');
  const token = randomHex(32);
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM session WHERE account_id = ? AND expires_at <= ?').bind(row.account_id, nowIso()),
    sessionStatement(c.env.DB, '?', [row.account_id], await sha256Hex(fromHex(token))),
  ]);
  setSessionCookie(c, token);
  return c.json(await loadMe(c.env.DB, row.account_id, username));
});

accountRoutes.post('/auth/recover', async c => {
  const b = await body(c);
  const username = normaliseUsername(String(b?.username ?? ''));
  const code = normaliseCode(String(b?.code ?? ''));
  const key = String(b?.key ?? '');
  const wrong = () => err(c, 401, 'That username and recovery code do not match');
  if (!USERNAME_RE.test(username) || !RECOVERY_RE.test(code) || !KEY_HEX_RE.test(key)) return wrong();
  if (await limited(c, 'recover', username)) return err(c, 429, 'Too many tries. Wait a minute and try again');
  const row = await c.env.DB.prepare(`SELECT p.account_id, r.code_hash FROM password_login p JOIN recovery_code r USING (account_id)
    WHERE p.username = ?`).bind(username).first<{ account_id: number; code_hash: string }>();
  const ok = sameHex(await sha256Hex(enc.encode(code)), row?.code_hash ?? '0'.repeat(64)) && !!row;
  if (!ok || !row) return wrong();
  const fresh = newRecoveryCode(), token = randomHex(32), now = nowIso(), db = c.env.DB;
  await db.batch([
    db.prepare('UPDATE password_login SET verifier = ?, updated_at = ? WHERE account_id = ?').bind(await sha256Hex(fromHex(key)), now, row.account_id),
    db.prepare('UPDATE recovery_code SET code_hash = ?, created_at = ? WHERE account_id = ?').bind(await sha256Hex(enc.encode(fresh)), now, row.account_id),
    db.prepare('DELETE FROM session WHERE account_id = ?').bind(row.account_id),     // a reset logs out every device
    sessionStatement(db, '?', [row.account_id], await sha256Hex(fromHex(token))),
  ]);
  await kickFromRooms(c.env, row.account_id);                                  // old devices lose their open chats too
  setSessionCookie(c, token);
  return c.json({ username, recoveryCode: fresh } satisfies SignupResponse);
});

accountRoutes.post('/auth/logout', async c => {
  await c.env.DB.prepare('DELETE FROM session WHERE token_hash = ?').bind(c.get('tokenHash')).run();
  await kickFromRooms(c.env, c.get('accountId'), c.get('tokenHash'));
  deleteCookie(c, COOKIE, COOKIE_OPTS);
  return c.body(null, 204);
});

accountRoutes.post('/auth/logout-all', async c => {
  await c.env.DB.prepare('DELETE FROM session WHERE account_id = ?').bind(c.get('accountId')).run();
  await kickFromRooms(c.env, c.get('accountId'));
  deleteCookie(c, COOKIE, COOKIE_OPTS);
  return c.body(null, 204);
});

accountRoutes.get('/me', async c => c.json(await loadMe(c.env.DB, c.get('accountId'), c.get('username'))));

accountRoutes.put('/me', async c => {
  const b = await body(c);
  const profile = parseProfile(b?.profile, true);
  if ('error' in profile) return c.json(profile, 400);
  const extras = parseExtras(b?.extras);
  if ('error' in extras) return c.json(extras, 400);
  const id = c.get('accountId');
  const role = await c.env.DB.prepare('SELECT role FROM account WHERE account_id = ?').bind(id).first<string>('role');
  if (role !== 'STUDENT') return err(c, 403, 'Senior accounts do not store A/L results');
  await c.env.DB.batch(saveStatements(c.env.DB, { sql: '?', args: [id] }, profile, extras, nowIso()));
  return c.json(await loadMe(c.env.DB, id, c.get('username')));
});

accountRoutes.put('/me/contact', async c => {
  const b = await body(c);
  const contact = parseContact(b?.contact, b?.consent, nowIso().slice(0, 10));
  if (!contact.ok) return err(c, 400, contact.error, contact.field);
  await contactStatement(c.env.DB, { sql: '?', args: [c.get('accountId')] }, contact.contact, nowIso()).run();
  return c.json(await loadMe(c.env.DB, c.get('accountId'), c.get('username')));
});

/** CR-006: choose a preset avatar, or null for initials. Only the preset codes are accepted (also a CHECK in D1). */
accountRoutes.put('/me/avatar', async c => {
  const b = await body(c);
  const avatar = b?.avatar ?? null;
  if (avatar !== null && !isAvatar(avatar)) return err(c, 400, 'Choose one of the avatars', 'avatar');
  await c.env.DB.prepare('UPDATE account SET avatar = ? WHERE account_id = ?').bind(avatar, c.get('accountId')).run();
  return c.json(await loadMe(c.env.DB, c.get('accountId'), c.get('username')));
});

accountRoutes.delete('/me', async c => {
  const id = c.get('accountId');
  // Every room the account is in OR ever opened (audit lead 3), read before the cascade removes these rows. At most 45
  // rooms per request (free-plan subrequest limit); one account rarely opens more.
  const groups = (await c.env.DB.prepare(`SELECT group_id FROM group_member WHERE account_id = ?1 UNION SELECT group_id FROM group_room_seen WHERE account_id = ?1 LIMIT 45`)
    .bind(id).all<{ group_id: number }>()).results;
  await c.env.DB.prepare('DELETE FROM account WHERE account_id = ?').bind(id).run();   // cascades to every row under it
  // Messages live in each group's room, outside D1's cascade: tell every group the account was in to delete them.
  if (c.env.GROUP_ROOM) await Promise.allSettled(groups.map(g => c.env.GROUP_ROOM.get(c.env.GROUP_ROOM.idFromName(`group:${g.group_id}`))
    .fetch('https://room/purge', { method: 'POST', body: JSON.stringify({ accountId: id }) })));
  deleteCookie(c, COOKIE, COOKIE_OPTS);
  return c.body(null, 204);
});
