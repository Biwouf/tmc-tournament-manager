// Images posées par défaut à l'inscription (brief ONBOARDING_IMAGES_DEFAUT, 07/12/2026) : la photo
// d'illustration de la galerie et le logo dessiné aux initiales. Elles se reconnaissent au NOM du
// fichier que `club-signup` leur donne dans `<club>/config/` : remplacer l'image depuis le BO change
// l'URL, et la mention « Photo d'illustration » ou la tâche « Votre logo » disparaît d'elle-même,
// sans indicateur à tenir à jour. Partagé par `club-signup` (Deno), le BO et la vitrine.

/** Suffixe du fichier du logo dessiné : `<ts>-logo-generated.png`. */
export const GENERATED_LOGO_FIELD = 'logo-generated';
/** Suffixe du fichier de la photo de galerie : `<ts>-hero-illustration.<ext>`. */
export const ILLUSTRATION_PHOTO_FIELD = 'hero-illustration';

const fileOf = (url) => (typeof url === 'string' ? url.split(/[?#]/)[0].split('/').pop() ?? '' : '');

/** `brand.logo` est-il le logo dessiné à l'inscription ? */
export function isGeneratedLogo(url) {
  return new RegExp(`^\\d+-${GENERATED_LOGO_FIELD}\\.png$`).test(fileOf(url));
}

/** `home.hero_image` est-elle la photo d'illustration choisie dans la galerie ? */
export function isIllustrationPhoto(url) {
  return new RegExp(`^\\d+-${ILLUSTRATION_PHOTO_FIELD}\\.(png|jpg|webp)$`).test(fileOf(url));
}
