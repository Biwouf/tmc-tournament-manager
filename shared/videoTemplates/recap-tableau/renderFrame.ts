// Rendu Canvas 2D du récap « Tableau d'affichage » : panneau anthracite à trame de points, en-tête
// ambre, colonnes ÉQUIPE / ADVERSAIRE / SCORE, palettes qui défilent (lettres aléatoires
// déterministes) avant de se fixer, tuiles de score fendues, voyant du résultat. Fonction pure de `T`.
import type { AnimPalette } from '../_kit/palette';
import { BIG_SHOULDERS, PLEX_MONO } from '../_kit/fonts';
import { clamp } from '../_kit/motion';
import { type Ctx2D, type FrameAssets } from '../_kit/draw';
import type { RecapResult, RecapTexts } from '../types';
import { crest, drawFit, ease, filmGrain, fitText, hash, logoPlate, prog, text, type Fit } from '../_kit/fx';
import { GOLD, opponentLogo } from '../_kit/rencontres';
import { partnerPlates } from '../_kit/partners';
import { countsAt, pageAt, pageLabel, partnersReveal, rowState, rowSubline, rowTop, type RecapPage, type RecapTimeline } from '../_kit/recap';

const BOARD = '#0d0f11';
const TILE = '#1b1e21';
const DIM = 'rgba(255,255,255,0.5)';
type Ctx = { tl: RecapTimeline; T: number; pal: AnimPalette; texts: RecapTexts; assets: FrameAssets };

const GLYPHS = 'ABCDEFGHIJKLMNOPRSTUVXYZ0123456789';
/** Texte « palettes » : chaque lettre défile puis se fixe, de gauche à droite, avant `settle`. */
function flap(s: string, T: number, settle: number, seed: number, span = 0.55) {
  if (T >= settle) return s;
  if (T < settle - span) return '';
  return Array.from(s).map((ch, i) => (ch === ' ' || T >= settle - span + (i / Math.max(1, s.length)) * span ? ch
    : GLYPHS[Math.floor(hash(seed * 131 + i * 7 + Math.floor(T * 30)) * GLYPHS.length)])).join('');
}
const flapFit = (f: Fit, T: number, settle: number, seed: number): Fit => (T >= settle ? f : { ...f, lines: f.lines.map((l, k) => flap(l, T, settle, seed + k * 17)), widths: [] });

function background(g: Ctx2D, { tl, T, pal }: Ctx) {
  const { W, H } = tl;
  g.fillStyle = '#060708';
  g.fillRect(0, 0, W, H);
  const gr = g.createRadialGradient(W / 2, H * 0.35, 0, W / 2, H * 0.35, H * 0.8);
  gr.addColorStop(0, pal.redA(0.16));
  gr.addColorStop(1, pal.redA(0));
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  // Trame de points du panneau, éclairée par une lumière qui glisse lentement
  g.save();
  const lx = (T * 60) % (W + 600) - 300;
  for (let y = 12; y < H; y += 24) {
    for (let x = 12; x < W; x += 24) {
      const d = Math.abs(x - lx) / 400;
      g.fillStyle = `rgba(255,255,255,${0.035 + 0.03 * Math.max(0, 1 - d)})`;
      g.fillRect(x, y, 3, 3);
    }
  }
  g.restore();
}

/** Tuile fendue (palette) : fond, moitié haute un peu plus claire, fente au milieu. */
function tile(g: Ctx2D, x: number, y: number, w: number, h: number, flip = 0) {
  g.save();
  g.beginPath();
  g.roundRect(x, y, w, h, 8);
  g.fillStyle = TILE;
  g.fill();
  g.clip();
  g.fillStyle = 'rgba(255,255,255,0.045)';
  g.fillRect(x, y, w, h / 2);
  if (flip > 0 && flip < 1) {
    // Palette en train de tomber : bande sombre qui balaie la moitié haute
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.fillRect(x, y + (h / 2) * flip, w, h / 2 * (1 - flip));
  }
  g.restore();
  g.fillStyle = '#000';
  g.fillRect(x, y + h / 2 - 1.5, w, 3);
}

