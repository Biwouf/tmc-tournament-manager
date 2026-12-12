// Rendu Canvas 2D du gabarit « Affiche matchday » : esthétique d'affiche de club pro (typo
// condensée géante, biseaux, trame, grain), une rencontre par écran, « VS » qui claque.
// Fonction pure de `T`, sans DOM : tourne telle quelle dans le worker d'export.
import type { AnimPalette } from '../_kit/palette';
import { BIG_SHOULDERS, INSTRUMENT, PLEX_MONO } from '../_kit/fonts';
import { clamp, decay } from '../_kit/motion';
import { clipRect, font, measure, type Ctx2D, type FrameAssets } from '../_kit/draw';
import type { RencontresTexts } from '../types';
import { HOUSE, PLANE, crest, logoPlate, drawFit, ease, filmGrain, fitText, halftoneTile, icon, motionTrail, prog, spring, stagePill, text } from '../_kit/fx';
import { partnerPlates } from '../_kit/partners';
import { GOLD, SAFE_TOP, opponentLogo, dateHeadline, dayTag, type TplDay } from '../_kit/rencontres';
import { drawPlayerPhoto, lineupRows, playerBig, playerPhoto, playerSmall } from '../_kit/lineup';
import type { AfficheLineup, AfficheScreen, AfficheTimeline } from './timeline';

const INK = '#141012';
const PAPER = '#f6f1ea';
type Ctx = { tl: AfficheTimeline; T: number; pal: AnimPalette; texts: RencontresTexts; assets: FrameAssets };

/** Couleurs d'un écran : aplat de la principale, ou encre (`dark`) avec l'accent du club. Tout texte
 *  posé sur l'aplat prend `fg` (blanc ou encre selon la principale), jamais un blanc fixe. */
type Tones = { base: string; fg: string; fgA: (a: number) => string; accent: string; onAccent: string; second: string; light: boolean };
function tones(pal: AnimPalette, dark: boolean): Tones {
  if (dark) {
    const accent = pal.hasSecondary ? pal.accent : pal.red;
    return { base: INK, fg: '#fff', fgA: (a) => `rgba(255,255,255,${a})`, accent, onAccent: pal.textOn(accent), second: pal.accentOnDark, light: false };
  }
  return { base: pal.red, fg: pal.onPrimary, fgA: pal.onA, accent: INK, onAccent: '#fff', second: pal.secondOnPrimary, light: pal.primaryLight };
}

/* ---------- Fond d'affiche : aplat, biseau, trame, gros chiffre en filigrane ---------- */
function posterBg(g: Ctx2D, tn: Tones, u: number, seed: number, ghost: string) {
  const { base, accent, fg } = tn;
  g.fillStyle = base;
  g.fillRect(0, 0, 1080, 1920);
  // Bandes diagonales qui glissent lentement : le fond n'est jamais figé.
  g.save();
  g.translate(540, 960);
  g.rotate(-0.21);
  const drift = (u * 60 + seed * 137) % 240;
  g.globalAlpha = 0.07;
  g.fillStyle = fg;
  for (let x = -1400; x < 1400; x += 240) g.fillRect(x + drift, -1400, 70, 2800);
  g.restore();
  // Filigrane : texte géant en contour qui dérive
  if (ghost) {
    g.save();
    g.globalAlpha = 0.12;
    g.translate(-u * 40, 0);
    g.font = font(900, 760, BIG_SHOULDERS);
    g.lineWidth = 4;
    g.strokeStyle = fg;
    g.strokeText(ghost, -40, 1260);
    g.restore();
  }
  // Trame en coin (haut droit + bas gauche), en dégradé
  g.save();
  g.fillStyle = g.createPattern(halftoneTile(16, 3.6), 'repeat')!;
  for (const [cx, cy] of [[1080, 220], [0, 1700]]) {
    g.save();
    g.beginPath();
    g.arc(cx, cy, 520, 0, Math.PI * 2);
    g.clip();
    g.globalAlpha = 0.16;
    g.fillRect(cx - 520, cy - 520, 1040, 1040);
    g.restore();
  }
  g.restore();
  // Biseau d'accent
  g.save();
  g.fillStyle = accent;
  g.beginPath();
  g.moveTo(0, 1560);
  g.lineTo(1080, 1380);
  g.lineTo(1080, 1460);
  g.lineTo(0, 1640);
  g.closePath();
  g.globalAlpha = 0.9;
  g.fill();
  g.restore();
  // Vignettage
  const v = g.createRadialGradient(540, 900, 300, 540, 960, 1250);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, `rgba(0,0,0,${tn.light ? 0.2 : 0.45})`);
  g.fillStyle = v;
  g.fillRect(0, 0, 1080, 1920);
}

