import { Warning } from '@/components/ui/icons';
import { cx } from '@/lib/cx';

type SwitchProps = {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** For lists where the name is already written next to it. */
  labelHidden?: boolean;
  /** Smaller knob, as in Upload Song. */
  small?: boolean;
  /** Larger name, as in Settings. */
  large?: boolean;
  /** For a setting that locks people out. */
  danger?: boolean;
};

/** A setting that is on or off. The whole line can be pressed. */
export function Switch({
  label,
  hint,
  checked,
  onChange,
  disabled = false,
  labelHidden = false,
  small = false,
  large = false,
  danger = false,
}: SwitchProps) {
  return (
    <label
      className={cx(
        'flex min-h-touch items-center justify-between gap-4',
        large && 'py-1',
        disabled ? 'opacity-45' : 'cursor-pointer',
      )}
    >
      <span className={cx(labelHidden && 'sr-only', large && 'space-y-0.5')}>
        <span className={cx('block', large ? 'text-body-lg' : 'text-title-sm')}>{label}</span>
        {hint && (
          <span className={cx('text-body-sm', danger ? 'flex items-center gap-1 text-error' : 'block text-muted')}>
            {danger && <Warning className="size-4 shrink-0" />}
            {hint}
          </span>
        )}
      </span>
      <span className="relative shrink-0">
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          onChange={(event) => {
            onChange(event.target.checked);
          }}
          className={cx(
            'peer block h-7 w-12 appearance-none rounded-full transition-colors not-disabled:cursor-pointer',
            small ? 'bg-raised' : 'bg-highest',
            danger ? 'checked:bg-error' : 'checked:bg-accent',
          )}
        />
        <span
          aria-hidden="true"
          className={cx(
            'pointer-events-none absolute rounded-full transition-transform peer-checked:translate-x-5',
            large ? 'peer-checked:bg-stage' : 'peer-checked:bg-on-accent',
            small ? 'top-1 left-1 size-5 bg-ink' : 'top-0.5 left-0.5 size-6 bg-muted',
          )}
        />
      </span>
    </label>
  );
}
