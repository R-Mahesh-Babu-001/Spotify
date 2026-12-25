/*
 * Raise this number when everything saved in browsers must go, for example because the catalog was
 * emptied. Every install then clears itself once, the first time it opens the new version.
 */
const VERSION = '2';
const VERSION_KEY = 'lowtide-data';
/** Choices about the device itself. They say nothing about songs or people. */
const KEEP = [VERSION_KEY, 'lowtide-volume', 'lowtide-install-hidden', 'lowtide-download-limit', 'lowtide-app-name'];

export async function clearOldData(): Promise<void> {
  let saved: string[];
  try {
    if (localStorage.getItem(VERSION_KEY) === VERSION) return;
    saved = Object.keys(localStorage).filter((key) => key.startsWith('lowtide-') && !KEEP.includes(key));
    for (const key of saved) localStorage.removeItem(key);
    sessionStorage.clear();
  } catch {
    return; // Storage is blocked, so nothing is saved here.
  }
  try {
    // Not the files of the app itself: the service worker replaces those with each version.
    const names = 'caches' in window ? await caches.keys() : [];
    await Promise.all(names.filter((name) => !name.includes('precache')).map((name) => caches.delete(name)));
    // Downloads exist only where somebody logged in. A first visit doesn't have to wait for this.
    if (saved.length > 0) await (await import('@/features/downloads/files')).deleteAll();
    localStorage.setItem(VERSION_KEY, VERSION);
  } catch {
    // Tried again the next time the app opens.
  }
}
