import { LoaderCircle, type LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import { cx } from '@/lib/cx';

type Variant = 'primary' | 'secondary' | 'quiet' | 'danger';

const variants: Record<Variant, string> = {
  primary: 'bg-accent text-on-accent over:bg-accent-strong',
  secondary: 'bg-raised text-ink over:ring-1 over:ring-control',
  quiet: 'text-ink over:bg-raised',
  danger: 'text-error ring-1 ring-error over:bg-raised',
};

type ButtonProps = ComponentProps<'button'> & {
  variant?: Variant;
  icon?: LucideIcon;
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
        'inline-flex min-h-touch items-center justify-center gap-2 rounded-panel px-5 whitespace-nowrap text-sm font-semibold transition active:scale-[0.98] disabled:opacity-45 disabled:active:scale-100 aria-disabled:cursor-progress dense:min-h-10 dense:px-4',
        variants[variant],
        className,
      )}
      {...props}
    >
      {loading ? (
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
      ) : (
        Icon && <Icon aria-hidden="true" className="size-4" />
      )}
      {children}
    </button>
  );
}
