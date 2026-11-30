import { useEffect, useMemo, useState } from 'react';
import { newPartnerSeed } from '../../../../shared/posterPartners.ts';
import {
  defaultPosterModel, posterFileName, posterInput, renderPosterFile, savePosters, usePosterBrand,
  type PosterFile, type PosterFormat, type PosterModel, type PosterSource,
} from '../../lib/resultPosters';

/**
 * Partage du résultat (admins), monté une fois le résultat définitif (`posterResult`) : l'aperçu
 * est rendu d'emblée, on choisit Story ou Fil puis « Partager ». Cadrage de la photo : celui du BO.
 */
export default function TeamResultPoster({ source }: { source: PosterSource }) {
  const { rencontre } = source;
  const brand = usePosterBrand(true);
  const photos = rencontre.photo_urls;
  const [format, setFormat] = useState<PosterFormat>('story');
  const [model, setModel] = useState<PosterModel>(() => defaultPosterModel(rencontre));
  const [photo, setPhoto] = useState(photos[0] ?? '');
  const [seed, setSeed] = useState(newPartnerSeed);
  const [retry, setRetry] = useState(0);
  const [rendered, setRendered] = useState<{ key: string; poster?: PosterFile; error?: boolean } | null>(null);
  const [status, setStatus] = useState('');
  const input = useMemo(() => brand.data ? posterInput(source, brand.data, model, photo, seed, format) : null,
    [source, brand.data, model, photo, seed, format]);
  const key = `${format}|${model}|${photo}|${seed}|${retry}`;
  useEffect(() => {
    if (!input) return;
    let cancelled = false;
    let poster: PosterFile | undefined;
    renderPosterFile(input, posterFileName(rencontre, model, format))
      .then(result => { poster = result; if (cancelled) URL.revokeObjectURL(result.url); else setRendered({ key, poster: result }); })
      .catch(error => { console.error(error); if (!cancelled) setRendered({ key, error: true }); });
    return () => { cancelled = true; if (poster) URL.revokeObjectURL(poster.url); };
  }, [input, key, rencontre, model, format]);
  const current = rendered?.key === key ? rendered : null;
  const change = (apply: () => void) => { setStatus(''); apply(); };
  const share = async () => {
    if (!current?.poster) return;
    setStatus('');
    try {
      const outcome = await savePosters([current.poster.file]);
      if (outcome !== 'cancelled') setStatus(outcome === 'shared' ? 'Visuel partagé.' : 'Visuel téléchargé.');
    } catch (error) {
      console.error(error);
      setStatus('Partage impossible. Réessayez.');
    }
  };
  const partners = brand.data?.partners.length ?? 0;
  const score = `${rencontre.score_club ?? ''}–${rencontre.score_adverse ?? ''}`;
  const frame = format === 'story' ? 'aspect-[9/16]' : 'aspect-[4/5]';
  const link = 'min-h-11 px-1 text-sm font-semibold text-primary underline underline-offset-2 active:opacity-60';
  return <section aria-labelledby="result-poster-title" className="space-y-4 rounded-2xl border border-border bg-card p-5">
    <h2 id="result-poster-title" className="text-lg font-bold">Partager le résultat</h2>
    <div role="group" aria-label="Format" className="flex gap-1 rounded-xl bg-muted p-1">
      {([['story', 'Story'], ['feed', 'Fil']] as const).map(([value, label]) =>
        <button key={value} type="button" aria-pressed={format === value} onClick={() => change(() => setFormat(value))}
          className={`min-h-11 flex-1 rounded-lg px-3 text-sm font-semibold ${format === value ? 'bg-card shadow-sm' : 'text-muted-foreground'}`}>{label}</button>)}
    </div>
    {/* Hauteur bornée : l'aperçu et « Partager » tiennent ensemble au-dessus des onglets. */}
    <div className="flex justify-center">
      {brand.isError ? <Retry onRetry={() => void brand.refetch()} />
        : current?.error ? <Retry onRetry={() => setRetry(n => n + 1)} />
        : current?.poster ? <img src={current.poster.url} alt={`Visuel du résultat : ${score} contre ${rencontre.club_adverse}`} className={`${frame} max-h-[48dvh] max-w-full rounded-lg border border-border`} />
        : <div role="status" aria-label="Préparation du visuel…" className={`sk ${frame} h-[48dvh] max-w-full rounded-lg`} />}
    </div>
    {model === 'photo' && photos.length > 1 && <div role="group" aria-label="Photo" className="flex justify-center gap-1">
      {photos.map((url, index) => <button key={url} type="button" aria-pressed={photo === url} aria-label={`Photo ${index + 1}`}
        onClick={() => change(() => setPhoto(url))} className="flex h-11 w-11 items-center justify-center">
        <span className={`block h-2.5 w-2.5 rounded-full ${photo === url ? 'bg-primary' : 'bg-muted-foreground/40'}`} />
      </button>)}
    </div>}
    <div className="flex flex-wrap justify-center gap-x-4">
      {photos.length > 0 && <button type="button" className={link} onClick={() => change(() => setModel(model === 'photo' ? 'details' : 'photo'))}>
        {model === 'photo' ? 'Voir le détail des matchs' : 'Voir la version photo'}
      </button>}
      {partners > 1 && <button type="button" className={link} onClick={() => change(() => setSeed(newPartnerSeed()))}>Autre tirage des partenaires</button>}
    </div>
    <button type="button" disabled={!current?.poster} onClick={() => void share()}
      className="min-h-12 w-full rounded-xl bg-primary p-3 font-semibold text-primary-foreground disabled:opacity-40">Partager</button>
    {status && <p role="status" className="text-center text-sm text-muted-foreground">{status}</p>}
  </section>;
}

function Retry({ onRetry }: { onRetry: () => void }) {
  return <div role="alert" className="w-full space-y-2 rounded-lg border border-border p-4 text-center text-sm">
    <p>Le visuel n’a pas pu être préparé (photo, logo ou connexion).</p>
    <button type="button" onClick={onRetry} className="min-h-11 font-semibold text-primary underline underline-offset-2">Réessayer</button>
  </div>;
}
