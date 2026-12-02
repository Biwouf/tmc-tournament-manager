import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { siteGaps } from '../../../shared/siteReadiness.mjs';
import type { Club } from '../../contexts/ClubContext';
import { useSitePublication } from '../../hooks/useSitePublication';
import type { ClubConfig } from '../../lib/clubConfig';
import { clubSiteHost } from '../../lib/firstSteps';
import { INDEXING_TITLE, indexingStatus, indexingWarning } from '../../lib/siteIndexing';
import SiteGapLinks from './SiteGapLinks';

// SaaS S8 — le site d'un club self-serve est en ligne dès l'inscription (servi en `noindex`) :
// l'interrupteur ne fait qu'ouvrir ou refermer l'indexation (RPC `club_set_site_published`).
// Réversible : pas de fenêtre de confirmation. `config` : la dernière enregistrée.
export default function SitePublication({ club, config }: { club: Club; config: ClubConfig }) {
  const { published, setSitePublished } = useSitePublication(club);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  // Garde du double clic : l'état `busy` d'un même rendu ne la fait pas.
  const pending = useRef(false);
  const gaps = siteGaps(config);
  const status = indexingStatus(published, gaps, config);
  const warning = indexingWarning(config);
  const canToggle = published || gaps.length === 0;

  // Le bouton n'est jamais désactivé (il perdrait le focus) : `aria-busy` et une garde. Il reste
  // le même élément d'un état à l'autre, donc garde le focus ; s'il disparaît (site refermé avec
  // des manques), le focus va au titre.
  const change = async () => {
    if (pending.current) return;
    pending.current = true;
    const value = !published;
    setBusy(true);
    const problem = await setSitePublished(value);
    setError(problem);
    setBusy(false);
    pending.current = false;
    if (!problem && !value && gaps.length) title.current?.focus();
  };

  const button = 'min-h-11 shrink-0 rounded-lg px-4 text-sm font-semibold transition';
  return (
    <section aria-labelledby="site-publication-title" className="flex flex-wrap items-center gap-4 rounded-2xl border bg-card/90 p-5 shadow-sm">
      <span aria-hidden className={`mt-[7px] h-2.5 w-2.5 shrink-0 self-start rounded-full ${status === 'google' ? 'bg-emerald-600' : status === 'opened-hidden' ? 'bg-amber-500' : 'bg-muted-foreground'}`} />
      <div className="min-w-0 flex-1 basis-64">
        <div aria-live="polite">
          <h2 ref={title} tabIndex={-1} id="site-publication-title" className="m-0 text-base font-semibold outline-none">{INDEXING_TITLE[status]}</h2>
          <div className="mt-0.5 text-sm text-muted-foreground">
            {gaps.length
              ? <SiteGapLinks gaps={gaps} lead={published ? 'Google ne le montrera pas tant qu’il manque' : 'Votre site est en ligne pour qui a le lien. Pour l’ouvrir à Google, il manque'} />
              : <p className="m-0">
                  {published
                    ? warning ? 'Votre site est ouvert à Google.' : 'Google peut le proposer. Vous pouvez le refermer à tout moment.'
                    : warning ? 'Votre site est en ligne pour qui a le lien.' : 'Votre site apparaîtra dans les résultats de recherche. Vous pourrez le refermer à tout moment.'}
                </p>}
            {warning && <p className="m-0 mt-1 text-amber-800">{warning}</p>}
          </div>
        </div>
        {error && <p role="alert" className="m-0 mt-1 text-sm text-destructive">{error}</p>}
        {/* Fin d'onboarding, commit 2 : le parcours guidé, tant que le site n'est pas ouvert à Google. */}
        {!published && club.created_via === 'self_serve' && (
          <Link to="/admin/site/verification" className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-primary-ink underline-offset-2 hover:underline">
            Vérifier votre site en 3 points
          </Link>
        )}
      </div>
      <a href={`https://${clubSiteHost(club.slug)}`} target="_blank" rel="noopener noreferrer" className={`${button} inline-flex items-center border border-border bg-card text-card-foreground hover:bg-muted`}>
        Voir mon site<span className="sr-only"> (nouvel onglet)</span><span aria-hidden> ↗</span>
      </a>
      {canToggle && (
        <button type="button" aria-busy={busy} onClick={() => void change()}
          className={`${button} ${published ? 'border border-border bg-card text-card-foreground hover:bg-muted' : 'bg-primary text-primary-foreground hover:brightness-95'}`}>
          {busy ? (published ? 'Fermeture…' : 'Ouverture…') : published ? 'Refermer à Google' : 'Ouvrir à Google'}
        </button>
      )}
    </section>
  );
}
