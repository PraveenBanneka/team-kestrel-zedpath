// Client side of student accounts (CR-001). The password is stretched here (PBKDF2, 600 000 rounds) and only the
// derived key is sent; the session lives in an HttpOnly cookie the page script cannot read.
import type { ProfileInput } from '../shared/api.ts';
import type { Extras, GoogleNeedsSignup, GoogleSignupFields, MeResponse, SaltResponse, SignupResponse } from '../shared/account.ts';
import { normaliseUsername } from '../shared/account.ts';
import { CONSENT_VERSION, type Contact } from '../shared/contact.ts';
import { deriveKey } from '../shared/kdf.ts';
import type { MyJourney } from '../shared/journey.ts';

/** The server no longer knows this phone's session (expired, logged out everywhere, account deleted). App listens and
 *  sends the student to Log in instead of showing "Please log in" inside a screen. Not raised by the /auth/ calls. */
export const SESSION_LOST = 'zedpath:session-lost';
export function noteStatus(path: string, status: number) {
  if (status === 401 && !path.startsWith('/auth/') && typeof window !== 'undefined') window.dispatchEvent(new Event(SESSION_LOST));
}

export class ApiFailure extends Error {
  constructor(readonly status: number, message: string, readonly field?: string) { super(message); }
}

async function call<T>(method: string, path: string, body?: unknown, quiet401 = false): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiFailure(0, 'No connection. Check your internet and try again');
  }
  if (r.status === 204) return undefined as T;
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { if (!(quiet401 && r.status === 401)) noteStatus(path, r.status); throw new ApiFailure(r.status, data.error ?? `Something went wrong (${r.status})`, data.field); }
  return data as T;
}

async function keyFor(username: string, password: string): Promise<string> {
  const { salt } = await call<SaltResponse>('POST', '/auth/salt', { username });
  return deriveKey(password, salt);
}

/** null when not logged in, or when accounts are not available on this server. */
export async function fetchMe(): Promise<MeResponse | null> {
  try { return await call<MeResponse>('GET', '/me'); } catch (e) {
    if (e instanceof ApiFailure && (e.status === 401 || e.status === 503 || e.status === 404)) return null;
    throw e;
  }
}

export async function signUp(username: string, password: string, profile: ProfileInput | null, extras: Extras, contact: Contact, inviteCode?: string): Promise<SignupResponse> {
  const u = normaliseUsername(username);
  return call<SignupResponse>('POST', '/auth/signup', { username: u, key: await keyFor(u, password), profile, extras, contact, consent: CONSENT_VERSION,
    ...(inviteCode ? { inviteCode } : {}) });
}

/** CR-007: a private throwaway demo account with the sample student, logged in at once (no username or password). */
export const demoLogin = () => call<MeResponse>('POST', '/auth/demo');

export async function logIn(username: string, password: string): Promise<MeResponse> {
  const u = normaliseUsername(username);
  return call<MeResponse>('POST', '/auth/login', { username: u, key: await keyFor(u, password) });
}

export async function recover(username: string, code: string, newPassword: string): Promise<SignupResponse> {
  const u = normaliseUsername(username);
  return call<SignupResponse>('POST', '/auth/recover', { username: u, code, key: await keyFor(u, newPassword) });
}

// ---- Sign in with Google (website only; src/google.ts). `credential` is the ID token from Google's button.
/** Without `signup`: a known Google account logs in (MeResponse), an unknown one gets {needsSignup, prefill} (nothing saved).
 *  With `signup`: creates the account and answers {username, recoveryCode}, as signUp does. */
export function googleSignIn(credential: string): Promise<MeResponse | GoogleNeedsSignup>;
export function googleSignIn(credential: string, signup: GoogleSignupFields): Promise<SignupResponse>;
export function googleSignIn(credential: string, signup?: GoogleSignupFields): Promise<MeResponse | GoogleNeedsSignup | SignupResponse> {
  return call('POST', '/auth/google', signup ? { credential, signup: { ...signup, username: normaliseUsername(signup.username) } } : { credential });
}
/** Link Google to the signed-in account (never by email). 200 MeResponse with google: true. A 401 there means either an
 *  expired session or a Google token that failed its check; only the first is a lost session, so a GET /me decides (it
 *  raises SESSION_LOST itself when the session is gone). */
export async function linkGoogle(credential: string): Promise<MeResponse> {
  try { return await call<MeResponse>('PUT', '/me/google', { credential }, true); } catch (e) {
    if (e instanceof ApiFailure && e.status === 401) await fetchMe().catch(() => undefined);
    throw e;
  }
}

export const saveMe = (profile: ProfileInput, extras: Extras) => call<MeResponse>('PUT', '/me', { profile, extras });
/** CR-003: complete or edit the compulsory contact details (consent is to the current wording). */
export const saveContact = (contact: Contact) => call<MeResponse>('PUT', '/me/contact', { contact, consent: CONSENT_VERSION });
export const logOut = () => call<void>('POST', '/auth/logout');
export const logOutEverywhere = () => call<void>('POST', '/auth/logout-all');
export const deleteAccount = () => call<void>('DELETE', '/me');

// ---- CR-006
/** Choose a preset avatar (or null for initials). */
export const saveAvatar = (avatar: string | null) => call<MeResponse>('PUT', '/me/avatar', { avatar });
/** The Journey saved on the account. */
export const fetchJourney = () => call<MyJourney>('GET', '/me/journey');
export const followCourse = (uniCode: string, on: boolean) => call<void>(on ? 'PUT' : 'DELETE', `/me/journey/courses/${encodeURIComponent(uniCode)}`);
export const followNotice = (routeId: string, on: boolean) => call<void>(on ? 'PUT' : 'DELETE', `/me/journey/notices/${encodeURIComponent(routeId)}`);
export const markApplied = (routeId: string, applied: boolean) => call<void>('PUT', `/me/journey/notices/${encodeURIComponent(routeId)}/applied`, { applied });
export const markStep = (stepId: string, done: boolean) => call<void>('PUT', `/me/journey/steps/${encodeURIComponent(stepId)}`, { done });
