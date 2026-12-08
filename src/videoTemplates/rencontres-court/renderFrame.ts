// Rendu Canvas 2D du gabarit « Court en caméra ». Le court est un vrai plan 3D projeté à la main
// (caméra position + cible, perspective, découpe au plan proche) : aucune dépendance WebGL /
// three.js, donc le rendu reste une fonction pure de `T` qui tourne dans le worker d'export.
import type { AnimPalette } from '../_kit/palette';
import { MANROPE, PLEX_MONO, PROMPT } from '../_kit/fonts';
import { clamp, decay } from '../_kit/motion';
import { font, measure, type Ctx2D, type FrameAssets } from '../_kit/draw';
import type { RencontresTexts } from '../types';
import { HOUSE, PLANE, crest, logoPlate, drawFit, ease, filmGrain, fitText, hash, icon, lerp, prog, spring, stagePill, tennisBall, text } from '../_kit/fx';
import { GOLD, SAFE_TOP, opponentLogo, dateHeadline } from '../_kit/rencontres';
import { partnerPlates } from '../_kit/partners';
import { drawPlayerPhoto, lineupCols, lineupGrid, playerBig, playerPhoto, playerSmall } from '../_kit/lineup';
import { CELL_EXTRA, LGAP, PAD, lineupCardHeight, portraitD } from './lineupLayout';
import { COURT, type CamKey, type CourtLeg, type CourtTimeline, type V3 } from './timeline';

const INK = '#141012';
type Ctx = { tl: CourtTimeline; T: number; pal: AnimPalette; texts: RencontresTexts; assets: FrameAssets; cam: Camera };

/* ---------- Caméra ---------- */
type Camera = { pos: V3; r: V3; u: V3; f: V3; F: number; px: number; py: number };
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const mix3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

function cameraAt(cams: CamKey[], T: number): Camera {
  let pos = cams[0].pos, target = cams[0].target, py = cams[0].py;
  if (T >= cams[cams.length - 1].t) ({ pos, target, py } = cams[cams.length - 1]);
  else for (let i = 1; i < cams.length; i++) {
    const a = cams[i - 1], b = cams[i];
    if (T < b.t) {
      const raw = clamp((T - a.t) / Math.max(0.001, b.t - a.t), 0, 1);
      const k = b.ease === 'expo' ? ease.expoInOut(raw) : ease.sineInOut(raw);
      pos = mix3(a.pos, b.pos, k);
      target = mix3(a.target, b.target, k);
      py = lerp(a.py, b.py, k);
      break;
    }
  }
  // Léger flottement « caméra portée »
  pos = [pos[0] + Math.sin(T * 0.9) * 0.08, pos[1] + Math.sin(T * 1.3) * 0.05, pos[2]];
  const f = norm(sub(target, pos)), r = norm(cross([0, 1, 0], f)), u = cross(f, r);
  return { pos, r, u, f, F: 1250, px: 540, py };
}
const NEAR = 0.25;
/** Point monde → coordonnées caméra (x droite, y haut, z profondeur). */
const toCam = (c: Camera, p: V3): V3 => {
  const d = sub(p, c.pos);
  return [dot(d, c.r), dot(d, c.u), dot(d, c.f)];
};
const proj = (c: Camera, q: V3): [number, number] => [c.px + (c.F * q[0]) / q[2], c.py - (c.F * q[1]) / q[2]];
function project(c: Camera, p: V3): [number, number, number] | null {
  const q = toCam(c, p);
  if (q[2] < NEAR) return null;
  const [x, y] = proj(c, q);
  return [x, y, q[2]];
}
/** Polygone monde → chemin écran, découpé au plan proche (Sutherland–Hodgman). */
function polyPath(g: Ctx2D, c: Camera, pts: V3[]): boolean {
  const q = pts.map((p) => toCam(c, p));
  const out: V3[] = [];
  for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length];
    const ina = a[2] >= NEAR, inb = b[2] >= NEAR;
    if (ina) out.push(a);
    if (ina !== inb) {
      const t = (NEAR - a[2]) / (b[2] - a[2]);
      out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), NEAR]);
    }
  }
  if (out.length < 3) return false;
  g.beginPath();
  out.forEach((p, i) => {
    const [x, y] = proj(c, p);
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  });
  g.closePath();
  return true;
}
function fillPoly(g: Ctx2D, c: Camera, pts: V3[], color: string | CanvasGradient) {
  if (!polyPath(g, c, pts)) return;
  g.fillStyle = color;
  g.fill();
}
/** Ligne de court = bande au sol de `w` mètres (épaisseur juste en perspective). */
function groundLine(g: Ctx2D, c: Camera, a: [number, number], b: [number, number], w = 0.09) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), nx = (-dz / l) * w / 2, nz = (dx / l) * w / 2;
  fillPoly(g, c, [[a[0] + nx, 0, a[1] + nz], [b[0] + nx, 0, b[1] + nz], [b[0] - nx, 0, b[1] - nz], [a[0] - nx, 0, a[1] - nz]], 'rgba(255,255,255,0.92)');
}
function groundCircle(g: Ctx2D, c: Camera, cx: number, cz: number, r: number): boolean {
  const pts: V3[] = [];
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * r, 0, cz + Math.sin(a) * r]);
  }
  return polyPath(g, c, pts);
}