/** En-tête commun : logo + nom du club (sous la zone d'interface, y ≥ 220). */
function header(g: Ctx2D, { pal, texts, assets }: Ctx, p: number, tn: Tones, right?: string) {
  const onDark = !tn.light;
  if (p <= 0) return;
  g.save();
  g.globalAlpha *= p;
  g.translate(0, (1 - p) * -30);
  crest(g, assets, texts.kicker, pal, 60, SAFE_TOP + 20, 92, onDark, BIG_SHOULDERS);
  text(g, texts.kicker, 172, SAFE_TOP + 34, 40, 900, BIG_SHOULDERS, tn.fg, 'left', 3);
  text(g, texts.title.toLocaleUpperCase('fr-FR'), 172, SAFE_TOP + 78, 26, 500, PLEX_MONO, tn.fgA(0.75), 'left', 2);
  if (right) text(g, right, 1020, SAFE_TOP + 52, 30, 700, PLEX_MONO, tn.fg, 'right', 1);
  g.restore();
}

/** Ligne qui claque : arrive en grand et retombe à sa taille (expo), avec traînée. */
function slamLine(g: Ctx2D, T: number, s: number, draw: () => void, cx: number, cy: number, from = 1.7) {
  const p = prog(T, s, 0.28, ease.expoOut);
  if (p <= 0) return;
  motionTrail(g, 3, 0.06, (dt) => {
    const q = prog(T + dt, s, 0.28, ease.expoOut);
    if (q <= 0) return;
    const k = from + (1 - from) * q;
    g.save();
    g.globalAlpha *= Math.min(1, q * 2);
    g.translate(cx, cy);
    g.scale(k, k);
    g.translate(-cx, -cy);
    draw();
    g.restore();
  }, 0.6);
}

/* ---------- Intro ---------- */
function intro(g: Ctx2D, c: Ctx) {
  const { T, tl, pal } = c, u = T - tl.intro.s;
  const tn = tones(pal, false);
  posterBg(g, tn, u, 1, '');
  header(g, c, prog(T, 0.05, 0.4, ease.expoOut), tn, `${tl.n} RENCONTRE${tl.n > 1 ? 'S' : ''}`);
  const f1 = fitText(g, 'PROCHAINES', { maxW: 960, maxH: 300, max: 300, weight: 900, family: BIG_SHOULDERS, lh: 0.86, maxLines: 1 });
  const f2 = fitText(g, 'RENCONTRES', { maxW: 960, maxH: 300, max: 300, weight: 900, family: BIG_SHOULDERS, lh: 0.86, maxLines: 1 });
  slamLine(g, T, 0.1, () => drawFit(g, f1, { x: 60, w: 960, top: 520, weight: 900, family: BIG_SHOULDERS, color: tn.fg, lh: 0.86, align: 'center' }), 540, 640);
  slamLine(g, T, 0.35, () => drawFit(g, f2, { x: 60, w: 960, top: 520 + f1.size * 0.86, weight: 900, family: BIG_SHOULDERS, color: tn.second, lh: 0.86, align: 'center' }), 540, 900);
  const dh = dateHeadline(tl.days);
  const dTop = 560 + (f1.size + f2.size) * 0.86;
  const pd = prog(T, 0.6, 0.35, ease.expoOut);
  if (pd > 0) {
    g.save();
    g.translate((1 - pd) * -1100, 0);
    const fd = fitText(g, dh.long, { maxW: 860, maxH: 120, max: 110, weight: 900, family: BIG_SHOULDERS, maxLines: 1 });
    g.fillStyle = INK;
    g.beginPath();
    g.moveTo(40, dTop);
    g.lineTo(1040, dTop - 20);
    g.lineTo(1040, dTop + fd.size + 40);
    g.lineTo(40, dTop + fd.size + 60);
    g.closePath();
    g.fill();
    drawFit(g, fd, { x: 60, w: 960, top: dTop + 20, weight: 900, family: BIG_SHOULDERS, color: pal.accentOnDark, align: 'center' });
    g.restore();
  }
  // Plusieurs jours : chaque horaire est précédé de son jour (« SAM. 12 DÉC.  15H  /  DIM. 13 DÉC.  9H »).
  const multi = tl.days.length > 1;
  const hrs = tl.days.map((d) => (multi && d.hours ? `${dayTag(d)}  ${d.hours}` : d.hours)).filter(Boolean).join('  /  ');
  const ph = prog(T, 0.85, 0.3, ease.expoOut);
  if (ph > 0) {
    g.save();
    g.globalAlpha *= ph;
    const hs = multi ? fitText(g, hrs.toUpperCase(), { maxW: 960, maxH: 60, max: 54, weight: 700, family: PLEX_MONO, maxLines: 1, ls: 0.03 }) : null;
    if (hs) drawFit(g, hs, { x: 60, w: 960, top: dTop + 200 + (1 - ph) * 20, weight: 700, family: PLEX_MONO, color: tn.fg, ls: 0.03, align: 'center' });
    else text(g, hrs.toUpperCase(), 540, dTop + 200 + (1 - ph) * 20, 54, 700, PLEX_MONO, tn.fg, 'center', 2);
    g.restore();
  }
}

