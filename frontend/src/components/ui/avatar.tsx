import { cx } from '@/lib/cx';

/** First letters as people see them, also in scripts that combine several characters. */
export function initials(name: string, max = 1): string {
  const letters = new Intl.Segmenter();
  return name
    .trim()
    .split(/\s+/)
    .slice(0, max)
    .map((word) => [...letters.segment(word)][0]?.segment.toLocaleUpperCase() ?? '')
    .join('');
}

const sizes = {
  sm: 'size-7 text-label-sm font-semibold',
  md: 'size-10 text-title-sm',
  lg: 'size-12 text-title-md',
  xl: 'size-16 text-headline-sm',
};

/** Stands for a person. The app stores no photos of people. */
export function Avatar({ name, size = 'md' }: { name: string; size?: keyof typeof sizes }) {
  return (
    <span
      aria-hidden="true"
      className={cx('grid shrink-0 place-items-center rounded-full bg-raised text-ink', sizes[size])}
    >
      {initials(name, 2)}
    </span>
  );
}
