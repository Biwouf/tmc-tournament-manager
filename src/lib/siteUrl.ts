// « Voir le site » des écrans du site vitrine : la règle est dans `siteUrlFor` (testée) ; ce
// module ne fait que lui passer l'environnement Vite, illisible hors d'un bundle.
import { siteUrlFor } from './siteScreens';

export const clubSiteUrl = (slug: string) => siteUrlFor(slug, import.meta.env);
