// Brief admin du site, PR1 (D1) : un écran par tâche — Accueil du site, Tarifs, Partenaires —
// au lieu de trois panneaux de `/admin/site`. Route `adminOnly`, comme `/admin/site`.
//
// La valeur publiée est figée au premier chargement : l'éditeur est ensuite seul maître de son
// état (cf. `SiteConfigPage`). Le lien « Voir le site » est montré à TOUS les clubs.
import { useEffect, useState } from 'react';
import { siteGaps } from '../../shared/siteReadiness.mjs';
import { useClub } from '../contexts/ClubContext';
import { useClubConfig } from '../hooks/useClubConfig';
import { CLUB_CONFIG_GROUPS, groupValueFromConfig, type GroupValue } from '../lib/clubConfigWrite';
import { clubSiteUrl } from '../lib/siteUrl';
import { SITE_SCREENS, type SiteScreenKey } from '../lib/siteScreens';
import PageHeader from '../components/layout/PageHeader';
import SiteGroupEditor from '../components/siteConfig/SiteGroupEditor';
import SiteReturnLink from '../components/siteConfig/SiteReturnLink';

export default function SiteGroupPage({ screen: key }: { screen: SiteScreenKey }) {
  const screen = SITE_SCREENS[key];
  const group = CLUB_CONFIG_GROUPS.find((g) => g.key === key)!;
  const { clubId, club } = useClub();
  const { config, loading } = useClubConfig();
  const [initial, setInitial] = useState<GroupValue | null>(null);
  if (!loading && !initial) setInitial(groupValueFromConfig(group, config));

  const siteUrl = club ? clubSiteUrl(club.slug) : null;

  // Un titre d'onglet par écran (le club seul pour les autres pages, cf. `ClubContext`).
  const clubName = club?.name;
  useEffect(() => {
    const previous = document.title;
    document.title = `${screen.title} · ${clubName ?? 'feelike.pro'} · feelike.pro`;
    return () => { document.title = previous; };
  }, [screen.title, clubName]);

  return (
    <div className="min-h-screen">
      <PageHeader
        title={screen.title}
        description={<>
          <p className="max-w-3xl">{screen.description}</p>
          {/* Un ⬤ ne sait pas dire « au moins un » : l'aide le dit tant que l'accueil manque. */}
          {key === 'home' && !loading && siteGaps(config).includes('accueil') && (
            <p className="mt-1 max-w-3xl">Un titre ou un paragraphe suffit pour ouvrir l’accueil.</p>
          )}
        </>}
        actions={
          siteUrl && (
            <a
              href={siteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center rounded-lg border border-border bg-card px-4 text-sm font-medium text-card-foreground transition hover:bg-muted"
            >
              Voir le site<span className="sr-only"> (nouvel onglet)</span><span aria-hidden>&nbsp;↗</span>
            </a>
          )
        }
      />
      <main className="container mx-auto flex flex-col gap-6 px-4 py-8">
        <SiteReturnLink />
        {!initial ? (
          <p className="text-sm text-muted-foreground">Chargement…</p>
        ) : (
          <SiteGroupEditor
            group={group}
            initial={initial}
            clubId={clubId}
            siteUrl={siteUrl}
            sitePath={screen.sitePath}
            collapseFocal={key === 'home'}
          />
        )}
      </main>
    </div>
  );
}
