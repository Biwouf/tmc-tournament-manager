import { useInfiniteQuery } from '@tanstack/react-query';
import { useClub } from '../../contexts/ClubContext';
import { FEED_PAGE_SIZE, readClubFeed, type FeedCursor } from '../../lib/interviews';
import ActuCard from '../actus/ActuCard';
import InterviewGroupCard from './InterviewGroupCard';
import PullToRefreshWrapper from '../layout/PullToRefreshWrapper';
import { LoadError, StaleNotice, CardSkeleton } from '../layout/LoadState';

export default function ActusFeed() {
  const { clubId } = useClub();
  const { data, fetchNextPage, isFetching, isFetchingNextPage, isError, hasNextPage, refetch } =
    useInfiniteQuery({
      // Actus et groupes d'interviews (club_feed). Curseur (at, key) : un groupe qui remonte quand
      // un coéquipier répond ne décale pas les pages suivantes.
      queryKey: ['club-feed', clubId, 'all'],
      queryFn: ({ pageParam }) => readClubFeed(clubId!, 'all', pageParam),
      enabled: !!clubId,
      initialPageParam: null as FeedCursor | null,
      getNextPageParam: (lastPage) => {
        const last = lastPage.items[lastPage.items.length - 1];
        return last && lastPage.items.length >= FEED_PAGE_SIZE ? { before: last.at, key: last.key } : undefined;
      },
    });

  // Un groupe remonté entre deux pages peut revenir : on garde sa première occurrence.
  const seen = new Set<string>();
  const allActus = (data?.pages.flatMap((page) => page.items) ?? []).filter((item) =>
    seen.has(item.key) ? false : (seen.add(item.key), true));
  const isRefreshing = isFetching && !isFetchingNextPage;

  const handleRefresh = async () => {
    await refetch();
  };

  // Rien en cache : écran d'erreur. Liste déjà affichée : bandeau discret au-dessus.
  if (isError && allActus.length === 0) {
    return <LoadError title="Impossible de charger les actualités" onRetry={() => void refetch()} retrying={isFetching} />;
  }

  return (
    <PullToRefreshWrapper onRefresh={handleRefresh} isRefreshing={isRefreshing}>
      {isError && <StaleNotice onRetry={() => void refetch()} />}
      <div className="p-4 flex flex-col gap-4">
        {allActus.length === 0 && !isFetching && (
          <p className="text-center text-muted-foreground py-8">Aucune actualité pour l'instant.</p>
        )}

        {allActus.map((item) =>
          item.kind === 'actu'
            ? <ActuCard key={item.key} actu={item.actu} />
            : <InterviewGroupCard key={item.key} group={item} />,
        )}

        {isFetching && allActus.length === 0 && <CardSkeleton height={128} label="Chargement des actualités…" />}

        {hasNextPage && !isFetching && allActus.length > 0 && (
          <button
            onClick={() => fetchNextPage()}
            className="w-full py-3 rounded-xl border border-border text-sm font-medium text-muted-foreground active:bg-muted transition-colors"
          >
            Voir plus
          </button>
        )}
      </div>
    </PullToRefreshWrapper>
  );
}
