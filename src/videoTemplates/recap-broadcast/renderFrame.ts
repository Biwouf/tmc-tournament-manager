// Rendu Canvas 2D du récap « Broadcast TV » : fond sombre (grille, court en profondeur, balayages
// de lumière), pastille « RÉSULTATS » façon logo de chaîne, bilan tabulaire, un bandeau de verre
// dépoli par rencontre (liseré couleur du résultat, score en IBM Plex Mono). Fonction pure de `T`.
import type { AnimPalette } from '../_kit/palette';
import { BIG_SHOULDERS, INSTRUMENT, PLEX_MONO } from '../_kit/fonts';
import { clamp } from '../_kit/motion';
import { COURTS, type Ctx2D, type FrameAssets } from '../_kit/draw';
import { shade, withAlpha } from '../../../shared/clubPalette.ts';
import type { RecapResult, RecapTexts } from '../types';
import { HOUSE, PLANE, crest, drawFit, ease, filmGrain, fitText, icon, logoPlate, makeCanvas, prog, stagePill, text } from '../_kit/fx';
import { GOLD, opponentLogo } from '../_kit/rencontres';
import { partnerPlates } from '../_kit/partners';
import { countsAt, pageAt, pageLabel, partnersReveal, rowState, rowSubline, rowTop, type RecapPage, type RecapTimeline } from '../_kit/recap';

type Ctx = { tl: RecapTimeline; T: number; pal: AnimPalette; texts: RecapTexts; assets: FrameAssets };
const linexpo = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 0.3 * t + 0.7 * ease.expoOut(t));
const DIM = 'rgba(255,255,255,0.62)';
const LOSS = '#8e8b90';
/** Victoire : l'accent du club lisible sur le verre sombre (secondaire, sinon principale). */
const accentOf = (r: RecapResult, pal: AnimPalette) => (r === 'V' ? pal.accentOnDark : r === 'N' ? GOLD : LOSS);
/** Noirs « nuit » teintés de la principale (verre sombre, plus de bleu acier figé). */
const night = (pal: AnimPalette, l = 5) => shade(pal.red, l, 40);

function background(g: Ctx2D, { tl, T, pal }: Pick<Ctx, 'tl' | 'T' | 'pal'>) {
  const { W, H } = tl;
  const base = g.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, night(pal, 3));
  base.addColorStop(0.5, night(pal, 6));
  base.addColorStop(1, night(pal, 4));
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);
  let gr = g.createRadialGradient(-80, H - 120, 0, -80, H - 120, 1200);
  gr.addColorStop(0, pal.redA(0.34));
  gr.addColorStop(1, pal.redA(0));
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  gr = g.createRadialGradient(W + 20, 260, 0, W + 20, 260, 900);
  gr.addColorStop(0, pal.accentA(0.16));
  gr.addColorStop(1, pal.accentA(0));
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  g.save();
  g.strokeStyle = 'rgba(255,255,255,0.04)';
  g.lineWidth = 1;
  g.beginPath();
  const oy = (T * 8) % 60;
  for (let x = 0; x <= W; x += 60) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); }
  for (let y = -60; y <= H; y += 60) { g.moveTo(0, y + oy + 0.5); g.lineTo(W, y + oy + 0.5); }
  g.stroke();
  g.restore();
  g.save();
  g.strokeStyle = '#fff';
  g.lineCap = 'round';
  const dy = H - 1400;
  COURTS.story.forEach((l) => {
    g.globalAlpha = l.net ? 0.09 : 0.06;
    g.lineWidth = l.net ? 4 : 2;
    g.beginPath();
    g.moveTo(l.a[0], l.a[1] + dy);
    g.lineTo(l.b[0], l.b[1] + dy);
    g.stroke();
  });
  g.restore();
  g.save();
  g.globalCompositeOperation = 'screen';
  for (let k = 0; k < 2; k++) {
    const x = ((T * (95 + k * 45) + k * 820) % 2700) - 800;
    g.save();
    g.translate(x, H / 2);
    g.transform(1, 0, -0.34, 1, 0, 0);
    const lg = g.createLinearGradient(-260, 0, 260, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.5, `rgba(255,255,255,${k ? 0.045 : 0.065})`);
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg;
    g.fillRect(-260, -1100, 520, 2200);
    g.restore();
  }
  g.restore();
  const v = g.createRadialGradient(W / 2, H / 2, 380, W / 2, H / 2, 1280);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.6)');
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
}