/** Étiquette du jour (« SAM. 12 DÉC. ») en cartouche papier, seulement quand le week-end compte plusieurs jours. */
function dayPill(g: Ctx2D, d: TplDay, x: number, top: number, h: number, size: number, ink: string) {
  const label = dayTag(d);
  g.font = font(700, size, PLEX_MONO);
  const w = measure(g, label, 2) + size * 1.1;
  g.fillStyle = PAPER;
  g.fillRect(x, top, w, h);
  text(g, label, x + size * 0.55, top + (h - size) / 2, size, 700, PLEX_MONO, ink, 'left', 2);
  return w;
}

/* ---------- Écran d'une rencontre ---------- */
function vsSlam(g: Ctx2D, u: number, cx: number, cy: number, color: string, shadowC: string) {
  const s = 0.32;
  if (u < s - 0.16) return;
  const q = clamp((u - (s - 0.16)) / 0.16, 0, 1);
  const k = q < 1 ? 3.4 - 2.4 * ease.expoIn(q) : 1 + 0.12 * Math.exp(-(u - s) * 9) * Math.cos((u - s) * 40);
  g.save();
  g.translate(cx, cy);
  g.scale(k, k);
  g.transform(1, 0, -0.18, 1, 0, 0); // italique simulée
  g.globalAlpha *= Math.min(1, q * 1.5);
  g.font = font(900, 210, BIG_SHOULDERS);
  const w = measure(g, 'VS');
  g.fillStyle = shadowC;
  g.fillText('VS', -w / 2 + 10, 76 + 10);
  g.fillStyle = color;
  g.fillText('VS', -w / 2, 76);
  g.restore();
  // Éclats : traits rayonnants à l'impact
  const burst = u - s;
  if (burst > 0 && burst < 0.35) {
    const p = ease.expoOut(burst / 0.35);
    g.save();
    g.strokeStyle = color;
    g.lineCap = 'round';
    g.globalAlpha *= 1 - p;
    g.lineWidth = 10;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.2, r0 = 150 + 160 * p, r1 = r0 + 60 * (1 - p) + 20;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.7);
      g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.7);
      g.stroke();
    }
    g.restore();
  }
}

