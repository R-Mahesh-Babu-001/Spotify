import { cx } from '@/lib/cx';

type Option<T extends string> = { value: T; label: string };
type ChoiceProps<T extends string> = {
  label: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
};

/* Drawn lower than 44px, as designed. ::before makes the area that reacts 44px high. */
const hitArea = 'relative before:absolute before:-inset-y-1.5 before:inset-x-0';

type ChipsProps<T extends string> = ChoiceProps<T> & {
  /** Stitch marks the chosen filter in orange on some screens and in white on others. */
  tone?: 'accent' | 'light';
  size?: 'sm' | 'md' | 'touch';
  /** Unselected text. */
  quiet?: boolean;
  background?: 'surface' | 'stage';
};

const chipSizes = {
  sm: `px-4 py-2 text-label-md ${hitArea}`,
  md: `px-4 py-2 text-label-lg ${hitArea}`,
  touch: 'min-h-touch px-4 text-label-md',
};

/** Filters: one of a few values, in a row that scrolls when it does not fit. */
export function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
  tone = 'accent',
  size = 'sm',
  quiet = false,
  background = 'surface',
}: ChipsProps<T>) {
  return (
    <div className="flow-root">
      {/* The padding keeps the focus ring and the hit area inside the scrolling row. */}
      <div
        role="group"
        aria-label={label}
        className="-mx-4 -my-1.5 no-scrollbar flex items-center gap-2 overflow-x-auto px-4 py-1.5"
      >
        {options.map((option) => {
          const chosen = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={chosen}
              onClick={() => {
                onChange(option.value);
              }}
              className={cx(
                'shrink-0 rounded-full transition active:scale-95',
                chipSizes[size],
                chosen && (tone === 'accent' ? 'bg-accent text-on-accent' : 'bg-ink text-stage'),
                chosen && size !== 'md' && 'font-semibold',
                !chosen && 'border border-raised over:bg-raised',
                !chosen && (quiet ? 'text-muted' : 'text-ink'),
                !chosen && (background === 'surface' ? 'bg-surface' : 'bg-stage'),
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Two or three views of one screen. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  size = 'md',
}: ChoiceProps<T> & { size?: 'md' | 'touch' }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-panel border border-raised bg-surface p-1">
      {options.map((option) => {
        const chosen = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={chosen}
            onClick={() => {
              onChange(option.value);
            }}
            className={cx(
              'min-w-0 flex-1 rounded-art px-1 transition active:scale-95',
              size === 'md' ? `h-10 text-label-lg ${hitArea}` : 'h-11 text-label-md',
              chosen ? 'bg-accent font-semibold text-on-accent' : 'text-muted over:text-ink',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
