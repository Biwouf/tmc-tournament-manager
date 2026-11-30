import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useClub } from '../../contexts/ClubContext';
import { formatClubName } from '../../../../shared/formatClubName';
import type { TeamLine } from '../../lib/teamMatches';
import {
  posterFileName, posterInput, posterReady, renderPosterFile, savePosters, usePosterBrand,
  type PosterFile, type PosterModel,
} from '../../lib/resultPosters';
import TeamSheet from '../teamMatches/TeamSheet';
import type { EnrichedRencontre } from './MatchEquipeList';

interface Made { id: string; label: string; poster: PosterFile }
type State =
  | { step: 'loading'; done: number; total: number }
  | { step: 'ready'; made: Made[]; skipped: string[]; saved?: string }
  | { step: 'error' };

const opponent = (x: EnrichedRencontre) => formatClubName(x.rencontre.club_adverse);
const MODEL_LABEL: Record<PosterModel, string> = { photo: 'Esprit d’équipe', details: 'Résultats détaillés' };

/**
 * Visuels de résultat en lot (admins, onglet « Passés ») : sélection des rencontres terminées et
 * des modèles (Esprit d'équipe avec la 1re photo et son cadrage, Résultats détaillés, ou les deux),
 * puis une seule feuille de partage pour tous les PNG.
 */