function screen(g: Ctx2D, sc: AfficheScreen, c: Ctx) {
  const { T, tl, pal, texts, assets } = c, u = T - sc.s, m = sc.m;
  const tn = tones(pal, sc.dark), accent = tn.accent;
  // Zoom lent + secousse à l'impact du VS
  const shake = decay(u, 0.32, 10) * 14;
  g.save();
  g.translate(540 + Math.sin(u * 70) * shake, 960 + Math.cos(u * 55) * shake);
  const z = 1 + 0.035 * u;
  g.scale(z, z);
  g.translate(-540, -960);
  posterBg(g, tn, u, sc.i + 2, m.time.toUpperCase());

  header(g, c, 1, tn, `${String(sc.i + 1).padStart(2, '0')} / ${String(tl.n).padStart(2, '0')}`);

  // Plusieurs jours : le jour de la rencontre, au-dessus de l'heure (seule l'heure descend : catégorie,
  // compétition et tout le bas de l'écran gardent leur place, en deçà de la zone sûre basse).
  const multi = tl.days.length > 1;
  if (multi) {
    const pj = prog(u, 0, 0.3, ease.expoOut);
    g.save();
    g.globalAlpha *= pj;
    g.translate((1 - pj) * -600, 0);
    dayPill(g, sc.day, 56, 352, 44, 26, INK);
    g.restore();
  }
  const dyT = multi ? 30 : 0;

  // Heure géante + catégorie (une seule fois) + compétition
  const pt = prog(u, 0, 0.3, ease.expoOut);
  g.save();
  g.translate((1 - pt) * -600, 0);
  const tw = text(g, m.time.toUpperCase(), 56, 370 + dyT, 190, 900, BIG_SHOULDERS, tn.fg, 'left');
  g.restore();
  const pc = prog(u, 0.08, 0.3, ease.expoOut);
  if (pc > 0) {
    g.save();
    g.globalAlpha *= pc;
    g.translate((1 - pc) * 200, 0);
    const x0 = 56 + tw + 34;
    g.font = font(700, 40, PLEX_MONO);
    const cw = measure(g, m.cat.toUpperCase(), 2) + 40;
    g.fillStyle = '#fff';
    g.fillRect(x0, 400, cw, 64);
    text(g, m.cat.toUpperCase(), x0 + 20, 410, 40, 700, PLEX_MONO, sc.dark ? INK : pal.primaryInk, 'left', 2);
    const fc = fitText(g, m.comp.toUpperCase(), { maxW: 1024 - x0, maxH: 80, max: 34, weight: 700, family: INSTRUMENT, lh: 1.1, maxLines: 2 });
    drawFit(g, fc, { x: x0, w: 1024 - x0, top: 482, weight: 700, family: INSTRUMENT, color: tn.fgA(0.85), lh: 1.1 });
    g.restore();
  }

  // Club : nom de la ville géant, numéro d'équipe
  const home = texts.homeName;
  const fh = fitText(g, home, { maxW: 968, maxH: 250, max: 250, weight: 900, family: BIG_SHOULDERS, lh: 0.9, maxLines: 2 });
  motionTrail(g, 3, 0.05, (dt) => {
    const p = prog(u + dt, 0.12, 0.32, ease.expoOut);
    if (p <= 0) return;
    g.save();
    g.translate((1 - p) * -1100, 0);
    drawFit(g, fh, { x: 56, w: 968, top: 610, weight: 900, family: BIG_SHOULDERS, color: tn.fg, lh: 0.9 });
    g.restore();
  }, 0.7);
  const homeBottom = 610 + fh.lines.length * fh.size * 0.9;
  const pe = prog(u, 0.25, 0.3, ease.expoOut);
  if (pe > 0) {
    g.save();
    g.globalAlpha *= pe;
    g.fillStyle = accent;
    g.font = font(700, 46, INSTRUMENT);
    const ew = measure(g, m.team, 6) + 36;
    g.fillRect(56, homeBottom + 10, ew * pe, 70);
    text(g, m.team, 74, homeBottom + 20, 46, 700, INSTRUMENT, tn.onAccent, 'left', 6);
    // Phase finale : pastille dorée du stade, à droite du numéro d'équipe.
    if (m.stage) stagePill(g, m.stage, 56 + ew + 18, homeBottom + 10, 70, 40, 700, INSTRUMENT, INK, 3);
    g.restore();
  }

  // VS
  vsSlam(g, u, 820, homeBottom + 105, tn.fg, sc.dark ? accent : pal.primaryLight ? pal.onA(0.25) : INK);

  // Adversaire : bandeau papier en biseau, nom complet auto-ajusté (jamais d'ellipse)
  const slabTop = Math.max(homeBottom + 210, 1020);
  const ps = prog(u, 0.38, 0.34, ease.expoOut);
  if (ps > 0) {
    motionTrail(g, 3, 0.05, (dt) => {
      const p = prog(u + dt, 0.38, 0.34, ease.expoOut);
      if (p <= 0) return;
      g.save();
      g.translate((1 - p) * 1200, 0);
      g.fillStyle = PAPER;
      g.beginPath();
      g.moveTo(0, slabTop + 40);
      g.lineTo(1080, slabTop);
      g.lineTo(1080, slabTop + 330);
      g.lineTo(0, slabTop + 370);
      g.closePath();
      g.fill();
      g.restore();
    }, 0.6);
    g.save();
    g.translate((1 - ps) * 1200, 0);
    const name = m.opp.name, sub = m.opp.sub;
    // Logo adverse s'il existe (pastille à droite du bandeau), sinon le nom prend toute la largeur.
    const logo = opponentLogo(m, assets.images), LS = 250, nameW = logo ? 948 - LS - 30 : 948;
    const fo = fitText(g, name, { maxW: nameW, maxH: 210, max: 190, weight: 900, family: BIG_SHOULDERS, lh: 0.9, maxLines: 2 });
    const blockH = fo.lines.length * fo.size * 0.9 + (sub ? 56 : 0);
    const top = slabTop + 20 + (350 - blockH) / 2;
    if (logo) {
      const lp = prog(u, 0.5, 0.45, ease.expoOut);
      g.save();
      g.translate((1 - lp) * 300, 0);
      logoPlate(g, logo, 1080 - 60 - LS, slabTop + 20 + (350 - LS) / 2, LS);
      g.restore();
    }
    drawFit(g, fo, { x: 66, w: nameW, top, weight: 900, family: BIG_SHOULDERS, color: INK, lh: 0.9 });
    if (sub) {
      const fs = fitText(g, sub, { maxW: nameW, maxH: 44, max: 42, weight: 700, family: INSTRUMENT, maxLines: 1, ls: 0.07 });
      drawFit(g, fs, { x: 68, w: nameW, top: top + fo.lines.length * fo.size * 0.9 + 6, weight: 700, family: INSTRUMENT, color: pal.toneOn(pal.red, PAPER), ls: 0.07 });
    }
    g.restore();
  }

  // Tampon domicile / déplacement (au-dessus de la zone sûre basse)
  const pst = spring(u, 0.62, 2.6, 0.35);
  if (pst > 0) {
    const label = m.home ? 'À DOMICILE · AU CLUB' : 'DÉPLACEMENT';
    g.save();
    g.translate(540, slabTop + 440);
    g.rotate(-0.06);
    const k = 1.8 - 0.8 * pst;
    g.scale(k, k);
    g.globalAlpha *= Math.min(1, pst * 1.4);
    g.font = font(700, 44, PLEX_MONO);
    const w = measure(g, label, 3) + 110;
    g.fillStyle = m.home ? '#fff' : accent;
    g.fillRect(-w / 2, -42, w, 84);
    const col = m.home ? (sc.dark ? INK : pal.primaryInk) : tn.onAccent;
    icon(g, m.home ? HOUSE : PLANE, -w / 2 + 26, -22, 44, col);
    text(g, label, -w / 2 + 84, -24, 44, 700, PLEX_MONO, col, 'left', 3);
    g.restore();
  }
  g.restore();
}

