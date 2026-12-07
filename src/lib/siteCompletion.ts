// Brief SITE_AUTO_TENUP (PR B) — « Compléter votre site » : ce qui manque, dans l'ordre d'importance.
// D'abord l'indispensable (`siteGaps` : sans lui, pas d'ouverture à Google), puis ce qui rend le site
// attractif. Lu par l'écran `/admin/site/verification` et par la ligne « site » de la checklist.
// Chaque lien porte `?retour=site` : l'écran d'édition affiche alors le chemin du retour.
import { siteGaps } from '../../shared/siteReadiness.mjs';
import { isGeneratedLogo, isIllustrationPhoto } from '../../shared/defaultImages.mjs';
import type { ClubConfig } from './clubConfig';
import { groupPath } from './siteScreens';

export const SITE_COMPLETION_PATH = '/admin/site/verification';
export const RETURN_PARAM = 'retour';
export const RETURN_VALUE = 'site';

/** `/admin/site#panneau-club` → `/admin/site?retour=site#panneau-club`. */
export function withReturn(path: string): string {
  const [base, hash] = path.split('#');
  return `${base}${base.includes('?') ? '&' : '?'}${RETURN_PARAM}=${RETURN_VALUE}${hash ? `#${hash}` : ''}`;
}

export function isReturnSearch(search: string): boolean {
  return new URLSearchParams(search).get(RETURN_PARAM) === RETURN_VALUE;
}

export type AttractiveItem = {
  id: 'hero_image' | 'logo' | 'president_quote' | 'stats' | 'partners' | 'social';
  title: string;
  detail: string;
  done: boolean;
  path: string;
};

const text = (v: string | undefined) => Boolean(v?.trim());

/** Ordre fixé par l'impact sur la première impression : l'accueil d'abord, le logo, puis la page
 * « Le club », les chiffres, les sponsors, les réseaux. La photo de la galerie et le logo dessiné posés
 * à l'inscription (ONBOARDING_IMAGES_DEFAUT) ne comptent pas : ils attendent ceux du club. */
export function attractiveItems(config: ClubConfig): AttractiveItem[] {
  return [
    {
      id: 'hero_image', title: 'Une photo d’accueil', done: text(config.home.hero_image) && !isIllustrationPhoto(config.home.hero_image),
      detail: isIllustrationPhoto(config.home.hero_image)
        ? 'Remplacez la photo d’illustration par la vôtre : vos courts, une équipe, un tournoi.'
        : 'La première chose que voient les visiteurs : vos courts, une équipe, un tournoi.', path: groupPath('home'),
    },
    {
      id: 'logo', title: 'Votre logo', done: text(config.brand.logo) && !isGeneratedLogo(config.brand.logo),
      detail: isGeneratedLogo(config.brand.logo)
        ? 'Vos initiales tiennent lieu de logo : ajoutez le vrai, il passe sur le site, l’app et les affiches.'
        : 'Sur le site, l’app et les affiches.', path: groupPath('brand'),
    },
    {
      id: 'president_quote', title: 'Le mot du président·e', done: text(config.club.president.quote),
      detail: 'Quelques lignes pour accueillir les visiteurs sur la page « Le club ».', path: groupPath('club'),
    },
    {
      id: 'stats', title: 'Vos chiffres clés', done: config.home.stats.length > 0,
      detail: 'Courts, adhérents, années d’existence : quatre chiffres en tête de l’accueil.', path: groupPath('home'),
    },
    {
      id: 'partners', title: 'Vos partenaires', done: config.partners.length > 0,
      detail: 'Leurs logos sur le site, les affiches et l’app : un vrai plus pour vos sponsors.', path: groupPath('partners'),
    },
    {
      id: 'social', title: 'Vos réseaux sociaux', done: text(config.social.facebook_url) || text(config.social.instagram_url),
      detail: 'Facebook ou Instagram, en pied de page.', path: groupPath('social'),
    },
  ].map((item) => ({ ...item, path: withReturn(item.path) })) as AttractiveItem[];
}

/** Ce qui reste : manques indispensables + éléments attractifs à ajouter. */
export function siteCompletion(config: ClubConfig): { gaps: string[]; attractive: AttractiveItem[]; left: number } {
  const gaps = siteGaps(config);
  const attractive = attractiveItems(config);
  return { gaps, attractive, left: gaps.length + attractive.filter((i) => !i.done).length };
}
