import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useClub, type Club } from '../../contexts/ClubContext';
import { useClubRole } from '../../contexts/ClubRoleContext';
import { useSitePublication } from '../../hooks/useSitePublication';
import type { ClubConfig } from '../../lib/clubConfig';
import { listClubMembers } from '../../lib/clubMembers';
import { clubAppHost, clubSiteHost, markAppShared } from '../../lib/firstSteps';
import { extraPanelPath, missingSiteExtras } from '../../lib/siteExtras';
import {
  checklistComplete, checklistItems, checklistProgress, eligibleForChecklist, firstStepPath,
  passwordState, trialBanner, type ChecklistItem,
} from '../../lib/dashboardChecklist';
import PasswordDialog from './PasswordDialog';
import SiteGapLinks from '../siteConfig/SiteGapLinks';
import { indexingWarning } from '../../lib/siteIndexing';

const AppShareDialog = lazy(() => import('./AppShareDialog'));

// SaaS S8 — en tête du tableau de bord d'un club self-serve : bandeau d'essai et checklist
// « Pour finir d'installer le club » (`docs/specs/SAAS_ONBOARDING.md` §12). Rien, et aucune
// lecture de plus, pour un club `internal` (le CAC), un membre ou le support.
export default function ClubSetup({ config, loading, reloadConfig }: { config: ClubConfig; loading: boolean; reloadConfig: () => void }) {
  const { club, isSupport } = useClub();
  const { role } = useClubRole();
  // Attendre la première lecture de la config (sinon : défauts, donc un site « incomplet ») ; une
  // relecture après écriture ne démonte rien (la fenêtre de partage reste ouverte).
  const [loaded, setLoaded] = useState(false);
  if (!loaded && !loading) setLoaded(true);
  if (!club || !loaded || !eligibleForChecklist(club, role, isSupport)) return null;
  return <Eligible club={club} config={config} reloadConfig={reloadConfig} />;
}

function TrialBannerView({ club }: { club: Club }) {
  const banner = trialBanner(club);
  if (!banner) return null;
  return (
    <p className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-semibold ${banner.urgent
      ? 'border-amber-400 bg-amber-50 text-amber-900'
      : 'border-border bg-card/90 text-card-foreground'}`}>
      <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${banner.urgent ? 'bg-amber-500' : 'bg-primary'}`} />
      {banner.label}
    </p>
  );
}

const collapseKey = (clubId: string) => `feelike_checklist_collapsed:${clubId}`;
const readCollapsed = (clubId: string) => { try { return localStorage.getItem(collapseKey(clubId)) === '1'; } catch { return false; } };

