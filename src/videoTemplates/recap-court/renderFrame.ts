// Rendu Canvas 2D du récap « Court » : court de tennis couleur du club vu de derrière la ligne de
// fond, caméra qui avance très lentement, en-tête blanc sur voile sombre, carte blanche arrondie
// qui se pose (une ligne par rencontre, pastille ronde du résultat, score en pilule).
import type { AnimPalette } from '../_kit/palette';
import { MANROPE, PROMPT } from '../_kit/fonts';
import { clamp } from '../_kit/motion';
import { font, measure, type Ctx2D, type FrameAssets } from '../_kit/draw';
import type { RecapResult, RecapTexts } from '../types';
import { HOUSE, PLANE, crest, drawFit, ease, filmGrain, fitText, icon, lerp, logoPlate, prog, spring, stagePill, text } from '../_kit/fx';
import { GOLD, opponentLogo } from '../_kit/rencontres';
import { partnerPlates } from '../_kit/partners';
import { countsAt, pageAt, pageLabel, partnersReveal, rowState, rowSubline, rowTop, type RecapPage, type RecapTimeline } from '../_kit/recap';

const INK = '#141012';
const GREY = 'rgba(20,16,18,0.55)';
type Ctx = { tl: RecapTimeline; T: number; pal: AnimPalette; texts: RecapTexts; assets: FrameAssets };

