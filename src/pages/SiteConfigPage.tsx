// Multi-tenant — PR6b : écran « Configuration du site » (MULTI_TENANT.md §6.1).
//
// Permet à un admin de club de renseigner sa configuration sans SQL. Route `adminOnly` : un
// `manager` ne gère ni la config club ni les membres (spec §4), et la policy
// `club_settings_update_club_admin` le refuse EN BASE de toute façon — le masquage ici n'est
// que du confort.
//
// DIX groupes, dans l'ordre du `web_site_brief.md` §5 : l'identité et les pages du site
// (`brand`, `home`, puis `club`, `infra`, `pricing` — PR6d —, puis `contact`), et enfin son
// chrome (`social`, `partners`, `legal`, `settings` — PR6c). La configuration de la VITRINE
// est CLOSE.
//
// PR7 ajoute un onzième panneau, « Affiches », en DERNIER et à part : c'est le seul qui ne
// concerne pas le site vitrine — ces deux images sortent dans ce back-office. D'où le chapeau
// ci-dessous, qui distingue désormais les deux natures au lieu de promettre que rien de cet
// écran ne change le BO.
//
// Onze panneaux dépliés feraient une page trop haute : ils sont REPLIÉS par défaut, sauf le
// premier, et chacun affiche son état (« Configuré » / « À compléter ») — ce qui donne en prime
// une vue d'avancement au club qui remplit sa config. Le repli n'est qu'un masquage : chaque
// panneau reste monté et garde sa saisie en cours, qu'il signale plutôt que de la cacher.
//
// Brief admin du site, PR1 : Accueil, Tarifs et Partenaires ont désormais leur écran
// (`SiteGroupPage`) ; un ancien lien `#panneau-home|pricing|partners` y est redirigé. Il reste
// huit panneaux, et UNE garde de sortie pour toute la page (au moins un panneau modifié).
import { useCallback, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useClub } from '../contexts/ClubContext';
import { useClubConfig } from '../hooks/useClubConfig';
import { useClubTheme } from '../hooks/useClubTheme';
import { CLUB_CONFIG_GROUPS, groupValueFromConfig, type GroupValue } from '../lib/clubConfigWrite';
import SiteConfigPanel from '../components/siteConfig/SiteConfigPanel';
import SitePublication from '../components/siteConfig/SitePublication';
import TenupSiteImport from '../components/siteConfig/TenupSiteImport';
import SiteReturnLink from '../components/siteConfig/SiteReturnLink';
import PageHeader from '../components/layout/PageHeader';
import { useUnsavedGuard } from '../hooks/useUnsavedGuard';
import { isSiteScreenKey, SITE_SCREENS } from '../lib/siteScreens';

/** Les panneaux restés sur `/admin/site`. */
const PANEL_GROUPS = CLUB_CONFIG_GROUPS.filter((group) => !isSiteScreenKey(group.key));

export default function SiteConfigPage() {
  const { hash } = useLocation();
  const moved = hash.startsWith('#panneau-') ? hash.slice('#panneau-'.length) : '';
  if (isSiteScreenKey(moved)) return <Navigate to={SITE_SCREENS[moved].path} replace />;
  return <SiteConfigPanels />;
}

function SiteConfigPanels() {
  const { clubId, club } = useClub();
  const { config, loading, reload } = useClubConfig();

  // Les couleurs sont déjà appliquées par `App.tsx` ; les réappliquer ICI depuis la config
  // rechargée après un enregistrement évite d'avoir à recharger la page pour les voir.
  useClubTheme(config);

  // La config est figée au PREMIER chargement, et une seule fois. `reload()` après un
  // enregistrement repasse `loading` à true : sans ce gel, les panneaux seraient démontés puis
  // remontés à chaque sauvegarde, effaçant le message « enregistré » et la saisie en cours des
  // autres panneaux. Chaque panneau est ensuite maître de son propre état.
  const [initialValues, setInitialValues] = useState<GroupValue[] | null>(null);
  // SaaS S8b : après « Remplir depuis Ten'Up », les panneaux sont remontés sur la config relue
  // (`reload()` repasse `loading` à true dans le même rendu : le gel ci-dessous attend la relecture).
  const [generation, setGeneration] = useState(0);
  const afterTenupImport = () => {
    reload();
    setInitialValues(null);
    setGeneration((g) => g + 1);
  };
  if (!loading && !initialValues) {
    setInitialValues(PANEL_GROUPS.map((group) => groupValueFromConfig(group, config)));
  }

  // Une seule garde pour la page : modifiée tant qu'un panneau au moins l'est.
  const [dirtyPanels, setDirtyPanels] = useState<ReadonlySet<string>>(new Set());
  const onDirtyChange = useCallback((key: string, dirty: boolean) => {
    setDirtyPanels((prev) => {
      if (prev.has(key) === dirty) return prev;
      const next = new Set(prev);
      if (dirty) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);
  const { dialog } = useUnsavedGuard(dirtyPanels.size > 0);

  // SaaS S8 : `#panneau-<groupe>` (« Ajouter votre propre fond d'affiche ») déplie ce panneau.
  const { hash } = useLocation();
  const ready = initialValues !== null;
  useEffect(() => {
    if (ready && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [ready, hash]);

  return (
    <div className="min-h-screen">
      <PageHeader
        title="Site et identité"
        description={<p className="max-w-3xl">
          Les informations que le site vitrine de{' '}
          <span className="font-medium text-foreground">{club?.name ?? 'ce club'}</span> affiche
          sur le club. Chaque panneau s’enregistre séparément.
        </p>}
      />

      <main className="container mx-auto flex flex-col gap-9 px-4 py-12">
        <SiteReturnLink />
        {/* SaaS S8b — préremplissage depuis Ten'Up, en tête (rien pour un club `internal`). Hors du
            gel des panneaux : il reste monté pendant leur remontage et garde son message final. */}
        {clubId && club?.plan !== 'internal' && (initialValues || generation > 0) && (
          <TenupSiteImport clubId={clubId} config={config} onSaved={afterTenupImport} />
        )}
        {!initialValues ? (
          <p className="text-sm text-muted-foreground">Chargement…</p>
        ) : (
          <>
            {/* SaaS S8 — ouverture à Google du site d'un club self-serve (le CAC n'est pas concerné).
                La légende du ⬤ juste dessous : c'est ce qui manque pour l'ouvrir. */}
            <div className="flex flex-col gap-2">
              {club?.created_via === 'self_serve' && <SitePublication club={club} config={config} />}
              <p className="m-0 text-sm text-muted-foreground">
                <span aria-hidden className="text-primary-ink">⬤</span> attendu pour ouvrir le site à Google
              </p>
            </div>

            {PANEL_GROUPS.map((group, index) => (
              <SiteConfigPanel
                key={`${generation}-${group.key}`}
                group={group}
                initial={initialValues[index]}
                clubId={clubId}
                defaultOpen={index === 0 || hash === `#panneau-${group.key}`}
                focused={hash === `#panneau-${group.key}`}
                onSaved={reload}
                onDirtyChange={onDirtyChange}
                brandLogos={group.key === 'brand' ? { original: config.brand.logo_original, variants: config.brand.logo_variants } : undefined}
              />
            ))}
          </>
        )}
      </main>
      {dialog}
    </div>
  );
}
