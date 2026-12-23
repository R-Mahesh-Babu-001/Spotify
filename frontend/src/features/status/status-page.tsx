import { CircleCheck, CircleX } from 'lucide-react';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { type ReadinessReport, useReadiness } from './use-readiness';

const labels: Record<ReadinessReport['checks'][number]['name'], string> = {
  database: 'Database',
  redis: 'Queue and cache',
  storage: 'Audio storage',
};

export function StatusPage() {
  const { data, isPending, isError, refetch } = useReadiness();

  return (
    <section aria-labelledby="status-title" className="flex flex-col gap-8">
      <h1 id="status-title" className="font-display text-2xl font-bold">
        Service status
      </h1>
      {isPending ? (
        <div role="status" aria-label="Checking services" className="flex flex-col gap-3">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      ) : isError ? (
        <ErrorState
          title="Can’t reach the server"
          message="Check that the API is running and that you’re online."
          onRetry={() => void refetch()}
        />
      ) : (
        <Report report={data} />
      )}
    </section>
  );
}

function Report({ report }: { report: ReadinessReport }) {
  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="text-lg">
        {report.ready ? 'Everything is running.' : 'Some services are unavailable.'}
      </p>
      <ul className="border-t border-line">
        {report.checks.map(({ name, ok }) => {
          const Icon = ok ? CircleCheck : CircleX;
          return (
            <li key={name} className="flex min-h-touch items-center justify-between border-b border-line">
              <span>{labels[name]}</span>
              <span className={`flex items-center gap-2 text-sm ${ok ? 'text-positive' : 'text-negative'}`}>
                <Icon aria-hidden="true" className="size-4" />
                {ok ? 'Running' : 'Unavailable'}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
