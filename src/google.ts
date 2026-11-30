// "Sign in with Google" on the website (owner 2026-11-30): Google Identity Services (GIS) button, popup mode only.
// - Off while shared/google.ts GOOGLE_CLIENT_ID is '' (the default) and always off in the native Android app.
// - Google's script is loaded lazily, only when a Google button mounts: no other screen ever talks to Google.
// - No One Tap prompt() and no redirect mode (the API refuses cross-site POSTs). The ID token (credential) is handed to
//   the caller and kept only in React state, never in storage. The server verifies it and uses only its subject id.
import { GOOGLE_CLIENT_ID } from '../shared/google.ts';
import { getLang } from './i18n/index.ts';

const GSI_SRC = 'https://accounts.google.com/gsi/client';

interface CredentialResponse { credential?: string }
interface GsiButtonOptions { type: 'standard'; theme: 'outline'; size: 'large'; text: GoogleButtonText; shape: 'pill'; locale: string; width: number;
  logo_alignment?: 'left' | 'center' }
interface GsiId {
  initialize(o: { client_id: string; callback: (r: CredentialResponse) => void; ux_mode: 'popup'; auto_select: boolean; itp_support: boolean }): void;
  renderButton(el: HTMLElement, o: GsiButtonOptions): void;
}
type GsiGlobal = { google?: { accounts?: { id?: GsiId } } };
interface CapacitorLike { isNativePlatform?: () => boolean }

export type GoogleButtonText = 'continue_with' | 'signin_with' | 'signup_with';

/** True inside the native Android app (Capacitor injects window.Capacitor; a browser never has it), as src/notify.ts. */
export function isNativeApp(): boolean {
  const cap = (globalThis as { Capacitor?: CapacitorLike }).Capacitor;
  return !!cap?.isNativePlatform?.();
}

/** Show Google sign-in only on the website, and only once the owner has set the public client id. */
export function googleAvailable(clientId: string = GOOGLE_CLIENT_ID): boolean {
  return clientId !== '' && !isNativeApp();
}

/** Name and email from an ID token's payload, for prefill only (the server's verified `prefill` is preferred). The token
 *  is NOT verified here; garbage gives {}. */
export function decodeCredentialPayload(credential: unknown): { fullName?: string; email?: string } {
  try {
    if (typeof credential !== 'string') return {};
    const part = credential.split('.')[1];
    if (!part) return {};
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
    const bytes = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0));
    const p: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!p || typeof p !== 'object' || Array.isArray(p)) return {};
    const { name, email, email_verified } = p as { name?: unknown; email?: unknown; email_verified?: unknown };
    const out: { fullName?: string; email?: string } = {};
    if (typeof name === 'string' && name.trim()) out.fullName = name.trim().slice(0, 80);
    if (typeof email === 'string' && email.includes('@') && email_verified === true) out.email = email.slice(0, 254);
    return out;
  } catch { return {}; }
}

/** GIS button width: the column's width, within Google's 200..400 px. */
export const buttonWidth = (columnPx: number) => Math.max(200, Math.min(400, Math.floor(columnPx || 0) || 320));

/** GIS locale for the interface language. */
export const gsiLocale = (lang: string) => (lang === 'si' || lang === 'ta' ? lang : 'en');

let loading: Promise<GsiId> | null = null;
function loadGsi(): Promise<GsiId> {
  const ready = () => (globalThis as GsiGlobal).google?.accounts?.id;
  const now = ready();
  if (now) return Promise.resolve(now);
  if (loading) return loading;
  loading = new Promise<GsiId>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = GSI_SRC; s.async = true; s.defer = true;
    s.onload = () => { const id = ready(); if (id) resolve(id); else reject(new Error('Google sign-in did not start')); };
    s.onerror = () => reject(new Error('Google sign-in could not load'));
    document.head.appendChild(s);
  }).catch(e => { loading = null; throw e; });                    // a failed load can be retried by the next mount
  return loading;
}

// GIS warns when initialize() runs more than once, so it runs once and passes each credential to the button on screen.
let initialisedFor: string | null = null;
let handler: ((credential: string) => void) | null = null;

/**
 * Loads Google's script (first time only) and draws the Google button in `el`. Resolves false without loading anything
 * when Google sign-in is unavailable (no client id, or the native app); rejects when the script cannot load.
 */
export async function mountGoogleButton(el: HTMLElement, text: GoogleButtonText, onCredential: (credential: string) => void,
  clientId: string = GOOGLE_CLIENT_ID): Promise<boolean> {
  if (!googleAvailable(clientId)) return false;
  const id = await loadGsi();
  handler = onCredential;
  if (initialisedFor !== clientId) {
    id.initialize({ client_id: clientId, ux_mode: 'popup', auto_select: false, itp_support: true,
      callback: r => { if (typeof r?.credential === 'string' && r.credential) handler?.(r.credential); } });
    initialisedFor = clientId;
  }
  el.replaceChildren();
  id.renderButton(el, { type: 'standard', theme: 'outline', size: 'large', text, shape: 'pill', locale: gsiLocale(getLang()),
    width: buttonWidth(el.clientWidth), logo_alignment: 'center' });
  return true;
}

/** Called when a Google button unmounts, so a late credential never reaches a screen that is gone. */
export function releaseGoogleButton(onCredential: (credential: string) => void) {
  if (handler === onCredential) handler = null;
}
