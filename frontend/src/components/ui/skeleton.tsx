import { cx } from '@/lib/cx';

/** A placeholder block. Size it like the content it stands for, so nothing moves on load. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cx('animate-pulse rounded-art bg-raised', className)} />;
}
