import { useEffect } from 'react';
import { useBlocker } from 'react-router';
import { Confirm } from './confirm';

/** Asks before a page is left while a file is on its way. A page can have only one of these. */
export function LeaveWarning({ when, description }: { when: boolean; description: string }) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => when && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (!when) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [when]);
  if (blocker.state !== 'blocked') return null;
  return (
    <Confirm
      title="Leave this page?"
      description={description}
      cancelLabel="Stay here"
      confirmLabel="Leave"
      onConfirm={blocker.proceed}
      onClose={blocker.reset}
    />
  );
}
