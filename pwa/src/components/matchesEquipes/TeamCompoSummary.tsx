import { COMPO_COPY as T, playersLabel, previewNames } from '../../../../shared/teamCompoCopy.mjs';
import type { CardCompo } from '../../lib/teamLineup';
import Avatar from '../Avatar';
import { useAvatarUrls } from '../../hooks/useAvatarUrls';

const LOCK = 'M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z';

/**
 * Ligne de compo sous « Équipe 1 · 9h » (brief compo-equipes §0 bis) : pastilles (3 au plus + « +N »)
 * et prénoms, « Vous jouez » si je joue, « Compo à venir » si vide, cadenas pour un visiteur.
 * Décorative : toute la carte est le lien, son `aria-label` porte l'information (`compoCardLabel`).
 */
export default function TeamCompoSummary({ compo }: { compo: CardCompo }) {
  // Toutes les cartes du même rendu partagent un seul appel de signature (`useAvatarUrls`).
  const photos = useAvatarUrls(compo && compo !== 'locked' && compo !== 'loading' ? compo.preview.map(p => p.avatar_path) : [], 26);
  // Place réservée (hauteur d'un rond de 26 px) tant que le résumé n'est pas arrivé.
  if (compo === 'loading') return <span aria-hidden className="mt-1.5 block h-[26px]" />;
  if (compo === 'locked') return <span aria-hidden className="mt-1.5 flex items-center gap-1.5 text-sm text-muted-foreground">
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={LOCK} /></svg>
    {T.lockedCard}
  </span>;
  if (!compo || compo.count === 0) return <span aria-hidden className="mt-1.5 flex items-center gap-2 text-sm text-muted-foreground">
    <span className="h-[26px] w-[26px] rounded-full border border-dashed border-muted-foreground" />
    {T.compoToCome}
  </span>;
  const extra = compo.count - compo.preview.length;
  return <span aria-hidden className="mt-1.5 flex min-w-0 items-center gap-2 text-sm">
    <span className="flex shrink-0">
      {compo.preview.map((p, i) => <Avatar key={i} size={26} person={{ id: String(i), prenom: p.initials[0], nom: p.initials[1] }}
        tone={p.tone} guest={p.is_guest} ring={p.is_me} src={p.avatar_path ? photos.get(p.avatar_path) : undefined}
        className={`-ml-1 first:ml-0 ${p.is_me ? '' : 'ring-2 ring-card'}`} />)}
      {extra > 0 && <span className="-ml-1 flex h-[26px] min-w-[26px] items-center justify-center rounded-full bg-muted px-1 text-[10px] font-bold text-muted-foreground ring-2 ring-card">+{extra}</span>}
    </span>
    {compo.is_me
      ? <><span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary-ink">{T.youPlay}</span><span className="whitespace-nowrap text-muted-foreground">{playersLabel(compo.count)}</span></>
      : <span className="truncate text-muted-foreground">{previewNames(compo.preview.map(p => p.prenom), compo.count)}</span>}
  </span>;
}
