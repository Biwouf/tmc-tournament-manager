import { useState } from 'react';
import { siteGaps } from '../../../shared/siteReadiness.mjs';
import type { Club } from '../../contexts/ClubContext';
import { useSitePublication } from '../../hooks/useSitePublication';
import type { ClubConfig } from '../../lib/clubConfig';
import { clubSiteHost } from '../../lib/firstSteps';
import SiteGapLinks from './SiteGapLinks';

// SaaS S8 — le site d'un club self-serve est en ligne dès l'inscription (servi en `noindex`) :
// l'interrupteur ne fait qu'ouvrir ou refermer l'indexation (RPC `club_set_site_published`).
// Réversible : pas de fenêtre de confirmation. `config` : la dernière enregistrée.
export default function SitePublication({ club, config }: { club: Club; config: ClubConfig }) {
  const { published, setSitePublished } = useSitePublication(club);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const gaps = siteGaps(config);

  const change = async (value: boolean) => {
    setBusy(true);
    setError(await setSitePublished(value));
    setBusy(false);
  };

  const button = 'min-h-11 shrink-0 rounded-lg px-4 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50';
  return (
    <section aria-labelledby="site-publication-title" className="flex flex-wrap items-center gap-4 rounded-2xl border bg-card/90 p-5 shadow-sm">
      <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${published ? 'bg-emerald-600' : 'bg-muted-foreground'}`} />
      <div className="min-w-0 flex-1" aria-live="polite">
        <h2 id="site-publication-title" className="m-0 text-base font-semibold">
          {published ? 'Visible sur Google' : 'Visible par lien · pas encore sur Google'}
        </h2>
        <p className="m-0 mt-0.5 text-sm text-muted-foreground">
          {published
            ? gaps.length
              ? <>Ouvert à Google, mais Google ne le montrera pas tant qu’il manque <SiteGapLinks gaps={gaps} />.</>
              : config.settings.search_indexing
                ? 'Google peut le proposer. Vous pouvez le refermer à tout moment.'
                : 'Ouvert à Google, mais le référencement est désactivé dans « Affichage des sections ».'
            : gaps.length
              ? <>Votre site est en ligne pour qui a le lien. Pour l’ouvrir à Google, il manque <SiteGapLinks gaps={gaps} />.</>
              : 'Votre site apparaîtra dans les résultats de recherche. Vous pourrez le refermer à tout moment.'}
        </p>
        {error && <p role="alert" className="m-0 mt-1 text-sm text-destructive">{error}</p>}
      </div>
      <a href={`https://${clubSiteHost(club.slug)}`} target="_blank" rel="noopener noreferrer" className={`${button} inline-flex items-center border border-border bg-card text-card-foreground hover:bg-muted`}>
        Voir mon site<span className="sr-only"> (nouvel onglet)</span><span aria-hidden> ↗</span>
      </a>
      {published
        ? <button type="button" disabled={busy} onClick={() => change(false)} className={`${button} border border-border bg-card text-card-foreground hover:bg-muted`}>Refermer à Google</button>
        : gaps.length === 0 && <button type="button" disabled={busy} onClick={() => change(true)} className={`${button} bg-primary text-primary-foreground hover:brightness-95`}>Ouvrir à Google</button>}
    </section>
  );
}
