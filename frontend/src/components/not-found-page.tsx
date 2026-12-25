import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-start justify-center gap-4 px-4">
      <h1 className="text-headline-lg">Page not found</h1>
      <p className="text-muted">The link may be old, or the address may have a typo.</p>
      <Link to="/" className="inline-flex min-h-touch items-center text-label-lg text-accent underline-offset-4 over:underline">
        Go to Home
      </Link>
    </main>
  );
}