let frost: ReturnType<typeof makeCanvas> | null = null;
let frostKey = '';
function frostLayer(c: Ctx) {
  const { W, H } = c.tl;
  if (!frost || frost.height !== H / 4) frost = makeCanvas(W / 4, H / 4);
  const key = `${c.T}|${c.pal.red}|${c.pal.accent}|${H}`;
  if (key !== frostKey) {
    const fg = frost.getContext('2d') as Ctx2D;
    fg.setTransform(0.25, 0, 0, 0.25, 0, 0);
    background(fg, c);
    frostKey = key;
  }
  return frost;
}
function chamfer(g: Ctx2D, x: number, y: number, w: number, h: number, cut: number) {
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + w - cut, y);
  g.lineTo(x + w, y + cut);
  g.lineTo(x + w, y + h);
  g.lineTo(x + cut, y + h);
  g.lineTo(x, y + h - cut);
  g.closePath();
}
function glass(g: Ctx2D, c: Ctx, x: number, y: number, w: number, h: number, cut = 20, tint = 0.5) {
  g.save();
  chamfer(g, x, y, w, h, cut);
  g.clip();
  g.drawImage(frostLayer(c), 0, 0, c.tl.W, c.tl.H);
  g.fillStyle = withAlpha(night(c.pal), tint);
  g.fillRect(x, y, w, h);
  const lg = g.createLinearGradient(x, y, x + w * 0.4, y + h);
  lg.addColorStop(0, 'rgba(255,255,255,0.13)');
  lg.addColorStop(0.45, 'rgba(255,255,255,0.03)');
  lg.addColorStop(1, 'rgba(255,255,255,0.07)');
  g.fillStyle = lg;
  g.fillRect(x, y, w, h);
  g.restore();
  chamfer(g, x, y, w, h, cut);
  g.strokeStyle = 'rgba(255,255,255,0.2)';
  g.lineWidth = 1.5;
  g.stroke();
}
function glint(g: Ctx2D, p: number, x: number, y: number, w: number, h: number, strength = 0.28) {
  if (p <= 0 || p >= 1) return;
  const cx = x - 160 + (w + 320) * ease.sineInOut(p);
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.translate(cx, y + h / 2);
  g.transform(1, 0, -0.45, 1, 0, 0);
  const lg = g.createLinearGradient(-90, 0, 90, 0);
  lg.addColorStop(0, 'rgba(255,255,255,0)');
  lg.addColorStop(0.5, `rgba(255,255,255,${strength})`);
  lg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = lg;
  g.fillRect(-90, -h, 180, h * 2);
  g.restore();
}

