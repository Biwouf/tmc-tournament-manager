import { Link, useSearchParams } from 'react-router-dom';
import { useTeamSaisons } from '../useTeamSaisons';
import { useTeamSeasonGrid } from '../useTeamSeasonGrid';
import PosterPanel from './PosterPanel';
import SeasonResultPicker from './SeasonResultPicker';
import WeekendRecapPanel from '../recap/WeekendRecapPanel';

/**
 * Monté avec `key={saisonId}` : `useTeamSeasonGrid` garde les rencontres de l'ancienne saison
 * jusqu'à sa réponse, et `PosterPanel` initialise sa présélection une seule fois, au montage.
 */
function SeasonPoster({ saisonId, mode }: { saisonId: string; mode: TeamMediaMode }) {
  const { loading, error, entries } = useTeamSeasonGrid(saisonId);
  // `?rencontre=<id>` : « Générer une affiche » de Rencontres, cette rencontre cochée avec sa semaine.
  const [params] = useSearchParams();
  const focusId = params.get('rencontre');

  if (error) return <p className="text-sm text-destructive">Erreur de chargement : {error}</p>;
  if (loading) return <p className="text-sm text-muted-foreground">Chargement des rencontres…</p>;
  if (mode === 'resultat') return <SeasonResultPicker entries={entries} />;
  if (mode === 'recap') return <WeekendRecapPanel entries={entries} />;
  return <PosterPanel entries={entries} focusId={focusId} />;
}

type TeamMediaMode = 'affiche' | 'resultat' | 'recap';

/**
 * Médias des rencontres par équipe dans `/medias` : choix de la saison, puis l'annonce du week-end
 * (affiche et story des rencontres à venir, `PosterPanel`), le visuel de fin d'une rencontre (`SeasonResultPicker`) ou le
 * récap du week-end (`WeekendRecapPanel`).
 */
export default function TeamPosterGenerator({ mode }: { mode: TeamMediaMode }) {
  const { saisons, error, ready, saisonId, selectSaison } = useTeamSaisons();

  return (
    <main className="container mx-auto px-4 py-8 space-y-6">
      {error ? (
        <p className="text-sm text-destructive">Erreur de chargement : {error}</p>
      ) : !ready ? (
        <p className="text-sm text-muted-foreground">Chargement des saisons…</p>
      ) : saisons.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center text-muted-foreground">
          Aucune saison.{' '}
          <Link to="/team-matches/admin" className="font-semibold text-primary-ink hover:underline">
            Créez-en une dans le référentiel
          </Link>
          .
        </div>
      ) : (
        <>
          <label className="flex items-center gap-3 text-sm font-medium">
            Saison
            <select
              value={saisonId}
              onChange={(e) => selectSaison(e.target.value)}
              className="rounded-lg border border-border bg-background px-3 py-2 text-sm font-normal"
            >
              {saisons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                  {s.actif ? ' (active)' : ''}
                </option>
              ))}
            </select>
          </label>
          <SeasonPoster key={saisonId} saisonId={saisonId} mode={mode} />
        </>
      )}
    </main>
  );
}
