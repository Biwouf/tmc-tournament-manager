// Couleurs de l'animation, dérivées des couleurs du club saisies dans le BO (`brand.color`,
// `brand.color_secondary`, à défaut `brand.color_accent`) par `shared/clubPalette.ts`. Avec
// #c8102e seul, `red`, `dark`, `glow`… redonnent les teintes codées en dur dans la skill.
// Règles de contraste et rôles : docs/specs/VIDEO_TEMPLATES.md § Couleurs.
import { clubTint, hexToHsl } from '../../lib/theme';
import { MAX_TONE_SHIFT, PALETTE_FALLBACK, PALETTE_INK, clubPalette, contrast, darkOf, deltaE, shade, textOn, toneOn, withAlpha, type ClubPalette } from '../../../shared/clubPalette.ts';

export type AnimPalette = ClubPalette & {
  /** La principale (nom historique : le rouge du premier club). */
  red: string;
  /** Fond « nuit » à la teinte du club, blanc lisible dessus (≥ 7:1). */
  dark: string;
  /** Bord du dégradé de fond plein écran : `dark` pour une principale foncée ; pour une principale
   *  claire, une teinte à peine plus soutenue (l'encre y reste lisible à 5,5:1), pas un noir. */
  edge: string;
  /** Centre lumineux du dégradé de fond. */
  glow: string;
  /** Voile assombrissant du mode derby. */
  derbyShade: string;
  derbyRow: string;
  redA: (a: number) => string;
  /** Accent (secondaire, sinon principale) en transparence. */
  accentA: (a: number) => string;
  /** Halo clair des pulsations et impacts. */
  lightA: (a: number) => string;
  /** Teinte très sombre des ombres et du vignettage. */
  shadeA: (a: number, lightness?: number) => string;
  /** Texte posé sur la principale (`onPrimary`) en transparence. */
  onA: (a: number) => string;
  /** La principale lisible sur `onPrimary` (onglet ou pastille inversés : blanc → principale foncée,
   *  encre → principale claire). */
  primaryOnText: string;
  /** Second ton d'un TITRE géant posé sur la principale (WCAG, grand texte : 3:1) : la secondaire
   *  si le club en a une, sinon l'encre si elle se lit (le noir sur rouge des affiches), sinon
   *  `onPrimary`. */
  secondOnPrimary: string;
  /** Texte lisible (blanc ou encre, ≥ 4,5:1) sur n'importe quel fond opaque. */
  textOn: (bg: string) => string;
  /** `color` réglée pour se lire sur `bg` (≥ `min`:1, 4,5 par défaut), même teinte. */
  toneOn: (color: string, bg: string, min?: number) => string;
};

/** `color` : principale ; `secondary` : secondaire du club (ou son accent), facultative. */
export function animationPalette(color: string, secondary?: string | null): AnimPalette {
  const red = hexToHsl(color ?? '') ? color : PALETTE_FALLBACK;
  const base = hexToHsl(red)!;
  const club = clubPalette({ primary: red, secondary });
  const memo = new Map<string, string>();
  const dark = darkOf(red, 30, 86);
  let edge = dark;
  if (club.primaryLight) {
    let l = Math.max(0, base.l - 22);
    while (l < 100 && contrast(shade(red, l), PALETTE_INK) < 5.5) l++;
    edge = shade(red, l);
  }
  return {
    ...club,
    red,
    dark,
    edge,
    glow: clubTint(red, undefined, Math.min(base.l + 7, 60))!,
    derbyShade: clubTint(red, 100, 11)!,
    derbyRow: clubTint(red, 100, 98)!,
    redA: (a) => clubTint(red, undefined, undefined, a)!,
    accentA: (a) => withAlpha(club.accent, a),
    onA: (a) => withAlpha(club.onPrimary, a),
    primaryOnText: toneOn(red, club.onPrimary),
    lightA: (a) => clubTint(red, 100, 68, a)!,
    shadeA: (a, l = 10) => clubTint(red, 100, l, a)!,
    secondOnPrimary: club.hasSecondary && deltaE(toneOn(club.accent, red, 3), club.accent) <= MAX_TONE_SHIFT
      ? toneOn(club.accent, red, 3)
      : contrast(PALETTE_INK, red) >= 3 ? PALETTE_INK : club.onPrimary,
    toneOn: (color, bg, min = 4.5) => {
      const k = `${color}|${bg}|${min}`;
      let v = memo.get(k);
      if (!v) memo.set(k, (v = toneOn(color, bg, min)));
      return v;
    },
    textOn: (bg) => {
      let v = memo.get(bg);
      if (!v) memo.set(bg, (v = textOn(bg)));
      return v;
    },
  };
}
