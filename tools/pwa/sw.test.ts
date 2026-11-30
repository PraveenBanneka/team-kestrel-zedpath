// public/sw.js run in a sandbox (kept under tools/: the app tsconfig has no Node types): only the app ("/") becomes the offline shell, never a search page (30 Nov 2026 fix).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

function load() {
  const store = new Map<string, string>();
  const listeners: Record<string, (e: unknown) => void> = {};
  const caches = {
    open: async () => ({ put: async (k: string, r: { body: string }) => { store.set(k, r.body); }, addAll: async () => {} }),
    match: async (k: string | { url: string }) => { const b = store.get(typeof k === 'string' ? k : new URL(k.url).pathname); return b ? { body: b } : undefined; },
    keys: async () => [], delete: async () => true,
  };
  let online = true;
  const fetch = async (req: { url: string }) => {
    if (!online) throw new Error('offline');
    const body = `page ${new URL(req.url).pathname}`;
    return { ok: true, body, clone: () => ({ body }) };
  };
  const self = { addEventListener: (t: string, f: (e: unknown) => void) => { listeners[t] = f; }, skipWaiting: () => {}, clients: { claim: () => {} } };
  runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, caches, fetch, location: { origin: 'https://nowwhat.lk' }, URL, Promise });
  const navigate = async (path: string) => {
    let p: Promise<{ body: string } | undefined> | undefined;
    listeners.fetch({ request: { url: `https://nowwhat.lk${path}`, method: 'GET', mode: 'navigate' }, respondWith: (x: typeof p) => { p = x; } });
    const r = await p;
    await new Promise(res => setTimeout(res, 0));
    return r?.body;
  };
  return { store, navigate, setOnline: (v: boolean) => { online = v; } };
}

describe('service worker', () => {
  it('SW-001 a search page is never saved as the app shell; offline, the app still opens as the app', async () => {
    const sw = load();
    expect(await sw.navigate('/')).toBe('page /');
    expect(sw.store.get('/')).toBe('page /');
    expect(await sw.navigate('/courses/medicine-colombo-001a/')).toBe('page /courses/medicine-colombo-001a/');
    expect(sw.store.get('/')).toBe('page /');            // before the fix this became the course page
    sw.setOnline(false);
    expect(await sw.navigate('/')).toBe('page /');
  });
});