/* ---------- Balle ---------- */
function ballAt(tl: CourtTimeline, T: number): { p: V3; spin: number } | null {
  if (T < tl.arcs[0].t0) return null;
  let last = tl.arcs[0];
  for (const a of tl.arcs) {
    if (T < a.t0) break;
    last = a;
    if (T <= a.t1) {
      const k = (T - a.t0) / (a.t1 - a.t0);
      const p = mix3(a.p0, a.p1, k);
      p[1] += 4 * a.h * k * (1 - k) + 0.11;
      return { p, spin: T * 14 };
    }
  }
  return { p: [last.p1[0], 0.11, last.p1[2]], spin: last.t1 * 14 };
}

/* ---------- Décor ---------- */
/** Surface du court : la principale ; une principale claire est foncée (même teinte) jusqu'à ce que
 *  les lignes blanches s'y lisent à 3:1, sinon le court disparaît sous ses propres lignes. */
const courtSurface = (pal: AnimPalette) => (pal.primaryLight ? pal.toneOn(pal.red, '#ffffff', 3) : pal.red);
function scene(g: Ctx2D, c: Ctx) {
  const { cam, pal, T, tl } = c;
  // Ciel nocturne + projecteurs
  const sky = g.createLinearGradient(0, 0, 0, 1920);
  sky.addColorStop(0, '#07090c');
  sky.addColorStop(0.55, pal.dark);
  sky.addColorStop(1, '#07090c');
  g.fillStyle = sky;
  g.fillRect(0, 0, 1080, 1920);
  // Sol (au-delà du court)
  fillPoly(g, cam, [[-60, 0, -40], [60, 0, -40], [60, 0, 120], [-60, 0, 120]], pal.shadeA(1, 14));
  // Halo lumineux au sol autour du court
  const ctr = project(cam, [0, 0, COURT.net]);
  if (ctr) {
    const gr = g.createRadialGradient(ctr[0], ctr[1], 0, ctr[0], ctr[1], 1400);
    gr.addColorStop(0, pal.lightA(0.22));
    gr.addColorStop(1, pal.lightA(0));
    g.fillStyle = gr;
    g.fillRect(0, 0, 1080, 1920);
  }
  // Zone de dégagement + surface du court (couleur du club)
  fillPoly(g, cam, [[-9.5, 0, -6.4], [9.5, 0, -6.4], [9.5, 0, COURT.L + 6.4], [-9.5, 0, COURT.L + 6.4]], pal.shadeA(1, 24));
  fillPoly(g, cam, [[-COURT.dW, 0, 0], [COURT.dW, 0, 0], [COURT.dW, 0, COURT.L], [-COURT.dW, 0, COURT.L]], courtSurface(pal));
  // Texture de surface : petites taches déterministes
  g.save();
  g.globalAlpha = 0.03;
  for (let i = 0; i < 70; i++) {
    const p = project(cam, [(hash(i) - 0.5) * 18, 0, hash(i + 99) * 34 - 5]);
    if (!p) continue;
    const r = clamp(700 / p[2], 2, 40);
    g.fillStyle = i % 2 ? '#000' : '#fff';
    g.beginPath();
    g.ellipse(p[0], p[1], r, r * 0.4, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  // Lignes
  const { L, dW, sW, sv, net } = COURT;
  const lines: [[number, number], [number, number]][] = [
    [[-dW, 0], [dW, 0]], [[-dW, L], [dW, L]], [[-dW, 0], [-dW, L]], [[dW, 0], [dW, L]],
    [[-sW, 0], [-sW, L]], [[sW, 0], [sW, L]], [[-sW, net - sv], [sW, net - sv]], [[-sW, net + sv], [sW, net + sv]],
    [[0, net - sv], [0, net + sv]], [[0, 0], [0, 0.3]], [[0, L], [0, L - 0.3]],
  ];
  const draw = prog(T, 0.05, 1.2, ease.expoOut);
  lines.forEach(([a, b], i) => {
    const p = clamp(draw * 1.6 - i * 0.05, 0, 1);
    if (p > 0) groundLine(g, cam, a, [lerp(a[0], b[0], p), lerp(a[1], b[1], p)]);
  });
  // Repères laissés par les rencontres déjà annoncées
  for (const leg of tl.legs) if (T > leg.e - 0.2) marker(g, c, leg);
  // Onde de choc des impacts
  for (const leg of tl.legs) {
    const u = T - leg.impact;
    if (u < 0 || u > 0.7) continue;
    const p = ease.expoOut(u / 0.7);
    g.save();
    if (groundCircle(g, cam, leg.spot[0], leg.spot[2], 0.3 + 3.2 * p)) {
      g.strokeStyle = `rgba(255,255,255,${0.8 * (1 - p)})`;
      g.lineWidth = 10 * (1 - p) + 2;
      g.stroke();
    }
    g.restore();
  }
}
/** Le filet et ses poteaux (dessinés après la balle si elle est derrière). */
function net(g: Ctx2D, { cam }: Ctx) {
  const { net: z } = COURT, x = 6.4, h = 1.07;
  if (!polyPath(g, cam, [[-x, 0, z], [x, 0, z], [x, 0.914, z], [-x, h, z]])) return;
  g.fillStyle = 'rgba(10,10,12,0.45)';
  g.fill();
  g.save();
  g.clip();
  g.strokeStyle = 'rgba(255,255,255,0.18)';
  g.lineWidth = 1;
  for (let i = -64; i <= 64; i++) {
    const a = project(cam, [i * 0.1, 0, z]), b = project(cam, [i * 0.1, h, z]);
    if (a && b) {
      g.beginPath();
      g.moveTo(a[0], a[1]);
      g.lineTo(b[0], b[1]);
      g.stroke();
    }
  }
  g.restore();
  fillPoly(g, cam, [[-x, h - 0.07, z], [x, h - 0.07, z], [x, h, z], [-x, h, z]], '#fff');
  for (const sx of [-x, x]) fillPoly(g, cam, [[sx - 0.05, 0, z], [sx + 0.05, 0, z], [sx + 0.05, h + 0.05, z], [sx - 0.05, h + 0.05, z]], '#e9e9ec');
}
function ball(g: Ctx2D, c: Ctx) {
  const { tl, T, cam } = c;
  const b = ballAt(tl, T);
  if (!b) return;
  // Traînée (flou de mouvement) : positions des 6 dernières centièmes
  const sh = project(cam, [b.p[0], 0, b.p[2]]);
  if (sh) {
    const r = clamp((cam.F * 0.32) / sh[2], 3, 120) * (1 / (1 + b.p[1] * 0.4));
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.beginPath();
    g.ellipse(sh[0], sh[1], r, r * 0.35, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  for (let k = 6; k >= 0; k--) {
    const bb = ballAt(tl, T - k * 0.012);
    if (!bb) continue;
    const p = project(cam, bb.p);
    if (!p) continue;
    const r = clamp((cam.F * 0.2) / p[2], 3, 160);
    g.save();
    g.globalAlpha *= k ? 0.12 * (1 - k / 7) : 1;
    tennisBall(g, p[0], p[1], r, bb.spin);
    g.restore();
  }
}

/** Petit fanion posé au sol à l'emplacement d'une rencontre annoncée. */
function marker(g: Ctx2D, { cam, T, pal }: Ctx, leg: CourtLeg) {
  const p = project(cam, leg.spot);
  if (!p) return;
  const k = spring(T, leg.e - 0.2, 3, 0.45) * clamp(900 / p[2] / 100, 0.35, 1.1);
  if (k <= 0.01) return;
  g.save();
  g.translate(p[0], p[1]);
  g.scale(k, k);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.beginPath();
  g.ellipse(0, 0, 40, 12, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#fff';
  g.fillRect(-3, -120, 6, 120);
  g.font = font(800, 40, PROMPT);
  const w = measure(g, leg.m.time) + 30;
  g.beginPath();
  g.roundRect(-w / 2, -178, w, 60, 14);
  g.fillStyle = '#fff';
  g.fill();
  text(g, leg.m.time, 0, -174, 40, 800, PROMPT, pal.primaryInk, 'center');
  g.restore();
}

/* ---------- Carte d'une rencontre, qui atterrit sur le court ---------- */
const CW = 900, HEAD = 92, BODY = 330, FOOT = 78, CH = HEAD + BODY + FOOT;
/**
 * Carte blanche à coins ronds qui tombe sur `spot`, s'écrase à l'atterrissage (`impact`) et bascule
 * à plat avant `e` ; `body` dessine à l'intérieur (origine en haut à gauche, largeur CW, hauteur `ch`).
 */
function dropCard(g: Ctx2D, c: Ctx, o: { spot: V3; impact: number; e: number; ch: number; gold?: boolean }, body: (land: number) => void) {
  const { T, cam } = c, { spot, impact, e, ch: CH } = o;
  const land = impact + 0.04;
  if (T < impact - 0.3 || T > e + 0.05) return;
  const anchor = project(cam, spot);
  if (!anchor) return;
  // Chute (expo in) puis écrasement / rebond (ressort) à l'atterrissage
  const fall = T < land ? ease.expoIn(clamp((T - (land - 0.3)) / 0.3, 0, 1)) : 1;
  const squash = T >= land ? (1 - spring(T, land, 3.2, 0.3)) : 0;
  const exit = prog(T, e - 0.28, 0.28, ease.expoIn);
  const sx = 1 + squash * 0.12, sy = 1 - squash * 0.18;
  const y = anchor[1] - 26 - (1 - fall) * 1400;
  g.save();
  g.translate(anchor[0], y);
  // Ombre portée au sol
  g.save();
  g.globalAlpha = 0.45 * fall * (1 - exit);
  g.fillStyle = '#000';
  g.beginPath();
  g.ellipse(0, 26, (CW / 2) * (0.6 + 0.4 * fall), 34, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
  // Sortie : la carte bascule à plat sur le court
  g.scale(sx * (1 - exit * 0.3), sy * (1 - exit * 0.92));
  g.globalAlpha *= 1 - exit * 0.6;
  g.translate(-CW / 2, -CH);
  g.shadowColor = 'rgba(0,0,0,0.45)';
  g.shadowBlur = 40;
  g.shadowOffsetY = 18;
  g.beginPath();
  g.roundRect(0, 0, CW, CH, 34);
  g.fillStyle = '#fff';
  g.fill();
  g.shadowColor = 'transparent';
  g.save();
  g.clip();
  body(land);
  g.restore();
  // Phase finale : liseré doré autour de la carte.
  if (o.gold) {
    g.beginPath();
    g.roundRect(-5, -5, CW + 10, CH + 10, 38);
    g.lineWidth = 10;
    g.strokeStyle = GOLD;
    g.stroke();
  }
  g.restore();
}

function card(g: Ctx2D, c: Ctx, leg: CourtLeg) {
  dropCard(g, c, { spot: leg.spot, impact: leg.impact, e: leg.e, ch: CH, gold: !!leg.m.stage }, (land) => cardBody(g, c, leg, land));
}
function cardBody(g: Ctx2D, c: Ctx, leg: CourtLeg, land: number) {
  const { T, pal, texts, assets } = c, m = leg.m;
  // Bandeau : heure, catégorie (une seule fois), compétition
  g.fillStyle = pal.red;
  g.fillRect(0, 0, CW, HEAD);
  g.font = font(800, 50, PROMPT);
  const tw = measure(g, m.time) + 40;
  g.beginPath();
  g.roundRect(24, 16, tw, 60, 30);
  g.fillStyle = '#fff';
  g.fill();
  text(g, m.time, 24 + tw / 2, 16, 50, 800, PROMPT, pal.primaryInk, 'center');
  const catW = text(g, m.cat.toUpperCase(), 24 + tw + 22, 24, 40, 700, PROMPT, pal.onPrimary, 'left', 1);
  const compX = 24 + tw + 22 + catW + 24;
  const fc = fitText(g, m.comp, { maxW: CW - compX - 26, maxH: 64, max: 28, weight: 600, family: MANROPE, lh: 1.12, maxLines: 2 });
  drawFit(g, fc, { x: compX, w: CW - compX - 26, top: (HEAD - fc.lines.length * fc.size * 1.12) / 2, weight: 600, family: MANROPE, color: pal.onA(0.88), lh: 1.12, align: 'right' });
  // Club
  crest(g, assets, texts.kicker, pal, 32, HEAD + 26, 100, false, PROMPT);
  const fh = fitText(g, texts.homeName, { maxW: CW - 190, maxH: 74, max: 70, weight: 800, family: PROMPT, maxLines: 1 });
  drawFit(g, fh, { x: 156, w: CW - 190, top: HEAD + 24, weight: 800, family: PROMPT, color: INK });
  const teamW = text(g, m.team, 158, HEAD + 24 + fh.size + 2, 30, 700, PROMPT, pal.primaryInk, 'left', 3);
  // Phase finale : pastille dorée du stade, à droite du numéro d'équipe.
  if (m.stage) stagePill(g, m.stage, 158 + teamW + 16, HEAD + 24 + fh.size - 4, 44, 26, 800, PROMPT, INK, 2);
  // Séparateur + VS
  const vy = HEAD + 168;
  g.fillStyle = '#ece6e7';
  g.fillRect(32, vy - 2, CW - 64, 4);
  const pv = spring(T, land + 0.1, 3, 0.35);
  g.save();
  g.translate(CW / 2, vy);
  g.scale(pv, pv);
  g.beginPath();
  g.arc(0, 0, 40, 0, Math.PI * 2);
  g.fillStyle = pal.hasSecondary ? pal.accent : INK;
  g.fill();
  text(g, 'VS', -2, -24, 40, 800, PROMPT, pal.hasSecondary ? pal.onAccent : '#fff', 'center', 0, true);
  g.restore();
  // Adversaire : nom complet ajusté, jamais tronqué
  // Logo adverse à gauche comme le blason du club ; sans logo, le nom occupe toute la largeur.
  const oppLogo = opponentLogo(m, assets.images), ox = oppLogo ? 156 : 32, ow = CW - ox - 32;
  const oTop = vy + 44, oRoom = CH - FOOT - oTop - 8;
  const fo = fitText(g, m.opp.name, { maxW: ow, maxH: m.opp.sub ? oRoom - 34 : oRoom, max: 70, weight: 800, family: PROMPT, lh: 1.0, maxLines: 2 });
  if (oppLogo) logoPlate(g, oppLogo, 32, oTop + (oRoom - 100) / 2, 100);
  const oBlock = fo.lines.length * fo.size + (m.opp.sub ? 34 : 0), oY = oTop + Math.max(0, (oRoom - oBlock) / 2);
  drawFit(g, fo, { x: ox, w: ow, top: oY, weight: 800, family: PROMPT, color: INK, lh: 1.0 });
  if (m.opp.sub) {
    const fs = fitText(g, m.opp.sub, { maxW: ow, maxH: 32, max: 30, weight: 600, family: MANROPE, maxLines: 1, ls: 0.07 });
    drawFit(g, fs, { x: ox + 2, w: ow, top: oY + fo.lines.length * fo.size + 2, weight: 600, family: MANROPE, color: '#6b6164', ls: 0.07 });
  }
  // Pied : domicile / déplacement
  g.fillStyle = m.home ? pal.red : INK;
  g.fillRect(0, CH - FOOT, CW, FOOT);
  const label = m.home ? 'À DOMICILE · AU CLUB' : 'DÉPLACEMENT';
  g.font = font(700, 32, PROMPT);
  const lw = measure(g, label, 3) + 52;
  icon(g, m.home ? HOUSE : PLANE, CW / 2 - lw / 2, CH - FOOT / 2 - 18, 36, m.home ? pal.onPrimary : '#fff');
  text(g, label, CW / 2 - lw / 2 + 52, CH - FOOT / 2 - 18, 32, 700, PROMPT, m.home ? pal.onPrimary : '#fff', 'left', 3);
}

/* ---------- Titres ---------- */
/* ---------- Carte de compo : portraits ronds en grille, même carte blanche ---------- */
const LHEAD = HEAD;
function lineupCard(g: Ctx2D, c: Ctx, leg: CourtLeg) {
  const lu = leg.lineup;
  if (!lu) return;
  const ps = leg.m.players ?? [];
  dropCard(g, c, { spot: lu.spot, impact: lu.impact, e: lu.e, ch: lineupCardHeight(ps.length) }, (land) => lineupBody(g, c, leg, land));
}
function lineupBody(g: Ctx2D, c: Ctx, leg: CourtLeg, land: number) {
  const { T, pal, assets } = c, m = leg.m, lu = leg.lineup!, ps = m.players ?? [], u = T - land;
  // Bandeau : « COMPO » en pastille, équipe et adversaire
  g.fillStyle = pal.red;
  g.fillRect(0, 0, CW, LHEAD);
  g.font = font(800, 46, PROMPT);
  const tw = measure(g, 'COMPO', 3) + 44;
  g.beginPath();
  g.roundRect(24, 16, tw, 60, 30);
  g.fillStyle = '#fff';
  g.fill();
  text(g, 'COMPO', 24 + tw / 2, 18, 46, 800, PROMPT, pal.primaryInk, 'center', 3);
  const rx = 24 + tw + 24, rw = CW - rx - 26;
  const fr = fitText(g, `${m.team} · VS ${m.opp.name}`, { maxW: rw, maxH: 64, max: 32, weight: 700, family: PROMPT, lh: 1.08, maxLines: 2, ls: 0.02 });
  drawFit(g, fr, { x: rx, w: rw, top: (LHEAD - fr.lines.length * fr.size * 1.08) / 2, weight: 700, family: PROMPT, color: pal.onPrimary, lh: 1.08, align: 'right', ls: 0.02 });
  if (!ps.length) {
    // Compo pas encore saisie : « À VENIR » et trois cercles vides en pointillés
    text(g, 'À VENIR', CW / 2, LHEAD + 22, 84, 800, PROMPT, INK, 'center', 3);
    for (let i = 0; i < 3; i++) {
      const p = prog(u, 0.05 + i * 0.08, 0.3, ease.expoOut);
      if (p <= 0) continue;
      g.save();
      g.globalAlpha *= p;
      g.setLineDash([12, 10]);
      g.lineWidth = 4;
      g.strokeStyle = '#cfc6c8';
      g.beginPath();
      g.arc(CW / 2 + (i - 1) * 190, LHEAD + 176, 46, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
    return;
  }
  const D = portraitD(ps.length), cols = lineupCols(ps.length), cellW0 = (CW - 2 * PAD - (cols - 1) * LGAP) / cols;
  const { slots } = lineupGrid(ps.length, { x: PAD, y: LHEAD + PAD, w: CW - 2 * PAD, h: lineupCardHeight(ps.length) - LHEAD - PAD - 14 }, { gap: LGAP, ratio: (D + CELL_EXTRA) / cellW0 });
  const dur = lu.e - lu.impact;
  ps.forEach((p, i) => {
    const sl = slots[i], pe = spring(u, 0.04 + i * 0.07, 3, 0.5);
    if (pe <= 0.001) return;
    const cx = sl.x + sl.w / 2, top = sl.y;
    g.save();
    g.translate(cx, top + D / 2);
    g.scale(Math.min(1, pe), Math.min(1, pe));
    g.globalAlpha *= Math.min(1, pe * 1.6);
    g.translate(-cx, -(top + D / 2));
    // Portrait rond : photo en travelling lent, ou monogramme gris clair sous anneau d'accent
    const img = playerPhoto(p, assets.images);
    g.save();
    g.beginPath();
    g.arc(cx, top + D / 2, D / 2, 0, Math.PI * 2);
    g.clip();
    if (img) drawPlayerPhoto(g, img, cx - D / 2, top, D, D, T, lu.impact, dur, { index: i });
    else {
      g.fillStyle = '#efe9ea';
      g.fillRect(cx - D / 2, top, D, D);
      text(g, p.initials, cx, top + D * 0.2, D * 0.46, 800, PROMPT, pal.primaryInk, 'center', 2);
    }
    g.restore();
    g.beginPath();
    g.arc(cx, top + D / 2, D / 2 - 2, 0, Math.PI * 2);
    g.lineWidth = 6;
    g.strokeStyle = pal.accent;
    g.stroke();
    // Nom en grand, prénom dessous, puis classement (et capitaine) sur une ligne de pastilles
    const nameW = sl.w - 12, ny = top + D + 14;
    const fn = fitText(g, playerBig(p), { maxW: nameW, maxH: 44, max: 42, weight: 800, family: PROMPT, maxLines: 1 });
    drawFit(g, fn, { x: cx - nameW / 2, w: nameW, top: ny, weight: 800, family: PROMPT, color: INK, align: 'center' });
    const small = playerSmall(p);
    if (small) {
      const fs = fitText(g, small, { maxW: nameW, maxH: 28, max: 26, weight: 600, family: MANROPE, maxLines: 1 });
      drawFit(g, fs, { x: cx - nameW / 2, w: nameW, top: ny + 46, weight: 600, family: MANROPE, color: '#6b6164', align: 'center' });
    }
    const pills: { label: string; fill: string; size: number }[] = [];
    if (p.rank) pills.push({ label: p.rank, fill: pal.red, size: 26 });
    if (p.captain) pills.push({ label: 'CAPITAINE', fill: INK, size: 19 });
    const widths = pills.map((q) => (g.font = font(700, q.size, PROMPT), measure(g, q.label, 1.5) + 24));
    const total = widths.reduce((a, w) => a + w, 0) + (pills.length - 1) * 8;
    let px = cx - total / 2;
    const py = ny + 46 + 32 + 8;
    pills.forEach((q, k) => {
      g.beginPath();
      g.roundRect(px, py, widths[k], 34, 17);
      g.fillStyle = q.fill;
      g.fill();
      text(g, q.label, px + widths[k] / 2, py + (34 - q.size) / 2 - 1, q.size, 700, PROMPT, pal.textOn(q.fill), 'center', 1.5);
      px += widths[k] + 8;
    });
    g.restore();
  });
}

function titles(g: Ctx2D, c: Ctx) {
  const { T, tl, pal, texts, assets } = c, dh = dateHeadline(tl.days);
  // Intro : grand titre au-dessus du court, puis il se range en en-tête
  const pin = prog(T, 0.15, 0.6, ease.expoOut), pout = prog(T, tl.intro.e - 0.45, 0.45, ease.expoIn);
  if (pin > 0 && pout < 1) {
    g.save();
    g.globalAlpha *= pin * (1 - pout);
    g.translate(0, (1 - pin) * 60 - pout * 300);
    const ft = fitText(g, texts.title.toLocaleUpperCase('fr-FR'), { maxW: 920, maxH: 260, max: 130, weight: 800, family: PROMPT, lh: 0.98, maxLines: 2 });
    drawFit(g, ft, { x: 80, w: 920, top: 560, weight: 800, family: PROMPT, color: '#fff', lh: 0.98, align: 'center', italic: true });
    const by = 580 + ft.lines.length * ft.size;
    g.font = font(800, 54, PROMPT);
    const w = measure(g, dh.long, 2) + 60;
    g.beginPath();
    g.roundRect(540 - w / 2, by, w, 84, 42);
    g.fillStyle = pal.red;
    g.fill();
    text(g, dh.long, 540, by + 12, 54, 800, PROMPT, pal.onPrimary, 'center', 2);
    g.restore();
  }
  // En-tête compact (sous la zone d'interface)
  const ph = prog(T, tl.intro.e - 0.2, 0.5, ease.expoOut);
  if (ph > 0) {
    g.save();
    const scrim = g.createLinearGradient(0, 0, 0, 560);
    scrim.addColorStop(0, 'rgba(0,0,0,0.7)');
    scrim.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha *= ph;
    g.fillStyle = scrim;
    g.fillRect(0, 0, 1080, 560);
    g.translate(0, (1 - ph) * -40);
    crest(g, assets, texts.kicker, pal, 56, SAFE_TOP + 22, 96, true, PROMPT);
    text(g, texts.kicker, 172, SAFE_TOP + 22, 30, 700, PROMPT, 'rgba(255,255,255,0.8)', 'left', 4);
    text(g, texts.title, 172, SAFE_TOP + 58, 52, 800, PROMPT, '#fff', 'left');
    const cy = SAFE_TOP + 138;
    g.font = font(700, 32, PROMPT);
    const w = measure(g, dh.long.toLocaleUpperCase('fr-FR'), 2) + 40;
    g.beginPath();
    g.roundRect(56, cy, w, 52, 26);
    g.fillStyle = pal.red;
    g.fill();
    text(g, dh.long, 76, cy + 8, 32, 700, PROMPT, pal.onPrimary, 'left', 2);
    // Compteur de rencontres
    const cur = tl.legs.filter((l) => T >= l.impact).length;
    if (cur > 0 && (!tl.recap || T < tl.recap.s)) text(g, `${cur} / ${tl.n}`, 1024, cy + 4, 40, 700, PLEX_MONO, '#fff', 'right', 2);
    g.restore();
  }
}

/* ---------- Récap : tableau d'affichage posé au filet ---------- */
const GLYPHS = 'ABCDEFGHIJKLMNOPRSTUVXYZ0123456789';
function flap(s: string, T: number, settle: number, seed: number) {
  if (T >= settle) return s;
  if (T < settle - 0.6) return '';
  return Array.from(s).map((ch, i) => (ch === ' ' || T >= settle - 0.6 + (i / s.length) * 0.6 ? ch : GLYPHS[Math.floor(hash(seed * 131 + i * 7 + Math.floor(T * 30)) * GLYPHS.length)])).join('');
}
function scoreboard(g: Ctx2D, c: Ctx) {
  const { T, tl, pal, cam } = c, r = tl.recap;
  if (!r || T < r.s + 0.5 || T > tl.outro.s + 0.6) return;
  const drop = spring(T, r.s + 0.6, 1.8, 0.42), leave = prog(T, tl.outro.s, 0.5, ease.expoIn);
  const rows = tl.legs, rowH = Math.min(150, 760 / rows.length);
  const PW = 980, PH = 150 + rows.length * rowH + 30, x0 = 50, y0 = 560 - (1 - drop) * 1500 - leave * 1700;
  // Pieds du tableau, plantés de part et d'autre du filet
  for (const sx of [-4, 4]) {
    const p = project(cam, [sx, 0, COURT.net]);
    if (!p) continue;
    g.fillStyle = '#2b2b30';
    g.fillRect(p[0] - 8, y0 + PH - 10, 16, Math.max(0, p[1] - (y0 + PH - 10)));
  }
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.6)';
  g.shadowBlur = 50;
  g.beginPath();
  g.roundRect(x0, y0, PW, PH, 24);
  g.fillStyle = '#0e1011';
  g.fill();
  g.shadowColor = 'transparent';
  g.lineWidth = 8;
  g.strokeStyle = pal.primaryOnDark;
  g.stroke();
  // Lettrage des palettes : l'accent du club (secondaire, sinon principale) lisible sur le noir.
  text(g, 'TABLEAU DES RENCONTRES', x0 + PW / 2, y0 + 30, 40, 700, PLEX_MONO, pal.accentOnDark, 'center', 4);
  text(g, dateHeadline(tl.days).long, x0 + PW / 2, y0 + 84, 30, 500, PLEX_MONO, 'rgba(255,255,255,0.7)', 'center', 3);
  rows.forEach((leg, i) => {
    const m = leg.m, y = y0 + 150 + i * rowH, settle = r.s + 1.3 + i * 0.25;
    g.fillStyle = i % 2 ? '#15181a' : '#1b1f21';
    g.fillRect(x0 + 20, y, PW - 40, rowH - 10);
    // Phase finale : ligne cerclée d'or.
    if (m.stage) { g.lineWidth = 6; g.strokeStyle = GOLD; g.strokeRect(x0 + 23, y + 3, PW - 46, rowH - 16); }
    const sz = Math.min(44, rowH * 0.34);
    text(g, flap(m.time.toUpperCase().padEnd(5), T, settle, i), x0 + 44, y + (rowH - 10 - sz) / 2, sz, 700, PLEX_MONO, pal.accentOnDark, 'left');
    text(g, flap(`ÉQ.${m.teamNo}`, T, settle + 0.05, i + 9), x0 + 210, y + (rowH - 10 - sz) / 2, sz, 700, PLEX_MONO, '#fff', 'left');
    const nameW = PW - 40 - 340 - 150;
    const fn = fitText(g, m.oppFull, { maxW: nameW, maxH: rowH - 26, max: sz, weight: 700, family: PLEX_MONO, lh: 1.05, maxLines: 2 });
    const shown = T >= settle + 0.1 ? fn : { ...fn, lines: fn.lines.map((l, k) => flap(l, T, settle + 0.1, i * 3 + k)) };
    drawFit(g, shown, { x: x0 + 360, w: nameW, top: y + (rowH - 10 - fn.lines.length * fn.size * 1.05) / 2, weight: 700, family: PLEX_MONO, color: '#fff', lh: 1.05 });
    if (T >= settle + 0.2) {
      const bw = 112;
      g.beginPath();
      g.roundRect(x0 + PW - 40 - bw - 8, y + (rowH - 10 - 54) / 2, bw, 54, 10);
      g.fillStyle = m.home ? pal.red : '#3a3f43';
      g.fill();
      text(g, m.home ? 'DOM' : 'EXT', x0 + PW - 48 - bw / 2, y + (rowH - 10 - 54) / 2 + 8, 36, 700, PLEX_MONO, m.home ? pal.onPrimary : '#fff', 'center', 2);
    }
  });
  g.restore();
}

/* ---------- Clôture ---------- */
function outro(g: Ctx2D, c: Ctx) {
  const { T, tl, pal, assets } = c, o = tl.outro, u = T - o.s;
  if (u < 0.3) return;
  const p1 = spring(T, o.s + 0.35, 2, 0.4);
  g.save();
  g.translate(540, 760);
  g.scale(p1, p1);
  g.rotate(-0.05);
  const f1 = fitText(g, 'VENEZ NOUS', { maxW: 920, maxH: 180, max: 150, weight: 800, family: PROMPT, maxLines: 1, italic: true });
  const f2 = fitText(g, 'ENCOURAGER !', { maxW: 920, maxH: 180, max: 150, weight: 800, family: PROMPT, maxLines: 1, italic: true });
  g.shadowColor = 'rgba(0,0,0,0.5)';
  g.shadowBlur = 30;
  drawFit(g, f1, { x: -460, w: 920, top: -f1.size, weight: 800, family: PROMPT, color: '#fff', align: 'center', italic: true });
  drawFit(g, f2, { x: -460, w: 920, top: 0, weight: 800, family: PROMPT, color: '#fff', align: 'center', italic: true });
  g.restore();
  const chips: [string, string][] = [];
  if (tl.nHome) chips.push([HOUSE, `${tl.nHome} au club`]);
  if (tl.nAway) chips.push([PLANE, `${tl.nAway} en déplacement`]);
  g.font = font(700, 40, PROMPT);
  const ws = chips.map(([, l]) => measure(g, l) + 100);
  let x = 540 - (ws.reduce((a, b) => a + b, 0) + 24 * (chips.length - 1)) / 2;
  chips.forEach(([ic, l], i) => {
    const p = spring(T, o.s + 0.7 + i * 0.12, 2.8, 0.4);
    g.save();
    g.translate(x + ws[i] / 2, 1000);
    g.scale(p, p);
    g.beginPath();
    g.roundRect(-ws[i] / 2, -40, ws[i], 80, 40);
    g.fillStyle = i ? INK : '#fff';
    g.fill();
    icon(g, ic, -ws[i] / 2 + 28, -19, 38, i ? '#fff' : pal.primaryInk);
    text(g, l, -ws[i] / 2 + 78, -22, 40, 700, PROMPT, i ? '#fff' : pal.primaryInk, 'left');
    g.restore();
    x += ws[i] + 24;
  });
  if (assets.partners.length) {
    const pr = prog(T, o.s + 1.1, 0.8, ease.expoOut);
    // Une rangée jusqu'à 5 logos, deux au-delà (10 au plus) : le bloc remonte pour finir au-dessus
    // de la zone sûre basse (SAFE_BOTTOM, 1540).
    const n = assets.partners.length, by = n > 5 ? 1240 : 1350;
    // Voile sombre sous le bloc : détache le titre et les pastilles des lignes du court.
    const vg = g.createLinearGradient(0, by - 100, 0, by + 350);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(0.25, `rgba(0,0,0,${0.42 * pr})`);
    vg.addColorStop(1, `rgba(0,0,0,${0.5 * pr})`);
    g.fillStyle = vg;
    g.fillRect(0, by - 100, 1080, 450);
    text(g, 'Merci à nos partenaires', 540, by - 50, 30, 600, MANROPE, `rgba(255,255,255,${0.85 * pr})`, 'center', 1);
    partnerPlates(g, assets.partners, 60, by, 960, n > 5 ? 290 : 140, pr, { radius: 20, gap: 12, maxH: 136 });
  }
}

/** Dessine l'instant `T` de la story « Court en caméra ». Même signature que `renderRencontresFrame`. */
export function renderCourtFrame(g: Ctx2D, tl: CourtTimeline, T: number, pal: AnimPalette, texts: RencontresTexts, assets: FrameAssets) {
  const cam = cameraAt(tl.cams, T);
  const c: Ctx = { tl, T, pal, texts, assets, cam };
  g.save();
  g.beginPath();
  g.rect(0, 0, tl.W, tl.H);
  g.clip();
  // Secousse légère à chaque impact
  const kick = tl.legs.reduce((a, l) => a + decay(T, l.impact, 12) + (l.lineup ? decay(T, l.lineup.impact, 12) : 0), 0);
  g.translate(Math.sin(T * 80) * kick * 6, Math.cos(T * 60) * kick * 6);
  scene(g, c);
  const b = ballAt(tl, T);
  const ballBehindNet = b && (b.p[2] - COURT.net) * (cam.pos[2] - COURT.net) < 0;
  if (ballBehindNet) ball(g, c);
  net(g, c);
  if (!ballBehindNet) ball(g, c);
  // Vignettage
  const v = g.createRadialGradient(540, 1000, 400, 540, 1000, 1300);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.55)');
  g.fillStyle = v;
  g.fillRect(0, 0, 1080, 1920);
  scoreboard(g, c);
  for (const leg of tl.legs) {
    card(g, c, leg);
    lineupCard(g, c, leg);
  }
  titles(g, c);
  outro(g, c);
  filmGrain(g, T, 0.07);
  const out = prog(T, tl.total - 0.45, 0.45, ease.sineInOut);
  if (out > 0) {
    g.globalAlpha = out;
    g.fillStyle = '#07090c';
    g.fillRect(-20, -20, tl.W + 40, tl.H + 40);
  }
  g.restore();
}
