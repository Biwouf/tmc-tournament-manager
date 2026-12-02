import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { newPartnerSeed } from '../../../../shared/posterPartners.ts';
import {
  defaultPosterModel, posterFileName, posterInput, renderPosterFile, savePosters, usePosterBrand,
  type PosterFile, type PosterFormat, type PosterModel, type PosterSource,
} from '../../lib/resultPosters';

/**
 * Partage du résultat (admins), monté une fois le résultat définitif (`posterResult`) : l'aperçu
 * est rendu d'emblée, on choisit Story ou Fil puis « Partager ». Cadrage de la photo : celui du BO.
 * La hauteur de l'aperçu est calculée pour que « Partager » soit visible au-dessus des onglets
 * dès l'ouverture de la fiche, quelle que soit la hauteur de l'en-tête.
 */
const MIN_PREVIEW = 160;
const MAX_PREVIEW_RATIO = 0.48;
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
  const sectionRef = useRef<HTMLElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const shareRef = useRef<HTMLButtonElement>(null);
  const [previewHeight, setPreviewHeight] = useState<number | null>(null);
  // Place disponible entre le haut de la section (fiche non défilée) et la barre d'onglets.
  useLayoutEffect(() => {
    const fit = () => {
      const section = sectionRef.current, preview = previewRef.current, button = shareRef.current;
      if (!section || !preview || !button) return;
      const scroller = section.closest('.pwa-content');
      const box = section.getBoundingClientRect();
      const top = box.top + (scroller?.scrollTop ?? 0);
      const tabs = document.querySelector('nav.fixed.bottom-0')?.getBoundingClientRect().top ?? window.innerHeight;
      // Tout ce qui doit tenir avec l'aperçu : titre, bascule, écarts et bouton Partager.
      const around = button.getBoundingClientRect().bottom - box.top - preview.getBoundingClientRect().height;
      const room = tabs - top - around - 12;
      setPreviewHeight(Math.round(Math.max(MIN_PREVIEW, Math.min(room, window.innerHeight * MAX_PREVIEW_RATIO))));
    };
    fit();
    window.addEventListener('resize', fit);
    void document.fonts?.ready.then(fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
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
  const link = 'min-h-11 px-1 text-sm font-semibold text-primary-ink underline underline-offset-2 active:opacity-60';
  return <section ref={sectionRef} aria-labelledby="result-poster-title" className="space-y-3 rounded-2xl border border-border bg-card p-4">
    <div className="flex items-center justify-between gap-3">
      <h2 id="result-poster-title" className="text-base font-bold">Partager le résultat</h2>
      <div role="group" aria-label="Format" className="flex shrink-0 gap-1 rounded-xl bg-muted p-1">
        {([['story', 'Story'], ['feed', 'Fil']] as const).map(([value, label]) =>
          <button key={value} type="button" aria-pressed={format === value} onClick={() => change(() => setFormat(value))}
            className={`min-h-11 rounded-lg px-4 text-sm font-semibold ${format === value ? 'bg-card shadow-sm' : 'text-muted-foreground'}`}>{label}</button>)}
      </div>
    </div>
    <div ref={previewRef} className="relative flex justify-center" style={{ height: previewHeight ?? '40dvh' }}>
      {brand.isError ? <Retry onRetry={() => void brand.refetch()} />
        : current?.error ? <Retry onRetry={() => setRetry(n => n + 1)} />
        : current?.poster ? <img src={current.poster.url} alt={`Visuel du résultat : ${score} contre ${rencontre.club_adverse}`} className={`${frame} h-full max-w-full rounded-lg border border-border object-contain`} />
        : <div role="status" aria-label="Préparation du visuel…" className={`sk ${frame} h-full max-w-full rounded-lg`} />}
      {model === 'photo' && photos.length > 1 && <div role="group" aria-label="Photo" className="absolute inset-x-0 bottom-1 flex justify-center">
        <div className="flex rounded-full bg-black/45">
          {photos.map((url, index) => <button key={url} type="button" aria-pressed={photo === url} aria-label={`Photo ${index + 1}`}
            onClick={() => change(() => setPhoto(url))} className="flex h-11 w-9 items-center justify-center">
            <span className={`block h-2.5 w-2.5 rounded-full ${photo === url ? 'bg-white' : 'bg-white/45'}`} />
          </button>)}
        </div>
      </div>}
    </div>
    <button ref={shareRef} type="button" disabled={!current?.poster} onClick={() => void share()}
      className="min-h-12 w-full rounded-xl bg-primary p-3 font-semibold text-primary-foreground disabled:opacity-40">Partager</button>
    {status && <p role="status" className="text-center text-sm text-muted-foreground">{status}</p>}
    {(photos.length > 0 || partners > 1) && <div className="flex flex-wrap justify-center gap-x-4">
      {photos.length > 0 && <button type="button" className={link} onClick={() => change(() => setModel(model === 'photo' ? 'details' : 'photo'))}>
        {model === 'photo' ? 'Voir le détail des matchs' : 'Voir la version photo'}
      </button>}
      {partners > 1 && <button type="button" className={link} onClick={() => change(() => setSeed(newPartnerSeed()))}>Autre tirage des partenaires</button>}
    </div>}
  </section>;
}

function Retry({ onRetry }: { onRetry: () => void }) {
  return <div role="alert" className="w-full space-y-2 rounded-lg border border-border p-4 text-center text-sm">
    <p>Le visuel n’a pas pu être préparé (photo, logo ou connexion).</p>
    <button type="button" onClick={onRetry} className="min-h-11 font-semibold text-primary-ink underline underline-offset-2">Réessayer</button>
  </div>;
}
