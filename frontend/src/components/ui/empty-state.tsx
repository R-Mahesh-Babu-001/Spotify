import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

type EmptyStateProps = { icon: LucideIcon; title: string; message: string; action?: ReactNode };

/** Also used for offline screens, with a WifiOff icon. */
export function EmptyState({ icon: Icon, title, message, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-start gap-4 rounded-panel bg-surface p-6">
      <Icon aria-hidden="true" className="size-7 text-muted" />
      <div className="max-w-prose">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-muted">{message}</p>
      </div>
      {action}
    </div>
  );
}
