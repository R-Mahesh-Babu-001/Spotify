type SwitchProps = { label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void };

/** A setting that is on or off. The whole line can be pressed. */
export function Switch({ label, hint, checked, onChange }: SwitchProps) {
  return (
    <label className="flex min-h-touch cursor-pointer items-center justify-between gap-4">
      <span>
        <span className="block text-title-sm">{label}</span>
        {hint && <span className="block text-body-sm text-muted">{hint}</span>}
      </span>
      <span className="relative shrink-0">
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          onChange={(event) => {
            onChange(event.target.checked);
          }}
          className="peer block h-7 w-12 cursor-pointer appearance-none rounded-full bg-highest transition-colors checked:bg-accent"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0.5 left-0.5 size-6 rounded-full bg-ink transition-transform peer-checked:translate-x-5"
        />
      </span>
    </label>
  );
}
