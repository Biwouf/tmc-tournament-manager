// Brief SITE_AUTO_TENUP (PR B) — « Compléter votre site » (`/admin/site/verification`), à la place de
// « Votre site en 3 vérifications ». Ten'Up étant appliqué d'office (PR A), plus rien n'est à
// confirmer : l'écran dit ce qui manque, dans l'ordre (`lib/siteCompletion.ts`), et chaque lien ouvre
// l'écran d'édition existant avec `?retour=site`, qui y ramène. « Ouvrir mon site à Google » n'attend
// que l'indispensable (`siteGaps`) ; la RPC `club_set_site_published` part au seul clic.
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useClub } from '../contexts/ClubContext';
import { useClubConfig } from '../hooks/useClubConfig';
import { useSitePublication } from '../hooks/useSitePublication';
import PageHeader from '../components/layout/PageHeader';
import SiteGapLinks from '../components/siteConfig/SiteGapLinks';
import { useCopy } from '../components/firstSteps/useCopy';
import { clubSiteHost } from '../lib/firstSteps';
import { siteCompletion } from '../lib/siteCompletion';
import { supabase } from '../lib/supabase';
import { loadTenupSite } from '../lib/tenupSiteClient';

const button = 'inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-semibold transition';
const primary = `${button} bg-primary text-primary-foreground hover:brightness-95`;
const secondary = `${button} border border-border bg-card text-card-foreground hover:bg-muted`;
const link = 'font-medium text-primary-ink underline-offset-2 hover:underline';

