import { CircleAlert, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { IconButton } from './icon-button';
import { type ToastItem, useToastStore } from './toast-store';

const DURATION_MS = 5_000;
const DURATION_WITH_ACTION_MS = 10_000;

/** Render once, near the root of the app. */
export function ToastRegion() {
  const toasts = useToastStore((state) => state.toasts);
  return (
    <section
      aria-label="Notifications"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--player-inset,0px)+env(safe-area-inset-bottom)+1rem)] z-50 flex flex-col items-center gap-2 px-4"
    >
      {toasts.map((toast) => (
        <Toast key={toast.id} toast={toast} />
      ))}
    </section>
  );
}

export function Toast({ toast }: { toast: ToastItem }) {
  const dismiss = useToastStore((state) => state.dismiss);
  const [paused, setPaused] = useState(false);
  const { id, message, action, tone = 'default' } = toast;
  const duration = action ? DURATION_WITH_ACTION_MS : DURATION_MS;

  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(() => {
      dismiss(id);
    }, duration);
    return () => {
      clearTimeout(timer);
    };
  }, [paused, dismiss, id, duration]);

  const pause = () => {
    setPaused(true);
  };
  const resume = () => {
    setPaused(false);
  };

  return (
    // Hover and focus only pause the timer. Nothing here needs a click on the container.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      role={tone === 'error' ? 'alert' : undefined}
      onPointerEnter={pause}
      onPointerLeave={resume}
      onFocus={pause}
      onBlur={resume}
      className="pointer-events-auto flex w-full max-w-md animate-rise-in items-center gap-2 rounded-panel bg-raised py-1 pr-1 pl-4 text-sm ring-1 ring-control/40"
    >
      {tone === 'error' && <CircleAlert aria-hidden="true" className="size-5 shrink-0 text-error" />}
      <p className="flex-1 py-2">{message}</p>
      {action && (
        <button
          type="button"
          onClick={() => {
            action.onClick();
            dismiss(id);
          }}
          className="min-h-touch rounded-panel px-3 font-semibold underline underline-offset-4 over:bg-surface dense:min-h-9"
        >
          {action.label}
        </button>
      )}
      <IconButton
        icon={X}
        label="Dismiss"
        onClick={() => {
          dismiss(id);
        }}
      />
    </div>
  );
}
