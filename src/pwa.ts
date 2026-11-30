// No installable app for now (Praveen 2026-11-30: "remove the app web app thingy for now, remove install part, this is just a
// website now"). There is no install button, no manifest link and no service worker registration. Phones that installed
// NowWhat earlier still have the old service worker; this removes it and its saved copies once, so they get the live site.
// public/sw.js is a matching self-removing worker for phones that update it before this page runs.
/** Just what the clean-up needs, so the function is testable outside a browser. */
export interface SwHost { serviceWorker?: { getRegistrations: () => Promise<readonly { unregister: () => Promise<boolean> }[]> } }
export interface CacheHost { keys: () => Promise<string[]>; delete: (k: string) => Promise<boolean> }
const g = globalThis as { navigator?: SwHost; caches?: CacheHost };

export async function removeOldServiceWorker(nav: SwHost | undefined = g.navigator, store: CacheHost | undefined = g.caches): Promise<number> {
  let removed = 0;
  try {
    if (nav?.serviceWorker) for (const reg of await nav.serviceWorker.getRegistrations()) if (await reg.unregister()) removed++;
    if (store) for (const k of await store.keys()) if (k.startsWith('zedpath-')) await store.delete(k);
  } catch { /* nothing to clean, or the browser refuses: the site works either way */ }
  return removed;
}
