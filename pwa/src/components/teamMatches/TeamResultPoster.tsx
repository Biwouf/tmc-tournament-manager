import { useEffect, useMemo, useState } from 'react';
import { newPartnerSeed } from '../../../../shared/posterPartners.ts';
import {
  defaultPosterModel, posterFileName, posterInput, renderPosterFile, savePosters, usePosterBrand,
  type PosterFile, type PosterModel, type PosterSource,
} from '../../lib/resultPosters';

/**
 * Visuel de fin de rencontre (admins) : modèle et photo au choix, cadrage enregistré dans le BO.
 * Monté seulement quand le résultat est définitif (`posterResult`).
 */
export default function TeamResultPoster({ source }: { source: PosterSource }) {
  const [open, setOpen] = useState(false);
  return <section aria-labelledby="result-poster-title" className="rounded-2xl border border-border bg-card p-5">
    <h2 id="result-poster-title" className="text-lg font-bold">Visuel du résultat</h2>
    {open ? <Editor source={source} /> : <>
      <p className="mt-1 text-sm text-muted-foreground">Image aux couleurs du club, à publier sur les réseaux.</p>
      <button type="button" onClick={() => setOpen(true)} className="mt-4 min-h-12 w-full rounded-xl border border-primary p-3 font-semibold text-primary">Générer le visuel</button>
    </>}
  </section>;
}

function Editor({ source }: { source: PosterSource }) {
  const { rencontre } = source;
  const brand = usePosterBrand(true);
  const [model, setModel] = useState<PosterModel>(() => defaultPosterModel(rencontre));
  const [photo, setPhoto] = useState(rencontre.photo_urls[0] ?? '');
  // Même tirage de partenaires tant que l'éditeur reste ouvert.
  const [seed] = useState(newPartnerSeed);
  const [retry, setRetry] = useState(0);
  const [rendered, setRendered] = useState<{ key: string; poster?: PosterFile; error?: boolean } | null>(null);
  const [saved, setSaved] = useState('');
  const input = useMemo(() => brand.data ? posterInput(source, brand.data, model, photo, seed) : null, [source, brand.data, model, photo, seed]);
  const key = `${model}|${photo}|${retry}`;
  useEffect(() => {
    if (!input) return;
    let cancelled = false;
    let poster: PosterFile | undefined;
    renderPosterFile(input, posterFileName(rencontre, model))
      .then(result => { poster = result; if (cancelled) URL.revokeObjectURL(result.url); else setRendered({ key, poster: result }); })
      .catch(error => { console.error(error); if (!cancelled) setRendered({ key, error: true }); });
    return () => { cancelled = true; if (poster) URL.revokeObjectURL(poster.url); };
  }, [input, key, rencontre, model]);
  const current = rendered?.key === key ? rendered : null;
  const save = async () => {
    if (!current?.poster) return;
    setSaved('');
    try {
      const outcome = await savePosters([current.poster.file]);
      if (outcome === 'downloaded') setSaved('Visuel téléchargé.');
    } catch (error) {
      console.error(error);
      setSaved('Enregistrement impossible. Réessayez.');
    }
  };
  const hasPhotos = rencontre.photo_urls.length > 0;
  const choice = (value: PosterModel, label: string, disabled = false) =>
    <button type="button" aria-pressed={model === value} disabled={disabled} onClick={() => { setSaved(''); setModel(value); }}
      className={`min-h-11 flex-1 rounded-lg px-3 text-sm font-semibold disabled:opacity-40 ${model === value ? 'bg-card shadow-sm' : 'text-muted-foreground'}`}>{label}</button>;
  return <div className="mt-4 space-y-4">
    <div role="group" aria-label="Modèle" className="flex gap-1 rounded-xl bg-muted p-1">
      {choice('photo', 'Esprit d’équipe', !hasPhotos)}
      {choice('details', 'Résultats détaillés')}
    </div>
    {!hasPhotos && <p className="text-xs text-muted-foreground">Ajoutez une photo de la rencontre pour le modèle « Esprit d’équipe ».</p>}
    {model === 'photo' && rencontre.photo_urls.length > 1 && <div role="group" aria-label="Photo" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
      {rencontre.photo_urls.map((url, index) => <button key={url} type="button" aria-pressed={photo === url} aria-label={`Photo ${index + 1}`}
        onClick={() => { setSaved(''); setPhoto(url); }}
        className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 ${photo === url ? 'border-primary' : 'border-transparent'}`}>
        <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" />
      </button>)}
    </div>}
    {brand.isError ? <Retry onRetry={() => void brand.refetch()} />
      : current?.error ? <Retry onRetry={() => setRetry(n => n + 1)} />
      : current?.poster ? <img src={current.poster.url} alt={`Aperçu du visuel du résultat contre ${rencontre.club_adverse}`} className="mx-auto w-full max-w-sm rounded-lg border border-border" />
      : <div role="status" aria-label="Préparation du visuel…" className="sk mx-auto aspect-[4/5] w-full max-w-sm rounded-lg" />}
    <button type="button" disabled={!current?.poster} onClick={() => void save()}
      className="min-h-12 w-full rounded-xl bg-primary p-3 font-semibold text-primary-foreground disabled:opacity-40">Enregistrer le visuel</button>
    {saved && <p role="status" className="text-center text-sm text-muted-foreground">{saved}</p>}
  </div>;
}

function Retry({ onRetry }: { onRetry: () => void }) {
  return <div role="alert" className="space-y-2 rounded-lg border border-border p-4 text-center text-sm">
    <p>Le visuel n’a pas pu être préparé (photo, logo ou connexion).</p>
    <button type="button" onClick={onRetry} className="min-h-11 font-semibold text-primary underline underline-offset-2">Réessayer</button>
  </div>;
}
