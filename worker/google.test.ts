// Google ID-token verification (worker/google.ts): every check Google's server-side guide asks for, plus the JWKS key
// cache. Tokens are signed in-test with a locally generated RSA key (worker/testing/google-token.ts); no network.
import { beforeAll, describe, expect, it } from 'vitest';
import { createGoogleKeySource, verifyGoogleIdToken, type KeySource } from './google.ts';
import { TEST_CLIENT_ID as AUD, b64url, jwksFetch, makeGoogleSigner, type GoogleSigner } from './testing/google-token.ts';

const NOW = 1_800_000_000;                                    // a fixed clock (seconds)
let g: GoogleSigner, other: GoogleSigner;
let keys: KeySource;
beforeAll(async () => {
  g = await makeGoogleSigner('kid-1');
  other = await makeGoogleSigner('kid-1');                    // same kid, different key: a forged signature
  keys = async kid => kid === g.kid ? g.publicKey : null;
});
const verify = (jwt: unknown, getKey = keys, now = NOW) => verifyGoogleIdToken(jwt, AUD, now, getKey);
const tok = (over: Record<string, unknown> = {}) => g.sign(g.claims('110169484474386276334', NOW, over));
const reason = async (jwt: unknown, getKey = keys) => { const r = await verify(jwt, getKey); return r.ok ? 'ok' : r.reason; };

describe('GGL: verifyGoogleIdToken', () => {
  it('GGL-001 a valid token gives the subject (and verified email + name for prefill only)', async () => {
    expect(await verify(await tok())).toEqual({ ok: true, sub: '110169484474386276334', email: '110169484474386276334@gmail.example', name: 'Nimal Perera' });
    expect(await verify(await tok({ iss: 'accounts.google.com' }))).toMatchObject({ ok: true });     // both documented issuers
  });
  it('GGL-002 an unverified email is not offered', async () => {
    const r = await verify(await tok({ email_verified: false }));
    expect(r.ok && r.email).toBeUndefined();
  });
  it('GGL-003 wrong audience (a token minted for another site) refused', async () => {
    expect(await reason(await tok({ aud: 'someone-else.apps.googleusercontent.com' }))).toBe('aud');
    expect(await reason(await tok({ aud: [AUD] }))).toBe('aud');
  });
  it('GGL-004 wrong issuer refused', async () => {
    expect(await reason(await tok({ iss: 'https://evil.example' }))).toBe('iss');
  });
  it('GGL-005 expired refused; 60 s of clock skew allowed both ways', async () => {
    expect(await reason(await tok({ exp: NOW - 61 }))).toBe('expired');
    expect(await reason(await tok({ exp: NOW - 59 }))).toBe('ok');
    expect(await reason(await tok({ iat: NOW + 61 }))).toBe('iat');
    expect(await reason(await tok({ iat: NOW + 59 }))).toBe('ok');
    expect(await reason(await tok({ exp: undefined }))).toBe('expired');
    expect(await reason(await tok({ iat: 'yesterday' }))).toBe('iat');
    expect(await reason(await tok({ nbf: NOW + 120 }))).toBe('nbf');
  });
  it('GGL-006 alg none and HS256 refused before any key is looked up', async () => {
    let looked = 0;
    const counting: KeySource = async kid => { looked++; return keys(kid); };
    const unsigned = `${b64url(JSON.stringify({ alg: 'none', kid: g.kid }))}.${b64url(JSON.stringify(g.claims('1', NOW)))}.`;
    expect(await reason(unsigned, counting)).toBe('malformed');        // empty signature part
    const noneSig = `${b64url(JSON.stringify({ alg: 'none', kid: g.kid }))}.${b64url(JSON.stringify(g.claims('1', NOW)))}.AAAA`;
    expect(await reason(noneSig, counting)).toBe('alg');
    expect(await reason(await g.sign(g.claims('1', NOW), { alg: 'HS256', kid: g.kid }), counting)).toBe('alg');
    expect(await reason(await g.sign(g.claims('1', NOW), { alg: 'RS256' }), counting)).toBe('kid');
    expect(looked).toBe(0);
  });
  it('GGL-007 tampered payload and a forged signature refused', async () => {
    const [h, , s] = (await tok()).split('.');
    const evil = b64url(JSON.stringify(g.claims('attacker', NOW)));
    expect(await reason(`${h}.${evil}.${s}`)).toBe('signature');
    expect(await reason(await other.sign(other.claims('1', NOW)))).toBe('signature');
  });
  it('GGL-008 malformed: 2 parts, 4 parts, bad base64url, non-JSON, over 4096 characters, not a string', async () => {
    const t = await tok();
    expect(await reason(t.split('.').slice(0, 2).join('.'))).toBe('malformed');
    expect(await reason(`${t}.x`)).toBe('malformed');
    expect(await reason(t.replace('.', '.*'))).toBe('malformed');
    expect(await reason(`${b64url('not json')}.${b64url('{}')}.AAAA`)).toBe('malformed');
    expect(await reason(`${t.split('.')[0]}.${'A'.repeat(4100)}.${t.split('.')[2]}`)).toBe('malformed');
    for (const x of [undefined, null, 42, {}, '']) expect(await reason(x)).toBe('malformed');
  });
  it('GGL-009 bad subject refused (empty, spaces, non-ASCII, over 255)', async () => {
    for (const sub of ['', 'has space', 'café', 'x'.repeat(256), 12345]) expect(await reason(await tok({ sub })), String(sub)).toBe('sub');
  });
  it('GGL-010 unknown key or a key source that throws: refused, never thrown', async () => {
    expect(await reason(await tok(), async () => null)).toBe('unknown key');
    expect(await reason(await tok(), async () => { throw new Error('boom'); })).toBe('unknown key');
  });
  it('GGL-011 no client id configured: refused', async () => {
    expect(await verifyGoogleIdToken(await tok(), '', NOW, keys)).toEqual({ ok: false, reason: 'no client id' });
  });
});

