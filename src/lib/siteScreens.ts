// Brief admin du site, PR1 (D1) : les trois groupes du site vitrine qui ont leur propre écran.
// Les huit autres restent des panneaux de `/admin/site`. Un ancien lien `/admin/site#panneau-<groupe>`
// vers l'un de ces trois groupes est redirigé vers son écran (`SiteConfigPage`).

export type SiteScreenKey = 'home' | 'pricing' | 'partners';

export type SiteScreen = { key: SiteScreenKey; path: string; title: string; description: string };

export const SITE_SCREENS: Record<SiteScreenKey, SiteScreen> = {
  home: {
    key: 'home',
    path: '/admin/site/accueil',
    title: 'Accueil du site',
    description: 'Le bandeau, les chiffres clés et les teasers de la page d’accueil du site.',
  },
  pricing: {
    key: 'pricing',
    path: '/admin/site/tarifs',
    title: 'Tarifs',
    description: 'L’adhésion, les cours et les autres frais affichés sur la page Tarifs du site.',
  },
  partners: {
    key: 'partners',
    path: '/admin/site/partenaires',
    title: 'Partenaires',
    description: 'Les logos de la bande « Ils soutiennent le club » du site, repris par les affiches et l’app.',
  },
};

export function isSiteScreenKey(key: string): key is SiteScreenKey {
  return Object.hasOwn(SITE_SCREENS, key);
}

/** Écran dédié d'un groupe, ou panneau de `/admin/site` pour les autres. */
export function groupPath(groupKey: string): string {
  return isSiteScreenKey(groupKey) ? SITE_SCREENS[groupKey].path : `/admin/site#panneau-${groupKey}`;
}