/* ---------- Compo : une rangée papier par joueur, sous le titre qui claque ---------- */
const pad2 = (n: number) => String(n).padStart(2, '0');
function lineup(g: Ctx2D, sc: AfficheLineup, c: Ctx) {
  const { T, tl, pal, assets } = c, u = T - sc.s, m = sc.m, ps = m.players ?? [];
  const tn = tones(pal, sc.dark), accent = tn.accent;
  g.save();
  const z = 1 + 0.02 * u;
  g.translate(540, 960);
  g.scale(z, z);
  g.translate(-540, -960);
  posterBg(g, tn, u, sc.i + 5, m.time.toUpperCase());
  header(g, c, 1, tn, `${pad2(sc.i + 1)} / ${pad2(tl.n)}`);

  // Titre, puis rencontre rappelée en une ligne (équipe · adversaire)
  slamLine(g, T, sc.s + 0.02, () => text(g, ps.length ? 'LA COMPO' : 'COMPO', 56, 330, 190, 900, BIG_SHOULDERS, tn.fg, 'left'), 300, 430);
  const pr = prog(u, 0.14, 0.3, ease.expoOut);
  if (pr > 0) {
    g.save();
    g.globalAlpha *= pr;
    g.translate((1 - pr) * 160, 0);
    const line = `${tl.days.length > 1 ? `${dayTag(sc.day)}  ·  ` : ''}${m.team}  ·  VS ${m.opp.name}`;
    const fl = fitText(g, line, { maxW: 968, maxH: 50, max: 44, weight: 700, family: INSTRUMENT, maxLines: 1, ls: 0.06 });
    drawFit(g, fl, { x: 56, w: 968, top: 548, weight: 700, family: INSTRUMENT, color: tn.fgA(0.88), ls: 0.06 });
    g.restore();
  }

  if (!ps.length) {
    // Compo pas encore saisie : « À VENIR » géant et trois places vides en pointillés.
    slamLine(g, T, sc.s + 0.16, () => text(g, 'À VENIR', 56, 620, 230, 900, BIG_SHOULDERS, tn.fgA(0.96), 'left'), 330, 740);
    lineupRows(3, { x: 56, y: 940, w: 968, h: 500 }, { gap: 18, maxH: 150 }).forEach((r, i) => {
      const p = prog(u, 0.3 + i * 0.08, 0.3, ease.expoOut);
      if (p <= 0) return;
      g.save();
      g.globalAlpha *= p * 0.55;
      g.setLineDash([22, 14]);
      g.lineWidth = 4;
      g.strokeStyle = tn.fg;
      g.strokeRect(r.x + 2, r.y + 2, (r.w - 4) * p, r.h - 4);
      g.restore();
    });
    g.restore();
    return;
  }

  const rows = lineupRows(ps.length, { x: 56, y: 650, w: 968, h: 880 }, { gap: 14, maxH: ps.length <= 2 ? 260 : ps.length === 3 ? 230 : ps.length === 4 ? 200 : 172 });
  ps.forEach((p, i) => {
    const r = rows[i], t0 = 0.12 + i * 0.07, pe = prog(u, t0, 0.3, ease.expoOut);
    if (pe <= 0) return;
    const { x, y, w, h } = r, slant = 22;
    const draw = (dx: number) => {
      g.save();
      g.translate(dx, 0);
      g.fillStyle = PAPER;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + w, y);
      g.lineTo(x + w - slant, y + h);
      g.lineTo(x, y + h);
      g.closePath();
      g.fill();
      return () => g.restore();
    };
    motionTrail(g, 3, 0.05, (dt) => {
      const q = prog(u + dt, t0, 0.3, ease.expoOut);
      if (q <= 0) return;
      const end = draw((1 - q) * 1200);
      end();
    }, 0.6);
    const end = draw((1 - pe) * 1200);
    // Portrait carré : photo en travelling lent, ou monogramme du joueur sur l'aplat d'accent
    g.save();
    clipRect(g, x, y, h, h);
    const img = playerPhoto(p, assets.images);
    if (img) drawPlayerPhoto(g, img, x, y, h, h, T, sc.s, sc.e - sc.s, { index: i });
    else {
      g.fillStyle = accent;
      g.fillRect(x, y, h, h);
      text(g, p.initials, x + h / 2, y + h * 0.17, h * 0.58, 900, BIG_SHOULDERS, tn.onAccent, 'center', h * 0.01);
    }
    g.restore();
    g.fillStyle = accent;
    g.fillRect(x + h, y, 6, h);

    // Classement à droite
    const rs = Math.min(46, Math.max(28, h * 0.3));
    let tagW = 0;
    if (p.rank) {
      g.font = font(700, rs, PLEX_MONO);
      tagW = measure(g, p.rank, 1) + 44;
      const tx = x + w - slant - 24 - tagW, th = rs + 26, ty = y + (h - th) / 2;
      g.fillStyle = accent;
      g.fillRect(tx, ty, tagW, th);
      text(g, p.rank, tx + 22, ty + 13, rs, 700, PLEX_MONO, tn.onAccent, 'left', 1);
    }
    // Nom en grand (auto-ajusté), prénom et capitaine dessous
    const x0 = x + h + 30, nameW = x + w - slant - 24 - (tagW ? tagW + 24 : 0) - x0;
    const small = playerSmall(p), ss = Math.min(32, Math.max(22, h * 0.19));
    const fn = fitText(g, playerBig(p), { maxW: nameW, maxH: h * 0.56, max: h * 0.56, weight: 900, family: BIG_SHOULDERS, lh: 0.9, maxLines: 1 });
    const hasSub = !!small || p.captain;
    const total = fn.size * 0.9 + (hasSub ? ss + 8 : 0), top = y + (h - total) / 2;
    drawFit(g, fn, { x: x0, w: nameW, top, weight: 900, family: BIG_SHOULDERS, color: INK, lh: 0.9 });
    if (hasSub) {
      const sy = top + fn.size * 0.9 + 8;
      let sx = x0;
      if (p.captain) {
        g.font = font(700, ss * 0.8, PLEX_MONO);
        const cw = measure(g, 'CAPITAINE', 2) + 24;
        g.fillStyle = accent;
        g.fillRect(sx, sy, cw, ss);
        text(g, 'CAPITAINE', sx + 12, sy + ss * 0.1, ss * 0.8, 700, PLEX_MONO, tn.onAccent, 'left', 2);
        sx += cw + 14;
      }
      if (small) {
        const fs = fitText(g, small, { maxW: Math.max(40, x0 + nameW - sx), maxH: ss + 6, max: ss, weight: 700, family: INSTRUMENT, maxLines: 1, ls: 0.04 });
        drawFit(g, fs, { x: sx, w: Math.max(40, x0 + nameW - sx), top: sy, weight: 700, family: INSTRUMENT, color: 'rgba(20,16,18,0.66)', ls: 0.04 });
      }
    }
    end();
  });
  g.restore();
}

