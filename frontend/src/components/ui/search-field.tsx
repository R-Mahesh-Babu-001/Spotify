import { LoaderCircle, Search, X } from 'lucide-react';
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
};

export function SearchField({
  label,
  value,
  onValueChange,
  loading = false,
  shortcut,
  className,
  ...props
}: SearchFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  const Icon = loading ? LoaderCircle : Search;

  return (
    <div className={cx('relative', className)}>
      <Icon
        aria-hidden="true"
        className={cx(
          'pointer-events-none absolute inset-y-0 left-3 my-auto size-5 text-muted',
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
        className="h-12 w-full rounded-panel border border-control bg-surface pr-12 pl-10 text-base transition placeholder:text-muted disabled:opacity-45 over:border-ink dense:h-10 dense:text-sm [&::-webkit-search-cancel-button]:hidden"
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
            className="absolute inset-y-0 right-3 my-auto hidden h-6 min-w-6 items-center justify-center rounded-art bg-raised font-sans text-xs text-muted dense:flex"
          >
            {shortcut}
          </kbd>
        )
      )}
    </div>
  );
}