/* ---------- En-tête : pastille chaîne, titre, bilan tabulaire ---------- */
function header(g: Ctx2D, c: Ctx, page: RecapPage) {
  const { tl, T, texts, assets, pal } = c;
  const L = page.layout, top = L.headTop;
  const p1 = tl.still ? 1 : prog(T, 0.1, 0.6, linexpo);
  // Pastille : écusson, « RÉSULTATS » rouge, dates sur fond sombre
  g.save();
  g.globalAlpha = clamp(p1 * 2, 0, 1);
  crest(g, assets, texts.kicker, pal, L.x, top, 60, true, BIG_SHOULDERS);
  g.beginPath();
  g.rect(L.x + 72, top + 6, (L.w - 72) * p1, 48);
  g.clip();
  g.font = `700 24px ${PLEX_MONO}`;
  const tw = text(g, 'RÉSULTATS', L.x + 90, top + 17, 24, 700, PLEX_MONO, pal.onPrimary, 'left', 2) + 36;
  g.globalCompositeOperation = 'destination-over';
  g.fillStyle = pal.red;
  g.fillRect(L.x + 72, top + 6, tw, 48);
  g.globalCompositeOperation = 'source-over';
  const dw = text(g, texts.dateLabel, L.x + 72 + tw + 18, top + 17, 24, 700, PLEX_MONO, '#fff', 'left', 1.5) + 36;
  g.globalCompositeOperation = 'destination-over';
  g.fillStyle = 'rgba(255,255,255,0.1)';
  g.fillRect(L.x + 72 + tw, top + 6, dw, 48);
  g.restore();
  const pl = pageLabel(tl, page);
  if (pl) text(g, pl.replace(' / ', '/'), L.x + L.w, top + 17, 26, 700, PLEX_MONO, DIM, 'right', 1);

  // Titre : nom du club (auto-ajusté) au-dessus de « LE WEEK-END »
  const p2 = tl.still ? 1 : prog(T, 0.3, 0.7, linexpo);
  const ty = top + 84;
  g.save();
  g.beginPath();
  g.rect(L.x - 10, ty - 4, L.w + 20, 150);
  g.clip();
  g.translate(0, (1 - p2) * 120);
  const kf = fitText(g, texts.kicker, { maxW: L.w, maxH: 30, max: 26, min: 16, weight: 500, family: PLEX_MONO, maxLines: 1, ls: 0.16 });
  drawFit(g, kf, { x: L.x, w: L.w, top: ty, weight: 500, family: PLEX_MONO, color: DIM, ls: 0.16 });
  const big = tl.format === 'story' ? 104 : 96;
  const tf = fitText(g, 'LE WEEK-END', { maxW: L.w * 0.62, maxH: big, max: big, weight: 800, family: BIG_SHOULDERS, maxLines: 1 });
  drawFit(g, tf, { x: L.x, w: L.w, top: ty + 36, weight: 800, family: BIG_SHOULDERS, color: '#fff' });
  g.restore();

  // Bilan tabulaire à droite du titre : V / N / D
  const counts = countsAt(tl, T);
  const cells: RecapResult[] = ['V', 'N', 'D'];
  const cw = 96, ch = 104, gx = L.x + L.w - cells.length * cw - (cells.length - 1) * 8, gy = ty + 30;
  cells.forEach((k, i) => {
    const p = tl.still ? 1 : prog(T, 0.55 + i * 0.1, 0.5, linexpo);
    if (p <= 0) return;
    const x = gx + i * (cw + 8);
    g.save();
    g.globalAlpha = p;
    glass(g, c, x, gy, cw, ch, 14, 0.55);
    g.fillStyle = accentOf(k, pal);
    g.fillRect(x, gy, cw, 5);
    text(g, String(counts[k]).padStart(2, '0'), x + cw / 2, gy + 16, 50, 700, PLEX_MONO, '#fff', 'center');
    text(g, k === 'V' ? 'VICT.' : k === 'N' ? 'NULS' : 'DÉF.', x + cw / 2, gy + 74, 17, 500, PLEX_MONO, DIM, 'center', 1.5);
    g.restore();
  });
}

