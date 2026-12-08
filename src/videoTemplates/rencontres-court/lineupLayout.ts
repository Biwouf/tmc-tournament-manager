// Dimensions de la carte de compo du modèle « Court en caméra » (pixels de la story 1080 × 1920).
// Calcul pur, partagé entre le rendu et les tests (la carte doit rester dans la zone sûre).
import { lineupCols } from '../_kit/lineup.ts';

/** Hauteur du bandeau rouge (celle de la carte de rencontre). */
export const LINEUP_HEAD = 92;
export const PAD = 36, LGAP = 10;
/** Sous le portrait : nom, prénom, pastilles de classement et de capitaine. */
export const CELL_EXTRA = 138;
/** Diamètre des portraits : une rangée jusqu’à 3 joueurs, deux rangées au-delà (la carte reste sous l'en-tête). */
export const portraitD = (n: number) => (n <= 3 ? 230 : 180);
/** Hauteur de la carte : bandeau + grille ; sans joueur, une carte basse « À venir ». */
export function lineupCardHeight(n: number) {
  if (n === 0) return LINEUP_HEAD + 250;
  const rows = Math.ceil(n / lineupCols(n));
  return LINEUP_HEAD + PAD + rows * (portraitD(n) + CELL_EXTRA) + (rows - 1) * LGAP + 14;
}
