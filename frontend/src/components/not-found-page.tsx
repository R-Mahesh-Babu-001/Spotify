import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <section className="flex flex-col items-start gap-4">
      <h1 className="font-display text-2xl font-bold">Page not found</h1>
      <p className="text-muted">The link may be old, or the address may have a typo.</p>
      <Link to="/" className="inline-flex min-h-touch items-center font-semibold underline underline-offset-4">
        Go to the start page
      </Link>
    </section>
  );
}
