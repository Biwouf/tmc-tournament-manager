import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useClub } from '../contexts/ClubContext';
import PageHeader from '../components/layout/PageHeader';
import TournoiProgramme from '../components/tournois/TournoiProgramme';
import { formatJourCourt, formatTournoiDates } from '../lib/tournois';
import type { LiveMatch, LiveMatchStatus, Tournoi } from '../types';

// Page d'un tournoi (brief TOURNOIS) : onglet Programme (`/tournois/:id`) et onglet Live
// (`/tournois/:id/live`).
export default function TournoiPage({ tab }: { tab: 'programme' | 'live' }) {
  const { id } = useParams<{ id: string }>();
  const { clubId } = useClub();
  const [tournoi, setTournoi] = useState<Tournoi | null>(null);
  const [eventTitre, setEventTitre] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    supabase
      .from('tournois')
      .select('*, event:events(titre)')
      .eq('id', id)
      .eq('club_id', clubId)
      .single()
      .then(({ data, error: err }) => {
        if (cancelled) return;
        if (err || !data) {
          setError(err?.message ?? 'Tournoi introuvable.');
          return;
        }
        const { event, ...t } = data as Tournoi & { event: { titre: string } | null };
        setTournoi(t);
        setEventTitre(event?.titre ?? null);
      });
    return () => {
      cancelled = true;
    };
  }, [id, clubId]);

  if (error) {
    return (
      <div className="min-h-screen">
        <PageHeader title="Tournoi" breadcrumb={[{ label: 'Tournois', to: '/tournois' }]} />
        <main className="container mx-auto px-4 py-8">
          <p className="text-sm text-destructive">{error}</p>
        </main>
      </div>
    );
  }
  if (!tournoi) return <div className="py-12 text-center text-muted-foreground">Chargement…</div>;

  return (
    <div className="min-h-screen">
      <PageHeader
        title={tournoi.nom}
        breadcrumb={[{ label: 'Tournois', to: '/tournois' }]}
        description={
          <span className="flex flex-wrap gap-x-3 gap-y-1">
            <span>{formatTournoiDates(tournoi)}</span>
            {tournoi.homologation && <span>Homologation {tournoi.homologation}</span>}
            {tournoi.tenup_url && (
              <a href={tournoi.tenup_url} target="_blank" rel="noreferrer" className="underline">
                Fiche Ten’Up ↗
              </a>
            )}
            {eventTitre && tournoi.event_id && (
              <Link to={`/events/${tournoi.event_id}/edit`} className="underline">
                Événement : {eventTitre}
              </Link>
            )}
          </span>
        }
        actions={
          <Link
            to={`/tournois/${tournoi.id}/edit`}
            className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-muted"
          >
            Modifier
          </Link>
        }
        tabs={[
          { to: `/tournois/${tournoi.id}`, label: 'Programme' },
          { to: `/tournois/${tournoi.id}/live`, label: 'Live' },
        ]}
      />
      {tab === 'programme' ? <TournoiProgramme tournoi={tournoi} /> : <LiveTab tournoi={tournoi} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Live : les matchs basculés depuis le programme de ce tournoi.
// ---------------------------------------------------------------------------

type LiveRow = Pick<
  LiveMatch,
  | 'id' | 'match_date' | 'start_time' | 'status' | 'type_tournoi' | 'court' | 'match_type'
  | 'j1_prenom' | 'j1_nom' | 'j2_prenom' | 'j2_nom' | 'j3_prenom' | 'j3_nom' | 'j4_prenom' | 'j4_nom'
  | 'set1_j1' | 'set1_j2' | 'set2_j1' | 'set2_j2' | 'set3_j1' | 'set3_j2'
>;

const LIVE_SECTIONS: { status: LiveMatchStatus; label: string }[] = [
  { status: 'live', label: 'En live' },
  { status: 'pending', label: 'En attente' },
  { status: 'finished', label: 'Terminés' },
];

function side(a: string | null, b: string | null, c: string | null, d: string | null): string {
  const first = [a, b].filter(Boolean).join(' ');
  const second = [c, d].filter(Boolean).join(' ');
  return second ? `${first} / ${second}` : first;
}

function scoreText(m: LiveRow): string {
  return ([[m.set1_j1, m.set1_j2], [m.set2_j1, m.set2_j2], [m.set3_j1, m.set3_j2]] as const)
    .filter(([a, b]) => a !== null && b !== null)
    .map(([a, b]) => `${a}-${b}`)
    .join(' ');
}

function LiveTab({ tournoi }: { tournoi: Tournoi }) {
  const [rows, setRows] = useState<LiveRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    supabase
      .from('live_matches')
      .select(
        'id, match_date, start_time, status, type_tournoi, court, match_type, j1_prenom, j1_nom, j2_prenom, j2_nom, j3_prenom, j3_nom, j4_prenom, j4_nom, set1_j1, set1_j2, set2_j1, set2_j2, set3_j1, set3_j2',
      )
      .eq('tournoi_id', tournoi.id)
      .order('match_date', { ascending: false })
      .order('start_time', { ascending: true, nullsFirst: false })
      .then(({ data, error: err }) => {
        if (cancelled) return;
        if (err) setError(err.message);
        else setRows((data ?? []) as LiveRow[]);
      });
    return () => {
      cancelled = true;
    };
  }, [tournoi.id]);

  if (error) {
    return (
      <main className="container mx-auto px-4 py-8">
        <p className="text-sm text-destructive">Impossible de charger les matchs : {error}</p>
      </main>
    );
  }
  if (!rows) return <div className="py-12 text-center text-muted-foreground">Chargement…</div>;

  return (
    <main className="container mx-auto space-y-8 px-4 py-8">
      {rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center text-sm text-muted-foreground">
          Aucun match en live pour ce tournoi. Depuis l’onglet Programme, « Envoyer vers Live Score » crée les
          matchs du jour, rattachés au tournoi.
        </div>
      ) : (
        LIVE_SECTIONS.map(({ status, label }) => {
          const list = rows.filter((m) => m.status === status);
          if (list.length === 0) return null;
          return (
            <section key={status} aria-labelledby={`live-${status}`} className="space-y-3">
              <h2 id={`live-${status}`} className="text-lg font-semibold leading-7 text-foreground">
                {label} <span className="text-sm font-normal text-muted-foreground">({list.length})</span>
              </h2>
              <ul className="divide-y divide-border rounded-xl border border-border bg-card">
                {list.map((m) => (
                  <li key={m.id}>
                    <Link
                      to={`/live-score/${m.id}`}
                      className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm hover:bg-muted/50"
                    >
                      <span className="w-32 shrink-0 text-muted-foreground">
                        {formatJourCourt(m.match_date)}
                        {m.start_time ? ` · ${m.start_time.slice(0, 5)}` : ''}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="font-medium text-foreground">
                          {side(m.j1_prenom, m.j1_nom, m.j3_prenom, m.j3_nom)} vs{' '}
                          {side(m.j2_prenom, m.j2_nom, m.j4_prenom, m.j4_nom)}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {[m.type_tournoi, m.court ? `Court ${m.court}` : null].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      {scoreText(m) && <span className="font-mono text-foreground">{scoreText(m)}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </main>
  );
}
