import { CircleCheck, CircleX } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { type ReadinessReport, useReadiness } from './use-readiness';

const labels: Record<ReadinessReport['checks'][number]['name'], string> = {
  database: 'Database',
  storage: 'Audio storage',
};

export function StatusPage() {
  const { data, isPending, isError, isFetching, refetch } = useReadiness();

  return (
    <main aria-labelledby="status-title" className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-10">
      <h1 id="status-title" className="text-headline-lg font-bold">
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
        <>
          <Report report={data} />
          <div>
            <Button variant="secondary" loading={isFetching} onClick={() => void refetch()}>
              Check again
            </Button>
          </div>
        </>
      )}
    </main>
  );
}

function Report({ report }: { report: ReadinessReport }) {
  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="text-headline-sm">
        {report.ready ? 'Everything is running.' : 'Some services are unavailable.'}
      </p>
      <ul className="rounded-panel bg-surface px-4">
        {report.checks.map(({ name, ok }) => {
          const Icon = ok ? CircleCheck : CircleX;
          return (
            <li key={name} className="flex min-h-touch items-center justify-between">
              <span>{labels[name]}</span>
              <span className={`flex items-center gap-2 text-body-md ${ok ? 'text-muted' : 'text-error'}`}>
                <Icon className="size-4" />
                {ok ? 'Running' : 'Unavailable'}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