function header(g: Ctx2D, c: Ctx, page: RecapPage) {
  const { tl, T, texts, assets, pal } = c;
  const L = page.layout, top = L.headTop;
  const p = tl.still ? 1 : prog(T, 0.05, 0.5, ease.expoOut);
  g.save();
  g.globalAlpha = p;
  crest(g, assets, texts.kicker, pal, L.x, top, 70, true, BIG_SHOULDERS);
  const kf = fitText(g, texts.kicker, { maxW: L.w - 90 - 120, maxH: 30, max: 26, min: 15, weight: 500, family: PLEX_MONO, maxLines: 1, ls: 0.14 });
  drawFit(g, kf, { x: L.x + 90, w: L.w, top: top + 4, weight: 500, family: PLEX_MONO, color: DIM, ls: 0.14 });
  const settle = tl.still ? 0 : 1.0;
  const tf = fitText(g, 'TABLEAU DES RÉSULTATS', { maxW: L.w - 90, maxH: 40, max: 36, min: 20, weight: 700, family: PLEX_MONO, maxLines: 1, ls: 0.08 });
  drawFit(g, flapFit(tf, T, settle, 3), { x: L.x + 90, w: L.w, top: top + 36, weight: 700, family: PLEX_MONO, color: pal.accentOnDark, ls: 0.08 });
  const pl = pageLabel(tl, page);
  if (pl) text(g, pl.replace(' / ', '/'), L.x + L.w, top + 4, 26, 700, PLEX_MONO, DIM, 'right', 1);
  g.restore();
  // Ligne date + bilan en tuiles
  const y = top + 104, th = tl.format === 'story' ? 96 : 86;
  const dp = tl.still ? 1 : prog(T, 0.3, 0.5, ease.expoOut);
  g.save();
  g.globalAlpha = dp;
  const dateW = L.w * 0.5;
  tile(g, L.x, y, dateW, th);
  const df = fitText(g, texts.dateLabel, { maxW: dateW - 40, maxH: th * 0.6, max: th * 0.48, min: 18, weight: 700, family: PLEX_MONO, maxLines: 1 });
  drawFit(g, flapFit(df, T, tl.still ? 0 : 1.1, 7), { x: L.x, w: dateW, top: y + (th - df.size) / 2 - 2, weight: 700, family: PLEX_MONO, color: '#fff', align: 'center' });
  const counts = countsAt(tl, T);
  const ks: RecapResult[] = ['V', 'N', 'D'];
  const cw = (L.w - dateW - 16 - 16) / 3;
  ks.forEach((k, i) => {
    const x = L.x + dateW + 16 + i * (cw + 8);
    tile(g, x, y, cw, th);
    g.fillStyle = k === 'V' ? pal.primaryOnDark : k === 'N' ? GOLD : '#596069';
    g.beginPath();
    g.arc(x + 22, y + 22, 7, 0, Math.PI * 2);
    g.fill();
    text(g, String(counts[k]).padStart(2, '0'), x + cw / 2 + 10, y + th * 0.16, th * 0.52, 700, PLEX_MONO, '#fff', 'center');
    text(g, k === 'V' ? 'VICT.' : k === 'N' ? 'NULS' : 'DÉF.', x + cw / 2 + 10, y + th * 0.72, th * 0.15, 500, PLEX_MONO, DIM, 'center', 1.5);
  });
  g.restore();
  // Têtes de colonnes
  const hy = rowTop(L, 0, page.rows.length) - 30;
  g.save();
  g.globalAlpha = dp;
  const col = columns(L.x, L.w, L.rowH);
  text(g, 'ÉQUIPE', col.team, hy, 17, 500, PLEX_MONO, DIM, 'left', 2);
  text(g, 'ADVERSAIRE', col.opp, hy, 17, 500, PLEX_MONO, DIM, 'left', 2);
  text(g, 'SCORE', col.score + col.scoreW / 2, hy, 17, 500, PLEX_MONO, DIM, 'center', 2);
  g.restore();
}

function columns(x: number, w: number, h: number) {
  const lamp = 26, teamW = Math.min(240, w * 0.25), scoreW = Math.min(230, h * 1.7);
  return { lamp: x + 16, team: x + 16 + lamp + 16, teamW, opp: x + 16 + lamp + 16 + teamW + 16, score: x + w - 14 - scoreW, scoreW };
}

