// No installable app (Praveen 2026-11-30): the old service worker is removed, never served from. public/sw.js runs in a
// sandbox; src/pwa.ts with fakes. Kept under tools/: the app tsconfig has no Node types.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { removeOldServiceWorker, type CacheHost, type SwHost } from '../../src/pwa.ts';

describe('old installable app is removed', () => {
  it('SW-001 public/sw.js handles no requests, deletes NowWhat caches, unregisters itself and reloads open pages', async () => {
    const listeners: Record<string, (e: unknown) => void> = {};
    const deleted: string[] = [], reloaded: string[] = [];
    let unregistered = false;
    const caches = { keys: async () => ['zedpath-v2', 'zedpath-v3', 'other-site'], delete: async (k: string) => { deleted.push(k); return true; } };
    const self = { addEventListener: (t: string, f: (e: unknown) => void) => { listeners[t] = f; }, skipWaiting: () => {},
      registration: { unregister: async () => { unregistered = true; return true; } },
      clients: { matchAll: async () => [{ url: 'https://nowwhat.lk/#/paths', navigate: async (u: string) => { reloaded.push(u); } }] } };
    runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, caches, Promise });
    expect(Object.keys(listeners).sort()).toEqual(['activate', 'install']);          // no fetch handler: nothing is served from cache
    let work: Promise<unknown> | undefined;
    listeners.activate({ waitUntil: (p: Promise<unknown>) => { work = p; } });
    await work;
    expect(deleted).toEqual(['zedpath-v2', 'zedpath-v3']);
    expect(unregistered).toBe(true);
    expect(reloaded).toEqual(['https://nowwhat.lk/#/paths']);
  });

  it('SW-002 the page removes any old registration and NowWhat caches, and never throws', async () => {
    let n = 0; const deleted: string[] = [];
    const nav = { serviceWorker: { getRegistrations: async () => [{ unregister: async () => { n++; return true; } }] } } as unknown as SwHost;
    const store = { keys: async () => ['zedpath-v4', 'x'], delete: async (k: string) => { deleted.push(k); return true; } } as unknown as CacheHost;
    expect(await removeOldServiceWorker(nav, store)).toBe(1);
    expect(n).toBe(1);
    expect(deleted).toEqual(['zedpath-v4']);
    const broken = { serviceWorker: { getRegistrations: async () => { throw new Error('denied'); } } } as unknown as SwHost;
    expect(await removeOldServiceWorker(broken, undefined)).toBe(0);
    expect(await removeOldServiceWorker(undefined, undefined)).toBe(0);
  });

  it('SW-003 the site no longer links a manifest (no install prompt)', () => {
    expect(readFileSync('index.html', 'utf8')).not.toContain('rel="manifest"');
  });
});
