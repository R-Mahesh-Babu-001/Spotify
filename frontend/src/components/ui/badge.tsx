import type { ReactNode } from 'react';
import { cx } from '@/lib/cx';

const tones = {
  accent: 'bg-accent/15 text-accent',
  solid: 'bg-accent text-on-accent',
  info: 'bg-info/15 text-info',
  fresh: 'bg-info-fill/20 text-info',
  neutral: 'bg-raised text-muted',
  plain: 'bg-raised text-ink',
  quiet: 'bg-bar text-muted',
  danger: 'bg-error-fill/40 text-error',
};
export type BadgeTone = keyof typeof tones;

type BadgeProps = {
  tone: BadgeTone;
  dot?: boolean;
  strong?: boolean;
  children: ReactNode;
};

/** A short status. The words carry the meaning, the color only supports it. */
export function Badge({ tone, dot = false, strong = dot, children }: BadgeProps) {
  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-label-sm',
        strong && 'font-semibold',
        tones[tone],
      )}
    >
      {dot && <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}
