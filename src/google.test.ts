// Sign in with Google, client side (src/google.ts). Runs in Node: the pure checks, plus "Google's script is never
// loaded when Google sign-in is unavailable" with a stand-in document that records any script it is asked to create.
import { afterEach, describe, expect, it } from 'vitest';
import { GOOGLE_CLIENT_ID } from '../shared/google.ts';
import { buttonWidth, decodeCredentialPayload, googleAvailable, gsiLocale, isNativeApp, mountGoogleButton } from './google.ts';

type G = { Capacitor?: unknown; document?: unknown; google?: unknown };
const g = globalThis as G;
afterEach(() => { delete g.Capacitor; delete g.document; delete g.google; });

const FAKE_ID = 'test-client.apps.googleusercontent.com';
const bytesB64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64url = (s: string) => bytesB64url(new TextEncoder().encode(s));
const token = (payload: unknown) => `${b64url('{"alg":"RS256"}')}.${b64url(JSON.stringify(payload))}.sig`;

/** A document that only records what it is asked to create. */
function fakeDocument() {
  const created: string[] = [];
  g.document = { createElement: (tag: string) => { created.push(tag); return {}; }, head: { appendChild: () => { created.push('append'); } } };
  return created;
}
const fakeEl = () => ({ clientWidth: 360, replaceChildren: () => {} }) as unknown as HTMLElement;

describe('googleAvailable', () => {
  it('is off by default: the shipped client id is empty (pinned safe default)', () => {
    expect(GOOGLE_CLIENT_ID).toBe('');
    expect(googleAvailable()).toBe(false);
  });

  it('is on in a browser once a client id is set', () => {
    expect(isNativeApp()).toBe(false);
    expect(googleAvailable(FAKE_ID)).toBe(true);
  });

  it('is always off inside the native Android app, even with a client id', () => {
    g.Capacitor = { isNativePlatform: () => true };
    expect(isNativeApp()).toBe(true);
    expect(googleAvailable(FAKE_ID)).toBe(false);
  });

  it('a Capacitor object that says "not native" (the web build of the bridge) counts as a browser', () => {
    g.Capacitor = { isNativePlatform: () => false };
    expect(googleAvailable(FAKE_ID)).toBe(true);
  });
});

describe('Google script loading', () => {
  it('never loads Google\'s script when the client id is empty', async () => {
    const created = fakeDocument();
    expect(await mountGoogleButton(fakeEl(), 'signin_with', () => {})).toBe(false);
    expect(created).toEqual([]);
  });

  it('never loads Google\'s script in the native app', async () => {
    const created = fakeDocument();
    g.Capacitor = { isNativePlatform: () => true };
    expect(await mountGoogleButton(fakeEl(), 'signin_with', () => {}, FAKE_ID)).toBe(false);
    expect(created).toEqual([]);
  });

  it('when available, initialises popup mode once (no One Tap, no auto-select) and passes the credential on', async () => {
    const created = fakeDocument();
    const inits: Record<string, unknown>[] = [], renders: Record<string, unknown>[] = [];
    g.google = { accounts: { id: {
      initialize: (o: Record<string, unknown>) => inits.push(o),
      renderButton: (_el: unknown, o: Record<string, unknown>) => renders.push(o),
      prompt: () => { throw new Error('One Tap must never be used'); },
    } } };
    const got: string[] = [];
    expect(await mountGoogleButton(fakeEl(), 'signup_with', c => got.push(c), FAKE_ID)).toBe(true);
    expect(await mountGoogleButton(fakeEl(), 'signin_with', c => got.push(`second:${c}`), FAKE_ID)).toBe(true);
    expect(created).toEqual([]);                                   // script already present: not added again
    expect(inits).toHaveLength(1);
    expect(inits[0]).toMatchObject({ client_id: FAKE_ID, ux_mode: 'popup', auto_select: false, itp_support: true });
    expect(renders.map(r => r.text)).toEqual(['signup_with', 'signin_with']);
    expect(renders[0]).toMatchObject({ type: 'standard', theme: 'outline', size: 'large', shape: 'pill', width: 360, locale: 'en' });
    (inits[0].callback as (r: unknown) => void)({ credential: 'abc' });
    (inits[0].callback as (r: unknown) => void)({});           // no credential: ignored
    expect(got).toEqual(['second:abc']);                         // the button on screen now gets it
  });
});

describe('decodeCredentialPayload (prefill fallback only)', () => {
  it('reads name and a verified email', () => {
    expect(decodeCredentialPayload(token({ name: 'Kasun Perera', email: 'k@example.com', email_verified: true })))
      .toEqual({ fullName: 'Kasun Perera', email: 'k@example.com' });
  });

  it('reads non-Latin names (UTF-8)', () => {
    expect(decodeCredentialPayload(token({ name: 'කසුන් පෙරේරා' }))).toEqual({ fullName: 'කසුන් පෙරේරා' });
  });

  it('drops an email Google has not verified', () => {
    expect(decodeCredentialPayload(token({ name: 'A B', email: 'x@example.com', email_verified: false }))).toEqual({ fullName: 'A B' });
  });

  it('tolerates garbage', () => {
    for (const bad of [undefined, null, 42, {}, '', 'abc', 'a.b.c', 'a.!!!.c', `x.${b64url('not json')}.y`, `x.${b64url('[1,2]')}.y`,
      `x.${b64url('null')}.y`, `x.${b64url('{"name":5,"email":["a"]}')}.y`, `x.${bytesB64url(new Uint8Array([0xff, 0xfe]))}.y`])
      expect(decodeCredentialPayload(bad)).toEqual({});
  });
});

describe('button options', () => {
  it('fits the column within Google\'s 200..400 px', () => {
    expect(buttonWidth(0)).toBe(320);
    expect(buttonWidth(150)).toBe(200);
    expect(buttonWidth(343.6)).toBe(343);
    expect(buttonWidth(900)).toBe(400);
  });

  it('uses the interface language', () => {
    expect(gsiLocale('si')).toBe('si');
    expect(gsiLocale('ta')).toBe('ta');
    expect(gsiLocale('en')).toBe('en');
    expect(gsiLocale('fr')).toBe('en');
  });
});
