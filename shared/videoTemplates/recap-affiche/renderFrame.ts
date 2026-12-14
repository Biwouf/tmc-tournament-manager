// Rendu Canvas 2D du récap « Affiche » : aplat couleur du club à bandes qui dérivent, grand titre
// « LE WEEK-END », bilan en trois cartouches, une plaque papier biseautée par rencontre (pastille
// V / N / D, équipe, adversaire, cartouche de score noir). Fonction pure de `T`, sans DOM.
import type { AnimPalette } from '../_kit/palette';
import { BIG_SHOULDERS, INSTRUMENT } from '../_kit/fonts';
import { clamp } from '../_kit/motion';
import { font, type Ctx2D, type FrameAssets } from '../_kit/draw';
import type { RecapResult, RecapTexts } from '../types';
import { HOUSE, PLANE, crest, drawFit, ease, filmGrain, fitText, icon, logoPlate, prog, spring, stagePill, text } from '../_kit/fx';
import { GOLD, opponentLogo } from '../_kit/rencontres';
import { partnerPlates } from '../_kit/partners';
import { countsAt, pageAt, pageLabel, partnersReveal, rowState, rowSubline, rowTop, type RecapPage, type RecapTimeline } from '../_kit/recap';

const INK = '#141012';
const PAPER = '#f6f1ea';
type Ctx = { tl: RecapTimeline; T: number; pal: AnimPalette; texts: RecapTexts; assets: FrameAssets };

function background(g: Ctx2D, { tl, T, pal }: Ctx) {
  const { W, H } = tl;
  g.fillStyle = pal.red;
  g.fillRect(0, 0, W, H);
  const v = g.createLinearGradient(0, 0, 0, H);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, pal.shadeA(0.45));
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
  g.save();
  g.translate(W / 2, H / 2);
  g.rotate(-0.21);
  const drift = (T * 22) % 240;
  g.globalAlpha = 0.07;
  g.fillStyle = '#fff';
  for (let x = -1500; x < 1500; x += 240) g.fillRect(x + drift, -1500, 70, 3000);
  g.restore();
}

function header(g: Ctx2D, c: Ctx, page: RecapPage) {
  const { tl, T, texts, assets, pal } = c;
  const L = page.layout;
  const p = tl.still ? 1 : prog(T, 0, 0.7, ease.expoOut);
  const top = L.headTop;
  g.save();
  g.globalAlpha = p;
  crest(g, assets, texts.kicker, pal, L.x, top, 76, true, BIG_SHOULDERS);
  const kf = fitText(g, texts.kicker, { maxW: L.w - 96 - 150, maxH: 34, max: 30, min: 18, weight: 700, family: INSTRUMENT, maxLines: 1, ls: 0.08 });
  drawFit(g, kf, { x: L.x + 96, w: L.w, top: top + 6, weight: 700, family: INSTRUMENT, color: pal.onPrimary, ls: 0.08 });
  text(g, texts.title, L.x + 96, top + 44, 22, 600, INSTRUMENT, pal.onA(0.78), 'left', 2.2);
  const pl = pageLabel(tl, page);
  if (pl) text(g, pl, L.x + L.w, top + 22, 30, 800, BIG_SHOULDERS, pal.onPrimary, 'right', 2);
  g.restore();

  // Dates en titre géant qui claque (échelle 1.5 → 1)
  const big = tl.format === 'story' ? 168 : 148;
  const s = tl.still ? 1 : spring(T, 0.15, 1.8, 0.5);
  const ty = top + 104;
  g.save();
  g.globalAlpha = clamp(s * 1.4, 0, 1);
  g.translate(L.x + L.w / 2, ty + big / 2);
  g.scale(1 + (1 - clamp(s, 0, 1.2)) * 0.5, 1 + (1 - clamp(s, 0, 1.2)) * 0.5);
  const tf = fitText(g, c.texts.dateLabel, { maxW: L.w, maxH: big, max: big, weight: 900, family: BIG_SHOULDERS, maxLines: 1, lh: 0.86 });
  drawFit(g, tf, { x: -L.w / 2, w: L.w, top: -big / 2, weight: 900, family: BIG_SHOULDERS, color: pal.onPrimary === '#ffffff' ? PAPER : pal.onPrimary, lh: 0.86 });
  g.restore();

  // Bilan
  tally(g, c, L.x, ty + big * 0.92 + 18, L.w, tl.format === 'story' ? 76 : 66);
}

