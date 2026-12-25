import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { showToast } from '@/components/ui/toast-store';
import { problemText, type Schemas } from '../use-admin';
import { isCancelled, type Progress, type Transfer, UploadError } from './send';

export type TransferState =
  | { step: 'idle' }
  | Progress
  /** `unsent`: the server has the song, but not its whole file. */
  | { step: 'failed'; message: string; unsent: boolean; canRetry: boolean };

/** What a page shows about a transfer that went wrong. */
export function failure(error: unknown, transfer: Transfer): TransferState & { step: 'failed' } {
  const known = error instanceof UploadError;
  return {
    step: 'failed',
    message: known ? error.message : problemText(error),
    unsent: transfer.unsent,
    canRetry: !known || error.canRetry,
  };
}

/** Leaving the page now would lose the song. What has arrived goes on without the page. */
export const isAtRisk = ({ step, unsent = false }: { step: string; unsent?: boolean }) =>
  step === 'sending' || (step === 'failed' && unsent);

/** Runs one transfer for a screen. Leaving the screen stops it, unless its file has already arrived. */
export function useTransfer(onReady: (song: Schemas['AdminSongOut']) => void) {
  const client = useQueryClient();
  const [state, setState] = useState<TransferState>({ step: 'idle' });
  const current = useRef<{ transfer: Transfer; stop: AbortController; failed: boolean } | null>(null);
  const left = useRef(false);

  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
      const running = current.current;
      if (!running || !(running.failed ? running.transfer.unsent : !running.transfer.sent)) return;
      running.stop.abort();
      void running.transfer.discard().then(() => client.invalidateQueries({ queryKey: ['admin'] }));
    };
  }, [client]);

  const busy = state.step === 'sending' || state.step === 'processing';

  async function run(transfer: Transfer) {
    const own = { transfer, stop: new AbortController(), failed: false };
    current.current = own;
    try {
      const song = await transfer.run(setState, own.stop.signal);
      current.current = null;
      setState({ step: 'idle' });
      void client.invalidateQueries();
      onReady(song);
    } catch (error) {
      if (isCancelled(error)) return;
      own.failed = true;
      const failed = failure(error, transfer);
      setState(failed);
      if (left.current) showToast({ tone: 'error', message: failed.message });
    }
  }

  return {
    state,
    busy,
    start: (transfer: Transfer) => void run(transfer),
    retry: () => {
      if (current.current) void run(current.current.transfer);
    },
    /** Stops it and takes back what was already sent. */
    cancel: () => {
      const running = current.current;
      current.current = null;
      setState({ step: 'idle' });
      running?.stop.abort();
      void running?.transfer.discard().then(() => client.invalidateQueries({ queryKey: ['admin'] }));
    },
  };
}
