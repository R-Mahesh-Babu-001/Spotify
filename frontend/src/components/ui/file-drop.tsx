import { type ReactNode, useState } from 'react';
import { cx } from '@/lib/cx';

type FileInputProps = {
  label: string;
  accept: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  disabled?: boolean;
};

/** The real file input: invisible, but it takes the focus and the clicks of the label around it. */
export function FileInput({ label, accept, multiple = false, onFiles, disabled = false }: FileInputProps) {
  return (
    <input
      type="file"
      aria-label={label}
      accept={accept}
      multiple={multiple}
      disabled={disabled}
      className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default"
      onChange={(event) => {
        const files = [...(event.target.files ?? [])];
        // So that the same file can be chosen again.
        event.target.value = '';
        if (files.length > 0) onFiles(files);
      }}
    />
  );
}

/** Choose files, or drop them here. */
export function FileDrop({
  children,
  className,
  ...input
}: FileInputProps & { children: ReactNode; className?: string }) {
  const [over, setOver] = useState(false);
  return (
    // The input covers this whole area. Dragging only adds a second way in.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => {
        setOver(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        const files = [...event.dataTransfer.files];
        if (files.length > 0 && !input.disabled) input.onFiles(input.multiple ? files : files.slice(0, 1));
      }}
      className={cx(
        'relative flex flex-col items-center justify-center rounded-panel border border-dashed text-center transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus',
        over ? 'border-accent bg-raised' : 'border-control bg-surface over:border-ink',
        className,
      )}
    >
      {children}
      <FileInput {...input} />
    </div>
  );
}

/** A button that opens the file chooser. */
/** `pill`: drawn lower than 44px, as designed, but the area that reacts is 44px high. */
export function FileButton({
  children,
  className,
  pill = false,
  ...input
}: FileInputProps & {
  children: ReactNode;
  className?: string;
  pill?: boolean;
}) {
  return (
    <span
      className={cx(
        'relative inline-flex items-center justify-center transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus',
        !pill && 'overflow-hidden',
        className,
      )}
    >
      {children}
      <span className={cx('absolute inset-x-0', pill ? '-inset-y-1.5' : 'inset-y-0')}>
        <FileInput {...input} />
      </span>
    </span>
  );
}
