// Couleurs des visuels générés (vidéos de /medias, récap, affiches de résultat), dérivées des
// couleurs saisies dans le BO : `brand.color` (principale), `brand.color_secondary` (secondaire)
// et, à défaut, `brand.color_accent`. Calcul pur, sans DOM : tourne aussi dans le worker d'export.
//
// Règles (spec : docs/specs/VIDEO_TEMPLATES.md § Couleurs) :
//  - les FONDS gardent la vraie couleur du club ; tout TEXTE posé dessus est blanc ou encre, celui
//    des deux qui se lit le mieux, et au moins 4,5:1 (WCAG AA) — à défaut, noir pur ;
//  - la couleur du club écrite EN TEXTE (ou en trait fin) sur un fond clair ou sombre garde sa
//    teinte et sa saturation, sa luminosité bouge pas à pas jusqu'à 4,5:1 (`toneOn`) ;
//  - secondaire absente, illisible ou trop proche de la principale : l'accent des modèles est la
//    principale elle-même (`hasSecondary` faux), pas une couleur inventée.
// Les neutres (blanc, encre, papier, noirs des fonds « nuit ») ne sont pas des couleurs de marque.

export type Rgba = { r: number; g: number; b: number; a: number };
type Hsl = { h: number; s: number; l: number };

/** Encre chaude des modèles (texte foncé), `#141012`. */
export const PALETTE_INK = '#141012';
/** Repli si la principale est vide ou illisible : le rouge historique des animations. */
export const PALETTE_FALLBACK = '#c8102e';
/** WCAG AA, texte normal. */
export const AA = 4.5;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb()/rgba()`, `hsl()/hsla()` (virgules ou espaces, `/ a`). */
export function parseColor(css: string | null | undefined): Rgba | null {
  if (!css) return null;
  const s = css.trim().toLowerCase();
  let m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    let d = m[1];
    if (d.length === 3 || d.length === 4) d = d.replace(/./g, (c) => c + c);
    if (d.length !== 6 && d.length !== 8) return null;
    const n = (i: number) => parseInt(d.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: d.length === 8 ? n(6) / 255 : 1 };
  }
  m = /^(rgba?|hsla?)\(([^)]*)\)$/.exec(s);
  if (!m) return s === 'white' ? { r: 255, g: 255, b: 255, a: 1 } : s === 'black' ? { r: 0, g: 0, b: 0, a: 1 } : s === 'transparent' ? { r: 0, g: 0, b: 0, a: 0 } : null;
  const parts = m[2].replace('/', ' ').split(/[\s,]+/).filter(Boolean);
  if (parts.length < 3) return null;
  const num = (p: string, scale: number) => (p.endsWith('%') ? (parseFloat(p) / 100) * scale : parseFloat(p));
  const a = parts[3] !== undefined ? clamp01(num(parts[3], 1)) : 1;
  if (m[1].startsWith('rgb')) return { r: num(parts[0], 255), g: num(parts[1], 255), b: num(parts[2], 255), a };
  const [r, g, b] = hslToRgb({ h: parseFloat(parts[0]), s: parseFloat(parts[1]), l: parseFloat(parts[2]) });
  return { r: r * 255, g: g * 255, b: b * 255, a };
}

function rgbToHsl({ r, g, b }: Rgba): Hsl {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B), min = Math.min(R, G, B), l = (max + min) / 2, d = max - min;
  if (d === 0) return { h: 0, s: 0, l: l * 100 };
  const h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return { h: h * 60, s: (d / (1 - Math.abs(2 * l - 1))) * 100, l: l * 100 };
}

function hslToRgb({ h, s, l }: Hsl): [number, number, number] {
  const sat = clamp01(s / 100), lum = clamp01(l / 100);
  const c = (1 - Math.abs(2 * lum - 1)) * sat;
  const sector = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((sector % 2) - 1));
  const [r, g, b] = sector < 1 ? [c, x, 0] : sector < 2 ? [x, c, 0] : sector < 3 ? [0, c, x] : sector < 4 ? [0, x, c] : sector < 5 ? [x, 0, c] : [c, 0, x];
  const m = lum - c / 2;
  return [r + m, g + m, b + m];
}

const hex2 = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
const toHex = ({ r, g, b }: Rgba) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;
const hslHex = (c: Hsl) => { const [r, g, b] = hslToRgb(c); return toHex({ r: r * 255, g: g * 255, b: b * 255, a: 1 }); };

/** Luminance relative WCAG d'une couleur CSS (0 noir → 1 blanc). Couleur illisible : 0. */
export function luminance(css: string | Rgba): number {
  const c = typeof css === 'string' ? parseColor(css) : css;
  if (!c) return 0;
  const lin = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
}

/** Rapport de contraste WCAG entre deux couleurs opaques. */
export function contrast(a: string, b: string): number {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Texte lisible sur `bg` : blanc ou encre, le plus contrasté ; si aucun n'atteint 4,5:1, noir pur (ou blanc). */
export function textOn(bg: string, ink = PALETTE_INK): string {
  const w = contrast(bg, '#ffffff'), k = contrast(bg, ink);
  if (Math.max(w, k) >= AA) return w >= k ? '#ffffff' : ink;
  // Fonds de luminance moyenne (rose vif, gris moyen…) : ni le blanc ni l'encre n'atteignent 4,5:1,
  // le noir pur (contraste maximal côté sombre) passe presque toujours.
  return contrast(bg, '#000000') >= w ? '#000000' : '#ffffff';
}

/**
 * `color` réglée pour se lire sur `bg` à `min`:1 au moins : même teinte, même saturation, la
 * luminosité s'éloigne de celle du fond point par point (le pas le plus fin garde la couleur la plus
 * proche de celle du club). Déjà lisible : rendue telle quelle. Inatteignable : blanc ou encre.
 */
export function toneOn(color: string, bg: string, min = AA): string {
  const c = parseColor(color);
  if (!c) return textOn(bg);
  const hexColor = toHex(c);
  if (contrast(hexColor, bg) >= min) return hexColor;
  const base = rgbToHsl(c), up = luminance(bg) < 0.18;
  for (let l = base.l; l >= 0 && l <= 100; l += up ? 1 : -1) {
    const hx = hslHex({ ...base, l });
    if (contrast(hx, bg) >= min) return hx;
  }
  return textOn(bg);
}

/** Écart perceptif (CIE76 dans Lab) entre deux couleurs. */
export function deltaE(a: string, b: string): number {
  const lab = (css: string) => {
    const c = parseColor(css)!;
    const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const [r, g, bl] = [lin(c.r), lin(c.g), lin(c.b)];
    const x = (r * 0.4124 + g * 0.3576 + bl * 0.1805) / 0.95047, y = r * 0.2126 + g * 0.7152 + bl * 0.0722, z = (r * 0.0193 + g * 0.1192 + bl * 0.9505) / 1.08883;
    const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
  };
  const [l1, a1, b1] = lab(a), [l2, a2, b2] = lab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

/** En dessous, la secondaire est trop proche de la principale pour faire un second ton. */
export const MIN_SECONDARY_DELTA = 18;
/** Au-delà, une teinte d'accent rendue lisible n'est plus reconnaissable : repli sur la principale. */
export const MAX_TONE_SHIFT = 40;

export type ClubColorsInput = { primary?: string | null; secondary?: string | null; accent?: string | null };

export type ClubPalette = {
  /** Principale (hex), repli `PALETTE_FALLBACK`. */
  primary: string;
  /** Texte sur un aplat de principale (blanc ou encre, ≥ 4,5:1). */
  onPrimary: string;
  /** La principale écrite en texte sur blanc / papier (≥ 4,5:1). */
  primaryInk: string;
  /** La principale écrite en texte sur un fond nuit (`#141012`, ≥ 4,5:1). */
  primaryOnDark: string;
  /** La principale est claire (texte foncé dessus). */
  primaryLight: boolean;
  /** Le club a saisi une secondaire lisible et distincte de la principale. */
  hasSecondary: boolean;
  /** Couleur d'accent des modèles : la secondaire si elle existe, sinon la principale. */
  accent: string;
  onAccent: string;
  accentInk: string;
  accentOnDark: string;
  /** Accent posé en texte / trait sur un aplat de principale (≥ 4,5:1) ; sans secondaire, le texte
   *  lisible sur la principale (blanc ou encre). */
  accentOnPrimary: string;
};