describe('GGL: Google key source (JWKS cache)', () => {
  const clock = (start = 0) => { const c = { t: start, now: () => c.t }; return c; };

  it('GGL-020 fetches once, then serves from cache while fresh (Cache-Control max-age)', async () => {
    const c = clock(), f = jwksFetch(() => [g], { maxAge: 600 });
    const src = createGoogleKeySource({ fetch: f as unknown as typeof fetch, now: c.now });
    expect(await src(g.kid)).toBeTruthy();
    c.t += 500_000;
    expect(await src(g.kid)).toBeTruthy();
    expect(f.calls).toBe(1);
    c.t += 200_000;                                            // past max-age: refetched
    expect(await src(g.kid)).toBeTruthy();
    expect(f.calls).toBe(2);
    expect(await verify(await tok(), src)).toMatchObject({ ok: true });
  });
  it('GGL-021 unknown kid refetches once, then fails; further unknown kids within 60 s do not refetch', async () => {
    const c = clock(), f = jwksFetch(() => [g]);
    const src = createGoogleKeySource({ fetch: f as unknown as typeof fetch, now: c.now });
    expect(await src(g.kid)).toBeTruthy();
    c.t += 61_000;
    expect(await src('rotated-kid')).toBeNull();
    expect(f.calls).toBe(2);
    for (const k of ['a', 'b', 'c']) expect(await src(k)).toBeNull();
    expect(f.calls).toBe(2);                                   // throttled: a flood of made-up kids is not a fetch amplifier
  });
  it('GGL-022 a rotated key is picked up on the refetch', async () => {
    const c = clock(); let set = [g];
    const f = jwksFetch(() => set);
    const src = createGoogleKeySource({ fetch: f as unknown as typeof fetch, now: c.now });
    expect(await src(g.kid)).toBeTruthy();
    const next = await makeGoogleSigner('kid-2'); set = [g, next];
    c.t += 61_000;
    expect(await src('kid-2')).toBeTruthy();
    expect(await verify(await next.sign(next.claims('7', NOW)), src)).toMatchObject({ ok: true, sub: '7' });
  });
  it('GGL-023 JWKS fetch error, HTTP error or garbage: null (a clean 401 upstream), never thrown', async () => {
    const c = clock();
    const down = createGoogleKeySource({ fetch: jwksFetch(() => [g], { fail: () => true }) as unknown as typeof fetch, now: c.now });
    expect(await down(g.kid)).toBeNull();
    expect(await reason(await tok(), down)).toBe('unknown key');
    const http = createGoogleKeySource({ fetch: (async () => new Response('nope', { status: 503 })) as unknown as typeof fetch, now: c.now });
    expect(await http(g.kid)).toBeNull();
    const junk = createGoogleKeySource({ fetch: (async () => new Response('{"keys":"x"}')) as unknown as typeof fetch, now: c.now });
    expect(await junk(g.kid)).toBeNull();
  });
  it('GGL-024 a failed fetch is retried after 60 s, not on every request', async () => {
    const c = clock(); let failing = true;
    const f = jwksFetch(() => [g], { fail: () => failing });
    const src = createGoogleKeySource({ fetch: f as unknown as typeof fetch, now: c.now });
    expect(await src(g.kid)).toBeNull();
    expect(await src(g.kid)).toBeNull();
    expect(f.calls).toBe(1);
    failing = false; c.t += 60_000;
    expect(await src(g.kid)).toBeTruthy();
    expect(f.calls).toBe(2);
  });
  it('GGL-025 concurrent requests share one fetch', async () => {
    const f = jwksFetch(() => [g]);
    const src = createGoogleKeySource({ fetch: f as unknown as typeof fetch, now: clock().now });
    const got = await Promise.all([src(g.kid), src(g.kid), src(g.kid)]);
    expect(got.every(Boolean)).toBe(true);
    expect(f.calls).toBe(1);
  });
});