const TALLY: { k: RecapResult; one: string; many: string }[] = [
  { k: 'V', one: 'VICTOIRE', many: 'VICTOIRES' },
  { k: 'N', one: 'NUL', many: 'NULS' },
  { k: 'D', one: 'DÉFAITE', many: 'DÉFAITES' },
];
function tally(g: Ctx2D, { tl, T }: Ctx, x: number, top: number, w: number, h: number) {
  const counts = countsAt(tl, T);
  const items = TALLY.filter((t) => tl.counts[t.k] > 0);
  if (!items.length) return;
  const gap = 12, bw = (w - gap * (items.length - 1)) / items.length;
  items.forEach((it, i) => {
    const p = tl.still ? 1 : prog(T, 0.6 + i * 0.12, 0.5, ease.expoOut);
    if (p <= 0) return;
    const bx = x + i * (bw + gap);
    g.save();
    g.globalAlpha = p;
    g.translate(0, (1 - p) * 24);
    const bg = it.k === 'V' ? PAPER : it.k === 'N' ? GOLD : INK;
    const fg = it.k === 'D' ? PAPER : INK;
    g.beginPath();
    g.moveTo(bx + 14, top);
    g.lineTo(bx + bw, top);
    g.lineTo(bx + bw - 14, top + h);
    g.lineTo(bx, top + h);
    g.closePath();
    g.fillStyle = bg;
    g.fill();
    const n = counts[it.k];
    const nw = text(g, String(n), bx + 28, top + h * 0.1, h * 0.86, 900, BIG_SHOULDERS, fg, 'left');
    const lf = fitText(g, n > 1 ? it.many : it.one, { maxW: bw - nw - 60, maxH: h * 0.4, max: h * 0.34, min: 14, weight: 700, family: INSTRUMENT, maxLines: 1, ls: 0.1 });
    drawFit(g, lf, { x: bx + 28 + nw + 12, w: bw, top: top + (h - lf.size) / 2, weight: 700, family: INSTRUMENT, color: fg, ls: 0.1 });
    g.restore();
  });
}

