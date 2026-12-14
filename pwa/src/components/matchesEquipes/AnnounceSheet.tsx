import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useClub } from '../../contexts/ClubContext';
import { savePosters } from '../../lib/resultPosters';
import { announceLabel, toTeamMatch, useAnnounceBrand, type AnnounceSource } from '../../lib/announce';
import TeamSheet from '../teamMatches/TeamSheet';

type Render = { step: 'loading' } | { step: 'ready'; file: File; url: string; share: boolean } | { step: 'error' };

const pad = (n: number) => String(n).padStart(2, '0');
const fileName = (items: AnnounceSource[]) => {
  const d = new Date(items[0].rencontre.date_heure);
  return `annonce-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.png`;
};

/** Le téléphone ouvrira-t-il sa feuille de partage pour ce fichier ? Même test que `savePosters`. */
function canShareFile(file: File) {
  const nav = navigator as Partial<Pick<Navigator, 'share' | 'canShare'>>;
  return !!window.matchMedia?.('(pointer: coarse)').matches && typeof nav.share === 'function'
    && typeof nav.canShare === 'function' && nav.canShare({ files: [file] });
}

/**
 * Carte en tête de l'onglet « À venir » : admin ou capitaine, seulement s'il y a des rencontres
 * qu'il peut annoncer dans la semaine présélectionnée (`announceItems`).
 */
export function AnnounceCard({ items }: { items: AnnounceSource[] }) {
  const [open, setOpen] = useState(false);
  if (!items.length) return null;
  return <>
    <button type="button" onClick={() => setOpen(true)}
      className="mx-4 mb-3 flex min-h-11 w-[calc(100%-2rem)] items-center gap-3 rounded-2xl border border-border bg-card p-4 text-left active:opacity-70">
      <AnnounceIcon />
      <span className="flex-1">
        <span className="block text-sm font-semibold">Annoncer le week-end</span>
        <span className="block text-xs text-muted-foreground">{items.length} rencontre{items.length > 1 ? 's' : ''} · {announceLabel(items)}</span>
      </span>
      <span aria-hidden="true" className="text-muted-foreground">›</span>
    </button>
    {open && <AnnounceSheet items={items} title={announceLabel(items)} onClose={() => setOpen(false)} />}
  </>;
}

/** « Annoncer cette rencontre » sur la fiche d'une rencontre à venir (même feuille, une rencontre). */
export function AnnounceButton({ source }: { source: AnnounceSource }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" onClick={() => setOpen(true)}
      className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-semibold text-primary-ink active:opacity-70">
      <AnnounceIcon />Annoncer cette rencontre
    </button>
    {open && <AnnounceSheet items={[source]} title="Annoncer la rencontre" onClose={() => setOpen(false)} />}
  </>;
}

function AnnounceIcon() {
  return <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-primary-ink" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
  </svg>;
}

/**
 * Image story du modèle vidéo du club, prête avant le clic (Safari exige un geste pour partager),
 * puis « Partager » (feuille native) ou « Télécharger » selon ce que l'appareil sait faire.
 */
export default function AnnounceSheet({ items, title, onClose }: { items: AnnounceSource[]; title: string; onClose: () => void }) {
  const { clubId } = useClub();
  const brand = useAnnounceBrand(true);
  const [render, setRender] = useState<Render>({ step: 'loading' });
  const [status, setStatus] = useState('');
  const [retry, setRetry] = useState(0);
  const ids = items.map((x) => x.rencontre.id).join();

  useEffect(() => {
    if (!brand.data || !clubId) return;
    let cancelled = false;
    let url = '';
    setRender({ step: 'loading' });
    void (async () => {
      try {
        // Logos des clubs adverses (jointure Ten'Up) ; en échec, les modèles passent en typographie.
        const { data } = await supabase.from('team_rencontres').select('id, opponent_club:tenup_clubs(logo_path)')
          .eq('club_id', clubId).in('id', ids.split(','));
        const rows = (data ?? []) as unknown as { id: string; opponent_club: { logo_path: string | null } | null }[];
        const logos = new Map(rows.map((r) => [r.id, r.opponent_club]));
        const publicUrl = (path: string) => supabase.storage.from('content-images').getPublicUrl(path).data.publicUrl;
        const matches = items.map((x) => toTeamMatch({ ...x, rencontre: { ...x.rencontre, opponent_club: logos.get(x.rencontre.id) } }, publicUrl));
        const { renderAnnounceStory } = await import('../../lib/announceStory');
        const file = await renderAnnounceStory(matches, brand.data!, fileName(items));
        if (cancelled) return;
        url = URL.createObjectURL(file);
        setRender({ step: 'ready', file, url, share: canShareFile(file) });
      } catch (err) {
        console.error(err);
        if (!cancelled) setRender({ step: 'error' });
      }
    })();
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
    // `ids` résume `items` (recréé à chaque rendu du parent).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brand.data, clubId, ids, retry]);

  const save = async () => {
    if (render.step !== 'ready') return;
    try {
      const outcome = await savePosters([render.file]);
      // Annulation de la feuille de partage : rien à dire.
      if (outcome !== 'cancelled') setStatus(outcome === 'shared' ? 'Image partagée.' : 'Image téléchargée.');
    } catch (err) {
      console.error(err);
      setStatus('Partage impossible. Réessayez.');
    }
  };

  return <TeamSheet title={title} onClose={onClose}>
    <div className="space-y-4">
      {render.step === 'error' || brand.isError ? (
        <div role="alert" className="space-y-2 text-center text-sm">
          <p>L’image n’a pas pu être préparée. Vérifiez la connexion.</p>
          <button type="button" onClick={() => { setRetry((n) => n + 1); void brand.refetch(); }}
            className="min-h-11 font-semibold text-primary-ink underline underline-offset-2">Réessayer</button>
        </div>
      ) : render.step === 'ready' ? (
        <>
          <img src={render.url} alt={`Story : ${items.length} rencontre${items.length > 1 ? 's' : ''}`}
            className="mx-auto aspect-[9/16] h-[56dvh] w-auto rounded-lg border border-border" />
          <button type="button" onClick={() => void save()}
            className="min-h-11 w-full rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground active:opacity-80">
            {render.share ? 'Partager' : 'Télécharger'}
          </button>
        </>
      ) : (
        <div role="status" aria-live="polite" className="mx-auto flex aspect-[9/16] h-[56dvh] w-auto items-center justify-center rounded-lg bg-muted text-sm text-muted-foreground">
          Préparation de l’image…
        </div>
      )}
      {status && <p role="status" className="text-center text-sm text-muted-foreground">{status}</p>}
    </div>
  </TeamSheet>;
}
