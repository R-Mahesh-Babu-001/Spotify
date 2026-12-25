import { LoaderCircle, type IconType } from '@/components/ui/icons';
import type { ComponentProps } from 'react';
import { cx } from '@/lib/cx';
import { Tooltip } from './tooltip';

type IconButtonProps = Omit<ComponentProps<'button'>, 'children' | 'aria-label' | 'className'> & {
  icon: IconType;
  /** Read by screen readers and shown as the tooltip. */
  label: string;
  shortcut?: string;
  variant?: 'quiet' | 'plain' | 'raised' | 'primary' | 'player' | 'neutral' | 'danger' | 'accent';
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
  quiet: 'text-muted over:bg-raised over:text-ink aria-pressed:text-accent',
  plain: 'text-ink over:bg-highest',
  raised: 'bg-surface text-ink over:bg-raised',
  primary: 'bg-accent text-on-accent over:opacity-90',
  danger: 'text-error over:bg-raised',
  accent: 'text-accent over:bg-raised',
  /** Library has its own greys and smaller icons. */
  neutral: 'text-neutral over:text-bright',
  player: 'bg-accent text-stage over:opacity-90',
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
          'relative inline-flex shrink-0 items-center justify-center rounded-full transition active:scale-95 disabled:opacity-45 disabled:active:scale-100',
          size === 'lg' ? 'size-16' : 'size-touch',
          variants[variant],
          className,
        )}
        {...props}
      >
        <Icon
          className={cx(variant === 'neutral' ? 'size-5' : 'size-6', loading && 'animate-spin')}
          filled={filled && !loading}
        />
        {/* A toggle that is on gets a dot, so its state does not rely on color alone. */}
        {pressed && !filled && <span aria-hidden="true" className="absolute bottom-1 size-1 rounded-full bg-current" />}
      </button>
    </Tooltip>
  );
}
