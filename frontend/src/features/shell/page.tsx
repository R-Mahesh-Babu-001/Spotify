import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowLeft } from '@/components/ui/icons';

/** A page that is reached from another one: a back link, a title and content. */
export function Page({ title, back, children }: { title: string; back?: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl px-4 pt-[calc(0.5rem+env(safe-area-inset-top))] desk:px-8 desk:pt-6">
      <div className="flex min-h-15 items-center gap-1">
        {back && (
          <Link
            to={back}
            aria-label="Back"
            className="-ml-2 grid size-touch place-items-center rounded-full over:bg-raised"
          >
            <ArrowLeft />
          </Link>
        )}
        <h1 className="text-headline-lg">{title}</h1>
      </div>
      <div className="pt-4">{children}</div>
    </div>
  );
}
