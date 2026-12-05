// Primitives de dessin Canvas 2D partagées par tous les modèles vidéo : calques d'opacité,
// ombres, formes, texte (métriques, letterSpacing, ellipse), court en perspective, dégradés,
// grain, reflet. Extraites de l'animation du programme (tournoi-classique). Sans DOM : elles
// tournent dans le worker d'export comme dans le lecteur.

export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type FrameAssets = {
  /** Logo pour fond clair (cartes, pastille du récap). */
  logo: ImageBitmap | null;
  /** Logo pour fond foncé (en-tête). Absent : le logo clair est posé dans un disque blanc. */
  logoOnDark: ImageBitmap | null;
  partners: ImageBitmap[];
  /** Images propres au sujet, décodées par URL (logos des clubs adverses des rencontres). Une URL
   *  absente (pas d'image, ou chargement échoué) : le modèle prévoit un repli, jamais d'initiales. */
  images?: Record<string, ImageBitmap>;
};

export const INK = '#1a1416';
export const RAD = Math.PI / 180;
export const LH = 1.5;

/* ---------- Canvas annexes (OffscreenCanvas si dispo : worker et page) ---------- */
type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;
function makeCanvas(w: number, h: number): AnyCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  return Object.assign(document.createElement('canvas'), { width: w, height: h });
}
const ctxOf = (c: AnyCanvas) => c.getContext('2d') as Ctx2D;