/* ---------- Court en perspective (mètres → écran), caméra en lent travelling avant ---------- */
function court(g: Ctx2D, { tl, T, pal }: Ctx) {
  const { W, H } = tl;
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#07090c');
  sky.addColorStop(0.5, pal.dark);
  sky.addColorStop(1, '#07090c');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  const u = tl.still ? 1 : clamp(T / Math.max(1, tl.total), 0, 1);
  const D = lerp(4.6, 3.8, ease.sineInOut(u)), F = H * 0.78, HZ = H * 0.02, CAMH = 5.5;
  const P = (X: number, Z: number): [number, number] => [W / 2 + (X * F) / (Z + D), HZ + (CAMH * F) / (Z + D)];
  const poly = (pts: [number, number][], color: string) => {
    g.beginPath();
    pts.forEach(([X, Z], i) => { const [x, y] = P(X, Z); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    g.closePath();
    g.fillStyle = color;
    g.fill();
  };
  const L = 23.77, dW = 5.485, sW = 4.115, sv = 6.4, mid = L / 2;
  poly([[-12, -3], [12, -3], [12, L + 8], [-12, L + 8]], pal.shadeA(1, 22));
  // Principale claire : assombrie (même teinte) pour que les lignes blanches s'y lisent à 3:1.
  poly([[-dW, 0], [dW, 0], [dW, L], [-dW, L]], pal.primaryLight ? pal.toneOn(pal.red, '#ffffff', 3) : pal.red);
  const halo = g.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, H * 0.7);
  halo.addColorStop(0, pal.lightA(0.18));
  halo.addColorStop(1, pal.lightA(0));
  g.fillStyle = halo;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineCap = 'round';
  const seg = (a: [number, number], b: [number, number]) => {
    const [x1, y1] = P(...a), [x2, y2] = P(...b);
    g.lineWidth = Math.max(1.5, (0.07 * F) / (Math.min(a[1], b[1]) + D));
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
  };
  [[[-dW, 0], [dW, 0]], [[-dW, L], [dW, L]], [[-dW, 0], [-dW, L]], [[dW, 0], [dW, L]], [[-sW, 0], [-sW, L]], [[sW, 0], [sW, L]],
    [[-sW, mid - sv], [sW, mid - sv]], [[-sW, mid + sv], [sW, mid + sv]], [[0, mid - sv], [0, mid + sv]]]
    .forEach(([a, b]) => seg(a as [number, number], b as [number, number]));
  // Filet : bande sombre et bande blanche
  const [nx1, ny1] = P(-dW - 0.9, mid), [nx2] = P(dW + 0.9, mid);
  const nh = (1.0 * F) / (mid + D);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.fillRect(nx1, ny1 - nh, nx2 - nx1, nh);
  g.fillStyle = 'rgba(255,255,255,0.92)';
  g.fillRect(nx1, ny1 - nh, nx2 - nx1, Math.max(3, nh * 0.08));
  // Voile haut pour la lisibilité de l'en-tête
  const scrim = g.createLinearGradient(0, 0, 0, H * 0.4);
  scrim.addColorStop(0, 'rgba(0,0,0,0.72)');
  scrim.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = scrim;
  g.fillRect(0, 0, W, H * 0.4);
}

function header(g: Ctx2D, c: Ctx, page: RecapPage) {
  const { tl, T, texts, assets, pal } = c;
  const L = page.layout, top = L.headTop;
  const p = tl.still ? 1 : prog(T, 0.1, 0.7, ease.expoOut);
  g.save();
  g.globalAlpha = p;
  g.translate(0, (1 - p) * -40);
  crest(g, assets, texts.kicker, pal, L.x, top, 88, true, PROMPT);
  const kf = fitText(g, texts.kicker, { maxW: L.w - 110, maxH: 32, max: 28, min: 16, weight: 700, family: PROMPT, maxLines: 1, ls: 0.12 });
  drawFit(g, kf, { x: L.x + 108, w: L.w, top: top + 2, weight: 700, family: PROMPT, color: 'rgba(255,255,255,0.82)', ls: 0.12 });
  const tf = fitText(g, 'Résultats du week-end', { maxW: L.w - 110, maxH: 60, max: 56, weight: 800, family: PROMPT, maxLines: 1 });
  drawFit(g, tf, { x: L.x + 108, w: L.w, top: top + 34, weight: 800, family: PROMPT, color: '#fff' });
  const cy = top + 110;
  g.font = font(700, 30, PROMPT);
  const w = measure(g, texts.dateLabel, 2) + 44;
  g.beginPath();
  g.roundRect(L.x, cy, w, 50, 25);
  g.fillStyle = pal.accent;
  g.fill();
  text(g, texts.dateLabel, L.x + 22, cy + 8, 30, 700, PROMPT, pal.onAccent, 'left', 2);
  const pl = pageLabel(tl, page);
  if (pl) text(g, pl, L.x + L.w, cy + 6, 36, 700, PROMPT, '#fff', 'right', 2);
  g.restore();
}

const DOT: Record<RecapResult, (pal: AnimPalette) => string> = { V: (pal) => pal.red, N: () => GOLD, D: () => '#b9b4b0' };
function card(g: Ctx2D, c: Ctx, page: RecapPage) {
  const { tl, T, pal, assets } = c;
  const L = page.layout, n = page.rows.length;
  const band = 78;
  const top = rowTop(L, 0, n) - band, bottom = rowTop(L, n - 1, n) + L.rowH + 16;
  const s = tl.still ? 1 : spring(T, 0.35, 1.7, 0.55);
  if (s <= 0) return;
  g.save();
  g.translate(L.W / 2, (top + bottom) / 2);
  const k = 0.92 + 0.08 * clamp(s, 0, 1.1);
  g.scale(k, k);
  g.translate(-L.W / 2, -(top + bottom) / 2 + (1 - clamp(s, 0, 1)) * 140);
  g.globalAlpha = clamp(s * 2, 0, 1);
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.45)';
  g.shadowBlur = 50;
  g.shadowOffsetY = 24;
  g.beginPath();
  g.roundRect(L.x, top, L.w, bottom - top, 34);
  g.fillStyle = '#fff';
  g.fill();
  g.restore();
  // Bandeau de la carte : pilule « RÉSULTATS », bilan en pastilles
  g.font = font(800, 26, PROMPT);
  const pw = measure(g, 'RÉSULTATS', 1.5) + 40;
  g.beginPath();
  g.roundRect(L.x + 24, top + 20, pw, 42, 21);
  g.fillStyle = pal.red;
  g.fill();
  text(g, 'RÉSULTATS', L.x + 44, top + 27, 26, 800, PROMPT, pal.onPrimary, 'left', 1.5);
  const counts = countsAt(tl, T);
  let rx = L.x + L.w - 24;
  (['D', 'N', 'V'] as RecapResult[]).forEach((r) => {
    if (!tl.counts[r]) return;
    const label = `${counts[r]} ${r === 'V' ? (counts[r] > 1 ? 'victoires' : 'victoire') : r === 'N' ? (counts[r] > 1 ? 'nuls' : 'nul') : (counts[r] > 1 ? 'défaites' : 'défaite')}`;
    g.font = font(700, 24, MANROPE);
    const w = measure(g, label) + 46;
    rx -= w;
    g.beginPath();
    g.roundRect(rx, top + 21, w, 40, 20);
    g.fillStyle = '#f3efec';
    g.fill();
    g.beginPath();
    g.arc(rx + 20, top + 41, 8, 0, Math.PI * 2);
    g.fillStyle = DOT[r](pal);
    g.fill();
    text(g, label, rx + 34, top + 28, 24, 700, MANROPE, INK);
    rx -= 10;
  });

  page.rows.forEach((r, i) => {
    const st = rowState(tl, page, i, T, 0.55);
    if (st.enter <= 0 || st.exit >= 1) return;
    const y = rowTop(L, i, n), h = L.rowH, x = L.x + 24, w = L.w - 48;
    const pin = ease.expoOut(st.enter), pout = ease.expoIn(st.exit);
    g.save();
    g.globalAlpha *= pin * (1 - pout);
    g.translate(-pout * 80, (1 - pin) * 34);
    if (i > 0) {
      g.fillStyle = 'rgba(20,16,18,0.08)';
      g.fillRect(x, y, w, 2);
    }
    // Pastille ronde du résultat
    const cr = Math.min(32, h * 0.25), cx = x + cr, cy = y + h / 2;
    const pop = st.landed >= 0 ? (tl.still ? 1 : clamp(spring(T, page.scoreAt[i], 2.4, 0.4), 0, 1.3)) : 0;
    g.beginPath();
    g.arc(cx, cy, cr, 0, Math.PI * 2);
    g.fillStyle = '#f3efec';
    g.fill();
    if (pop > 0) {
      g.beginPath();
      g.arc(cx, cy, cr * pop, 0, Math.PI * 2);
      g.fillStyle = DOT[r.result](pal);
      g.fill();
      text(g, r.result, cx, cy - cr * 0.62 * pop, cr * 1.2 * pop, 800, PROMPT, r.result === 'N' ? INK : r.result === 'V' ? pal.onPrimary : '#fff', 'center');
    }
    // Équipe
    const tx = x + cr * 2 + 20, teamW = Math.min(220, w * 0.24);
    const tf = fitText(g, r.team.replace('ÉQUIPE', 'Équipe'), { maxW: teamW, maxH: h * 0.34, max: h * 0.3, min: 18, weight: 800, family: PROMPT, maxLines: 1 });
    drawFit(g, tf, { x: tx, w: teamW, top: y + h * 0.2, weight: 800, family: PROMPT, color: INK });
    const sub = rowSubline(r);
    if (sub) {
      const sf = fitText(g, sub, { maxW: teamW, maxH: h * 0.34, max: h * 0.15, min: 12, weight: 600, family: MANROPE, maxLines: 2, lh: 1.15 });
      drawFit(g, sf, { x: tx, w: teamW, top: y + h * 0.2 + tf.size + 6, weight: 600, family: MANROPE, color: GREY, lh: 1.15 });
    }
    // Score en pilule
    const sw = Math.min(170, h * 1.3), sh = Math.min(72, h * 0.56), sx = x + w - sw, sy = y + (h - sh) / 2;
    g.beginPath();
    g.roundRect(sx, sy, sw, sh, sh / 2);
    g.fillStyle = st.landed >= 0 && r.result === 'V' ? pal.red : INK;
    g.fill();
    const score = `${st.club} – ${st.opp}`;
    const scf = fitText(g, score, { maxW: sw - 30, maxH: sh * 0.7, max: sh * 0.6, weight: 800, family: PROMPT, maxLines: 1 });
    drawFit(g, scf, { x: sx, w: sw, top: sy + (sh - scf.size) / 2 - 2, weight: 800, family: PROMPT, color: st.landed >= 0 && r.result === 'V' ? pal.onPrimary : '#fff', align: 'center' });
    if (r.wo) text(g, 'WO', sx + sw / 2, sy + sh + 4, 15, 800, PROMPT, GREY, 'center', 1);
    // Adversaire
    let ox = tx + teamW + 16;
    const logo = opponentLogo(r, assets.images);
    const ls = Math.min(h - 40, 70);
    if (logo) {
      g.save();
      g.shadowColor = 'rgba(0,0,0,0.16)';
      g.shadowBlur = 10;
      g.shadowOffsetY = 3;
      logoPlate(g, logo, ox, y + (h - ls) / 2, ls, 'disc');
      g.restore();
      ox += ls + 14;
    }
    const ow = sx - ox - 16, lh = Math.min(20, h * 0.15);
    icon(g, r.home ? HOUSE : PLANE, ox, y + h * 0.18, lh, GREY);
    let lx = ox + lh + 6;
    lx += text(g, r.home ? 'Domicile' : 'Extérieur', lx, y + h * 0.18 + 1, lh * 0.85, 700, MANROPE, GREY) + 10;
    if (r.stage) stagePill(g, r.stage, lx, y + h * 0.17, lh + 4, lh * 0.66, 700, PROMPT, INK);
    const of = fitText(g, r.oppFull, { maxW: ow, maxH: h * 0.5, max: h * 0.24, min: 14, weight: 700, family: PROMPT, maxLines: 2, lh: 1.02 });
    drawFit(g, of, { x: ox, w: ow, top: y + h * 0.18 + lh + 8, weight: 700, family: PROMPT, color: INK, lh: 1.02 });
    g.restore();
  });
  g.restore();
}

export function renderRecapCourtFrame(g: Ctx2D, tl: RecapTimeline, T: number, pal: AnimPalette, texts: RecapTexts, assets: FrameAssets) {
  const c: Ctx = { tl, T, pal, texts, assets };
  const page = pageAt(tl, T);
  court(g, c);
  header(g, c, page);
  card(g, c, page);
  const L = page.layout;
  if (L.partnersH && assets.partners.length) partnerPlates(g, assets.partners, L.x, L.partnersTop, L.w, L.partnersH, partnersReveal(tl, T), { radius: 18, gap: 12 });
  filmGrain(g, T, 0.05);
}
