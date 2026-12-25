import { LoaderCircle, Search, X } from '@/components/ui/icons';
import { type ComponentProps, useRef } from 'react';
import { cx } from '@/lib/cx';
import { IconButton } from './icon-button';

type SearchFieldProps = Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type' | 'ref'> & {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  loading?: boolean;
  /** Key hint shown while the field is empty, for example "/". */
  shortcut?: string;
  /** The admin screens have smaller icons, and Songs also a lower field. */
  look?: 'listener' | 'admin' | 'compact';
};

export function SearchField({
  label,
  value,
  onValueChange,
  loading = false,
  shortcut,
  look = 'listener',
  className,
  ...props
}: SearchFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  const Icon = loading ? LoaderCircle : Search;

  return (
    <div className={cx('relative', className)}>
      <Icon
        className={cx(
          'pointer-events-none absolute inset-y-0 my-auto text-muted',
          look === 'listener' ? 'left-3.25 size-6' : 'left-3.5 size-5',
          loading && 'animate-spin',
        )}
      />
      <input
        ref={input}
        type="search"
        aria-label={label}
        aria-busy={loading || undefined}
        value={value}
        onChange={(event) => {
          onValueChange(event.target.value);
        }}
        className={cx(
          'w-full rounded-panel border border-control bg-surface pr-12 transition placeholder:text-muted disabled:opacity-45 over:border-ink [&::-webkit-search-cancel-button]:hidden',
          {
            listener: 'h-12 pb-0.5 pl-11.5 text-body-lg',
            admin: 'h-12 pl-11 text-body-lg',
            compact: 'h-11 pl-10 text-body-md',
          }[look],
        )}
        {...props}
      />
      {value ? (
        <span className="absolute inset-y-0 right-0.5 flex items-center">
          <IconButton
            icon={X}
            label="Clear search"
            onClick={() => {
              onValueChange('');
              input.current?.focus();
            }}
          />
        </span>
      ) : (
        shortcut && (
          <kbd
            aria-hidden="true"
            className="absolute inset-y-0 right-3 my-auto hidden h-6 min-w-6 items-center justify-center rounded-art bg-raised font-sans text-body-sm text-muted dense:flex"
          >
            {shortcut}
          </kbd>
        )
      )}
    </div>
  );
}