function Eligible({ club, config, reloadConfig }: { club: Club; config: ClubConfig; reloadConfig: () => void }) {
  const { published, setSitePublished } = useSitePublication(club);
  const [team, setTeam] = useState<boolean | null>(null);
  const [passwordSet, setPasswordSet] = useState<boolean | null>(null);
  const [dialog, setDialog] = useState<'password' | 'share' | null>(null);
  const [collapsed, setCollapsed] = useState(() => readCollapsed(club.id));
  const [busy, setBusy] = useState(false);
  // Garde du double clic (l'état `busy` d'un rendu ne la fait pas) ; focus à replacer après l'ouverture.
  const pending = useRef(false);
  const focusAfter = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void supabase.auth.getUser().then(async ({ data }) => {
      const user = data.user;
      if (cancelled) return;
      setPasswordSet(passwordState(user));
      const result = await listClubMembers(club.id);
      // Le bureau : un autre admin, ou une invitation pas encore acceptée (les adhérents inscrits
      // depuis l'app sont des membres actifs : ils ne comptent pas).
      if (!cancelled && result.success) {
        setTeam(result.members.some((m) => m.user_id !== user?.id && (m.role === 'admin' || m.status === 'pending')));
      }
    });
    return () => { cancelled = true; };
  }, [club.id]);

  const items = checklistItems({ config, sitePublished: published, team, passwordSet });
  const progress = checklistProgress(items);
  const complete = checklistComplete(items);
  const current = items.find((item) => !item.done && !item.optional)?.id;
  const siteReady = items.find((item) => item.id === 'site')?.done ?? false;

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try { localStorage.setItem(collapseKey(club.id), next ? '1' : '0'); } catch { /* préférence locale, facultative */ }
  };
  const publish = async () => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    const problem = await setSitePublished(true);
    focusAfter.current = !problem;
    setError(problem);
    setBusy(false);
    pending.current = false;
  };
  // La ligne faite perd son bouton : le focus passe à l'action suivante, sinon au titre de la
  // carte, sinon (carte retirée) au titre de la page — jamais perdu sur `body`.
  useEffect(() => {
    if (!focusAfter.current) return;
    focusAfter.current = false;
    const target = document.querySelector<HTMLElement>('#checklist-items li[data-current] a, #checklist-items li[data-current] button')
      ?? document.getElementById('checklist-title')
      ?? document.querySelector<HTMLElement>('h1');
    if (target && !target.matches('a, button')) target.tabIndex = -1;
    target?.focus();
  });
  const share = () => {
    setDialog('share');
    // Le QR code s'affiche : l'élément est fait. Échec d'écriture : il le sera au prochain partage.
    if (!config.onboarding.app_shared_at) void markAppShared(club.id).then((result) => { if (!result.error) reloadConfig(); });
  };

  const primary = 'inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50';
  const secondary = 'inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-lg border border-border bg-card px-4 text-sm font-medium text-card-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50';

  const action = (item: ChecklistItem) => {
    if (item.done) return null;
    const style = item.id === current ? primary : secondary;
    if (item.id === 'site') return <Link to="/admin/site" className={style}>Compléter</Link>;
    // Réversible (« Refermer à Google » dans Site et identité) : pas de fenêtre de confirmation.
    // Tant que le site est incomplet, c'est la ligne « Compléter » qui porte l'action.
    if (item.id === 'publish') {
      // Jamais désactivé (il perdrait le focus) : `aria-busy` et une garde dans `publish`.
      return <>
        {siteReady && <button type="button" className={style} aria-busy={busy} onClick={() => void publish()}>{busy ? 'Ouverture…' : 'Ouvrir à Google'}</button>}
        <a href={`https://${clubSiteHost(club.slug)}`} target="_blank" rel="noopener noreferrer" className={secondary}>
          Voir mon site<span className="sr-only"> (nouvel onglet)</span><span aria-hidden> ↗</span>
        </a>
      </>;
    }
    if (item.id === 'team') return <Link to="/admin/members" className={style}>Inviter</Link>;
    if (item.id === 'share') return <button type="button" className={style} onClick={share}>Partager</button>;
    if (item.id === 'password') return <button type="button" className={secondary} onClick={() => setDialog('password')}>Choisir</button>;
    if (item.id.startsWith('extra:')) {
      const extra = missingSiteExtras(config).find((e) => `extra:${e.id}` === item.id);
      return extra && <Link to={extraPanelPath(extra)} className={secondary}>Ajouter</Link>;
    }
    return <Link to={firstStepPath(item.id.slice('step:'.length))} className={style}>Reprendre</Link>;
  };

  if (complete && !trialBanner(club) && !dialog) return null;
  return (
    <div className="flex flex-col gap-4">
      <TrialBannerView club={club} />
      {!complete && (
        <section aria-labelledby="checklist-title" className="rounded-2xl border bg-card/90 p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <h2 id="checklist-title" className="m-0 flex-1 text-lg font-semibold text-card-foreground">Pour finir d’installer le club</h2>
            <span aria-live="polite" className="text-sm font-semibold tabular-nums text-primary">
              {progress.done} / {progress.total}<span className="sr-only"> éléments faits</span>
            </span>
            <button type="button" onClick={toggle} aria-expanded={!collapsed} aria-controls="checklist-items" className="min-h-11 rounded-lg px-3 text-sm font-medium text-muted-foreground transition hover:bg-muted">
              {collapsed ? 'Afficher' : 'Replier'}
            </button>
          </div>
          <div aria-hidden className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 100}%` }} />
          </div>
          <div id="checklist-items" hidden={collapsed}>
            <ol className="m-0 mt-2 list-none p-0">
              {items.map((item, index) => (
                <li key={item.id} data-current={item.id === current ? '' : undefined} className="grid grid-cols-[2rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 border-t py-4 first:border-t-0 sm:grid-cols-[2rem_minmax(0,1fr)_auto]">
                  {item.done
                    ? <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground"><span aria-hidden>✓</span><span className="sr-only">Fait :</span></span>
                    : <span className={`flex h-8 w-8 items-center justify-center rounded-full border-2 text-xs font-semibold ${item.id === current ? 'border-primary text-primary' : 'border-border text-muted-foreground'}`}>
                        <span aria-hidden>{item.optional ? '·' : index + 1}</span><span className="sr-only">À faire :</span>
                      </span>}
                  <div className="min-w-0">
                    <p className={`m-0 font-semibold ${item.done ? 'text-muted-foreground line-through decoration-1' : 'text-card-foreground'}`}>
                      {item.title}{item.optional && <span className="ml-2 text-xs font-normal text-muted-foreground">facultatif</span>}
                    </p>
                    {item.gaps?.length
                      ? <SiteGapLinks gaps={item.gaps} lead="Il manque" className="mt-0.5 text-sm text-muted-foreground" />
                      : <p className="m-0 mt-0.5 text-sm text-muted-foreground">{item.detail}</p>}
                    {item.id === 'publish' && !item.done && siteReady && indexingWarning(config) && (
                      <p className="m-0 mt-0.5 text-sm text-amber-800">{indexingWarning(config)}</p>
                    )}
                    {item.id === 'publish' && error && <p role="alert" className="m-0 mt-0.5 text-sm text-destructive">{error}</p>}
                  </div>
                  {!item.done && <div className="col-start-2 flex flex-wrap gap-2 sm:col-start-3 sm:justify-end">{action(item)}</div>}
                </li>
              ))}
            </ol>
            <p className="m-0 border-t pt-4 text-sm text-muted-foreground">
              <Link to="/admin/site#panneau-posters" className="font-medium text-primary underline-offset-2 hover:underline">Ajouter votre propre fond d’affiche</Link>
            </p>
          </div>
        </section>
      )}

      {dialog === 'password' && <PasswordDialog onClose={() => setDialog(null)} onDone={() => { setPasswordSet(true); setDialog(null); }} />}
      {dialog === 'share' && (
        <Suspense fallback={null}>
          <AppShareDialog host={clubAppHost(club.slug)} clubName={config.brand.name || club.name} onClose={() => setDialog(null)} />
        </Suspense>
      )}
    </div>
  );
}
