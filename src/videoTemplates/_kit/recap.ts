// Récap du week-end, commun à tous ses modèles : mise en page adaptative (1 à ~12 rencontres,
// carrousel au-delà de ce qu'une image porte), bilan « 3 victoires · 1 nul · 2 défaites », et une
// timeline générique (révélation des lignes, compteurs, pages) que chaque modèle règle à son
// rythme. Calcul pur, sans dessin ni DOM (testé sous Node par `npm run test:recap-weekend`).
import type { BuildOptions, RecapInput, RecapResult, RecapRow, VideoFormat, VideoTemplate } from '../types';
import { splitStoryParts } from './storyParts.ts';

export type RecapFormat = 'story' | 'feed';
export type RecapCounts = Record<RecapResult, number>;

/** Lignes au plus par image : au-delà, le récap passe en carrousel (pages équilibrées). */
export const ROWS_PER_PAGE: Record<RecapFormat, number> = { story: 8, feed: 6 };

/** Format effectif : un modèle de récap ne dessine que la story et le 4:5. */
export const recapFormat = (f: VideoFormat): RecapFormat => (f === 'feed' ? 'feed' : 'story');

/** Taille et zones sûres. Story : rien d'essentiel au-dessus de 220 px ni sous 1540 px (Instagram). */
export const RECAP_SIZE: Record<RecapFormat, { W: number; H: number; top: number; bottom: number }> = {
  story: { W: 1080, H: 1920, top: 220, bottom: 1540 },
  feed: { W: 1080, H: 1350, top: 64, bottom: 1286 },
};

