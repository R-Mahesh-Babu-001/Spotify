import { cx } from '@/lib/cx';

type ProgressBarProps = {
  /** 0 to 100 */
  value: number;
  /** Leave out when the number is written next to the bar. */
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'accent' | 'soft' | 'faint' | 'error';
};

const heights = { sm: 'h-1', md: 'h-1.5', lg: 'h-2' };
const fills = {
  accent: 'bg-accent',
  soft: 'bg-accent/70',
  faint: 'bg-accent/45',
  error: 'bg-error',
};

export function ProgressBar({ value, label, size = 'lg', tone = 'accent' }: ProgressBarProps) {
  const percent = Math.min(100, Math.max(0, value));
  return (
    <div
      {...(label
        ? {
            role: 'progressbar',
            'aria-label': label,
            'aria-valuenow': Math.round(percent),
            'aria-valuemin': 0,
            'aria-valuemax': 100,
          }
        : { 'aria-hidden': true })}
      className={cx('w-full overflow-hidden rounded-full bg-raised', heights[size])}
    >
      <div
        className={cx('h-full rounded-full transition-[width]', fills[tone])}
        style={{ width: `${String(percent)}%` }}
      />
    </div>
  );
}
