import { LoaderCircle, type IconType } from '@/components/ui/icons';
import type { ComponentProps } from 'react';
import { cx } from '@/lib/cx';

type Variant = 'primary' | 'secondary' | 'quiet' | 'danger';

const variants: Record<Variant, string> = {
  primary: 'bg-accent text-on-accent over:opacity-90',
  secondary: 'bg-bar text-ink ring-1 ring-raised over:bg-raised',
  quiet: 'text-ink over:bg-raised',
  danger: 'text-error ring-1 ring-error/40 over:bg-raised',
};

type ButtonProps = ComponentProps<'button'> & {
  variant?: Variant;
  icon?: IconType;
  /** Shows a spinner and ignores clicks, but keeps keyboard focus. */
  loading?: boolean;
};

export function Button({
  variant = 'primary',
  icon: Icon,
  loading = false,
  className,
  type = 'button',
  children,
  onClick,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      onClick={(event) => {
        if (loading) event.preventDefault();
        else onClick?.(event);
      }}
      className={cx(
        'inline-flex min-h-touch items-center justify-center gap-2 rounded-full px-5 whitespace-nowrap text-label-lg transition active:scale-95 disabled:opacity-45 disabled:active:scale-100 aria-disabled:cursor-progress ',
        variants[variant],
        className,
      )}
      {...props}
    >
      {loading ? (
        <LoaderCircle className="size-5 animate-spin" />
      ) : (
        Icon && <Icon className="size-5" />
      )}
      {children}
    </button>
  );
}
