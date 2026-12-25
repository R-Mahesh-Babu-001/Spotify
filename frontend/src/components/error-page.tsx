import { useRouteError } from 'react-router';
import { ErrorState } from '@/components/ui/error-state';

/** When a page breaks, or its code can't be loaded. Without this, the screen would stay empty. */
export function ErrorPage() {
  const error = useRouteError();
  const notLoaded = error instanceof TypeError && /import|module|fetch|load/i.test(error.message);
  return (
    <main className="mx-auto grid min-h-dvh max-w-lg place-items-center p-4">
      <ErrorState
        title={navigator.onLine ? 'This page stopped working' : 'You’re offline'}
        message={
          navigator.onLine
            ? notLoaded
              ? 'The app may have been updated. Loading it again usually helps.'
              : 'Load it again. If that doesn’t help, please tell the team from your profile.'
            : 'This page needs a connection the first time you open it.'
        }
        onRetry={() => {
          window.location.reload();
        }}
      />
    </main>
  );
}
