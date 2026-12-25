import type { ReactNode } from 'react';
import { Link } from 'react-router';

/** Opens a page when it is a path, or does something when it is a function. */
export type Action = string | (() => void);

/** A link or a button, whichever the action needs. */
export function Press({ action, className, children }: { action: Action; className: string; children: ReactNode }) {
  if (typeof action === 'string') {
    return (
      <Link to={action} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <button type="button" onClick={action} className={className}>
      {children}
    </button>
  );
}