/* ---------- Grain : tuile de bruit générée une fois (PRNG déterministe) ---------- */
let grainTile: AnyCanvas | null = null;
export function grain(): AnyCanvas {
  if (grainTile) return grainTile;
  const c = makeCanvas(256, 256), g = ctxOf(c), img = g.createImageData(256, 256);
  let x = 1234567;
  for (let i = 0; i < img.data.length; i += 4) {
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    const v = (x >>> 0) % 256;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return (grainTile = c);
}

/* ---------- Opacité de groupe ----------
   En CSS, `opacity` s'applique au groupe déjà composé (fond + texte + ombre) : on le dessine
   dans un calque de la taille du canvas, posé ensuite avec l'alpha. Pile de calques réutilisés. */
const layers: AnyCanvas[] = [];
let depth = 0;
export function withAlpha(g: Ctx2D, alpha: number, draw: (g: Ctx2D) => void) {
  if (alpha <= 0.001) return;
  if (alpha >= 0.999) return draw(g);
  const { width, height } = g.canvas;
  let c = layers[depth];
  if (!c || c.width !== width || c.height !== height) c = layers[depth] = makeCanvas(width, height);
  const l = ctxOf(c);
  l.setTransform(1, 0, 0, 1, 0, 0);
  l.clearRect(0, 0, width, height);
  l.setTransform(g.getTransform());
  l.imageSmoothingQuality = 'high';
  depth++;
  try {
    draw(l);
  } finally {
    depth--;
  }
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = alpha;
  g.drawImage(c, 0, 0);
  g.restore();
}

/** Transformation CSS autour d'une origine : `translate(o) · f · translate(-o)`. */
export function around(g: Ctx2D, ox: number, oy: number, f: () => void) {
  g.translate(ox, oy);
  f();
  g.translate(-ox, -oy);
}

/** Les ombres du canvas ignorent la transformation courante : on les met à l'échelle. */
export function shadow(g: Ctx2D, color: string, blur: number, ox: number, oy: number) {
  const m = g.getTransform(), s = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
  g.shadowColor = color;
  g.shadowBlur = blur * s;
  g.shadowOffsetX = ox * s;
  g.shadowOffsetY = oy * s;
}

export function rr(g: Ctx2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
export function fillRR(g: Ctx2D, x: number, y: number, w: number, h: number, r: number, color: string | CanvasGradient) {
  g.beginPath();
  rr(g, x, y, w, h, r);
  g.fillStyle = color;
  g.fill();
}
export function clipRR(g: Ctx2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  rr(g, x, y, w, h, r);
  g.clip();
}
export function clipRect(g: Ctx2D, x: number, y: number, w: number, h: number) {
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
}

export function drawContain(g: Ctx2D, img: ImageBitmap, x: number, y: number, w: number, h: number) {
  const s = Math.min(w / img.width, h / img.height), dw = img.width * s, dh = img.height * s;
  g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

/**
 * Image qui remplit tout le cadre (photo de joueur). Le cadre doit être découpé.
 * `ay` place le recadrage vertical : 0,5 au centre, 0 colle le haut de l'image au haut du cadre.
 */
export function drawCover(g: Ctx2D, img: ImageBitmap, x: number, y: number, w: number, h: number, ay = 0.5) {
  const s = Math.max(w / img.width, h / img.height), dw = img.width * s, dh = img.height * s;
  g.drawImage(img, x + (w - dw) / 2, y + (h - dh) * ay, dw, dh);
}

/* ---------- Texte ---------- */
export const font = (weight: number, size: number, family: string, italic = false) => `${italic ? 'italic ' : ''}${weight} ${size}px ${family}`;

// Ascendante / descendante de la police, arrondies comme le fait la mise en page de Chrome :
// elles placent la ligne de base dans la boîte de ligne (demi-interlignage).
const metricsCache = new Map<string, { a: number; d: number }>();
export function metrics(g: Ctx2D, f: string) {
  let m = metricsCache.get(f);
  if (!m) {
    g.font = f;
    const t = g.measureText('Hg');
    const size = parseFloat(f.replace(/^italic /, '').split(' ')[1]);
    m = t.fontBoundingBoxAscent !== undefined
      ? { a: Math.round(t.fontBoundingBoxAscent), d: Math.round(t.fontBoundingBoxDescent) }
      : { a: Math.round(size * 0.95), d: Math.round(size * 0.25) };
    metricsCache.set(f, m);
  }
  return m;
}
/** Ligne de base d'une ligne de texte de hauteur `lh` posée en `top`. */
export function baseline(g: Ctx2D, f: string, top: number, lh: number) {
  const { a, d } = metrics(g, f);
  return top + (lh - (a + d)) / 2 + a;
}

// `letterSpacing` du canvas (Chrome 99, Firefox 115, Safari 18.4) ; sinon lettre par lettre.
// Comme en CSS, l'espacement suit chaque caractère, y compris le dernier.
const nativeLS = (g: Ctx2D) => 'letterSpacing' in g;
let lsTrailing: boolean | null = null;
export function measure(g: Ctx2D, text: string, ls = 0): number {
  if (!ls) return g.measureText(text).width;
  const n = Array.from(text).length;
  if (nativeLS(g)) {
    if (lsTrailing === null) { // la largeur mesurée compte-t-elle l'espacement après le dernier caractère ?
      const w0 = g.measureText('ab').width;
      g.letterSpacing = '10px';
      lsTrailing = Math.abs(g.measureText('ab').width - w0 - 20) < 1;
    }
    g.letterSpacing = `${ls}px`;
    const w = g.measureText(text).width;
    g.letterSpacing = '0px';
    return lsTrailing ? w : w + ls;
  }
  let w = 0;
  for (const ch of text) w += g.measureText(ch).width;
  return w + n * ls;
}
export function fillRun(g: Ctx2D, text: string, x: number, y: number, ls = 0, stroke = false) {
  if (!ls) return stroke ? g.strokeText(text, x, y) : g.fillText(text, x, y);
  if (nativeLS(g)) {
    g.letterSpacing = `${ls}px`;
    if (stroke) g.strokeText(text, x, y);
    else g.fillText(text, x, y);
    g.letterSpacing = '0px';
    return;
  }
  for (const ch of text) {
    if (stroke) g.strokeText(ch, x, y);
    else g.fillText(ch, x, y);
    x += g.measureText(ch).width + ls;
  }
}
/** `text-overflow: ellipsis` : plus long préfixe qui tient avec « … ». */
export function ellipsize(g: Ctx2D, text: string, maxW: number, ls = 0): string {
  if (measure(g, text, ls) <= maxW + 0.01) return text;
  const chars = Array.from(text), ell = measure(g, '…', ls);
  let lo = 0, hi = chars.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (measure(g, chars.slice(0, mid).join(''), ls) + ell <= maxW) lo = mid;
    else hi = mid - 1;
  }
  return chars.slice(0, lo).join('') + '…';
}

export type TextOpts = {
  text: string; f: string; lh: number; color: string; x: number; w: number; top: number;
  align?: 'left' | 'center' | 'right'; ls?: number; ell?: boolean;
};
/** Une ligne de texte dans une boîte (x, top, w, lh). Trop longue : alignée au début, comme en CSS. */
export function textLine(g: Ctx2D, o: TextOpts) {
  g.font = o.f;
  const ls = o.ls ?? 0, full = measure(g, o.text, ls), over = full > o.w + 0.01;
  const text = over && o.ell ? ellipsize(g, o.text, o.w, ls) : o.text;
  const tw = text === o.text ? full : measure(g, text, ls);
  const align = over ? 'left' : o.align ?? 'left';
  const x = align === 'left' ? o.x : align === 'center' ? o.x + (o.w - tw) / 2 : o.x + o.w - tw;
  g.fillStyle = o.color;
  fillRun(g, text, x, baseline(g, o.f, o.top, o.lh), ls);
}

/* ---------- Court de tennis en perspective (mètres → écran) ---------- */
function court(story: boolean) {
  const F = 1389, D = 5.54, HZ = story ? 680 : 250, CAMH = 3.59;
  const P = (X: number, Z: number): [number, number] => [540 + (X * F) / (Z + D), HZ + (CAMH * F) / (Z + D)];
  const L = 23.77, dW = 5.485, sW = 4.115, sv = 6.4, mid = L / 2;
  const seg = (a: [number, number], b: [number, number], net = false) => ({ a: P(...a), b: P(...b), net });
  return [
    seg([-dW, 0], [dW, 0]), seg([-dW, L], [dW, L]),
    seg([-dW, 0], [-dW, L]), seg([dW, 0], [dW, L]),
    seg([-sW, 0], [-sW, L]), seg([sW, 0], [sW, L]),
    seg([-sW, mid - sv], [sW, mid - sv]), seg([-sW, mid + sv], [sW, mid + sv]),
    seg([0, mid - sv], [0, mid + sv]),
    seg([0, 0], [0, 0.3]), seg([0, L], [0, L - 0.3]),
    seg([-dW - 0.9, mid], [dW + 0.9, mid], true),
  ];
}
export const COURTS = { story: court(true), carre: court(false) };

/** Dégradé radial elliptique (centre, rayons) remplissant le rectangle donné. */
export function ellipseGradient(g: Ctx2D, cx: number, cy: number, rx: number, ry: number, stops: [number, string][], rect: [number, number, number, number]) {
  g.save();
  g.translate(cx, cy);
  g.scale(1, ry / rx);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  g.fillStyle = gr;
  const k = rx / ry;
  g.fillRect(rect[0] - cx, (rect[1] - cy) * k, rect[2], rect[3] * k);
  g.restore();
}


// Bande de reflet qui traverse un élément (p de 0 à 1) ; boîte (x, top-20) → (x+w, top+h+20)
export function shine(g: Ctx2D, p: number, x: number, top: number, h: number, w = 90, span = 640) {
  if (p <= 0 || p >= 1) return;
  g.save();
  around(g, x + w / 2, top + h / 2, () => {
    g.translate(-w - 40 + p * (span + w + 80), 0);
    g.transform(1, 0, Math.tan(-20 * RAD), 1, 0, 0);
  });
  const gr = g.createLinearGradient(x, 0, x + w, 0);
  gr.addColorStop(0, 'rgba(255,255,255,0)');
  gr.addColorStop(0.5, 'rgba(255,255,255,0.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(x, top - 20, w, h + 40);
  g.restore();
}
