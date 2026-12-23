import { CircleAlert, RotateCw } from 'lucide-react';
import { Button } from './button';

type ErrorStateProps = { title: string; message: string; onRetry: () => void; retrying?: boolean };

export function ErrorState({ title, message, onRetry, retrying = false }: ErrorStateProps) {
  return (
    <div role="alert" className="flex flex-col items-start gap-4 rounded-panel bg-surface p-6">
      <CircleAlert aria-hidden="true" className="size-7 text-error" />
      <div className="max-w-prose">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-muted">{message}</p>
      </div>
      <Button variant="secondary" icon={RotateCw} loading={retrying} onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
