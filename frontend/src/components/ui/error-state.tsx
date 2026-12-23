import { Button } from './button';

type ErrorStateProps = { title: string; message: string; onRetry: () => void };

export function ErrorState({ title, message, onRetry }: ErrorStateProps) {
  return (
    <div role="alert" className="flex flex-col items-start gap-4 border-l-2 border-negative py-2 pl-4">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-muted">{message}</p>
      </div>
      <Button variant="secondary" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
