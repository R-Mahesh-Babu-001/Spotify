import { X } from '@/components/ui/icons';
import { Dialog as Radix } from 'radix-ui';
import type { ReactNode } from 'react';
import { IconButton } from './icon-button';
import { ToastRegion } from './toast';

type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children?: ReactNode;
  /** Buttons, main action last. */
  actions?: ReactNode;
};

/** Focuses the panel, not its close button, which would also open that button's tooltip. */
export function focusPanel(event: Event) {
  event.preventDefault();
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus();
}

export const overlayClass =
  'fixed inset-0 z-40 bg-scrim animate-fade-in data-[state=closed]:animate-fade-out';

export function Dialog({ open, onOpenChange, title, description, children, actions }: DialogProps) {
  return (
    <Radix.Root open={open} onOpenChange={onOpenChange}>
      <Radix.Portal>
        <Radix.Overlay className={overlayClass} />
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center p-4">
          <Radix.Content
            onOpenAutoFocus={focusPanel}
            {...(description ? {} : { 'aria-describedby': undefined })}
            className="pointer-events-auto flex max-h-full w-full max-w-md animate-rise-in flex-col gap-5 overflow-y-auto rounded-panel bg-surface p-5 outline-none data-[state=closed]:animate-fade-out"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col gap-1 pt-1">
                <Radix.Title className="text-headline-sm font-semibold">{title}</Radix.Title>
                {description && (
                  <Radix.Description className="text-muted">{description}</Radix.Description>
                )}
              </div>
              <Radix.Close asChild>
                <IconButton icon={X} label="Close" className="-mt-1 -mr-1" />
              </Radix.Close>
            </div>
            {children}
            {actions && <div className="flex flex-wrap justify-end gap-2">{actions}</div>}
            <ToastRegion />
          </Radix.Content>
        </div>
      </Radix.Portal>
    </Radix.Root>
  );
}