function rows(g: Ctx2D, c: Ctx, page: RecapPage) {
  const { tl, T, pal, assets } = c;
  const L = page.layout, n = page.rows.length;
  page.rows.forEach((r, i) => {
    const st = rowState(tl, page, i, T);
    if (st.enter <= 0 || st.exit >= 1) return;
    const pin = ease.expoOut(st.enter), pout = ease.expoIn(st.exit);
    const top = rowTop(L, i, n), h = L.rowH;
    const x = L.x + (1 - pin) * -L.W * 0.9 + pout * L.W, w = L.w;
    const skew = 18;
    g.save();
    g.globalAlpha = clamp(pin * 1.6, 0, 1) * (1 - pout * 0.6);
    // Plaque papier biseautée, ombre portée franche
    const slab = (dx: number, dy: number, color: string) => {
      g.beginPath();
      g.moveTo(x + skew + dx, top + dy);
      g.lineTo(x + w + dx, top + dy);
      g.lineTo(x + w - skew + dx, top + h + dy);
      g.lineTo(x + dx, top + h + dy);
      g.closePath();
      g.fillStyle = color;
      g.fill();
    };
    // Ombre portée franche : la secondaire du club quand il en a une (or sous papier sur marine…).
    slab(8, 8, pal.hasSecondary ? pal.accent : pal.shadeA(0.35));
    slab(0, 0, PAPER);

    // Pastille de résultat (V : couleur du club, N : or, D : encre)
    const chip = h - 22, cx = x + 20, cy = top + 11;
    const pop = st.landed >= 0 ? (tl.still ? 1 : clamp(spring(T, page.scoreAt[i], 2.4, 0.42), 0, 1.25)) : 0;
    const chipBg = r.result === 'V' ? pal.red : r.result === 'N' ? GOLD : INK;
    g.fillStyle = INK;
    g.fillRect(cx, cy, chip, chip);
    if (pop > 0) {
      g.save();
      g.translate(cx + chip / 2, cy + chip / 2);
      g.scale(pop, pop);
      g.fillStyle = chipBg;
      g.fillRect(-chip / 2, -chip / 2, chip, chip);
      text(g, r.result, 0, -chip * 0.42, chip * 0.84, 900, BIG_SHOULDERS, r.result === 'N' ? INK : r.result === 'V' ? pal.onPrimary : '#fff', 'center');
      g.restore();
    }

    // Équipe
    const tx = cx + chip + 22, teamW = Math.min(250, w * 0.26);
    const tf = fitText(g, r.team, { maxW: teamW, maxH: h * 0.42, max: h * 0.4, min: 20, weight: 900, family: BIG_SHOULDERS, maxLines: 1 });
    drawFit(g, tf, { x: tx, w: teamW, top: top + h * 0.14, weight: 900, family: BIG_SHOULDERS, color: INK });
    const sub = rowSubline(r);
    if (sub) {
      const sf = fitText(g, sub, { maxW: teamW, maxH: h * 0.3, max: h * 0.17, min: 13, weight: 600, family: INSTRUMENT, maxLines: 2, lh: 1.1 });
      drawFit(g, sf, { x: tx, w: teamW, top: top + h * 0.14 + tf.size + 4, weight: 600, family: INSTRUMENT, color: 'rgba(20,16,18,0.66)', lh: 1.1 });
    }

    // Score : cartouche noir à droite, décompte
    const sw = Math.min(210, h * 1.55), sx = x + w - skew - sw - 10, sy = top + 10, sh = h - 20;
    g.fillStyle = INK;
    g.fillRect(sx, sy, sw, sh);
    const score = `${st.club}–${st.opp}`;
    const sf = fitText(g, score, { maxW: sw - 28, maxH: sh * 0.8, max: sh * 0.78, weight: 900, family: BIG_SHOULDERS, maxLines: 1 });
    drawFit(g, sf, { x: sx, w: sw, top: sy + (sh - sf.size) / 2, weight: 900, family: BIG_SHOULDERS, color: '#fff', align: 'center' });
    if (r.wo) text(g, 'WO', sx + sw - 8, sy + 6, 16, 700, INSTRUMENT, GOLD, 'right', 1.5);

    // Adversaire : logo sur pastille si connu, nom complet auto-ajusté, domicile / extérieur
    let ox = tx + teamW + 20;
    const logo = opponentLogo(r, assets.images);
    const ls = Math.min(h - 30, 84);
    if (logo) {
      g.save();
      g.shadowColor = 'rgba(0,0,0,0.18)';
      g.shadowBlur = 8;
      logoPlate(g, logo, ox, top + (h - ls) / 2, ls, 'disc');
      g.restore();
      ox += ls + 16;
    }
    const ow = sx - ox - 18;
    const vs = r.home ? 'REÇOIT' : 'À L’EXTÉRIEUR';
    g.font = font(700, 15, INSTRUMENT);
    const lineH = Math.min(22, h * 0.17);
    icon(g, r.home ? HOUSE : PLANE, ox, top + h * 0.16, lineH, 'rgba(20,16,18,0.55)');
    let lx = ox + lineH + 6;
    lx += text(g, vs, lx, top + h * 0.16 + 2, lineH * 0.78, 700, INSTRUMENT, 'rgba(20,16,18,0.55)', 'left', 1.6) + 12;
    if (r.stage) stagePill(g, r.stage, lx, top + h * 0.15, lineH + 4, lineH * 0.7, 700, INSTRUMENT, INK);
    const of = fitText(g, r.oppFull, { maxW: ow, maxH: h * 0.56, max: h * 0.36, min: 16, weight: 800, family: BIG_SHOULDERS, maxLines: 2, lh: 0.92 });
    drawFit(g, of, { x: ox, w: ow, top: top + h * 0.16 + lineH + 6 + Math.max(0, (h * 0.56 - of.lines.length * of.size * 0.92) / 2) * 0.5, weight: 800, family: BIG_SHOULDERS, color: INK, lh: 0.92 });
    g.restore();
  });
}

function outroShine(g: Ctx2D, { tl, T }: Ctx, page: RecapPage) {
  if (tl.still || T < tl.outro.s) return;
  const p = prog(T, tl.outro.s, tl.outro.e - tl.outro.s, ease.sineInOut);
  const L = page.layout;
  const top = rowTop(L, 0, page.rows.length), bottom = rowTop(L, page.rows.length - 1, page.rows.length) + L.rowH;
  g.save();
  g.globalCompositeOperation = 'overlay';
  const x = -300 + p * (L.W + 600);
  const gr = g.createLinearGradient(x - 160, 0, x + 160, 0);
  gr.addColorStop(0, 'rgba(255,255,255,0)');
  gr.addColorStop(0.5, 'rgba(255,255,255,0.5)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, top, L.W, bottom - top);
  g.restore();
}

export function renderRecapAfficheFrame(g: Ctx2D, tl: RecapTimeline, T: number, pal: AnimPalette, texts: RecapTexts, assets: FrameAssets) {
  const c: Ctx = { tl, T, pal, texts, assets };
  const page = pageAt(tl, T);
  background(g, c);
  header(g, c, page);
  rows(g, c, page);
  outroShine(g, c, page);
  const L = page.layout;
  if (L.partnersH && assets.partners.length) partnerPlates(g, assets.partners, L.x, L.partnersTop, L.w, L.partnersH, partnersReveal(tl, T), { radius: 4, gap: 12 });
  filmGrain(g, T, 0.07);
}