export default function ResultPosterBatch({ items, picked, onPick }: {
  items: EnrichedRencontre[];
  /** Rencontres cochées ; `null` hors du mode sélection. */
  picked: Set<string> | null;
  onPick: (next: Set<string> | null) => void;
}) {
  const { clubId } = useClub();
  const brand = usePosterBrand(picked !== null);
  const [state, setState] = useState<State | null>(null);
  // Modèles voulus : « Esprit d'équipe » ne vaut que pour une rencontre avec photo ; sans photo,
  // on rend toujours « Résultats détaillés » pour ne pas l'oublier.
  const [models, setModels] = useState<Record<PosterModel, boolean>>({ photo: true, details: false });
  const run = useRef(0);
  const ready = items.filter((x) => posterReady(x.rencontre, x.comp));
  const chosen = ready.filter((x) => picked?.has(x.rencontre.id));
  const modelsFor = (x: EnrichedRencontre): PosterModel[] => {
    const hasPhoto = x.rencontre.photo_urls.length > 0;
    return [
      ...(models.photo && hasPhoto ? ['photo' as const] : []),
      ...(models.details || !hasPhoto ? ['details' as const] : []),
    ];
  };
  const jobs = models.photo || models.details ? chosen.flatMap((x) => modelsFor(x).map((model) => ({ x, model }))) : [];

  // Aperçus libérés à la fermeture de la feuille ou au démontage.
  const made = state?.step === 'ready' ? state.made : null;
  useEffect(() => () => made?.forEach((m) => URL.revokeObjectURL(m.poster.url)), [made]);
  useEffect(() => () => { run.current++; }, []);

  if (ready.length === 0) return null;

  const generate = async () => {
    if (!clubId || jobs.length === 0) return;
    const token = ++run.current;
    const alive = () => token === run.current;
    setState({ step: 'loading', done: 0, total: jobs.length });
    try {
      const brandData = brand.data ?? (await brand.refetch()).data;
      if (!brandData) throw new Error('club_settings');
      const { data, error } = await supabase.from('team_match_lines').select('*').eq('club_id', clubId)
        .in('rencontre_id', chosen.map((x) => x.rencontre.id));
      if (error) throw error;
      const lines = data as TeamLine[];
      const result: Made[] = [];
      const skipped: string[] = [];
      for (const [index, { x, model }] of jobs.entries()) {
        if (!alive()) return;
        const { rencontre } = x;
        const label = `${opponent(x)} (${MODEL_LABEL[model]})`;
        const input = posterInput({ rencontre, competition: x.comp, equipe: x.equipe, etape: x.etape, lines: lines.filter((l) => l.rencontre_id === rencontre.id) },
          brandData, model, rencontre.photo_urls[0] ?? '');
        if (!input) skipped.push(label);
        else {
          try {
            result.push({ id: `${rencontre.id}-${model}`, label, poster: await renderPosterFile(input, posterFileName(rencontre, model)) });
          } catch (err) {
            console.error(err);
            skipped.push(label);
          }
        }
        if (alive()) setState({ step: 'loading', done: index + 1, total: jobs.length });
      }
      if (alive()) setState({ step: 'ready', made: result, skipped });
      else result.forEach((m) => URL.revokeObjectURL(m.poster.url));
    } catch (err) {
      console.error(err);
      if (alive()) setState({ step: 'error' });
    }
  };

  const save = async (current: Extract<State, { step: 'ready' }>) => {
    try {
      const outcome = await savePosters(current.made.map((m) => m.poster.file));
      if (outcome !== 'cancelled') setState({ ...current, saved: outcome === 'shared' ? 'Visuels partagés.' : 'Visuels téléchargés.' });
    } catch (err) {
      console.error(err);
      setState({ ...current, saved: 'Enregistrement impossible. Réessayez.' });
    }
  };

  const closeSheet = () => {
    run.current++;
    // Une fois enregistrés, on quitte aussi la sélection.
    if (state?.step === 'ready' && state.saved && !state.saved.startsWith('Enregistrement')) onPick(null);
    setState(null);
  };

  const all = chosen.length === ready.length;
  return <>
    {picked === null ? (
      <div className="mx-4 mb-1 mt-3 flex justify-end">
        <button type="button" onClick={() => onPick(new Set())}
          className="flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-semibold active:opacity-70">
          <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="2.5" /><circle cx="9" cy="9" r="2" /><path d="m21 15-5-5L5 21" />
          </svg>
          Visuels de résultat
        </button>
      </div>
    ) : (
      <>
        <div className="mx-4 mb-1 mt-3 flex items-center gap-2 rounded-2xl border border-border bg-card p-3">
          <p className="flex-1 text-sm font-medium">Cochez les rencontres terminées.</p>
          <button type="button" onClick={() => onPick(all ? new Set() : new Set(ready.map((x) => x.rencontre.id)))}
            className="min-h-11 px-2 text-sm font-semibold text-primary active:opacity-60">{all ? 'Tout décocher' : 'Tout cocher'}</button>
          <button type="button" onClick={() => onPick(null)} className="min-h-11 px-2 text-sm font-semibold active:opacity-60">Annuler</button>
        </div>
        {/* Barre d'action au-dessus des onglets ; l'espace réservé évite de masquer la dernière ligne. */}
        <div className="h-40" aria-hidden="true" />
        <div className="fixed inset-x-0 z-40 space-y-2 border-t border-border bg-card px-4 py-3" style={{ bottom: 'calc(56px + env(safe-area-inset-bottom))' }}>
          <div role="group" aria-label="Modèles" className="flex gap-2">
            {(['photo', 'details'] as const).map((model) => (
              <button key={model} type="button" aria-pressed={models[model]}
                onClick={() => setModels((prev) => ({ ...prev, [model]: !prev[model] }))}
                className={`min-h-11 flex-1 rounded-xl border px-3 text-sm font-semibold ${models[model] ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'}`}>
                {models[model] ? '✓ ' : ''}{MODEL_LABEL[model]}
              </button>
            ))}
          </div>
          {models.photo && chosen.some((x) => x.rencontre.photo_urls.length === 0) && (
            <p className="text-xs text-muted-foreground">Sans photo, une rencontre a son visuel « Résultats détaillés ».</p>
          )}
          <button type="button" disabled={jobs.length === 0} onClick={() => void generate()}
            className="min-h-12 w-full rounded-xl bg-primary p-3 font-semibold text-primary-foreground disabled:opacity-40">
            {chosen.length === 0 ? 'Choisissez des rencontres' : jobs.length === 0 ? 'Choisissez un modèle' : `Générer ${jobs.length} visuel${jobs.length > 1 ? 's' : ''}`}
          </button>
        </div>
      </>
    )}
    {state && <TeamSheet title="Visuels de résultat" onClose={closeSheet}>
      {state.step === 'loading' ? (
        <div role="status" className="space-y-3 py-6 text-center">
          <span className="mx-auto block h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" aria-hidden="true" />
          <p className="text-sm">Préparation {state.done}/{state.total}…</p>
        </div>
      ) : state.step === 'error' ? (
        <div role="alert" className="space-y-3 text-center text-sm">
          <p>Les visuels n’ont pas pu être préparés. Vérifiez la connexion.</p>
          <button type="button" onClick={() => void generate()} className="min-h-11 font-semibold text-primary underline underline-offset-2">Réessayer</button>
        </div>
      ) : (
        <div className="space-y-4">
          {state.skipped.length > 0 && <p role="alert" className="rounded-lg bg-muted p-3 text-sm">
            Non générés (résultat incomplet ou image inaccessible) : {state.skipped.join(', ')}.
          </p>}
          {state.made.length > 0 && <>
            <ul className="grid grid-cols-2 gap-3">
              {state.made.map((m) => <li key={m.id}>
                <img src={m.poster.url} alt={`Visuel du résultat contre ${m.label}`} className="w-full rounded-lg border border-border" />
              </li>)}
            </ul>
            <button type="button" onClick={() => void save(state)}
              className="min-h-12 w-full rounded-xl bg-primary p-3 font-semibold text-primary-foreground">
              Enregistrer {state.made.length > 1 ? `les ${state.made.length} visuels` : 'le visuel'}
            </button>
            {state.saved && <p role="status" className="text-center text-sm text-muted-foreground">{state.saved}</p>}
          </>}
        </div>
      )}
    </TeamSheet>}
  </>;
}
