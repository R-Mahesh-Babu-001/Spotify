import { Navigate, useParams } from 'react-router';
import { CoverCard } from '@/components/music/cover-card';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Page } from '@/features/shell/page';
import { useHome } from './use-home';

/** "See all" of one Home section. */
export function SectionPage() {
  const { id } = useParams();
  const home = useHome();
  const section = home.data?.find((item) => item.id === id);

  if (home.isSuccess && !section) return <Navigate to="/" replace />;
  return (
    <Page title={section?.title ?? 'Loading'} back="/">
      {home.isError && !section ? (
        <ErrorState
          title="Couldn’t load this list"
          message="Check your connection and try again."
          retrying={home.isFetching}
          onRetry={() => void home.refetch()}
        />
      ) : (
        <div className="grid grid-cols-2 gap-3 tablet:grid-cols-4 desk:grid-cols-5">
          {section
            ? section.cards.map((card) => (
                <CoverCard
                  key={card.id}
                  title={card.title}
                  subtitle={card.subtitle}
                  artwork={card.artwork}
                  action={card.action}
                  fluid
                />
              ))
            : [1, 2, 3, 4].map((item) => <Skeleton key={item} className="aspect-3/4" />)}
        </div>
      )}
    </Page>
  );
}
