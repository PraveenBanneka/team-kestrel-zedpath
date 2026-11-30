// "Sign in with Google": checks a Google Identity Services ID token (a JWT the browser gets from Google's button) on the
// server. Pure and testable: the clock and the key source are passed in. Design: ZP-DOC-06 "Google sign-in".
// Why each check (Google's "Verify the Google ID token on your server side"):
//   - signature: RS256 (RSASSA-PKCS1-v1_5 + SHA-256) with one of Google's published keys, chosen by the header's kid.
//     alg is pinned, so "none" and HS256 (HMAC keyed with a public key) tokens are refused before any crypto.
//   - iss is Google, aud is OUR client id (a token minted for another site is refused), exp/iat within 60 s of skew.
//   - sub (Google's stable account id) is the only thing the caller may store.
// CPU: one RSA-2048 verify (well under 1 ms) plus a JSON parse; keys are imported once per isolate (Free plan: 10 ms).

export type GoogleVerify = { ok: true; sub: string; email?: string; name?: string } | { ok: false; reason: string };
export type KeySource = (kid: string) => Promise<CryptoKey | null>;

export const GOOGLE_ISSUERS: readonly string[] = ['accounts.google.com', 'https://accounts.google.com'];
export const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
export const MAX_TOKEN_CHARS = 4096;
const SKEW_SEC = 60;
const B64URL_RE = /^[A-Za-z0-9_-]+$/;
const SUB_RE = /^[!-~]{1,255}$/;                 // printable ASCII, no spaces: mirrors the CHECK on google_login.google_sub
const RSA = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } as const;

function b64urlBytes(s: string): Uint8Array | null {
  if (!B64URL_RE.test(s) || s.length % 4 === 1) return null;
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch { return null; }
}
function b64urlJson(s: string): Record<string, unknown> | null {
  const bytes = b64urlBytes(s);
  if (!bytes) return null;
  try {
    const v: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes));
    return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;
  } catch { return null; }
}
const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x) ? x : null;

/** Verifies a Google ID token. Never throws: every problem is {ok:false, reason} (the caller answers 401, never 500). */
export async function verifyGoogleIdToken(jwt: unknown, clientId: string, nowSec: number, getKey: KeySource): Promise<GoogleVerify> {
  const no = (reason: string): GoogleVerify => ({ ok: false, reason });
  if (!clientId) return no('no client id');
  if (typeof jwt !== 'string' || jwt.length === 0 || jwt.length > MAX_TOKEN_CHARS) return no('malformed');
  const parts = jwt.split('.');
  if (parts.length !== 3) return no('malformed');
  const [h, p, s] = parts;
  const header = b64urlJson(h), payload = b64urlJson(p), sig = b64urlBytes(s);
  if (!header || !payload || !sig) return no('malformed');
  if (header.alg !== 'RS256') return no('alg');
  if (typeof header.kid !== 'string' || header.kid.length === 0 || header.kid.length > 128) return no('kid');
  let key: CryptoKey | null;
  try { key = await getKey(header.kid); } catch { key = null; }
  if (!key) return no('unknown key');
  let valid = false;
  try { valid = await crypto.subtle.verify(RSA, key, sig, new TextEncoder().encode(`${h}.${p}`)); } catch { valid = false; }
  if (!valid) return no('signature');
  if (typeof payload.iss !== 'string' || !GOOGLE_ISSUERS.includes(payload.iss)) return no('iss');
  if (payload.aud !== clientId) return no('aud');
  const exp = num(payload.exp), iat = num(payload.iat), nbf = payload.nbf === undefined ? null : num(payload.nbf);
  if (exp === null || exp <= nowSec - SKEW_SEC) return no('expired');
  if (iat === null || iat > nowSec + SKEW_SEC) return no('iat');
  if (payload.nbf !== undefined && (nbf === null || nbf > nowSec + SKEW_SEC)) return no('nbf');
  if (typeof payload.sub !== 'string' || !SUB_RE.test(payload.sub)) return no('sub');
  const out: GoogleVerify = { ok: true, sub: payload.sub };
  // Offered to the client to prefill the optional contact form only; never stored by this module.
  if (typeof payload.email === 'string' && payload.email_verified === true && payload.email.length <= 254) out.email = payload.email;
  if (typeof payload.name === 'string' && payload.name.length <= 200) out.name = payload.name;
  return out;
}

/**
 * Google's signing keys, cached per isolate. Honours the JWKS response's Cache-Control max-age; an unknown kid (Google
 * rotated its keys) triggers a refetch, but never more than one fetch per 60 s, so a flood of made-up kids cannot turn the
 * Worker into a fetch amplifier. A failed or malformed fetch gives null (a clean 401 upstream), never a throw.
 */
export function createGoogleKeySource(opts: { fetch?: typeof fetch; now?: () => number; url?: string } = {}): KeySource {
  const doFetch = opts.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const now = opts.now ?? Date.now;
  const url = opts.url ?? GOOGLE_JWKS_URL;
  let keys = new Map<string, CryptoKey>(), freshUntil = 0, lastFetch = -Infinity;
  let inflight: Promise<void> | null = null;

  async function refresh(): Promise<void> {
    lastFetch = now();
    try {
      const res = await doFetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) return;
      const jwks = await res.json() as { keys?: unknown };
      if (!jwks || !Array.isArray(jwks.keys)) return;
      const next = new Map<string, CryptoKey>();
      for (const k of jwks.keys as Record<string, unknown>[]) {
        if (!k || k.kty !== 'RSA' || typeof k.kid !== 'string' || typeof k.n !== 'string' || typeof k.e !== 'string') continue;
        if ((k.use !== undefined && k.use !== 'sig') || (k.alg !== undefined && k.alg !== 'RS256')) continue;
        try {
          next.set(k.kid, await crypto.subtle.importKey('jwk', { kty: 'RSA', n: k.n, e: k.e, alg: 'RS256', ext: true }, RSA, false, ['verify']));
        } catch { /* a key that will not import is skipped */ }
      }
      if (next.size === 0) return;
      const maxAge = Number(/max-age=(\d+)/i.exec(res.headers.get('Cache-Control') ?? '')?.[1] ?? 3600);
      keys = next;
      freshUntil = now() + Math.min(Math.max(maxAge, 60), 86_400) * 1000;
    } catch { /* network or JSON error: keep what we had; callers get null for a key we do not hold fresh */ }
  }

  return async (kid: string) => {
    const fresh = () => now() < freshUntil;
    if (fresh() && keys.has(kid)) return keys.get(kid)!;
    if (now() - lastFetch >= 60_000) {
      inflight ??= refresh().finally(() => { inflight = null; });
      await inflight;
    } else if (inflight) await inflight;
    return fresh() ? keys.get(kid) ?? null : null;
  };
}

/** The Worker's shared key cache (one per isolate). */
export const googleKeys: KeySource = createGoogleKeySource();
