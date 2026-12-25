import { type ComponentProps, type ReactNode, useId } from 'react';
import { CircleAlert, ExpandMore } from '@/components/ui/icons';
import { cx } from '@/lib/cx';

const backgrounds = { surface: 'bg-surface', bar: 'bg-bar', stage: 'bg-stage' };

const heights = { md: 'h-11', mid: 'h-11.5', lg: 'h-12.5' };

type Shared = {
  label: string;
  /** Adds an orange star and `required`. */
  required?: boolean | undefined;
  hint?: string | undefined;
  error?: string | undefined;
  /** Stitch draws three heights: 44, 46 and 50px. */
  size?: keyof typeof heights;
  /** Smaller name, as in Official Playlists. */
  smallLabel?: boolean;
  background?: keyof typeof backgrounds;
};

const control = ({ error, size = 'md', background = 'surface' }: Shared) =>
  cx(
    'w-full rounded-panel border px-3.5 text-ink transition placeholder:text-muted disabled:opacity-45',
    size === 'md' ? 'text-body-md' : 'text-body-lg',
    backgrounds[background],
    error ? 'border-error' : 'border-control over:border-ink',
  );

function Field({
  id,
  label,
  required,
  hint,
  error,
  smallLabel,
  children,
}: Shared & { id: string; children: ReactNode }) {
  const note = error ?? hint;
  return (
    <div className={smallLabel ? 'space-y-1' : 'space-y-1.5'}>
      <label htmlFor={id} className={cx('block text-muted', smallLabel ? 'text-label-sm' : 'text-label-md')}>
        {label}
        {required && (
          <span aria-hidden="true" className="text-accent">
            {' *'}
          </span>
        )}
      </label>
      {children}
      {note && (
        <p
          id={`${id}-note`}
          className={cx('flex items-start gap-1.5 text-body-sm', error ? 'text-error' : 'text-muted')}
        >
          {error && <CircleAlert className="size-4 shrink-0" />}
          {note}
        </p>
      )}
    </div>
  );
}

const described = (id: string, { hint, error, required }: Shared) => ({
  id,
  required,
  'aria-invalid': error ? true : undefined,
  'aria-describedby': (error ?? hint) ? `${id}-note` : undefined,
});

type Own = 'id' | 'size' | 'className' | 'required';

/** A labelled field, as drawn in the admin screens. Forms for listeners use Input. */
export function TextField({
  label,
  required,
  hint,
  error,
  size = 'md',
  background,
  smallLabel = false,
  ...props
}: Shared & Omit<ComponentProps<'input'>, Own>) {
  const id = useId();
  const shared: Shared = {
    label,
    required,
    hint,
    error,
    size,
    background: background ?? 'surface',
    smallLabel,
  };
  return (
    <Field id={id} {...shared}>
      <input {...props} {...described(id, shared)} className={cx(control(shared), heights[size])} />
    </Field>
  );
}

export function TextArea({
  label,
  required,
  hint,
  error,
  size = 'md',
  background,
  smallLabel = false,
  ...props
}: Shared & Omit<ComponentProps<'textarea'>, Own>) {
  const id = useId();
  const shared: Shared = {
    label,
    required,
    hint,
    error,
    size,
    background: background ?? 'surface',
    smallLabel,
  };
  return (
    <Field id={id} {...shared}>
      <textarea {...props} {...described(id, shared)} className={cx(control(shared), 'resize-y py-2.5')} />
    </Field>
  );
}

export function SelectField({
  label,
  required,
  hint,
  error,
  size = 'md',
  background,
  smallLabel = false,
  children,
  ...props
}: Shared & Omit<ComponentProps<'select'>, Own>) {
  const id = useId();
  const shared: Shared = {
    label,
    required,
    hint,
    error,
    size,
    background: background ?? 'surface',
    smallLabel,
  };
  return (
    <Field id={id} {...shared}>
      <div className="relative">
        <select
          {...props}
          {...described(id, shared)}
          className={cx(control(shared), 'appearance-none pr-10', heights[size])}
        >
          {children}
        </select>
        <ExpandMore className="pointer-events-none absolute inset-y-0 right-3 my-auto size-5 text-muted" />
      </div>
    </Field>
  );
}