/** Les couleurs du BO → la palette des visuels générés. */
export function clubPalette({ primary, secondary, accent }: ClubColorsInput): ClubPalette {
  const p = parseColor(primary ?? '') ? toHex(parseColor(primary!)!) : PALETTE_FALLBACK;
  const candidate = [secondary, accent].map((c) => (c && parseColor(c) ? toHex(parseColor(c)!) : null)).find((c) => c && deltaE(c, p) >= MIN_SECONDARY_DELTA) ?? null;
  const acc = candidate ?? p;
  const onPrimary = textOn(p);
  const primaryInk = toneOn(p, '#ffffff'), primaryOnDark = toneOn(p, PALETTE_INK);
  // Une secondaire qu'il faudrait trop dénaturer pour la lire (blanc sur blanc → gris) cède la
  // place à la principale : l'accent reste une couleur du club, pas un gris de repli.
  const faithful = (tone: string, fallback: string) => (deltaE(tone, acc) <= MAX_TONE_SHIFT ? tone : fallback);
  return {
    primary: p,
    onPrimary,
    primaryInk,
    primaryOnDark,
    primaryLight: onPrimary !== '#ffffff',
    hasSecondary: !!candidate,
    accent: acc,
    onAccent: textOn(acc),
    accentInk: faithful(toneOn(acc, '#ffffff'), primaryInk),
    accentOnDark: faithful(toneOn(acc, PALETTE_INK), primaryOnDark),
    accentOnPrimary: candidate ? faithful(toneOn(candidate, p), onPrimary) : onPrimary,
  };
}

/** `css` avec l'opacité `a` (rgba), quelle que soit sa notation d'origine. */
export function withAlpha(css: string, a: number): string {
  const c = parseColor(css);
  if (!c) return css;
  return `rgba(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)},${Math.round(a * c.a * 1000) / 1000})`;
}

/** Même teinte que `css`, saturation plafonnée à la sienne, luminosité `l` (0–100), en hex. */
export function shade(css: string, l: number, s?: number): string {
  const c = parseColor(css);
  if (!c) return css;
  const base = rgbToHsl(c);
  return hslHex({ h: base.h, s: Math.min(s ?? base.s, base.s), l });
}

/** Une teinte sombre de `css` sur laquelle le blanc se lit à `min`:1 au moins (fonds « nuit »). */
export function darkOf(css: string, l: number, s: number, min = 7): string {
  const c = parseColor(css);
  if (!c) return css;
  const base = rgbToHsl(c);
  let cur = { h: base.h, s: Math.min(s, base.s), l };
  while (cur.l > 0 && contrast(hslHex(cur), '#ffffff') < min) cur = { ...cur, l: cur.l - 1 };
  return hslHex(cur);
}
