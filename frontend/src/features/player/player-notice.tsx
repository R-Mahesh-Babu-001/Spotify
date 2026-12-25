import { usePlayerStore } from './player-store';

const texts = {
  offline: 'You’re offline. Music continues when the connection is back.',
  slow: 'Slow connection. Still trying…',
};

/** Why there is no sound yet. Takes the place of the text given as children. */
export function PlayerNotice({ children }: { children: React.ReactNode }) {
  const notice = usePlayerStore((state) => state.notice);
  return notice ? <span role="status">{texts[notice]}</span> : children;
}