function rows(g: Ctx2D, c: Ctx, page: RecapPage) {
  const { tl, T, pal, assets } = c;
  const L = page.layout, n = page.rows.length;
  page.rows.forEach((r, i) => {
    const st = rowState(tl, page, i, T, 0.4);
    if (st.enter <= 0 || st.exit >= 1) return;
    const y = rowTop(L, i, n), h = L.rowH, col = columns(L.x, L.w, h);
    const at = tl.still ? -10 : page.rowAt[i], sc = tl.still ? -10 : page.scoreAt[i];
    const pout = st.exit;
    g.save();
    g.globalAlpha *= clamp(st.enter * 2, 0, 1) * (1 - ease.expoIn(pout));
    // Rangée du panneau
    g.beginPath();
    g.roundRect(L.x, y, L.w, h, 12);
    g.fillStyle = BOARD;
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.07)';
    g.lineWidth = 1.5;
    g.stroke();
    // Voyant : éteint, puis s'allume à la chute du score
    const on = st.landed >= 0 ? clamp(st.landed / 0.15, 0, 1) : 0;
    // Voyants : victoire dans la couleur du club (lisible sur le noir), nul en or, défaite éteinte.
    const lc = r.result === 'V' ? pal.primaryOnDark : r.result === 'N' ? GOLD : '#596069';
    g.fillStyle = '#25292d';
    g.beginPath();
    g.roundRect(col.lamp, y + 14, 26, h - 28, 6);
    g.fill();
    if (on > 0) {
      g.save();
      g.globalAlpha *= on;
      g.shadowColor = lc;
      g.shadowBlur = r.result === 'D' ? 0 : 24;
      g.fillStyle = lc;
      g.beginPath();
      g.roundRect(col.lamp, y + 14, 26, h - 28, 6);
      g.fill();
      g.restore();
      text(g, r.result, col.lamp + 13, y + h / 2 - 11, 22, 700, PLEX_MONO, pal.textOn(lc), 'center');
    }
    // Équipe : « ÉQ. 2 » en palettes, sous-ligne catégorie
    const tf = fitText(g, r.team, { maxW: col.teamW, maxH: h * 0.36, max: h * 0.3, min: 18, weight: 700, family: PLEX_MONO, maxLines: 1 });
    drawFit(g, flapFit(tf, T, at + 0.35, i * 11), { x: col.team, w: col.teamW, top: y + h * 0.18, weight: 700, family: PLEX_MONO, color: pal.accentOnDark });
    const sub = rowSubline(r).toLocaleUpperCase('fr-FR');
    if (sub) {
      const sf = fitText(g, sub, { maxW: col.teamW, maxH: h * 0.32, max: h * 0.13, min: 11, weight: 500, family: PLEX_MONO, maxLines: 2, lh: 1.15 });
      drawFit(g, sf, { x: col.team, w: col.teamW, top: y + h * 0.18 + tf.size + 6, weight: 500, family: PLEX_MONO, color: DIM, lh: 1.15 });
    }
    // Adversaire : logo sur pastille carrée si connu, nom en palettes
    let ox = col.opp;
    const logo = opponentLogo(r, assets.images);
    const ls = Math.min(h - 36, 70);
    if (logo) {
      g.save();
      g.globalAlpha *= clamp((T - at - 0.2) / 0.3, 0, 1);
      logoPlate(g, logo, ox, y + (h - ls) / 2, ls, 'square');
      g.restore();
      ox += ls + 14;
    }
    const ow = col.score - ox - 16;
    const meta = [r.home ? 'DOM.' : 'EXT.', r.stage ?? ''].filter(Boolean).join(' · ');
    text(g, meta, ox, y + h * 0.15, Math.min(17, h * 0.13), 500, PLEX_MONO, r.stage ? GOLD : DIM, 'left', 1.5);
    const of = fitText(g, r.oppFull, { maxW: ow, maxH: h * 0.52, max: h * 0.24, min: 13, weight: 700, family: PLEX_MONO, maxLines: 2, lh: 1.08 });
    drawFit(g, flapFit(of, T, at + 0.55, i * 29 + 5), { x: ox, w: ow, top: y + h * 0.15 + Math.min(17, h * 0.13) + 8, weight: 700, family: PLEX_MONO, color: '#fff', lh: 1.08 });
    // Score : deux tuiles fendues et un tiret
    const tw = (col.scoreW - 30) / 2, th = h - 24, ty = y + 12;
    const flip = (k: number) => (tl.still ? 0 : clamp((T - (sc - 0.2 + k * 0.06)) / 0.2, 0, 1));
    [[st.club, 0], [st.opp, 1]].forEach(([v, k]) => {
      const x = col.score + k * (tw + 30);
      tile(g, x, ty, tw, th, flip(k) < 1 ? flip(k) : 0);
      const ds = Math.min(th * 0.8, tw * 1.2);
      text(g, String(v), x + tw / 2, ty + (th - ds) / 2, ds, 700, PLEX_MONO, k === 0 && st.landed >= 0 && r.result === 'V' ? pal.accentOnDark : '#fff', 'center');
      g.fillStyle = 'rgba(0,0,0,0.85)';
      g.fillRect(x, ty + th / 2 - 1.5, tw, 3);
    });
    text(g, '–', col.score + tw + 15, ty + th / 2 - Math.min(th * 0.6, 60) / 2, Math.min(th * 0.6, 60), 700, PLEX_MONO, DIM, 'center');
    if (r.wo) text(g, 'WO', col.score + col.scoreW, y + 2, 13, 700, PLEX_MONO, GOLD, 'right', 1);
    g.restore();
  });
}

export function renderRecapTableauFrame(g: Ctx2D, tl: RecapTimeline, T: number, pal: AnimPalette, texts: RecapTexts, assets: FrameAssets) {
  const c: Ctx = { tl, T, pal, texts, assets };
  const page = pageAt(tl, T);
  background(g, c);
  header(g, c, page);
  rows(g, c, page);
  const L = page.layout;
  if (L.partnersH && assets.partners.length) partnerPlates(g, assets.partners, L.x, L.partnersTop, L.w, L.partnersH, partnersReveal(tl, T), { radius: 8, gap: 12 });
  filmGrain(g, T, 0.05);
}
