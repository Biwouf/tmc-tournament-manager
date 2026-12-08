import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useClub } from '../contexts/ClubContext';
import PageHeader from '../components/layout/PageHeader';
import { formatTournoiDates, sortTournois, todayIso, tournoiStatut, type TournoiStatut } from '../lib/tournois';
import type { Tournoi } from '../types';

type TournoiRow = Tournoi & { jours: { count: number }[]; lives: { count: number }[] };

const STATUT_LABEL: Record<TournoiStatut, string> = {
  en_cours: 'En cours',
  a_venir: 'À venir',
  passe: 'Terminé',
};

const STATUT_CLASS: Record<TournoiStatut, string> = {
  en_cours: 'bg-emerald-100 text-emerald-800',
  a_venir: 'bg-amber-100 text-amber-800',
  passe: 'bg-muted text-muted-foreground',
};

// Section Tournois (brief TOURNOIS) : les tournois homologués du club. Le planificateur TMC
// (`/tmc-planning`, table `tournaments`) est un autre outil.
export default function TournoisPage() {
  const { clubId } = useClub();
  const [rows, setRows] = useState<TournoiRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const today = todayIso();

  useEffect(() => {
    let cancelled = false;
    supabase
      .from('tournois')
      .select('*, jours:tournoi_jours(count), lives:live_matches(count)')
      .eq('club_id', clubId)
      .then(({ data, error: err }) => {
        if (cancelled) return;
        if (err) setError(err.message);
        else setRows((data ?? []) as TournoiRow[]);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [clubId]);

  const sorted = useMemo(() => sortTournois(rows, today), [rows, today]);

  return (
    <div className="min-h-screen">
      <PageHeader
        title="Tournois"
        description="Le tournoi homologué du club : programme du jour, affiches, vidéo et matchs en live."
        actions={
          <Link
            to="/tournois/new"
            className="rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground shadow-sm transition hover:brightness-95"
          >
            Créer un tournoi
          </Link>
        }
      />

      <main className="container mx-auto px-4 py-8">
        {loading ? (
          <div className="py-12 text-center text-muted-foreground">Chargement…</div>
        ) : error ? (
          <p className="text-sm text-destructive">Impossible de charger les tournois : {error}</p>
        ) : sorted.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center">
            <p className="font-medium text-foreground">Aucun tournoi pour l’instant.</p>
            <p className="mx-auto mt-2 max-w-prose text-sm text-muted-foreground">
              Créez votre tournoi pour y importer chaque jour la feuille de pointage exportée de Moja :
              vous en tirez l’affiche du programme et des résultats, la vidéo, et vous basculez les
              matchs vers le Live Score.
            </p>
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {sorted.map((t) => {
              const statut = tournoiStatut(t, today);
              const jours = t.jours[0]?.count ?? 0;
              const lives = t.lives[0]?.count ?? 0;
              return (
                <li key={t.id}>
                  <Link
                    to={`/tournois/${t.id}`}
                    className="block h-full rounded-xl border border-border bg-card p-5 transition hover:border-primary/40 hover:shadow-sm"
                  >
                    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUT_CLASS[statut]}`}>
                      {STATUT_LABEL[statut]}
                    </span>
                    <h2 className="mt-3 text-lg font-semibold leading-7 text-foreground">{t.nom}</h2>
                    <p className="text-sm text-muted-foreground">{formatTournoiDates(t)}</p>
                    {t.homologation && (
                      <p className="mt-1 text-xs text-muted-foreground">Homologation {t.homologation}</p>
                    )}
                    <p className="mt-3 text-sm text-foreground">
                      {jours} jour{jours > 1 ? 's' : ''} de programme · {lives} match{lives > 1 ? 's' : ''} en live
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
}
