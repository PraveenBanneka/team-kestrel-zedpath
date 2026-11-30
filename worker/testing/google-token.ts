// Test-only: a stand-in for Google's signing keys and ID tokens. A locally generated RSA key signs tokens exactly as
// Google does (RS256 JWT with a kid), and jwks() serves its public half in Google's JWKS shape. Nothing here talks to Google.
const enc = new TextEncoder();
export const b64url = (b: Uint8Array | string) =>
  Buffer.from(typeof b === 'string' ? enc.encode(b) : b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const TEST_CLIENT_ID = 'test-client.apps.googleusercontent.com';

export async function makeGoogleSigner(kid = 'kid-1') {
  const pair = (await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const pub = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey;
  const jwk = { kty: 'RSA', use: 'sig', alg: 'RS256', kid, n: pub.n!, e: pub.e! };
  async function sign(claims: Record<string, unknown>, header: Record<string, unknown> = { alg: 'RS256', kid, typ: 'JWT' }) {
    const input = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
    const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, enc.encode(input)));
    return `${input}.${b64url(sig)}`;
  }
  /** Valid Google-shaped claims for `sub`, issued now (seconds), overridable. */
  const claims = (sub: string, nowSec = Math.floor(Date.now() / 1000), over: Record<string, unknown> = {}) => ({
    iss: 'https://accounts.google.com', aud: TEST_CLIENT_ID, sub, iat: nowSec, exp: nowSec + 3600,
    email: `${sub}@gmail.example`, email_verified: true, name: 'Nimal Perera', ...over });
  return { kid, jwk, publicKey: pair.publicKey, sign, claims, token: (sub: string, over: Record<string, unknown> = {}) => sign(claims(sub, undefined, over)) };
}
export type GoogleSigner = Awaited<ReturnType<typeof makeGoogleSigner>>;

/** A fetch stub serving JWKS for the given signers; counts calls. */
export function jwksFetch(signers: () => GoogleSigner[], opts: { maxAge?: number; fail?: () => boolean } = {}) {
  const f = Object.assign(async (_url: unknown) => {
    f.calls++;
    if (opts.fail?.()) throw new Error('network down');
    return new Response(JSON.stringify({ keys: signers().map(s => s.jwk) }),
      { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${opts.maxAge ?? 3600}` } });
  }, { calls: 0 });
  return f;
}