function rows(g: Ctx2D, c: Ctx, page: RecapPage) {
  const { tl, T, pal, assets } = c;
  const L = page.layout, n = page.rows.length;
  page.rows.forEach((r, i) => {
    const st = rowState(tl, page, i, T, 0.7);
    if (st.enter <= 0 || st.exit >= 1) return;
    const top = rowTop(L, i, n), h = L.rowH, x = L.x, w = L.w;
    const pin = linexpo(st.enter), pout = ease.expoIn(st.exit);
    g.save();
    // Bandeau qui s'ouvre de gauche à droite, se referme vers la droite à la sortie
    g.beginPath();
    g.rect(x - 2 + w * pout, top - 2, (w + 4) * pin * (1 - pout), h + 4);
    g.clip();
    glass(g, c, x, top, w, h, 18, 0.48);
    const acc = accentOf(r.result, pal);
    const landed = st.landed >= 0;
    g.fillStyle = landed ? acc : 'rgba(255,255,255,0.25)';
    g.fillRect(x, top, 7, h - 18);
    // Numéro
    text(g, String(page.first + i + 1).padStart(2, '0'), x + 26, top + h / 2 - 12, 22, 500, PLEX_MONO, DIM, 'left');
    // Équipe
    const tx = x + 72, teamW = Math.min(230, w * 0.24);
    const tf = fitText(g, r.team, { maxW: teamW, maxH: h * 0.4, max: h * 0.36, min: 20, weight: 800, family: BIG_SHOULDERS, maxLines: 1 });
    drawFit(g, tf, { x: tx, w: teamW, top: top + h * 0.17, weight: 800, family: BIG_SHOULDERS, color: '#fff' });
    const sub = rowSubline(r).toLocaleUpperCase('fr-FR');
    if (sub) {
      const sf = fitText(g, sub, { maxW: teamW, maxH: h * 0.3, max: h * 0.13, min: 11, weight: 500, family: PLEX_MONO, maxLines: 2, lh: 1.15, ls: 0.04 });
      drawFit(g, sf, { x: tx, w: teamW, top: top + h * 0.17 + tf.size + 6, weight: 500, family: PLEX_MONO, color: DIM, lh: 1.15, ls: 0.04 });
    }
    // Score à droite : boîte tabulaire, lettre du résultat
    const sw = Math.min(200, h * 1.45), sx = x + w - sw - 16, sy = top + 14, sh = h - 28;
    g.fillStyle = 'rgba(255,255,255,0.08)';
    g.fillRect(sx, sy, sw, sh);
    const sf = fitText(g, `${st.club}-${st.opp}`, { maxW: sw - 70, maxH: sh * 0.7, max: sh * 0.62, weight: 700, family: PLEX_MONO, maxLines: 1 });
    drawFit(g, sf, { x: sx + 12, w: sw - 64, top: sy + (sh - sf.size) / 2, weight: 700, family: PLEX_MONO, color: '#fff', align: 'center' });
    const lw = 44;
    g.fillStyle = landed ? acc : 'rgba(255,255,255,0.15)';
    g.fillRect(sx + sw - lw, sy, lw, sh);
    if (landed) text(g, r.result, sx + sw - lw / 2, sy + sh / 2 - 15, 30, 700, PLEX_MONO, pal.textOn(acc), 'center');
    if (r.wo) text(g, 'WO', sx + 8, sy + 6, 14, 700, PLEX_MONO, GOLD, 'left', 1);
    // Adversaire
    let ox = tx + teamW + 18;
    const logo = opponentLogo(r, assets.images);
    const ls = Math.min(h - 34, 76);
    if (logo) {
      logoPlate(g, logo, ox, top + (h - ls) / 2, ls, 'square');
      ox += ls + 16;
    }
    const ow = sx - ox - 16, lh = Math.min(20, h * 0.15);
    icon(g, r.home ? HOUSE : PLANE, ox, top + h * 0.16, lh, DIM);
    let lx = ox + lh + 8;
    lx += text(g, r.home ? 'DOMICILE' : 'EXTÉRIEUR', lx, top + h * 0.16 + 2, lh * 0.8, 500, PLEX_MONO, DIM, 'left', 1.5) + 12;
    if (r.stage) stagePill(g, r.stage, lx, top + h * 0.15, lh + 4, lh * 0.66, 700, INSTRUMENT, '#141012');
    const of = fitText(g, r.oppFull, { maxW: ow, maxH: h * 0.54, max: h * 0.32, min: 15, weight: 800, family: BIG_SHOULDERS, maxLines: 2, lh: 0.95 });
    drawFit(g, of, { x: ox, w: ow, top: top + h * 0.16 + lh + 8, weight: 800, family: BIG_SHOULDERS, color: '#fff', lh: 0.95 });
    // Reflet au moment où le score tombe
    if (!tl.still && landed && st.landed < 0.7) glint(g, st.landed / 0.7, x, top, w, h);
    g.restore();
  });
}

export function renderRecapBroadcastFrame(g: Ctx2D, tl: RecapTimeline, T: number, pal: AnimPalette, texts: RecapTexts, assets: FrameAssets) {
  const c: Ctx = { tl, T, pal, texts, assets };
  const page = pageAt(tl, T);
  background(g, c);
  header(g, c, page);
  rows(g, c, page);
  const L = page.layout;
  if (!tl.still && T > tl.outro.s) {
    const p = prog(T, tl.outro.s, tl.outro.e - tl.outro.s);
    const top = rowTop(L, 0, page.rows.length), bottom = rowTop(L, page.rows.length - 1, page.rows.length) + L.rowH;
    g.save();
    g.beginPath();
    g.rect(L.x, top, L.w, bottom - top);
    g.clip();
    glint(g, p, L.x, top, L.w, bottom - top, 0.16);
    g.restore();
  }
  if (L.partnersH && assets.partners.length) partnerPlates(g, assets.partners, L.x, L.partnersTop, L.w, L.partnersH, partnersReveal(tl, T), { radius: 6, gap: 12 });
  filmGrain(g, T, 0.05);
}
