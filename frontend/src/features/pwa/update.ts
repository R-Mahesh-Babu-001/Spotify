import { showToast } from '@/components/ui/toast-store';
import { usePlayerStore } from '@/features/player/player-store';

const CHECK_AFTER_MS = 60 * 60_000;

/** Runs when no music plays: now, or as soon as it stops. An update must never cut off a song. */
function whenSilent(run: () => void): void {
  const silent = () => !['playing', 'loading'].includes(usePlayerStore.getState().status);
  if (silent()) {
    run();
    return;
  }
  const stop = usePlayerStore.subscribe(() => {
    if (!silent()) return;
    stop();
    run();
  });
}

function offer(worker: ServiceWorker): void {
  whenSilent(() => {
    showToast({
      message: 'A new version of the app is ready.',
      lasting: true,
      action: {
        label: 'Update',
        onClick: () => {
          navigator.serviceWorker.addEventListener(
            'controllerchange',
            () => {
              // Somebody may have pressed play in the meantime.
              whenSilent(() => {
                window.location.reload();
              });
            },
            { once: true },
          );
          worker.postMessage('update');
        },
      },
    });
  });
}

/** The page is there, and has had a few seconds to get its own data. */
async function pageLoaded(): Promise<void> {
  if (navigator.serviceWorker.controller) return; // Not the first visit: nothing big to save.
  if (document.readyState !== 'complete') {
    await new Promise((resolve) => {
      window.addEventListener('load', resolve, { once: true });
    });
  }
  await new Promise((resolve) => setTimeout(resolve, 3000));
}

/** Starts the service worker, and offers new versions of the app. */
export async function startServiceWorker(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  try {
    await pageLoaded(); // Saving the app for offline use must not slow down the first page.
    const registration = await navigator.serviceWorker.register('/sw.js');
    if (registration.waiting && navigator.serviceWorker.controller) offer(registration.waiting);
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => {
        // Without a controller this is the first visit, not an update.
        if (worker.state === 'installed' && navigator.serviceWorker.controller) offer(worker);
      });
    });
    // An installed app can stay open for days. Looks for updates when somebody comes back to it.
    let checkedAt = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || Date.now() - checkedAt < CHECK_AFTER_MS) return;
      checkedAt = Date.now();
      registration.update().catch(() => undefined);
    });
  } catch {
    // Blocked by the browser. The app works, but not offline.
  }
}
