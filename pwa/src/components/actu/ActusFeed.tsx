import { useRef, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useClub } from '../../contexts/ClubContext';
import { FEED_PAGE_SIZE, readClubFeed, type FeedCursor, type FeedItem, type FeedType } from '../../lib/interviews';
import ActuCard from '../actus/ActuCard';
import FeedTypeChips from './FeedTypeChips';
import InterviewGroupCard from './InterviewGroupCard';
import PullToRefreshWrapper from '../layout/PullToRefreshWrapper';
import { LoadError, StaleNotice, CardSkeleton } from '../layout/LoadState';

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** Annonce du filtre (région status) : « 1 rencontre, 2 interviews » ou « 3 articles ». */
function filterMessage(type: FeedType, items: FeedItem[]) {
  const groups = items.filter((i) => i.kind === 'interviews');
  const interviews = groups.reduce((n, g) => n + (g.kind === 'interviews' ? g.count : 0), 0);
  const actus = items.length - groups.length;
  if (type === 'interviews') return `${plural(groups.length, 'rencontre', 'rencontres')}, ${plural(interviews, 'interview', 'interviews')}`;
  if (type === 'actus') return plural(actus, 'article', 'articles');
  return `${plural(actus, 'article', 'articles')}, ${plural(interviews, 'interview', 'interviews')}`;
}

const EMPTY: Record<Exclude<FeedType, 'all'>, [string, string]> = {
  actus: ['Aucun article pour l’instant', 'Les articles du club apparaîtront ici.'],
  interviews: ['Aucune interview pour l’instant', 'Les joueurs du club répondent après leurs matchs suivis en live.'],
};

export default function ActusFeed({ type = 'all', onTypeChange }: { type?: FeedType; onTypeChange?: (t: FeedType) => void }) {
  const { clubId } = useClub();
  const top = useRef<HTMLDivElement>(null);
  // Annonce seulement après un choix du lecteur, pas au premier chargement.
  const [chose, setChose] = useState(false);
  const { data, fetchNextPage, isFetching, isFetchingNextPage, isError, hasNextPage, refetch } =
    useInfiniteQuery({
      // Actus et groupes d'interviews (club_feed). Curseur (at, key) : un groupe qui remonte quand
      // un coéquipier répond ne décale pas les pages suivantes.
      queryKey: ['club-feed', clubId, type],
      queryFn: ({ pageParam }) => readClubFeed(clubId!, type, pageParam),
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
  const first = data?.pages[0];
  // Pendant le chargement d'un autre filtre, les puces gardent leur dernière visibilité connue.
  const [hadBoth, setHadBoth] = useState(false);
  const both = first ? first.has_actus && first.has_interviews : hadBoth;
  if (both !== hadBoth) setHadBoth(both);
  const showChips = !!onTypeChange && both;
  const loaded = !!data && !isFetching;
  const choose = (t: FeedType) => {
    if (t === type) return;
    setChose(true);
    onTypeChange?.(t);
    top.current?.scrollIntoView({ block: 'start' });
  };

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
      <div ref={top} className="p-4 flex flex-col gap-4">
        {showChips && <FeedTypeChips type={type} onChange={choose} />}
        <p className="sr-only" role="status">{chose && loaded ? filterMessage(type, allActus) : ''}</p>
        {allActus.length === 0 && !isFetching && (type === 'all' ? (
          <p className="text-center text-muted-foreground py-8">Aucune actualité pour l'instant.</p>
        ) : (
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <h2 className="text-base font-bold">{EMPTY[type][0]}</h2>
            <p className="text-sm text-muted-foreground">{EMPTY[type][1]}</p>
            <button type="button" onClick={() => choose('all')}
              className="mt-2 min-h-11 rounded-xl border border-border bg-card px-4 text-sm font-semibold">
              Tout afficher
            </button>
          </div>
        ))}

        {allActus.map((item) =>
          item.kind === 'actu'
            ? <ActuCard key={item.key} actu={item.actu} />
            : <InterviewGroupCard key={item.key} group={item} />,
        )}

        {isFetching && allActus.length === 0 && <CardSkeleton height={128} label="Chargement des actualités…" />}

        {type === 'interviews' && loaded && !hasNextPage && allActus.length > 0 && (
          <p className="text-center text-sm text-muted-foreground py-2">
            Ce sont toutes les interviews publiées. Les joueurs du club répondent après leurs matchs suivis en live.
          </p>
        )}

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
