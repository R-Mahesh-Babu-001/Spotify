import type { DataRouter } from 'react-router';
import { appName } from './app-config';
import { APP_NAME } from '@/lib/app-name';
import { useSession } from '@/lib/api/session';

const SHORTEST_MS = 1200;
/** Then the page below shows itself that it is loading, or that there is no connection. */
const LONGEST_MS = 4000;
const FADE_MS = 300; // As in index.html

/** Takes the splash screen of index.html away: once, when the first page is there. */
export function endSplash(router: Pick<DataRouter, 'state'>): void {
  const splash = document.getElementById('splash');
  if (!splash) return;
  const name = document.getElementById('splash-name');
  if (name && appName() !== APP_NAME) name.textContent = appName();

  const shownAt = performance.getEntriesByType('paint')[0]?.startTime ?? 0;
  const [visit] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  // Loading the page again does not open the app.
  const shortest = visit?.type === 'reload' ? 0 : SHORTEST_MS;
  let wasReady = false;
  const timer = setInterval(() => {
    const shown = performance.now() - shownAt;
    const { initialized, navigation } = router.state;
    const ready = initialized && navigation.state === 'idle' && useSession.getState().status !== 'checking';
    // Twice, because the answer about the login can still lead to another page.
    if (shown < LONGEST_MS && (shown < shortest || !ready || !wasReady)) {
      wasReady = ready;
      return;
    }
    clearInterval(timer);
    splash.classList.add('leaving');
    setTimeout(() => {
      splash.remove();
    }, FADE_MS);
  }, 50);
}
