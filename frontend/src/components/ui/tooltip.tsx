import { Tooltip as Radix } from 'radix-ui';
import type { ReactNode } from 'react';

type TooltipProps = { label: string; shortcut?: string | undefined; children: ReactNode };

/** A hint for mouse and keyboard users. The trigger must already have its own label. */
export function Tooltip({ label, shortcut, children }: TooltipProps) {
  return (
    <Radix.Provider delayDuration={400} skipDelayDuration={200}>
      <Radix.Root>
        <Radix.Trigger asChild>{children}</Radix.Trigger>
        <Radix.Portal>
          <Radix.Content
            sideOffset={6}
            collisionPadding={8}
            className="z-50 flex animate-fade-in items-center gap-2 rounded-art bg-ink px-2 py-1 text-body-sm font-medium text-canvas"
          >
            {label}
            {shortcut && <kbd className="font-sans opacity-75">{shortcut}</kbd>}
          </Radix.Content>
        </Radix.Portal>
      </Radix.Root>
    </Radix.Provider>
  );
}
