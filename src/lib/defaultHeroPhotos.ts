// Galerie de photos par défaut de l'inscription (brief ONBOARDING_IMAGES_DEFAUT, 07/12/2026).
// Un club sans bandeau Ten'Up reçoit d'office l'une de ces photos à l'écran 02 ; il peut en choisir
// une autre, ou déposer la sienne. Les fichiers sont statiques (`public/default-photos/`, jamais
// importés dans le JS) : le navigateur envoie la photo choisie à `club-signup` comme un fichier
// déposé, qui la range dans `<club>/config/<ts>-hero-illustration.<ext>`.
//
// Remplacer une photo : garder son nom de fichier (ou changer `file` ici), 2400 × 1350 environ,
// JPEG ou WebP de moins de 5 Mo, et sa vignette `-vignette` (480 px de large).

export type DefaultPhotoSport = 'tennis' | 'padel';

export type DefaultPhoto = {
  id: string;
  sport: DefaultPhotoSport;
  /** Nom accessible de la vignette dans la galerie. */
  label: string;
  /** Photo pleine taille, servie depuis la racine du BO. */
  src: string;
  thumb: string;
};

const photo = (id: string, sport: DefaultPhotoSport, label: string, ext = 'jpg'): DefaultPhoto => ({
  id, sport, label, src: `/default-photos/${id}.${ext}`, thumb: `/default-photos/${id}-vignette.${ext}`,
});

export const DEFAULT_PHOTOS: DefaultPhoto[] = [
  photo('tennis-terre-battue-1', 'tennis', 'Tennis, terre battue en plein air'),
  photo('tennis-terre-battue-2', 'tennis', 'Tennis, terre battue en fin de journée'),
  photo('tennis-dur-1', 'tennis', 'Tennis, court en dur bleu'),
  photo('tennis-dur-2', 'tennis', 'Tennis, court en dur vert'),
  photo('tennis-couvert-1', 'tennis', 'Tennis, court couvert'),
  photo('tennis-couvert-2', 'tennis', 'Tennis, terre battue couverte'),
  photo('padel-exterieur-1', 'padel', 'Padel en plein air, gazon bleu'),
  photo('padel-exterieur-2', 'padel', 'Padel en plein air, gazon vert'),
  photo('padel-couvert-1', 'padel', 'Padel couvert, gazon bleu'),
  photo('padel-couvert-2', 'padel', 'Padel couvert, gazon terracotta'),
];

/** Sport principal du club pour la galerie : le premier sport Ten'Up reconnu, sinon le tennis. */
export function photoSport(sports: readonly string[]): DefaultPhotoSport {
  for (const sport of sports) {
    const name = sport.toLowerCase();
    if (name.includes('padel')) return 'padel';
    if (name.includes('tennis')) return 'tennis';
  }
  return 'tennis';
}

/** Toute la galerie, le sport du club en premier. */
export function galleryFor(sports: readonly string[]): DefaultPhoto[] {
  const first = photoSport(sports);
  return [...DEFAULT_PHOTOS.filter(p => p.sport === first), ...DEFAULT_PHOTOS.filter(p => p.sport !== first)];
}

/** Photo choisie d'office : toujours la même pour un club donné (`seed` = son identifiant Ten'Up),
 *  pour que l'aperçu ne change pas d'un rechargement à l'autre. */
export function defaultPhotoFor(seed: string, sports: readonly string[]): DefaultPhoto {
  const sport = photoSport(sports);
  const pool = DEFAULT_PHOTOS.filter(p => p.sport === sport);
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return pool[hash % pool.length];
}

export function defaultPhotoById(id: string | null | undefined): DefaultPhoto | null {
  return DEFAULT_PHOTOS.find(p => p.id === id) ?? null;
}