/* ---------- Récap : l'affiche complète ---------- */
function recap(g: Ctx2D, c: Ctx) {
  const { T, tl, pal } = c, r = tl.recap!, u = T - r.s;
  const tn = tones(pal, true);
  posterBg(g, tn, u, 9, '');
  header(g, c, 1, tn);
  const ft = fitText(g, 'LE PROGRAMME', { maxW: 968, maxH: 200, max: 200, weight: 900, family: BIG_SHOULDERS, maxLines: 1 });
  slamLine(g, u, 0, () => drawFit(g, ft, { x: 56, w: 968, top: 360, weight: 900, family: BIG_SHOULDERS, color: '#fff' }), 300, 440, 1.4);
  const dh = dateHeadline(tl.days);
  const pd = prog(u, 0.15, 0.3, ease.expoOut);
  if (pd > 0) {
    g.save();
    g.globalAlpha *= pd;
    g.fillStyle = tn.accent;
    g.font = font(900, 64, BIG_SHOULDERS);
    const w = measure(g, dh.long, 2) + 40;
    g.fillRect(56, 365 + ft.size, w * pd, 84);
    text(g, dh.long, 76, 375 + ft.size, 64, 900, BIG_SHOULDERS, tn.onAccent, 'left', 2);
    g.restore();
  }
  const rows = tl.screens, top0 = 500 + ft.size, avail = 1500 - top0;
  // Plusieurs jours : un intertitre de jour (« SAM. 12 DÉC. » suivi d'un filet) ouvre chaque journée.
  const multi = tl.days.length > 1;
  type Item = { sc?: AfficheScreen; day?: TplDay; y: number; h: number };
  const items: Item[] = [];
  let rowH: number, gap: number;
  if (!multi) {
    rowH = Math.min(200, avail / rows.length); gap = 14;
    rows.forEach((sc, i) => items.push({ sc, y: top0 + i * rowH, h: rowH - gap }));
  } else {
    const headH = 62, nd = tl.days.length;
    rowH = Math.min(200, (avail - nd * headH) / rows.length); gap = 14;
    let y = top0, prev: TplDay | null = null;
    for (const sc of rows) {
      if (sc.day !== prev) { items.push({ day: sc.day, y, h: headH }); y += headH; prev = sc.day; }
      items.push({ sc, y, h: rowH - gap }); y += rowH;
    }
  }
  items.forEach((it, k) => {
    if (it.day) {
      const p = prog(u, 0.3 + k * 0.12, 0.4, ease.expoOut);
      if (p <= 0) return;
      const label = dayTag(it.day);
      g.save();
      g.translate((1 - p) * -1100, 0);
      g.font = font(700, 32, PLEX_MONO);
      const lw = measure(g, label, 2);
      text(g, label, 56, it.y + 10, 32, 700, PLEX_MONO, tn.accent, 'left', 2);
      g.fillStyle = tn.fgA(0.35);
      g.fillRect(56 + lw + 24, it.y + 25, Math.max(0, 1024 - 56 - lw - 24), 3);
      g.restore();
      return;
    }
    const sc = it.sc!, i = rows.indexOf(sc);
    const m = sc.m, y = it.y;
    const p = prog(u, 0.3 + i * 0.12, 0.4, ease.expoOut);
    if (p <= 0) return;
    const h = it.h;
    g.save();
    g.translate((1 - p) * (i % 2 ? 1100 : -1100), 0);
    g.fillStyle = PAPER;
    g.fillRect(56, y, 968, h);
    g.fillStyle = pal.red;
    g.fillRect(56, y, 190, h);
    const fT = fitText(g, m.time.toUpperCase(), { maxW: 160, maxH: h * 0.7, max: 110, weight: 900, family: BIG_SHOULDERS, maxLines: 1 });
    drawFit(g, fT, { x: 56, w: 190, top: y + (h - fT.size) / 2, weight: 900, family: BIG_SHOULDERS, color: pal.onPrimary, align: 'center' });
    const nameW = 968 - 190 - 40 - 150;
    const meta = Math.min(30, h * 0.18);
    const sw = m.stage ? stagePill(g, m.stage, 270, y + 10, meta + 10, meta, 700, PLEX_MONO, INK) + 12 : 0;
    text(g, `${m.team} · ${m.cat.toUpperCase()}`, 270 + sw, y + 14, meta, 700, PLEX_MONO, pal.toneOn(pal.red, PAPER), 'left', 1);
    // Phase finale : liseré doré autour de la ligne.
    if (m.stage) { g.strokeStyle = GOLD; g.lineWidth = 8; g.strokeRect(60, y + 4, 960, h - 8); }
    const fn = fitText(g, m.oppFull, { maxW: nameW, maxH: h - 62, max: 80, weight: 900, family: BIG_SHOULDERS, lh: 0.92, maxLines: 2 });
    drawFit(g, fn, { x: 270, w: nameW, top: y + 52 + (h - 62 - fn.lines.length * fn.size * 0.92) / 2, weight: 900, family: BIG_SHOULDERS, color: INK, lh: 0.92 });
    // Badge
    const pb = spring(u, 0.55 + i * 0.12, 3, 0.4);
    g.save();
    g.translate(1024 - 80, y + h / 2);
    g.scale(pb, pb);
    g.fillStyle = m.home ? pal.red : INK;
    g.fillRect(-64, -34, 128, 68);
    text(g, m.home ? 'DOM.' : 'EXT.', 0, -22, 40, 900, BIG_SHOULDERS, m.home ? pal.onPrimary : '#fff', 'center', 2);
    g.restore();
    g.restore();
  });
}

