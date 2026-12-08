// Compo d'équipe dans les modèles « Prochaines rencontres » : joueurs triés par classement, photos
// (ImageBitmap décodés par URL dans `assets.images`), mise en page 2 à 9 joueurs et travelling lent
// sur une photo (Ken Burns). Calcul pur, sans dessin ni DOM sauf `drawPlayerPhoto` (un appel
// `drawImage`) : testé sous Node par `npm run test:rencontres-templates`.
import type { TeamMatch, TeamMatchPlayer } from '../../types';
import { photoCrop } from '../../../shared/resultPoster.ts';
import { sortByRanking } from '../../../shared/tennisRankings.ts';
import type { Ctx2D } from './draw';

export type TplPlayer = {
  first: string;
  last: string;
  /** Classement tel que saisi (« 15/2 »), vide s'il n'est pas renseigné. */
  rank: string;
  captain: boolean;
  /** URL de la photo (bucket privé `avatars`, URL signée), `null` sans photo : monogramme. */
  photo: string | null;
  /** « SR » : initiale du prénom et du nom (une seule lettre pour un invité sans nom). */
  initials: string;
};

const first = (s: string) => Array.from(s.trim())[0]?.toLocaleUpperCase('fr-FR') ?? '';

/** Compo d'une rencontre, du meilleur classement au moins bon (même ordre que le modèle Classique). */
export function toTplPlayers(compo: TeamMatchPlayer[] | undefined): TplPlayer[] {
  return sortByRanking(compo ?? [], (p) => p.ranking).map((p) => ({
    first: p.firstName.trim(),
    last: p.lastName.trim(),
    rank: p.ranking?.trim() ?? '',
    captain: p.isCaptain,
    photo: p.photoUrl?.trim() || null,
    initials: first(p.firstName) + first(p.lastName),
  }));
}

/** Photos à décoder (URL sans doublon) : un joueur retenu dans plusieurs rencontres n'est décodé qu'une fois. */
export function playerPhotoUrls(matches: TeamMatch[]): string[] {
  return [...new Set(matches.flatMap((m) => (m.compo ?? []).map((p) => p.photoUrl?.trim() ?? '')).filter(Boolean))];
}

/** Photo décodée d'un joueur, ou `null` (pas de photo, ou chargement échoué) : monogramme. */
export function playerPhoto<T>(p: { photo?: string | null }, images?: Record<string, T>): T | null {
  return (p.photo && images?.[p.photo]) || null;
}

/** Nom affiché en grand : le NOM, ou le prénom d'un invité saisi sans nom. */
export const playerBig = (p: Pick<TplPlayer, 'first' | 'last'>) => (p.last || p.first).toLocaleUpperCase('fr-FR');
/** Prénom en petit, sauf pour un invité sans nom (le prénom est alors déjà en grand). */
export const playerSmall = (p: Pick<TplPlayer, 'first' | 'last'>) => (p.last ? p.first : '');

/* ---------- Travelling lent (Ken Burns) ---------- */

/** Cadrage de base d'une photo : centre en % de l'image et zoom, comme `team_rencontres.photo_crops`. */
export type PhotoCrop = { x: number; y: number; zoom: number };
/** Portrait : le visage est dans le tiers haut d'une photo de profil. */
export const FACE_CROP: PhotoCrop = { x: 50, y: 42, zoom: 1 };
export type SourceRect = { sx: number; sy: number; sw: number; sh: number };

const sine = (t: number) => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, t)))) / 2;

/**
 * Rectangle source du travelling à l'avancement `t` (0 → 1). Part du cadrage de base (`crop`, qui ne
 * laisse jamais de bord vide), puis resserre de `amount` en dérivant lentement vers un coin choisi
 * par `index` : une poussée douce, monotone, sans à-coup. Le rectangle reste toujours dans le
 * cadrage de base, donc dans l'image, et garde le rapport largeur / hauteur du cadre.
 */
export function kenBurnsRect(iw: number, ih: number, fw: number, fh: number, t: number, o: { crop?: PhotoCrop; index?: number; amount?: number } = {}): SourceRect {
  const c = o.crop ?? FACE_CROP, amount = o.amount ?? 0.09, i = o.index ?? 0;
  const base = photoCrop(iw, ih, fw, fh, c.x, c.y, Math.max(1, c.zoom));
  const p = sine(t), k = 1 + amount * p;
  const sw = base.sw / k, sh = base.sh / k;
  // Dérive : la fraction de la marge libérée par le resserrement, de part ou d'autre du centre.
  const dx = i % 2 ? 1 : -1, dy = i % 3 === 0 ? -0.6 : 0.6;
  const cx = base.sx + base.sw / 2 + dx * ((base.sw - sw) / 2) * p;
  const cy = base.sy + base.sh / 2 + dy * ((base.sh - sh) / 2) * p;
  return { sx: cx - sw / 2, sy: cy - sh / 2, sw, sh };
}

/** Dessine la photo dans le cadre (x, y, w, h), travelling de `t0` sur `dur` secondes (à appeler sous un clip). */
export function drawPlayerPhoto(g: Ctx2D, img: ImageBitmap, x: number, y: number, w: number, h: number, T: number, t0: number, dur: number, o: { crop?: PhotoCrop; index?: number; amount?: number } = {}) {
  const r = kenBurnsRect(img.width, img.height, w, h, (T - t0) / dur, o);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, r.sx, r.sy, r.sw, r.sh, x, y, w, h);
}

/* ---------- Mise en page ---------- */
export type Slot = { x: number; y: number; w: number; h: number };
export type Area = { x: number; y: number; w: number; h: number };

/** `n` lignes empilées dans `area`, de hauteur égale (≤ `maxH`), le bloc centré verticalement. */
export function lineupRows(n: number, area: Area, o: { gap: number; maxH: number }): Slot[] {
  if (n <= 0) return [];
  const h = Math.min(o.maxH, (area.h - o.gap * (n - 1)) / n), total = n * h + (n - 1) * o.gap, top = area.y + (area.h - total) / 2;
  return Array.from({ length: n }, (_, i) => ({ x: area.x, y: top + i * (h + o.gap), w: area.w, h }));
}

/** Colonnes d'une grille de portraits : une rangée jusqu'à 3, 2×2 à 4, 3 colonnes jusqu'à 9, puis 4. */
export const lineupCols = (n: number) => (n <= 3 ? Math.max(1, n) : n === 4 ? 2 : n <= 9 ? 3 : 4);

/**
 * `n` cellules de grille dans `area` (cellule de hauteur ≤ `ratio` × largeur, réduite si la grille
 * déborde), la dernière rangée incomplète centrée, le bloc centré verticalement.
 */
export function lineupGrid(n: number, area: Area, o: { gap: number; ratio: number }): { cols: number; rows: number; slots: Slot[] } {
  if (n <= 0) return { cols: 0, rows: 0, slots: [] };
  const cols = lineupCols(n), rows = Math.ceil(n / cols);
  let w = (area.w - o.gap * (cols - 1)) / cols, h = w * o.ratio;
  const maxH = (area.h - o.gap * (rows - 1)) / rows;
  if (h > maxH) { h = maxH; w = Math.min(w, h / o.ratio); }
  const top = area.y + (area.h - (rows * h + (rows - 1) * o.gap)) / 2, slots: Slot[] = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols), inRow = Math.min(cols, n - r * cols), c = i % cols;
    slots.push({ x: area.x + (area.w - (inRow * w + (inRow - 1) * o.gap)) / 2 + c * (w + o.gap), y: top + r * (h + o.gap), w, h });
  }
  return { cols, rows, slots };
}
