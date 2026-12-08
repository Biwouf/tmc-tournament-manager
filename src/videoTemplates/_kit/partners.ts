// Partenaires dans les vidéos : de 0 à 10 logos (le tirage `drawPosterPartners` en retient 10 au
// plus), sur des plaques claires de taille UNIFORME, une rangée jusqu'à 5, deux rangées
// équilibrées au-delà (6 → 3 + 3, 7 → 4 + 3, 10 → 5 + 5). Chaque logo est contenu dans sa plaque
// (rapport d'aspect respecté, jamais recadré). Spec : docs/specs/VIDEO_TEMPLATES.md § Partenaires.
//
// Choix des plaques claires plutôt qu'un traitement monochrome : un logo garde ses couleurs (le
// partenaire le reconnaît), se lit sur n'importe quel fond du club (clair, sombre, photo), et le
// rendu ne dépend pas de `ctx.filter`, absent de Safari et irrégulier dans les workers.
import { clamp } from './motion.ts';
import { drawContain, type Ctx2D } from './draw';

/** Plafond des logos montrés, le même que le tirage des affiches (`MAX_POSTER_PARTNERS`). */
export const MAX_VIDEO_PARTNERS = 10;

/** Logos par rangée : `[n]` jusqu'à 5, sinon deux rangées, la plus longue en haut. */
export function partnerRows(count: number): number[] {
  const n = clamp(Math.floor(count), 0, MAX_VIDEO_PARTNERS);
  if (n === 0) return [];
  if (n <= 5) return [n];
  return [Math.ceil(n / 2), Math.floor(n / 2)];
}

export type PartnerLayoutOptions = {
  /** Espace entre deux plaques (px). */
  gap?: number;
  /** Hauteur maximale d'une plaque (px). */
  maxH?: number;
  /** Rapport largeur / hauteur maximal d'une plaque (au-delà, la plaque rétrécit en largeur). */
  maxAspect?: number;
  /** Rapport largeur / hauteur minimal (en deçà, la plaque perd de la hauteur). */
  minAspect?: number;
};
export type PartnerCell = { x: number; y: number; w: number; h: number; row: number; col: number };

/** Plaques de `count` logos dans le cadre (x, y, w, h), centrées dans les deux sens. */
export function partnerCells(count: number, x: number, y: number, w: number, h: number, o: PartnerLayoutOptions = {}): PartnerCell[] {
  const rows = partnerRows(count);
  if (!rows.length) return [];
  const gap = o.gap ?? 14, maxAspect = o.maxAspect ?? 2.4, minAspect = o.minAspect ?? 1.25;
  const perRow = rows[0];
  let cw = (w - gap * (perRow - 1)) / perRow;
  const ch = Math.min((h - gap * (rows.length - 1)) / rows.length, o.maxH ?? Infinity, cw / minAspect);
  cw = Math.min(cw, ch * maxAspect);
  const blockH = rows.length * ch + gap * (rows.length - 1);
  const top = y + (h - blockH) / 2;
  const cells: PartnerCell[] = [];
  rows.forEach((n, r) => {
    const rowW = n * cw + gap * (n - 1);
    const left = x + (w - rowW) / 2;
    for (let c = 0; c < n; c++) cells.push({ x: left + c * (cw + gap), y: top + r * (ch + gap), w: cw, h: ch, row: r, col: c });
  });
  return cells;
}

/** Hauteur du bloc de `count` plaques pour une largeur `w` (rangées de `rowH` au plus). */
export function partnerBlockHeight(count: number, rowH: number, gap = 14): number {
  const rows = partnerRows(count).length;
  return rows ? rows * rowH + gap * (rows - 1) : 0;
}

export type PartnerPlateOptions = PartnerLayoutOptions & {
  radius?: number;
  /** Fond des plaques (clair). */
  plate?: string;
  /** Filet autour des plaques, utile quand le fond est lui-même clair. */
  outline?: string | null;
  /** Marge intérieure du logo, en part de la hauteur de plaque. */
  pad?: number;
};

/**
 * Pose les plaques et leurs logos, révélés l'un après l'autre (rangée du haut d'abord) quand
 * `reveal` va de 0 à 1. Rendu identique dans l'aperçu et dans le worker d'export.
 */
export function partnerPlates(g: Ctx2D, logos: ImageBitmap[], x: number, y: number, w: number, h: number, reveal: number, o: PartnerPlateOptions = {}) {
  if (!logos.length || reveal <= 0) return;
  const shown = logos.slice(0, MAX_VIDEO_PARTNERS);
  const cells = partnerCells(shown.length, x, y, w, h, o);
  const steps = shown.length + 2;
  cells.forEach((cell, i) => {
    const p = clamp(reveal * steps - i * 0.8, 0, 1);
    const e = 1 - (1 - p) ** 3;
    if (e <= 0) return;
    const r = Math.min(o.radius ?? 16, cell.h / 3);
    g.save();
    g.globalAlpha *= e;
    g.translate(0, (1 - e) * 24);
    g.beginPath();
    g.roundRect(cell.x, cell.y, cell.w, cell.h, r);
    g.fillStyle = o.plate ?? '#ffffff';
    g.fill();
    if (o.outline) {
      g.lineWidth = 2;
      g.strokeStyle = o.outline;
      g.stroke();
    }
    const pad = Math.max(6, cell.h * (o.pad ?? 0.12));
    drawContain(g, shown[i], cell.x + pad * 1.3, cell.y + pad, cell.w - pad * 2.6, cell.h - pad * 2);
    g.restore();
  });
}