export function countResults(rows: Pick<RecapRow, 'result'>[]): RecapCounts {
  const c: RecapCounts = { V: 0, N: 0, D: 0 };
  for (const r of rows) c[r.result]++;
  return c;
}

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
/** « 3 victoires · 1 nul · 2 défaites » ; un compte à zéro est omis, sauf s'il ne reste rien. */
export function summaryLabel(c: RecapCounts): string {
  const parts = [
    c.V ? plural(c.V, 'victoire', 'victoires') : '',
    c.N ? plural(c.N, 'nul', 'nuls') : '',
    c.D ? plural(c.D, 'défaite', 'défaites') : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'Aucune rencontre';
}

/** Libellé court d'un résultat (pastille) et long (lecteurs d'écran, légendes). */
export const RESULT_SHORT: Record<RecapResult, string> = { V: 'V', N: 'N', D: 'D' };
export const RESULT_LONG: Record<RecapResult, string> = { V: 'Victoire', N: 'Nul', D: 'Défaite' };

/** Pages équilibrées de `cap` lignes au plus : 12 rencontres en story → 6 + 6, pas 8 + 4. */
export function paginate<T>(rows: T[], cap: number): T[][] {
  if (!rows.length) return [[]];
  const pages = Math.ceil(rows.length / cap), per = Math.ceil(rows.length / pages);
  return Array.from({ length: pages }, (_, i) => rows.slice(i * per, (i + 1) * per));
}

/* ---------- Mise en page ---------- */
export type RecapLayout = {
  W: number; H: number;
  /** Bandeau d'en-tête (logo, titre, dates, bilan) entre `headTop` et `listTop`. */
  headTop: number;
  listTop: number;
  /** Hauteur d'une ligne et écart ; la liste est centrée dans sa zone. */
  rowH: number;
  gap: number;
  /** Zone partenaires (hauteur 0 sans partenaire). */
  partnersTop: number;
  partnersH: number;
  /** Marges gauche / droite. */
  x: number;
  w: number;
};

/** Réglages propres à un modèle : hauteur d'en-tête et bornes de la hauteur de ligne. */
export type RecapStyle = {
  head: Record<RecapFormat, number>;
  rowMax: Record<RecapFormat, number>;
  rowMin: number;
  gap: number;
  margin: number;
  /** Rythme : délai entre deux lignes, durée de maintien d'une page, etc. */
  pace: RecapPace;
};
export type RecapPace = { intro: number; stagger: number; settle: number; hold: number; swap: number; outro: number };

export function recapLayout(format: RecapFormat, rowsOnPage: number, partners: number, st: RecapStyle): RecapLayout {
  const { W, H, top, bottom } = RECAP_SIZE[format];
  // Bandeau partenaires : une rangée jusqu'à 5 logos, deux au-delà (10 au plus, `_kit/partners.ts`).
  // Le bandeau haut ne prend sa place que si la liste tient encore à `rowMin` ; sinon il garde la
  // hauteur d'une rangée et les deux rangées de plaques s'y logent, plus petites.
  const n = Math.max(1, rowsOnPage);
  const listTop = top + st.head[format];
  const low = partners > 0 ? (format === 'story' ? 118 : 96) : 0;
  const tall = partners > 5 ? (format === 'story' ? 196 : 160) : low;
  const fits = (h: number) => (bottom - h - (h ? 28 : 0) - listTop - st.gap * (n - 1)) / n >= st.rowMin;
  const partnersH = fits(tall) ? tall : low;
  const partnersTop = bottom - partnersH;
  const avail = partnersTop - (partnersH ? 28 : 0) - listTop;
  // Peu de rencontres : lignes plus hautes (textes plus grands) plutôt qu'une image vide.
  const grow = n <= 2 ? 1.4 : n <= 4 ? 1.2 : 1;
  const rowH = Math.max(st.rowMin, Math.min(st.rowMax[format] * grow, (avail - st.gap * (n - 1)) / n));
  return { W, H, headTop: top, listTop, rowH: Math.floor(rowH), gap: st.gap, partnersTop, partnersH, x: st.margin, w: W - st.margin * 2 };
}

/** Haut de la ligne `i` d'une page de `n` lignes : liste centrée verticalement dans sa zone. */
export function rowTop(L: RecapLayout, i: number, n: number): number {
  const used = n * L.rowH + (n - 1) * L.gap;
  const zone = L.partnersTop - (L.partnersH ? 28 : 0) - L.listTop;
  return L.listTop + Math.max(0, (zone - used) / 2) + i * (L.rowH + L.gap);
}

/* ---------- Timeline ---------- */
export type RecapPage = {
  index: number;
  /** Rang (0…) de la première ligne de la page dans tout le récap : numérotation continue. */
  first: number;
  rows: RecapRow[];
  layout: RecapLayout;
  /** Début et fin (sortie comprise) de la page. */
  s: number;
  e: number;
  /** Entrée de chaque ligne, et instant où son score « tombe » (compteurs). */
  rowAt: number[];
  scoreAt: number[];
};

export type RecapTimeline = {
  W: number; H: number; total: number;
  format: RecapFormat;
  pages: RecapPage[];
  /** Nombre d'images du récap entier et numéro de la première page de cette timeline. */
  pageCount: number;
  pageOffset: number;
  /** Bilan de tout le week-end (affiché en fin de compte) et bilan des lignes hors timeline. */
  counts: RecapCounts;
  base: RecapCounts;
  rowCount: number;
  intro: { s: number; e: number };
  outro: { s: number; e: number };
  partners: number;
  /** Timeline d'image fixe : tout est posé à `posterTime`. */
  still: boolean;
  pace: RecapPace;
};

function build(all: RecapRow[], pages: RecapRow[][], first: number, pageCount: number, o: Pick<BuildOptions, 'format' | 'partners'>, st: RecapStyle, still: boolean): RecapTimeline {
  const format = recapFormat(o.format);
  const { W, H } = RECAP_SIZE[format];
  const p = st.pace;
  const shown = pages.flat();
  const base = countResults(all.filter((r) => !shown.includes(r)));
  let t = p.intro;
  const out: RecapPage[] = pages.map((rows, k) => {
    const s = k === 0 ? 0 : t;
    const start = k === 0 ? p.intro : t - 0.1;
    const rowAt = rows.map((_, i) => start + i * p.stagger);
    const scoreAt = rowAt.map((a) => a + p.settle);
    const last = rows.length ? scoreAt[scoreAt.length - 1] : start;
    const e = last + p.hold + (k < pages.length - 1 ? p.swap : 0);
    t = e;
    const firstRow = all.indexOf(rows[0]);
    return { index: first + k, first: Math.max(0, firstRow), rows, layout: recapLayout(format, rows.length, o.partners, st), s, e, rowAt, scoreAt };
  });
  const outro = { s: t, e: t + p.outro };
  return {
    W, H, total: +outro.e.toFixed(3), format, pages: out, pageCount, pageOffset: first,
    counts: countResults(all), base, rowCount: all.length, intro: { s: 0, e: p.intro }, outro, partners: o.partners, still, pace: p,
  };
}

/** Vidéo : toutes les pages à la suite (le bilan se remplit au fil des scores). */
export function buildRecapTimeline(input: RecapInput, o: Pick<BuildOptions, 'format' | 'partners'>, st: RecapStyle): RecapTimeline {
  const pages = paginate(input.rows, ROWS_PER_PAGE[recapFormat(o.format)]);
  if (input.page !== undefined) {
    const k = Math.min(Math.max(0, input.page), pages.length - 1);
    return build(input.rows, [pages[k]], k, pages.length, o, st, true);
  }
  return build(input.rows, pages, 0, pages.length, o, st, false);
}

/** Images fixes : une timeline par page du carrousel (bilan complet sur chacune). */
export function buildRecapStills(input: RecapInput, o: Pick<BuildOptions, 'format' | 'partners'>, st: RecapStyle): RecapTimeline[] {
  const n = paginate(input.rows, ROWS_PER_PAGE[recapFormat(o.format)]).length;
  return Array.from({ length: n }, (_, page) => buildRecapTimeline({ ...input, page }, o, st));
}

/** Stories de `maxSeconds` au plus, coupées entre deux pages. */
export function buildRecapStoryParts(input: RecapInput, maxSeconds: number, o: Pick<BuildOptions, 'format' | 'partners'>, st: RecapStyle): RecapTimeline[] {
  const opts = { ...o, format: 'story' as const };
  const pages = paginate(input.rows, ROWS_PER_PAGE.story);
  const whole = build(input.rows, pages, 0, pages.length, opts, st, false);
  if (whole.total <= maxSeconds) return [whole];
  const dur = (i: number, j: number) => build(input.rows, pages.slice(i, j), i, pages.length, opts, st, false).total;
  return splitStoryParts(pages.length, dur, maxSeconds).map(([i, j]) => build(input.rows, pages.slice(i, j), i, pages.length, opts, st, false));
}

/** Image fixe = dernière image de la vidéo : tout est posé (la sortie n'efface rien). */
export const recapPosterTime = (tl: RecapTimeline) => Math.max(0, tl.total - 0.01);

/** Page à l'écran à l'instant `T` (la dernière pendant la sortie). */
export function pageAt(tl: RecapTimeline, T: number): RecapPage {
  return tl.pages.find((p) => T < p.e) ?? tl.pages[tl.pages.length - 1];
}

/** Bilan affiché à `T` : lignes hors timeline + scores déjà tombés. Image fixe : bilan complet. */
export function countsAt(tl: RecapTimeline, T: number): RecapCounts {
  if (tl.still) return tl.counts;
  const c = { ...tl.base };
  for (const p of tl.pages) p.rows.forEach((r, i) => { if (T >= p.scoreAt[i]) c[r.result]++; });
  return c;
}

/** Score affiché pendant le décompte : 0 → score final sur `d` secondes (entier). */
export function countUp(value: number, T: number, s: number, d = 0.5): number {
  if (T >= s + d) return value;
  if (T <= s) return 0;
  return Math.round((value * (T - s)) / d);
}

/** Libellé d'équipe complet : « Seniors H · Pré-nationale ». */
export function rowSubline(r: RecapRow): string {
  return [r.cat, r.division].filter(Boolean).join(' · ');
}

/** « 1 / 2 » si le récap tient sur plusieurs images. */
export function pageLabel(tl: RecapTimeline, page: RecapPage): string {
  return tl.pageCount > 1 ? `${page.index + 1} / ${tl.pageCount}` : '';
}

export type RowState = {
  /** Entrée et sortie brutes 0 → 1 (le modèle choisit sa courbe). */
  enter: number;
  exit: number;
  /** Scores affichés (décompte), et secondes écoulées depuis la « chute » du score (< 0 avant). */
  club: number;
  opp: number;
  landed: number;
};

/** État de la ligne `i` de `page` à `T` : entrée, sortie vers la page suivante, décompte du score. */
export function rowState(tl: RecapTimeline, page: RecapPage, i: number, T: number, enterDur = 0.6): RowState {
  const r = page.rows[i];
  if (tl.still) return { enter: 1, exit: 0, club: r.scoreClub, opp: r.scoreOpp, landed: 99 };
  const at = page.rowAt[i], sc = page.scoreAt[i], swap = tl.pace.swap;
  const last = page === tl.pages[tl.pages.length - 1];
  const exit = last ? 0 : clamp01((T - (page.e - swap + i * 0.035)) / (swap * 0.75));
  const d = Math.max(0.1, sc - at - 0.15);
  return { enter: clamp01((T - at) / enterDur), exit, club: countUp(r.scoreClub, T, at + 0.15, d), opp: countUp(r.scoreOpp, T, at + 0.15, d), landed: T - sc };
}
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Bandeau partenaires : entrée après l'en-tête, posé sur les images fixes. */
export const partnersReveal = (tl: RecapTimeline, T: number) => (tl.still ? 1 : clamp01((T - tl.intro.e) / 1.2));

/**
 * Modèle de récap complet à partir de son style et de son rendu : vidéo (story ou 4:5), images
 * fixes (une par page, dessinées à `posterTime`), stories ≤ 30 s. Les modèles ne diffèrent que
 * par leur dessin et leur rythme : la règle des pages et du bilan reste commune.
 */
export function recapTemplate(meta: Pick<VideoTemplate<'recap', RecapTimeline>, 'id' | 'label' | 'description' | 'status' | 'render'>, st: RecapStyle): VideoTemplate<'recap', RecapTimeline> {
  return {
    ...meta,
    domain: 'recap',
    formats: ['feed', 'story'],
    compo: false,
    buildTimeline: (input, o) => buildRecapTimeline(input, o, st),
    buildStills: (input, o) => buildRecapStills(input, o, st),
    buildStoryParts: (input, maxSeconds, o) => buildRecapStoryParts(input, maxSeconds, o, st),
    posterTime: recapPosterTime,
    warnings: (tl) => (tl.pageCount > 1 ? [`${tl.rowCount} rencontres : le récap tient sur ${tl.pageCount} images (carrousel).`] : []),
  };
}
