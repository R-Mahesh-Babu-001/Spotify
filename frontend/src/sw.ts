/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';

declare const self: ServiceWorkerGlobalScope;

const RARE_FILES = 'lowtide-assets';

/*
 * Keeps the app itself, so that it opens without internet. It never touches answers of the API or
 * files from storage: only the routes below are handled, and everything else goes to the network.
 */
cleanupOutdatedCaches();
// Not the manifest: the server puts the saved name of the app into it.
precacheAndRoute(self.__WB_MANIFEST.filter((file) => (typeof file === 'string' ? file : file.url) !== 'manifest.webmanifest'));

registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/(api|health|ready|docs)(\/|$)/] }));

// Code and fonts that few people need, such as the admin area. Their names change with their content.
registerRoute(
  ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/assets/'),
  new CacheFirst({ cacheName: RARE_FILES }),
);
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.delete(RARE_FILES)); // They belonged to the version before this one.
});

// The page asks for this when the listener chooses to update.
self.addEventListener('message', ({ data }) => {
  if (data === 'update') void self.skipWaiting();
});
