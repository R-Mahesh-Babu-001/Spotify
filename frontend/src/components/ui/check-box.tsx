import { Check } from '@/components/ui/icons';

type CheckBoxProps = {
  label: string;
  checked: boolean;
  mixed?: boolean;
  onChange: (checked: boolean) => void;
  showLabel?: boolean;
};

export function CheckBox({ label, checked, mixed = false, onChange, showLabel = false }: CheckBoxProps) {
  return (
    <label className="flex min-h-touch min-w-6 cursor-pointer items-center justify-center gap-2.5">
      <span className="relative grid size-5 shrink-0 place-items-center">
        <input
          type="checkbox"
          checked={checked}
          ref={(input) => {
            if (input) input.indeterminate = mixed && !checked;
          }}
          onChange={(event) => {
            onChange(event.target.checked);
          }}
          className="peer absolute inset-0 cursor-pointer appearance-none rounded-check border border-muted transition-colors checked:border-accent checked:bg-accent"
        />
        <Check className="pointer-events-none relative hidden size-4 text-on-accent peer-checked:block" />
        {mixed && !checked && <span aria-hidden="true" className="pointer-events-none relative h-0.5 w-2.5 bg-muted" />}
      </span>
      <span className={showLabel ? 'text-label-lg' : 'sr-only'}>{label}</span>
    </label>
  );
}
