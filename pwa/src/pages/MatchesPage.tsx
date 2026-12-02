import { useCourseContext } from '../hooks/useCourses';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchLiveEncounterScores } from '../lib/liveEncounterScores';
import { liveMatchVisibilityFilter } from '../lib/liveMatchVisibility';
import { supabase } from '../lib/supabase';
import { useClub } from '../contexts/ClubContext';
import type { LiveMatch } from '../types';
import MatchCard from '../components/matches/MatchCard';
import LiveEmptyState from '../components/matches/LiveEmptyState';
import { LivePushBanner } from '../components/live/LivePush';
import InterviewInvite from '../components/interviews/InterviewInvite';
import { followToastText } from '../lib/liveFollows';
import { useAuth } from '../hooks/useAuth';
import { subscribeToMatchList } from '../lib/liveMatchesSubscription';
import { LIVE_SAFETY_POLL } from '../lib/liveChannel';
import { CardSkeleton, LoadError, StaleNotice } from '../components/layout/LoadState';

async function fetchMatches(clubId: string | null): Promise<LiveMatch[]> {
  const { data, error } = await supabase
    .from('live_matches')
    .select('*')
    .eq('club_id', clubId)
    .or(liveMatchVisibilityFilter())
    .order('match_date', { ascending: true })
    .order('start_time', { ascending: true, nullsFirst: false });

  if (error) throw error;

  return (data as LiveMatch[]) ?? [];
}

export default function MatchesPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuth();
  const membership = useCourseContext();
  const { clubId } = useClub();
  const [flash, setFlash] = useState<string | null>(null);
  const [followToast, setFollowToast] = useState('');
  // Canal Broadcast abonné : le polling n'est plus qu'un filet de sécurité.
  const [subscribed, setSubscribed] = useState(false);

  const { data: matches, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ['matches', clubId],
    queryFn: () => fetchMatches(clubId),
    staleTime: 0, // Le Live se recharge immédiatement au retour sur cet écran.
    refetchInterval: subscribed ? LIVE_SAFETY_POLL : 30_000,
  });

  const encounterIds = [...new Set(
    (matches ?? []).flatMap(m => m.team_rencontre_id ? [m.team_rencontre_id] : []),
  )].sort();
  const encounters = useQuery({
    queryKey: ['live-encounter-scores', clubId, encounterIds],
    enabled: !!clubId && encounterIds.length > 0,
    queryFn: () => fetchLiveEncounterScores(clubId!, encounterIds),
    staleTime: 0,
    refetchInterval: subscribed ? LIVE_SAFETY_POLL : 15_000,
  });
  const encounterScores = new Map(encounters.data?.map(row => [row.id, row]));
  const card = (m: LiveMatch) => (
    <MatchCard
      key={m.id}
      match={m}
      userId={user?.id ?? null}
      canManage={!!(membership.data?.is_member || membership.data?.can_manage)}
      encounter={m.team_rencontre_id ? encounterScores.get(m.team_rencontre_id) : undefined}
      encounterLoading={encounters.isPending}
      encounterError={encounters.isError}
      onFollowChange={(following) => setFollowToast(followToastText(following))}
    />
  );

  useEffect(() => {
    if (!clubId) return;
    const stop = subscribeToMatchList(supabase, queryClient, clubId, setSubscribed);
    return () => {
      stop();
      setSubscribed(false);
    };
  }, [queryClient, clubId]);

  useEffect(() => {
    if (!followToast) return;
    const timer = setTimeout(() => setFollowToast(''), 3000);
    return () => clearTimeout(timer);
  }, [followToast]);

  // Lecture du flash venant d'une redirection (ex: /matches/:id/score → /matches)
  useEffect(() => {
    const stored = sessionStorage.getItem('matches:flash');
    if (stored) {
      setFlash(stored);
      sessionStorage.removeItem('matches:flash');
      const t = setTimeout(() => setFlash(null), 4000);
      return () => clearTimeout(t);
    }
  }, []);

  if (isError && !matches) {
    return <LoadError title="Impossible de charger les matchs" onRetry={() => void refetch()} retrying={isFetching} />;
  }

  const liveMatches    = matches
    ?.filter((m) => m.status === 'live')
    .sort((a, b) => {
      if (a.started_at && b.started_at) return b.started_at.localeCompare(a.started_at);
      if (a.started_at) return -1;
      if (b.started_at) return 1;
      return b.created_at.localeCompare(a.created_at);
    }) ?? [];
  const pendingMatches = matches?.filter((m) => m.status === 'pending')  ?? [];
  const finishedMatches = matches
    ?.filter((m) => m.status === 'finished')
    .sort((a, b) => {
      if (a.finished_at && b.finished_at) return b.finished_at.localeCompare(a.finished_at);
      if (a.finished_at) return -1;
      if (b.finished_at) return 1;
      return `${b.match_date} ${b.start_time ?? ''}`.localeCompare(`${a.match_date} ${a.start_time ?? ''}`);
    }) ?? [];

  return (
    <div className="p-4 flex flex-col gap-6">
      {flash && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {flash}
        </div>
      )}

      <InterviewInvite clubId={clubId} userId={user?.id ?? null} />

      <LivePushBanner
        clubId={clubId}
        userId={user?.id ?? null}
        isMember={!!(membership.data?.is_member || membership.data?.can_manage)}
      />

      {isError && <StaleNotice onRetry={() => void refetch()}>Actualisation impossible, les scores ne sont peut-être plus à jour.</StaleNotice>}

      {isLoading && <CardSkeleton height={112} label="Chargement des matchs…" />}

      {!isLoading && matches?.length === 0 && (
        <LiveEmptyState clubId={clubId} />
      )}

      {liveMatches.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-primary-ink uppercase tracking-wide">En cours</h2>
          {liveMatches.map(card)}
        </section>
      )}

      {pendingMatches.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">À venir</h2>
          {pendingMatches.map(card)}
        </section>
      )}

      {finishedMatches.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Terminés</h2>
          {finishedMatches.map(card)}
        </section>
      )}

      {followToast && (
        // Au-dessus de la barre d'onglets et du bouton « Créer un match ».
        <p
          role="status"
          className="fixed inset-x-4 z-50 mx-auto max-w-md rounded-xl bg-[#302735] px-4 py-3 text-center text-sm font-semibold text-white shadow-lg"
          style={{ bottom: 'calc(56px + 16px + 56px + 12px + env(safe-area-inset-bottom))' }}
        >
          {followToast}
        </p>
      )}

      {user && (membership.data?.is_member || membership.data?.can_manage) && (
        <button
          type="button"
          onClick={() => navigate('/matches/new')}
          className="fixed right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition hover:brightness-95 active:scale-95"
          style={{ bottom: 'calc(56px + 16px + env(safe-area-inset-bottom))' }}
          aria-label="Créer un match"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-6 w-6"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
      )}
    </div>
  );
}
