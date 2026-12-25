import { CircleAlert, Eye, EyeOff } from '@/components/ui/icons';
import { type ComponentProps, useId, useState } from 'react';
import { cx } from '@/lib/cx';
import { IconButton } from './icon-button';

type InputProps = Omit<ComponentProps<'input'>, 'id'> & {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
};

/** A labelled text field. Password fields get a show/hide control. */
export function Input({ label, hint, error, type = 'text', className, ...props }: InputProps) {
  const id = useId();
  const [revealed, setRevealed] = useState(false);
  const isPassword = type === 'password';
  const note = error ?? hint;

  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-title-sm">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={isPassword && revealed ? 'text' : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={note ? `${id}-note` : undefined}
          className={cx(
            'h-12 w-full rounded-panel border bg-surface px-3.5 text-body-lg transition placeholder:text-muted disabled:opacity-45',
            isPassword && 'pr-12',
            error ? 'border-error' : 'border-control over:border-ink',
          )}
          {...props}
        />
        {isPassword && (
          <span className="absolute inset-y-0 right-0.5 flex items-center">
            <IconButton
              icon={revealed ? EyeOff : Eye}
              label={revealed ? 'Hide password' : 'Show password'}
              disabled={props.disabled}
              onClick={() => {
                setRevealed(!revealed);
              }}
            />
          </span>
        )}
      </div>
      {note && (
        <p
          id={`${id}-note`}
          className={cx('flex items-start gap-1.5 text-body-md', error ? 'text-error' : 'text-muted')}
        >
          {error && <CircleAlert className="mt-0.5 size-4 shrink-0" />}
          {note}
        </p>
      )}
    </div>
  );
}
