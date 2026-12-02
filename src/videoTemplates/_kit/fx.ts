// Effets de dessin communs aux modèles « affiche », « court » et « broadcast » des rencontres :
// courbes, ressort analytique, texte auto-ajusté (jamais d'ellipse), trame, grain, traînée,
// écusson, pastille de logo, bandeau partenaires. Rendu Canvas 2D fonction pure de `T`, sans DOM
// (tourne tel quel dans le worker d'export).
import { clamp } from './motion.ts';
import { baseline, drawContain, fillRun, font, measure, type Ctx2D, type FrameAssets } from './draw';
import type { AnimPalette } from './palette';
import { GOLD, W, H } from './rencontres.ts';


/* ---------- Courbes ---------- */
export const ease = {
  expoOut: (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  expoIn: (t: number) => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10)),
  expoInOut: (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2),
  quintOut: (t: number) => 1 - Math.pow(1 - t, 5),
  sineInOut: (t: number) => -(Math.cos(Math.PI * t) - 1) / 2,
};
/** Progression 0 → 1 entre `s` et `s + d`, passée dans `f`. */
export const prog = (T: number, s: number, d: number, f: (t: number) => number = (t) => t) => f(clamp((T - s) / d, 0, 1));
/**
 * Ressort amorti (0 → 1 avec dépassement) démarré en `s` : `freq` oscillations / s, `damp` 0..1.
 * Fonction analytique du temps : aucun état, donc rendu image par image exact.
 */
