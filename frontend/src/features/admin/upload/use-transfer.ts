import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { problemText, type Schemas } from '../use-admin';
import { isCancelled, type Progress, type Transfer, UploadError } from './send';

export type TransferState = { step: 'idle' } | Progress | { step: 'failed'; message: string };

/** Runs one transfer for a screen. Leaving the screen stops it. */
export function useTransfer(onReady: (song: Schemas['AdminSongOut']) => void) {
  const client = useQueryClient();
  const [state, setState] = useState<TransferState>({ step: 'idle' });
  const current = useRef<{ transfer: Transfer; stop: AbortController } | null>(null);

  useEffect(
    () => () => {
      const running = current.current;
      if (!running) return;
      running.stop.abort();
      void running.transfer.discard();
    },
    [],
  );

  const busy = state.step === 'sending' || state.step === 'processing';
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [busy]);

  async function run(transfer: Transfer) {
    const stop = new AbortController();
    current.current = { transfer, stop };
    try {
      const song = await transfer.run(setState, stop.signal);
      current.current = null;
      setState({ step: 'idle' });
      void client.invalidateQueries();
      onReady(song);
    } catch (error) {
      if (isCancelled(error)) return;
      setState({
        step: 'failed',
        message: error instanceof UploadError ? error.message : problemText(error),
      });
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
