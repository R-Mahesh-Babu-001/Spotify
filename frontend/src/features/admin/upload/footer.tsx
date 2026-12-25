import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { CircleAlert } from '@/components/ui/icons';
import { ProgressBar } from '@/components/ui/progress-bar';
import type { TransferState } from './use-transfer';

/** The bar with the main buttons, at the bottom of the screen. */
export function Footer({ children }: { children: ReactNode }) {
  return (
    <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-raised bg-bar pb-[env(safe-area-inset-bottom)] desk:left-60">
      <div className="mx-auto max-w-6xl px-4 py-3.5 desk:px-8">{children}</div>
    </footer>
  );
}

export const footerButton = 'h-12 flex-1 rounded-full text-label-lg transition active:scale-[0.98] disabled:opacity-45';

type TransferStatusProps = {
  state: Exclude<TransferState, { step: 'idle' }>;
  name: string;
  onRetry: () => void;
  onCancel: () => void;
  /** The label of the button that gives up after a problem. */
  cancelLabel?: string;
};

/** How far a file is, with cancel and retry. */
export function TransferStatus({ state, name, onRetry, onCancel, cancelLabel = 'Edit details' }: TransferStatusProps) {
  if (state.step === 'failed') {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3">
        <p className="flex min-w-0 flex-1 basis-60 items-start gap-2 text-body-md text-error">
          <CircleAlert className="size-5 shrink-0" />
          {state.message}
        </p>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onCancel}>
            {state.canRetry ? cancelLabel : 'Choose another file'}
          </Button>
          {state.canRetry && <Button onClick={onRetry}>Try again</Button>}
        </div>
      </div>
    );
  }
  const sending = state.step === 'sending';
  const percent = sending ? state.percent : 100;
  return (
    <div className="flex items-center gap-4">
      <div className="min-w-0 flex-1 space-y-2">
        <p role="status" className="flex justify-between gap-3 text-label-md">
          <span className="truncate">{sending ? `Uploading ${name}` : `Preparing ${name} for streaming…`}</span>
          {sending && <span aria-hidden="true">{Math.floor(percent)}%</span>}
        </p>
        <div className={sending ? undefined : 'animate-pulse'}>
          <ProgressBar value={percent} label="Upload" size="md" />
        </div>
      </div>
      <Button variant="secondary" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}
