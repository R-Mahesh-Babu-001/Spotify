import { LoaderCircle, type LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import { cx } from '@/lib/cx';
import { Tooltip } from './tooltip';

type IconButtonProps = Omit<ComponentProps<'button'>, 'children' | 'aria-label' | 'className'> & {
  icon: LucideIcon;
  /** Read by screen readers and shown as the tooltip. */
  label: string;
  shortcut?: string;
  variant?: 'quiet' | 'raised' | 'primary';
  size?: 'md' | 'lg';
  /** For toggles such as like or shuffle. Leave out for plain actions. */
  pressed?: boolean;
  /** Fills the icon's shape, for example a liked heart. */
  filled?: boolean;
  loading?: boolean;
  /** For small margins only. To position or hide the button, wrap it in an element. */
  className?: string;
};

const variants = {
  quiet: 'text-muted over:bg-raised over:text-ink aria-pressed:text-ink',
  raised: 'bg-raised text-ink over:ring-1 over:ring-control',
  primary: 'bg-accent text-on-accent over:bg-accent-strong',
};

export function IconButton({
  icon,
  label,
  shortcut,
  variant = 'quiet',
  size = 'md',
  pressed,
  filled = false,
  loading = false,
  className,
  type = 'button',
  onClick,
  ...props
}: IconButtonProps) {
  const Icon = loading ? LoaderCircle : icon;
  return (
    <Tooltip label={label} shortcut={shortcut}>
      <button
        type={type}
        aria-label={label}
        aria-pressed={pressed}
        aria-busy={loading || undefined}
        aria-disabled={loading || undefined}
        onClick={(event) => {
          if (!loading) onClick?.(event);
        }}
        className={cx(
          'relative inline-flex shrink-0 items-center justify-center rounded-panel transition active:scale-95 disabled:opacity-45 disabled:active:scale-100',
          size === 'lg' ? 'size-14' : 'size-touch dense:size-9',
          variants[variant],
          className,
        )}
        {...props}
      >
        <Icon
          aria-hidden="true"
          className={cx(size === 'lg' ? 'size-6' : 'size-5', loading && 'animate-spin')}
          fill={filled && !loading ? 'currentColor' : 'none'}
        />
        {/* A toggle that is on gets a dot, so its state does not rely on color alone. */}
        {pressed && !filled && (
          <span aria-hidden="true" className="absolute bottom-1 size-1 rounded-full bg-current" />
        )}
      </button>
    </Tooltip>
  );
}
