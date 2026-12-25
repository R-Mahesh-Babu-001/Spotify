import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useSession } from '@/lib/api/session';
import { endSplash } from './splash';

const router = { state: { initialized: false, navigation: { state: 'idle' } } } as unknown as Parameters<typeof endSplash>[0];
const splash = () => document.getElementById('splash');
let opened: 'navigate' | 'reload';

function start(ready: boolean) {
  Object.assign(router.state, { initialized: ready });
  useSession.setState({ status: ready ? 'out' : 'checking' });
  endSplash(router);
}

beforeEach(() => {
  opened = 'navigate';
  vi.useFakeTimers();
  document.body.innerHTML = '<div id="splash"><p id="splash-name">Mahesh Music</p></div>';
  vi.spyOn(performance, 'getEntriesByType').mockImplementation((kind) =>
    kind === 'paint' ? [{ startTime: performance.now() } as PerformanceEntry] : [{ type: opened } as PerformanceNavigationTiming],
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('stays for 1.2 seconds, then fades out and is gone', () => {
  start(true);
  vi.advanceTimersByTime(1150);
  expect(splash()?.className).toBe('');
  vi.advanceTimersByTime(100);
  expect(splash()?.className).toBe('leaving');
  vi.advanceTimersByTime(300);
  expect(splash()).toBeNull();
});

it('waits for the first page, but not for ever', () => {
  start(false);
  vi.advanceTimersByTime(3900);
  expect(splash()?.className).toBe('');
  vi.advanceTimersByTime(450);
  expect(splash()).toBeNull();
});

it('does not hold up a page that is loaded again', () => {
  opened = 'reload';
  start(true);
  vi.advanceTimersByTime(450);
  expect(splash()).toBeNull();
});
