// Brief admin du site, PR1 (D1) : les trois groupes du site vitrine qui ont leur propre écran.
// Les huit autres restent des panneaux de `/admin/site`. Un ancien lien `/admin/site#panneau-<groupe>`
// vers l'un de ces trois groupes est redirigé vers son écran (`SiteConfigPage`).

export type SiteScreenKey = 'home' | 'pricing' | 'partners';

export type SiteScreen = {
  key: SiteScreenKey;
  path: string;
  title: string;
  description: string;
  /** Page du site vitrine où l'écran se voit, ouverte par « Aperçu » (PR4). */
  sitePath: string;
};

export const SITE_SCREENS: Record<SiteScreenKey, SiteScreen> = {
  home: {
    key: 'home',
    path: '/admin/site/accueil',
    sitePath: '/',
    title: 'Accueil du site',
    description: 'Le bandeau, les chiffres clés et les teasers de la page d’accueil du site.',
  },
  pricing: {
    key: 'pricing',
    path: '/admin/site/tarifs',
    sitePath: '/tarifs',
    title: 'Tarifs',
    description: 'L’adhésion, les cours et les autres frais affichés sur la page Tarifs du site.',
  },
  partners: {
    key: 'partners',
    path: '/admin/site/partenaires',
    sitePath: '/',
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

/**
 * Adresse du site vitrine pour « Voir le site ». `VITE_SITE_URL` la remplace (site de DEV ou
 * local) ; sans elle, un serveur de dev local n'affiche PAS de lien plutôt que d'ouvrir le site de
 * production avec une base de DEV. Pur, pour les tests : `lib/siteUrl.ts` lui passe `import.meta.env`.
 */
export function siteUrlFor(slug: string, env: Record<string, unknown>): string | null {
  const override = typeof env.VITE_SITE_URL === 'string' ? env.VITE_SITE_URL.trim() : '';
  if (override) return override;
  if (env.DEV === true && env.VITE_ENV !== 'production') return null;
  // Même hôte que `clubSiteHost` (lib/firstSteps), sans en tirer Supabase dans ce module.
  return `https://${slug}.feelike.pro`;
}
