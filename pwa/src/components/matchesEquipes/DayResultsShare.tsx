import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useClub } from '../../contexts/ClubContext';
import { formatClubName } from '../../../../shared/formatClubName';
import type { TeamLine } from '../../lib/teamMatches';
import {
  posterFileName, posterInput, renderPosterFile, savePosters, usePosterBrand,
  type PosterFile, type PosterFormat, type PosterModel,
} from '../../lib/resultPosters';
import TeamSheet from '../teamMatches/TeamSheet';
import type { EnrichedRencontre } from './MatchEquipeList';

interface Made { id: string; label: string; poster: PosterFile; rencontreId: string; model: PosterModel; photo: number }
type Render =
  | { step: 'loading'; done: number; total: number }
  | { step: 'ready'; made: Made[]; skipped: string[] }
  | { step: 'error' };

const MODEL_LABEL: Record<PosterModel, string> = { photo: 'Photo', details: 'Détail des matchs' };

/**
 * « Partager les N résultats » sous l'en-tête d'un jour (admins, onglet « Passés ») : les
 * rencontres terminées du jour, rendues dans une feuille (aperçus en carrousel, un à la fois,
 * lisibles), puis une seule feuille de partage pour tous les PNG. Les lignes restent des liens.
 */
export default function DayResultsShare({ items, dayLabel }: { items: EnrichedRencontre[]; dayLabel: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <div className="flex justify-end px-4 pt-2">
      <button type="button" onClick={() => setOpen(true)}
        className="flex min-h-11 items-center gap-2 px-1 text-sm font-semibold text-primary-ink active:opacity-60">
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
        </svg>
        Partager {items.length > 1 ? `les ${items.length} résultats` : 'le résultat'}
      </button>
    </div>
    {open && <Sheet items={items} dayLabel={dayLabel} onClose={() => setOpen(false)} />}
  </>;
}

function Sheet({ items, dayLabel, onClose }: { items: EnrichedRencontre[]; dayLabel: string; onClose: () => void }) {
  const { clubId } = useClub();
  const brand = usePosterBrand(true);
  const [format, setFormat] = useState<PosterFormat>('story');
  // Photo par défaut ; une rencontre sans photo a toujours son détail des matchs.
  const [models, setModels] = useState<Record<PosterModel, boolean>>({ photo: true, details: false });
  const [lines, setLines] = useState<TeamLine[] | null>(null);
  const [render, setRender] = useState<Render | null>(null);
  const [status, setStatus] = useState('');
  const [retry, setRetry] = useState(0);
  // Photo retenue par rencontre (la première par défaut) ; gardée quand on change de format ou de modèles.
  const photoPick = useRef<Record<string, number>>({});
  const [cycling, setCycling] = useState<string | null>(null);

  // Matchs des rencontres du jour, une requête à l'ouverture.
  useEffect(() => {
    if (!clubId) return;
    let cancelled = false;
    supabase.from('team_match_lines').select('*').eq('club_id', clubId).in('rencontre_id', items.map((x) => x.rencontre.id))
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) { console.error(error); setRender({ step: 'error' }); } else setLines(data as TeamLine[]);
      });
    return () => { cancelled = true; };
  }, [clubId, items, retry]);

  const jobs = items.flatMap((x) => {
    const hasPhoto = x.rencontre.photo_urls.length > 0;
    const wanted: PosterModel[] = [
      ...(models.photo && hasPhoto ? ['photo' as const] : []),
      ...(models.details || (models.photo && !hasPhoto) ? ['details' as const] : []),
    ];
    return wanted.map((model) => ({ x, model }));
  });
  const jobsKey = jobs.map((j) => `${j.x.rencontre.id}-${j.model}`).join();
  const inputFor = (x: EnrichedRencontre, model: PosterModel, photo: number) => brand.data && lines
    ? posterInput({ rencontre: x.rencontre, competition: x.comp, equipe: x.equipe, etape: x.etape, lines: lines.filter((l) => l.rencontre_id === x.rencontre.id) },
      brand.data, model, x.rencontre.photo_urls[photo] ?? '', undefined, format)
    : null;

  // Rendu à chaque changement de format ou de modèles ; un rendu dépassé n'écrase jamais le courant.
  useEffect(() => {
    if (!lines || !brand.data || jobs.length === 0) return;
    let cancelled = false;
    const alive = () => !cancelled;
    const made: Made[] = [];
    const skipped: string[] = [];
    setStatus('');
    setRender({ step: 'loading', done: 0, total: jobs.length });
    void (async () => {
      for (const [index, { x, model }] of jobs.entries()) {
        if (!alive()) break;
        const { rencontre } = x;
        const label = `${formatClubName(rencontre.club_adverse)} (${MODEL_LABEL[model].toLowerCase()})`;
        const photo = photoPick.current[rencontre.id] ?? 0;
        const input = inputFor(x, model, photo);
        if (!input) skipped.push(label);
        else {
          try {
            made.push({ id: `${rencontre.id}-${model}`, label, rencontreId: rencontre.id, model, photo, poster: await renderPosterFile(input, posterFileName(rencontre, model, format)) });
          } catch (err) {
            console.error(err);
            skipped.push(label);
          }
        }
        if (alive()) setRender({ step: 'loading', done: index + 1, total: jobs.length });
      }
      if (alive()) setRender({ step: 'ready', made, skipped });
      else made.forEach((m) => URL.revokeObjectURL(m.poster.url));
    })();
    return () => { cancelled = true; };
    // `jobsKey` résume `jobs` (recalculé à chaque rendu).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, brand.data, format, jobsKey]);

  const made = render?.step === 'ready' ? render.made : null;
  // Libère les aperçus remplacés (une photo changée garde les autres), et tout à la fermeture.
  const shown = useRef<string[]>([]);
  useEffect(() => {
    const next = made?.map((m) => m.poster.url) ?? [];
    shown.current.filter((url) => !next.includes(url)).forEach((url) => URL.revokeObjectURL(url));
    shown.current = next;
  }, [made]);
  useEffect(() => () => shown.current.forEach((url) => URL.revokeObjectURL(url)), []);

  /** Photo suivante pour une rencontre qui en a plusieurs : seul ce visuel est refait. */
  const nextPhoto = async (m: Made) => {
    const x = items.find((i) => i.rencontre.id === m.rencontreId);
    if (!x || render?.step !== 'ready') return;
    const photo = (m.photo + 1) % x.rencontre.photo_urls.length;
    const input = inputFor(x, 'photo', photo);
    if (!input) return;
    setCycling(m.id);
    try {
      const poster = await renderPosterFile(input, posterFileName(x.rencontre, 'photo', format));
      photoPick.current[m.rencontreId] = photo;
      setStatus('');
      setRender((prev) => prev?.step === 'ready'
        ? { ...prev, made: prev.made.map((item) => item.id === m.id ? { ...item, photo, poster } : item) }
        : (URL.revokeObjectURL(poster.url), prev));
    } catch (err) {
      console.error(err);
    } finally {
      setCycling(null);
    }
  };

  const share = async () => {
    if (!made?.length) return;
    try {
      const outcome = await savePosters(made.map((m) => m.poster.file));
      if (outcome !== 'cancelled') setStatus(outcome === 'shared' ? 'Visuels partagés.' : 'Visuels téléchargés.');
    } catch (err) {
      console.error(err);
      setStatus('Partage impossible. Réessayez.');
    }
  };
  const failed = render?.step === 'error' || brand.isError;
  const frame = format === 'story' ? 'aspect-[9/16]' : 'aspect-[4/5]';
  const chip = (active: boolean) => `min-h-11 flex-1 rounded-lg px-3 text-sm font-semibold ${active ? 'bg-card shadow-sm' : 'text-muted-foreground'}`;

  return <TeamSheet title={dayLabel} onClose={onClose}>
    <div className="space-y-4">
      <div role="group" aria-label="Format" className="flex gap-1 rounded-xl bg-muted p-1">
        {([['story', 'Story'], ['feed', 'Fil']] as const).map(([value, label]) =>
          <button key={value} type="button" aria-pressed={format === value} onClick={() => setFormat(value)} className={chip(format === value)}>{label}</button>)}
      </div>
      <div role="group" aria-label="Modèles" className="flex gap-1 rounded-xl bg-muted p-1">
        {(['photo', 'details'] as const).map((model) =>
          <button key={model} type="button" aria-pressed={models[model]} className={chip(models[model])}
            onClick={() => setModels((prev) => ({ ...prev, [model]: !prev[model] }))}>{models[model] ? '✓ ' : ''}{MODEL_LABEL[model]}</button>)}
      </div>
      {failed ? (
        <div role="alert" className="space-y-2 text-center text-sm">
          <p>Les visuels n’ont pas pu être préparés. Vérifiez la connexion.</p>
          <button type="button" onClick={() => { setRender(null); setLines(null); setRetry((n) => n + 1); void brand.refetch(); }}
            className="min-h-11 font-semibold text-primary-ink underline underline-offset-2">Réessayer</button>
        </div>
      ) : jobs.length === 0 ? (
        <p className="text-center text-sm text-muted-foreground">Choisissez au moins un modèle.</p>
      ) : render?.step === 'ready' ? (
        <>
          {render.skipped.length > 0 && <p role="alert" className="rounded-lg bg-muted p-3 text-sm">
            Non générés (résultat incomplet ou image inaccessible) : {render.skipped.join(', ')}.
          </p>}
          {/* Un aperçu à la fois, lisible ; on glisse pour voir les suivants. */}
          <ul className="-mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-1" aria-label={`${render.made.length} visuels`}>
            {render.made.map((m, index) => {
              const count = items.find((i) => i.rencontre.id === m.rencontreId)?.rencontre.photo_urls.length ?? 0;
              return <li key={m.id} className="shrink-0 snap-center">
                <img src={m.poster.url} alt={`Visuel ${index + 1} sur ${render.made.length} : ${m.label}`}
                  className={`${frame} h-[46dvh] w-auto rounded-lg border border-border`} />
                {m.model === 'photo' && count > 1 && <button type="button" disabled={cycling === m.id} onClick={() => void nextPhoto(m)}
                  className="mt-1 min-h-11 w-full text-sm font-semibold text-primary-ink disabled:opacity-50">
                  {cycling === m.id ? 'Changement…' : `Autre photo (${m.photo + 1}/${count})`}
                </button>}
              </li>;
            })}
          </ul>
          {render.made.length > 0 && <button type="button" onClick={() => void share()}
            className="min-h-12 w-full rounded-xl bg-primary p-3 font-semibold text-primary-foreground">
            Partager {render.made.length > 1 ? `les ${render.made.length} visuels` : 'le visuel'}
          </button>}
          {status && <p role="status" className="text-center text-sm text-muted-foreground">{status}</p>}
        </>
      ) : (
        <div role="status" className="space-y-3 py-6 text-center">
          <span className="mx-auto block h-8 w-8 animate-spin rounded-full border-2 border-primary-ink border-t-transparent" aria-hidden="true" />
          <p className="text-sm">Préparation{render?.step === 'loading' ? ` ${render.done}/${render.total}` : ''}…</p>
        </div>
      )}
    </div>
  </TeamSheet>;
}
