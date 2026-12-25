import { Artwork } from '@/components/music/artwork';
import { cx } from '@/lib/cx';
import { useAppConfig } from './app-config';

/** Half a record setting over the water, with its reflection as sound bars. The same shape as public/icon.svg. */
export function Sign({ className }: { className: string }) {
  return (
    <svg viewBox="8 7 48 54" aria-hidden="true" fill="currentColor" className={cx('text-accent', className)}>
      <path d="M12 31a20 20 0 0 1 40 0H38.5a6.5 6.5 0 0 0-13 0Z" />
      <rect x="12" y="36" width="40" height="5" rx="2.5" />
      <rect x="18.5" y="44" width="27" height="5" rx="2.5" />
      <rect x="26" y="52" width="12" height="5" rx="2.5" />
    </svg>
  );
}

const sizes = { small: 'size-6', hero: 'size-16', huge: 'size-40' };

/** The sign of the app, or the logo an owner uploaded. */
export function BrandMark({ size = 'small' }: { size?: keyof typeof sizes }) {
  const { logo } = useAppConfig();
  if (logo) return <Artwork artwork={logo} sizes={size === 'huge' ? '160px' : '64px'} priority className={sizes[size]} />;
  return <Sign className={sizes[size]} />;
}