export function spring(T: number, s: number, freq = 2.2, damp = 0.32): number {
  const t = T - s;
  if (t <= 0) return 0;
  const w = 2 * Math.PI * freq, z = damp, wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t));
}
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Bruit déterministe 0..1 (hash entier). */
export function hash(n: number): number {
  let x = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/* ---------- Texte auto-ajusté (jamais tronqué) ---------- */
export type Fit = { lines: string[]; size: number; widths: number[] };
/**
 * Plus grande taille (≤ `max`) à laquelle `text` tient dans `maxW` × `maxH`, sur 1 à `maxLines`
 * lignes (coupure aux espaces, lignes équilibrées). Remplace l'ellipse : « THÉOPOLITAIN
 * LAGARDAIS TENNIS 4 » tient toujours, quitte à passer sur deux lignes ou rétrécir.
 */
export function fitText(g: Ctx2D, text: string, o: { maxW: number; maxH: number; max: number; min?: number; weight: number; family: string; lh?: number; ls?: number; maxLines?: number; italic?: boolean }): Fit {
  const lh = o.lh ?? 1, lsK = o.ls ?? 0, words = text.split(/\s+/).filter(Boolean);
  const maxLines = Math.min(o.maxLines ?? 2, Math.max(1, words.length));
  const ref = 100;
  g.font = font(o.weight, ref, o.family, o.italic);
  const wOf = (s: string) => measure(g, s, lsK * ref);
  let best: Fit = { lines: [text], size: 0, widths: [] };
  for (let n = 1; n <= maxLines; n++) {
    const lines = splitBalanced(words, n, wOf);
    const widest = Math.max(...lines.map(wOf));
    const size = Math.min(o.max, (ref * o.maxW) / widest, o.maxH / (n * lh));
    // Une ligne de plus doit valoir le coup : au moins 12 % plus gros.
    if (size > best.size * (best.lines.length < n ? 1.12 : 1)) best = { lines, size, widths: [] };
  }
  best.size = Math.max(o.min ?? 0, Math.floor(best.size));
  g.font = font(o.weight, best.size, o.family, o.italic);
  best.widths = best.lines.map((l) => measure(g, l, lsK * best.size));
  return best;
}
/** Coupe `words` en `n` lignes en minimisant la plus large (essai exhaustif, n ≤ 3). */
function splitBalanced(words: string[], n: number, wOf: (s: string) => number): string[] {
  if (n <= 1) return [words.join(' ')];
  let best: string[] = [], bestW = Infinity;
  const rec = (start: number, k: number, acc: string[]) => {
    if (k === 1) {
      const lines = [...acc, words.slice(start).join(' ')];
      const w = Math.max(...lines.map(wOf));
      if (w < bestW) {
        bestW = w;
        best = lines;
      }
      return;
    }
    for (let i = start + 1; i <= words.length - k + 1; i++) rec(i, k - 1, [...acc, words.slice(start, i).join(' ')]);
  };
  rec(0, n, []);
  return best;
}
/** Dessine un `Fit` : bloc de lignes dont le haut est `top`, aligné dans (x, w). */
export function drawFit(g: Ctx2D, f: Fit, o: { x: number; w: number; top: number; weight: number; family: string; color: string; lh?: number; ls?: number; align?: 'left' | 'center' | 'right'; italic?: boolean; stroke?: number }) {
  const lh = (o.lh ?? 1) * f.size, ft = font(o.weight, f.size, o.family, o.italic), ls = (o.ls ?? 0) * f.size;
  g.font = ft;
  f.lines.forEach((line, i) => {
    const tw = f.widths[i] ?? measure(g, line, ls);
    const al = o.align ?? 'left';
    const x = al === 'left' ? o.x : al === 'center' ? o.x + (o.w - tw) / 2 : o.x + o.w - tw;
    const y = baseline(g, ft, o.top + i * lh, lh);
    if (o.stroke) {
      g.lineWidth = o.stroke;
      g.strokeStyle = o.color;
      g.lineJoin = 'round';
      fillRun(g, line, x, y, ls, true);
    } else {
      g.fillStyle = o.color;
      fillRun(g, line, x, y, ls);
    }
  });
  return f.lines.length * lh;
}
/** Texte simple sur une ligne, centré / aligné sur `x`, ligne de base calculée depuis `top`. */
export function text(g: Ctx2D, s: string, x: number, top: number, size: number, weight: number, family: string, color: string, align: 'left' | 'center' | 'right' = 'left', ls = 0, italic = false) {
  const f = font(weight, size, family, italic);
  g.font = f;
  const w = measure(g, s, ls);
  const x0 = align === 'left' ? x : align === 'center' ? x - w / 2 : x - w;
  g.fillStyle = color;
  fillRun(g, s, x0, baseline(g, f, top, size), ls);
  return w;
}

/** Pastille dorée du stade de phase finale (texte encre `ink`), à gauche en `x` ; rend sa largeur. */
export function stagePill(g: Ctx2D, label: string, x: number, top: number, h: number, size: number, weight: number, family: string, ink: string, ls = 1) {
  g.font = font(weight, size, family);
  const w = measure(g, label, ls) + h;
  g.beginPath();
  g.roundRect(x, top, w, h, h / 2);
  g.fillStyle = GOLD;
  g.fill();
  text(g, label, x + h / 2, top + (h - size) / 2, size, weight, family, ink, 'left', ls);
  return w;
}

/* ---------- Textures ---------- */
type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;
export function makeCanvas(w: number, h: number): AnyCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  return Object.assign(document.createElement('canvas'), { width: w, height: h });
}
const tiles = new Map<string, AnyCanvas>();
/** Tuile de trame (points en quinconce) : texture « affiche imprimée ». */
export function halftoneTile(cell = 14, r = 3.2): AnyCanvas {
  const key = `ht${cell}-${r}`;
  let c = tiles.get(key);
  if (c) return c;
  c = makeCanvas(cell * 2, cell * 2);
  const g = c.getContext('2d') as Ctx2D;
  g.fillStyle = '#fff';
  for (const [x, y] of [[cell / 2, cell / 2], [cell * 1.5, cell * 1.5], [cell * 1.5, cell / 2], [cell / 2, cell * 1.5]].slice(0, 2)) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  tiles.set(key, c);
  return c;
}
/** Grain fin animé (tuile de bruit décalée à chaque image), en `overlay`. */
let noise: AnyCanvas | null = null;
export function filmGrain(g: Ctx2D, T: number, alpha = 0.09, op: GlobalCompositeOperation = 'overlay') {
  if (!noise) {
    noise = makeCanvas(256, 256);
    const ng = noise.getContext('2d') as Ctx2D, img = ng.createImageData(256, 256);
    let x = 987654321;
    for (let i = 0; i < img.data.length; i += 4) {
      x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
      const v = (x >>> 0) % 256;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    ng.putImageData(img, 0, 0);
  }
  const f = Math.floor(T * 30), gx = (f * 73) % 256, gy = (f * 151) % 256;
  g.save();
  g.globalAlpha = alpha;
  g.globalCompositeOperation = op;
  g.fillStyle = g.createPattern(noise, 'repeat')!;
  g.translate(-gx, -gy);
  g.fillRect(gx, gy, W, H);
  g.restore();
}

/* ---------- Logos ---------- */
/** Logo du club (rond aux initiales si aucun logo) : même règle que l'animation actuelle. */
export function crest(g: Ctx2D, assets: FrameAssets, kicker: string, pal: AnimPalette, x: number, y: number, size: number, onDark: boolean, family: string) {
  if (!onDark && assets.logo) return drawContain(g, assets.logo, x, y, size, size);
  if (onDark && assets.logoOnDark) return drawContain(g, assets.logoOnDark, x, y, size, size);
  g.beginPath();
  g.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  g.fillStyle = '#fff';
  g.fill();
  if (assets.logo) return drawContain(g, assets.logo, x + size * 0.13, y + size * 0.13, size * 0.74, size * 0.74);
  g.beginPath();
  g.arc(x + size / 2, y + size / 2, size * 0.42, 0, Math.PI * 2);
  g.strokeStyle = pal.red;
  g.lineWidth = Math.max(2, size * 0.03);
  g.stroke();
  const initials = kicker.split(/\s+/).filter(Boolean).slice(0, 3).map((w) => w[0]).join('');
  text(g, initials, x + size / 2, y + size * 0.3, size * 0.4, 800, family, pal.red, 'center');
}

/** Partenaires : une rangée de logos dans des pastilles blanches, révélés de gauche à droite. */
export function partnerStrip(g: Ctx2D, logos: ImageBitmap[], x: number, y: number, w: number, h: number, reveal: number, radius = 18) {
  if (!logos.length || reveal <= 0) return;
  const rows = logos.length > 5 ? 2 : 1, perRow = Math.ceil(logos.length / rows), gap = 12;
  const cw = (w - gap * (perRow - 1)) / perRow, ch = (h - gap * (rows - 1)) / rows;
  logos.forEach((img, i) => {
    const r = Math.floor(i / perRow), c = i % perRow;
    const p = ease.expoOut(clamp(reveal * (perRow + 2) - c - r * 0.5, 0, 1));
    if (p <= 0) return;
    const cx = x + c * (cw + gap), cy = y + r * (ch + gap) + (1 - p) * 30;
    g.save();
    g.globalAlpha *= p;
    g.beginPath();
    g.roundRect(cx, cy, cw, ch, radius);
    g.fillStyle = '#fff';
    g.fill();
    drawContain(g, img, cx + 10, cy + 8, cw - 20, ch - 16);
    g.restore();
  });
}

/* ---------- Icônes (jamais d'emoji : rendu identique partout, worker compris) ---------- */
export const HOUSE = 'M3 10.6 12 3l9 7.6V21a1 1 0 0 1-1 1h-5.5v-6.5h-5V22H4a1 1 0 0 1-1-1z';
export const PLANE = 'M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z';
const paths = new Map<string, Path2D>();
export function icon(g: Ctx2D, d: string, x: number, y: number, size: number, color: string) {
  let p = paths.get(d);
  if (!p) paths.set(d, (p = new Path2D(d)));
  g.save();
  g.translate(x, y);
  g.scale(size / 24, size / 24);
  g.fillStyle = color;
  g.fill(p);
  g.restore();
}
/** Balle de tennis vectorielle (jaune fluo + coutures). */
export function tennisBall(g: Ctx2D, x: number, y: number, r: number, spin = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(spin);
  const gr = g.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
  gr.addColorStop(0, '#f4ff7a');
  gr.addColorStop(0.7, '#d4e82a');
  gr.addColorStop(1, '#9fb316');
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.fillStyle = gr;
  g.fill();
  g.clip();
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.lineWidth = Math.max(1.5, r * 0.12);
  g.beginPath();
  g.arc(-r * 1.25, 0, r * 0.95, -0.9, 0.9);
  g.stroke();
  g.beginPath();
  g.arc(r * 1.25, 0, r * 0.95, Math.PI - 0.9, Math.PI + 0.9);
  g.stroke();
  g.restore();
}

/**
 * « Flou de mouvement » bon marché : dessine `draw(dt)` plusieurs fois à des instants passés,
 * de plus en plus transparents (traînée), puis l'instant courant opaque.
 */
export function motionTrail(g: Ctx2D, samples: number, span: number, draw: (dt: number) => void, strength = 0.5) {
  for (let i = samples; i >= 1; i--) {
    g.save();
    g.globalAlpha *= (strength * (samples - i + 1)) / (samples + 1) / samples * 2;
    draw(-(span * i) / samples);
    g.restore();
  }
  draw(0);
}


/**
 * Logo adverse posé sur une pastille claire (les logos de clubs sont conçus pour fond blanc) :
 * disque ou carré arrondi, logo inscrit sans déformation.
 */
export function logoPlate(g: Ctx2D, img: ImageBitmap, x: number, y: number, size: number, shape: 'disc' | 'square' = 'disc') {
  g.save();
  g.beginPath();
  if (shape === 'disc') g.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  else g.roundRect(x, y, size, size, size * 0.14);
  g.fillStyle = 'rgba(255,255,255,0.97)';
  g.fill();
  g.restore();
  const pad = size * (shape === 'disc' ? 0.17 : 0.1);
  drawContain(g, img, x + pad, y + pad, size - pad * 2, size - pad * 2);
}
