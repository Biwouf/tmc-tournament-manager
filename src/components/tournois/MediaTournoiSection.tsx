import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useClub } from '../../contexts/ClubContext';
import ProgrammationImagePage from '../../pages/ProgrammationImagePage';
import TournoiProgramme from './TournoiProgramme';
import { formatTournoiDates, sortTournois, todayIso, tournoiStatut } from '../../lib/tournois';
import type { Tournoi } from '../../types';

/** Valeur du sélecteur pour un import ponctuel, rattaché à aucun tournoi et non enregistré. */
const SANS_TOURNOI = '';

// Type Tournoi de Visuels (`/medias`) : on choisit le tournoi, puis on retrouve son programme
// enregistré, exactement comme dans l'onglet Programme du tournoi. « Sans tournoi » garde l'outil
// d'avant : import ponctuel, rien n'est enregistré.
export default function MediaTournoiSection() {
  const { clubId } = useClub();
  const [tournois, setTournois] = useState<Tournoi[] | null>(null);
  const [selectedId, setSelectedId] = useState(SANS_TOURNOI);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    supabase
      .from('tournois')
      .select('*')
      .eq('club_id', clubId)
      .then(({ data, error: err }) => {
        if (cancelled) return;
        if (err) {
          setError(err.message);
          setTournois([]);
          return;
        }
        const today = todayIso();
        const sorted = sortTournois((data ?? []) as Tournoi[], today);
        setTournois(sorted);
        // Le tournoi en cours, sinon le prochain ; un tournoi terminé n'est pas présélectionné.
        const first = sorted[0];
        if (first && tournoiStatut(first, today) !== 'passe') setSelectedId(first.id);
      });
    return () => {
      cancelled = true;
    };
  }, [clubId]);

  if (!tournois) return <div className="py-12 text-center text-muted-foreground">Chargement…</div>;

  const selected = tournois.find((t) => t.id === selectedId) ?? null;

  return (
    <>
      <div className="container mx-auto px-4 pt-8">
        <div className="space-y-3 rounded-xl border border-border bg-card p-6">
          <label htmlFor="media-tournoi" className="block text-lg leading-7 font-semibold tracking-tight text-foreground">
            Tournoi
          </label>
          {tournois.length > 0 ? (
            <div className="flex flex-wrap items-center gap-3">
              <select
                id="media-tournoi"
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className="block min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm sm:max-w-md"
              >
                {tournois.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nom} — {formatTournoiDates(t)}
                  </option>
                ))}
                <option value={SANS_TOURNOI}>Sans tournoi : import ponctuel, non enregistré</option>
              </select>
              {selected && (
                <Link to={`/tournois/${selected.id}`} className="text-sm text-muted-foreground underline hover:text-foreground">
                  Ouvrir le tournoi
                </Link>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Aucun tournoi : l’import ci-dessous n’est pas enregistré.{' '}
              <Link to="/tournois/new" className="underline hover:text-foreground">Créer un tournoi</Link> pour
              retrouver chaque jour son programme.
            </p>
          )}
          {error && <p className="text-sm text-destructive">Impossible de charger les tournois : {error}</p>}
        </div>
      </div>
      {selected ? <TournoiProgramme key={selected.id} tournoi={selected} /> : <ProgrammationImagePage />}
    </>
  );
}
