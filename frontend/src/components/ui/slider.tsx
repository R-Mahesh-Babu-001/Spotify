import { cx } from '@/lib/cx';

type SliderProps = {
  label: string;
  value: number;
  onValueChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** What screen readers announce, for example "40 percent". */
  valueText?: string;
  disabled?: boolean;
  className?: string;
};

/** For settings such as volume. Playback position uses Waveform instead. */
export function Slider({
  label,
  value,
  onValueChange,
  min = 0,
  max = 100,
  step = 1,
  valueText,
  disabled = false,
  className,
}: SliderProps) {
  const percent = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return (
    <span
      className={cx(
        'relative flex h-touch items-center dense:h-9',
        disabled && 'opacity-45',
        className,
      )}
    >
      <span aria-hidden="true" className="absolute inset-x-0 h-1 rounded-full bg-control/50">
        <span
          className="block h-full rounded-full bg-ink"
          style={{ width: `${String(percent)}%` }}
        />
      </span>
      <input
        type="range"
        aria-label={label}
        aria-valuetext={valueText}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => {
          onValueChange(event.target.valueAsNumber);
        }}
        className="slider relative size-full rounded-art"
      />
    </span>
  );
}