/* ---------- Clôture ---------- */
function outro(g: Ctx2D, c: Ctx) {
  const { T, tl, pal, texts, assets } = c, o = tl.outro, u = T - o.s;
  const tn = tones(pal, false);
  posterBg(g, tn, u, 5, '');
  const pc = spring(u, 0.05, 2.2, 0.4);
  g.save();
  g.translate(540, 470);
  g.scale(pc, pc);
  g.rotate((1 - pc) * -0.5);
  crest(g, assets, texts.kicker, pal, -110, -110, 220, !tn.light, BIG_SHOULDERS);
  g.restore();
  const f1 = fitText(g, 'VENEZ NOUS', { maxW: 968, maxH: 240, max: 240, weight: 900, family: BIG_SHOULDERS, maxLines: 1 });
  const f2 = fitText(g, 'ENCOURAGER !', { maxW: 968, maxH: 240, max: 240, weight: 900, family: BIG_SHOULDERS, maxLines: 1 });
  const y1 = 640;
  slamLine(g, u, 0.2, () => drawFit(g, f1, { x: 56, w: 968, top: y1, weight: 900, family: BIG_SHOULDERS, color: tn.fg, lh: 0.9, align: 'center' }), 540, y1 + 100);
  slamLine(g, u, 0.45, () => drawFit(g, f2, { x: 56, w: 968, top: y1 + f1.size * 0.9, weight: 900, family: BIG_SHOULDERS, color: tn.second, lh: 0.9, align: 'center' }), 540, y1 + 300);
  const chipsY = y1 + (f1.size + f2.size) * 0.9 + 50;
  const chips: [string, string][] = [];
  if (tl.nHome) chips.push([HOUSE, `${tl.nHome} AU CLUB`]);
  if (tl.nAway) chips.push([PLANE, `${tl.nAway} EN DÉPLACEMENT`]);
  g.font = font(700, 42, PLEX_MONO);
  const widths = chips.map(([, l]) => measure(g, l, 2) + 110);
  let x = 540 - (widths.reduce((a, b) => a + b, 0) + 24 * (chips.length - 1)) / 2;
  chips.forEach(([ic, l], i) => {
    const p = spring(u, 0.75 + i * 0.12, 2.8, 0.4);
    g.save();
    g.translate(x + widths[i] / 2, chipsY + 40);
    g.scale(p, p);
    g.fillStyle = i === 0 ? '#fff' : INK;
    g.fillRect(-widths[i] / 2, -40, widths[i], 80);
    icon(g, ic, -widths[i] / 2 + 26, -20, 40, i === 0 ? pal.primaryInk : '#fff');
    text(g, l, -widths[i] / 2 + 80, -22, 42, 700, PLEX_MONO, i === 0 ? pal.primaryInk : '#fff', 'left', 2);
    g.restore();
    x += widths[i] + 24;
  });
  const pr = prog(u, 1.0, 0.8, ease.expoOut);
  if (assets.partners.length) {
    // Une rangée jusqu'à 5 logos, deux au-delà (10 au plus) : le bloc remonte pour finir au-dessus
    // de la zone sûre basse (SAFE_BOTTOM, 1540).
    const n = assets.partners.length, bh = n > 5 ? 296 : 150, by = n > 5 ? 1236 : 1340;
    text(g, 'NOS PARTENAIRES', 540, by - 50, 28, 700, PLEX_MONO, tn.fgA(0.85 * pr), 'center', 4);
    partnerPlates(g, assets.partners, 60, by, 960, bh, pr, { radius: 0, gap: 12, maxH: 140, outline: tn.light ? 'rgba(20,16,18,0.12)' : null });
  }
}