export default function SiteVerificationPage() {
  const { clubId, club } = useClub();
  const { config, loading } = useClubConfig();
  const { published, setSitePublished } = useSitePublication(club);
  /** Club d'avant la PR A : une proposition Ten'Up peut encore attendre sa relecture sur `/admin/site`. */
  const [pendingTenup, setPendingTenup] = useState(false);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const pending = useRef(false);
  const doneTitle = useRef<HTMLHeadingElement>(null);
  const { state: copied, copy } = useCopy();

  useEffect(() => {
    if (!clubId) return;
    let cancelled = false;
    loadTenupSite(supabase, clubId).then((r) => { if (!cancelled) setPendingTenup(Boolean(r.proposal)); }, () => {});
    return () => { cancelled = true; };
  }, [clubId]);

  const clubName = club?.name;
  useEffect(() => {
    const previous = document.title;
    document.title = `Compléter votre site · ${clubName ?? 'feelike.pro'} · feelike.pro`;
    return () => { document.title = previous; };
  }, [clubName]);

  useEffect(() => { if (opened) doneTitle.current?.focus(); }, [opened]);

  if (club && club.created_via !== 'self_serve') return <Navigate to="/admin/site" replace />;

  const ready = !loading && club && clubId;
  const { gaps, attractive } = siteCompletion(config);
  const added = attractive.filter((i) => i.done).length;
  const canOpen = gaps.length === 0;
  const siteUrl = club ? `https://${clubSiteHost(club.slug)}` : '';

  const open = async () => {
    if (!canOpen || pending.current) return;
    pending.current = true;
    setOpening(true);
    const problem = await setSitePublished(true);
    setOpenError(problem);
    setOpening(false);
    pending.current = false;
    if (!problem) setOpened(true);
  };

  const viewSite = (
    <a href={siteUrl} target="_blank" rel="noopener noreferrer" className={secondary}>
      Voir mon site<span className="sr-only"> (nouvel onglet)</span><span aria-hidden>&nbsp;↗</span>
    </a>
  );

  if (ready && (opened || published)) {
    return (
      <div className="min-h-screen">
        <PageHeader title="Compléter votre site" breadcrumb={[{ label: 'Site vitrine', to: '/admin/site' }]} />
        <main className="container mx-auto max-w-2xl px-4 py-8">
          <section aria-labelledby="site-verif-done" className="rounded-2xl border bg-card/90 p-6 text-center shadow-sm">
            <h2 ref={doneTitle} tabIndex={-1} id="site-verif-done" className="m-0 text-xl font-semibold outline-none">Votre site est ouvert à Google</h2>
            <p className="m-0 mt-1 text-sm text-muted-foreground [overflow-wrap:anywhere]">{clubSiteHost(club.slug)}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {viewSite}
              <button type="button" className={secondary} onClick={() => void copy(siteUrl)}>Copier le lien</button>
              <Link to="/" className={primary}>Retour au tableau de bord</Link>
            </div>
            <p aria-live="polite" className="m-0 mt-2 min-h-5 text-sm text-muted-foreground">
              {copied === 'copied' ? 'Lien copié.' : copied === 'failed' ? `Copie impossible : ${siteUrl}` : ''}
            </p>
            <p className="m-0 mt-2 text-sm text-muted-foreground">Vous pourrez le refermer à tout moment, dans Site vitrine.</p>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <PageHeader
        title="Compléter votre site"
        breadcrumb={[{ label: 'Site vitrine', to: '/admin/site' }]}
        description={<p className="max-w-3xl">Votre site est déjà en ligne. Quelques ajouts le rendront plus attractif ; Google ne le montrera qu’après votre accord.</p>}
      />
      <main className="container mx-auto max-w-3xl px-4 pt-6">
        {!ready ? (
          <p className="text-sm text-muted-foreground">Chargement…</p>
        ) : (
          <div className="flex flex-col gap-4">
            <section aria-label="Adresse du site" className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card/90 p-4 shadow-sm">
              <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full bg-muted-foreground" />
              <p className="m-0 min-w-0 flex-1 basis-56 text-sm">
                <span className="font-semibold [overflow-wrap:anywhere]">{clubSiteHost(club.slug)}</span>
                <span className="text-muted-foreground"> · pas encore sur Google</span>
              </p>
              {viewSite}
            </section>

            {config.onboarding.tenup_applied_at && (
              <p className="m-0 text-sm text-muted-foreground">
                Prérempli depuis Ten’Up : coordonnées, tarifs, terrains, bureau et photo d’accueil, quand Ten’Up les donne.
              </p>
            )}
            {pendingTenup && (
              <p className="m-0 text-sm">
                Ten’Up a des informations pour votre site.{' '}
                <Link to="/admin/site" className={link}>Les relire</Link>
              </p>
            )}

            {gaps.length > 0 && (
              <section aria-labelledby="site-verif-essentials" className="rounded-2xl border border-amber-300 bg-amber-50 p-5 shadow-sm dark:border-amber-800 dark:bg-amber-950/30">
                <h2 id="site-verif-essentials" className="m-0 text-base font-semibold">Indispensable avant Google</h2>
                <SiteGapLinks gaps={gaps} lead="Il manque" withReturn className="mt-1 text-sm" />
              </section>
            )}

            <section aria-labelledby="site-verif-attractive" className="rounded-2xl border bg-card/90 p-5 shadow-sm">
              <div className="flex flex-wrap items-baseline gap-2">
                <h2 id="site-verif-attractive" className="m-0 text-base font-semibold">Pour un site attractif</h2>
                <p className="m-0 ml-auto text-sm text-muted-foreground">{added} sur {attractive.length}</p>
              </div>
              <ol className="m-0 mt-3 flex list-none flex-col divide-y divide-border p-0">
                {attractive.map((item, index) => (
                  <li key={item.id} className="flex flex-wrap items-center gap-3 py-3">
                    <span aria-hidden className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${item.done ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-border'}`}>
                      {item.done ? '✓' : index + 1}
                    </span>
                    <div className="min-w-0 flex-[1_1_14rem]">
                      <p className="m-0 text-sm font-semibold">
                        {item.title}
                        {item.done && <span className="sr-only"> : fait</span>}
                      </p>
                      {!item.done && <p className="m-0 text-sm text-muted-foreground">{item.detail}</p>}
                    </div>
                    <Link to={item.path} className={item.done ? secondary : primary} aria-label={`${item.done ? 'Modifier' : 'Ajouter'} — ${item.title}`}>
                      {item.done ? 'Modifier' : 'Ajouter'}
                    </Link>
                  </li>
                ))}
              </ol>
            </section>

            <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-3 border-t border-border bg-background/95 px-4 py-3 backdrop-blur">
              <div className="min-w-0 flex-1 basis-48 text-sm text-muted-foreground" id="site-verif-open-help" aria-live="polite">
                {gaps.length > 0
                  ? <p className="m-0">D’abord l’indispensable, plus haut.</p>
                  : <p className="m-0">Votre site peut être ouvert à Google.</p>}
                {openError && <p role="alert" className="m-0 text-destructive">{openError}</p>}
              </div>
              <Link to="/" className={`inline-flex min-h-11 items-center text-sm ${link}`}>Plus tard</Link>
              <button type="button" aria-disabled={!canOpen} aria-busy={opening} aria-describedby="site-verif-open-help"
                onClick={() => void open()}
                className={`${primary} ${canOpen ? '' : 'cursor-not-allowed opacity-50 hover:brightness-100'}`}>
                {opening ? 'Ouverture…' : 'Ouvrir mon site à Google'}
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