/** Biseau d'encre qui balaie l'écran sur chaque coupe (0,25 s), sur le tempo. */
function cutWipe(g: Ctx2D, { tl, T, pal }: Ctx) {
  for (const c of tl.cuts) {
    const p = (T - (c - 0.1)) / 0.22;
    if (p <= 0 || p >= 1) continue;
    const x = -700 + ease.expoInOut(p) * 2500;
    g.save();
    g.fillStyle = INK;
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + 380, 0);
    g.lineTo(x + 380 - 600, 1920);
    g.lineTo(x - 600, 1920);
    g.closePath();
    g.fill();
    g.fillStyle = pal.accent;
    g.beginPath();
    g.moveTo(x + 380, 0);
    g.lineTo(x + 440, 0);
    g.lineTo(x + 440 - 600, 1920);
    g.lineTo(x + 380 - 600, 1920);
    g.closePath();
    g.fill();
    g.restore();
  }
}

/** Dessine l'instant `T` de la story « Affiche matchday ». Même signature que `renderRencontresFrame`. */
export function renderAfficheFrame(g: Ctx2D, tl: AfficheTimeline, T: number, pal: AnimPalette, texts: RencontresTexts, assets: FrameAssets) {
  const c: Ctx = { tl, T, pal, texts, assets };
  g.save();
  g.beginPath();
  g.rect(0, 0, tl.W, tl.H);
  g.clip();
  const sc = tl.screens.find((s) => T >= s.s && T < s.e), lu = tl.lineups.find((s) => T >= s.s && T < s.e);
  if (T < tl.intro.e) intro(g, c);
  else if (sc) screen(g, sc, c);
  else if (lu) lineup(g, lu, c);
  else if (tl.recap && T < tl.recap.e) recap(g, c);
  else outro(g, c);
  filmGrain(g, T, 0.12);
  cutWipe(g, c);
  // Flash d'une image sur chaque coupe
  const flash = tl.cuts.reduce((a, t) => Math.max(a, decay(T, t, 22)), 0);
  if (flash > 0.02) {
    g.globalAlpha = 0.35 * flash;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, tl.W, tl.H);
    g.globalAlpha = 1;
  }
  const out = prog(T, tl.total - 0.4, 0.4, ease.sineInOut);
  if (out > 0) {
    g.globalAlpha = out;
    g.fillStyle = INK;
    g.fillRect(0, 0, tl.W, tl.H);
  }
  g.restore();
}
