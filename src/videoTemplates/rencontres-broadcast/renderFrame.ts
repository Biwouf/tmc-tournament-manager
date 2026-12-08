// Rendu Canvas 2D du gabarit « Broadcast TV » : habillage de retransmission sportive (fond sombre
// à balayages de lumière, panneaux de verre dépoli, bandeaux qui s'ouvrent derrière un masque net,
// face-à-face « tale of the tape », chiffres tabulaires IBM Plex Mono, reflets sur les révélations).
// Fonction pure de `T`, sans DOM : tourne telle quelle dans le worker d'export.
import type { AnimPalette } from '../_kit/palette';
import { BIG_SHOULDERS, INSTRUMENT, PLEX_MONO } from '../_kit/fonts';
import { clamp } from '../_kit/motion';
import { COURTS, drawContain, font, measure, type Ctx2D, type FrameAssets } from '../_kit/draw';
import type { RencontresTexts } from '../types';
import { HOUSE, PLANE, crest, drawFit, ease, filmGrain, fitText, icon, lerp, logoPlate, makeCanvas, prog, stagePill, text } from '../_kit/fx';
import { GOLD, SAFE_TOP, clock, dateHeadline, opponentLogo, shortDate } from '../_kit/rencontres';
import { drawPlayerPhoto, lineupRows, playerBig, playerPhoto, playerSmall } from '../_kit/lineup';
import { WIPE, type BroadcastScreen, type BroadcastSeg, type BroadcastTimeline } from './timeline';

type Ctx = { tl: BroadcastTimeline; T: number; pal: AnimPalette; texts: RencontresTexts; assets: FrameAssets };

/** Linéaire au départ, exponentielle à l'arrivée : l'attaque nette des habillages télé. */
const linexpo = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 0.3 * t + 0.7 * ease.expoOut(t));
const WHITE = '#fff', DIM = 'rgba(255,255,255,0.62)';
const LH = 0.92;

/* ---------- Fond : dégradé sombre, grille fine, lignes de court, balayages de lumière ---------- */
function background(g: Ctx2D, { T, pal }: Pick<Ctx, 'T' | 'pal'>) {
  const base = g.createLinearGradient(0, 0, 0, 1920);
  base.addColorStop(0, '#05070b');
  base.addColorStop(0.5, '#0a0e15');
  base.addColorStop(1, '#06080c');
  g.fillStyle = base;
  g.fillRect(0, 0, 1080, 1920);
  // Lueurs : couleur du club en bas à gauche, reflet froid en haut à droite
  let gr = g.createRadialGradient(-80, 1800, 0, -80, 1800, 1200);
  gr.addColorStop(0, pal.redA(0.34));
  gr.addColorStop(1, pal.redA(0));
  g.fillStyle = gr;
  g.fillRect(0, 0, 1080, 1920);
  gr = g.createRadialGradient(1100, 260, 0, 1100, 260, 900);
  gr.addColorStop(0, 'rgba(110,150,210,0.16)');
  gr.addColorStop(1, 'rgba(110,150,210,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 1080, 1920);
  // Grille fine qui dérive très lentement
  g.save();
  g.strokeStyle = 'rgba(255,255,255,0.04)';
  g.lineWidth = 1;
  g.beginPath();
  const oy = (T * 8) % 60;
  for (let x = 0; x <= 1080; x += 60) {
    g.moveTo(x + 0.5, 0);
    g.lineTo(x + 0.5, 1920);
  }
  for (let y = -60; y <= 1920; y += 60) {
    g.moveTo(0, y + oy + 0.5);
    g.lineTo(1080, y + oy + 0.5);
  }
  g.stroke();
  g.restore();
  // Lignes de court en perspective (profondeur), très discrètes
  g.save();
  g.strokeStyle = '#fff';
  g.lineCap = 'round';
  COURTS.story.forEach((l) => {
    g.globalAlpha = l.net ? 0.1 : 0.075;
    g.lineWidth = l.net ? 4 : 2;
    g.beginPath();
    g.moveTo(l.a[0], l.a[1] + 520);
    g.lineTo(l.b[0], l.b[1] + 520);
    g.stroke();
  });
  g.restore();
  // Balayages de lumière : deux bandes obliques qui traversent le cadre en continu
  g.save();
  g.globalCompositeOperation = 'screen';
  for (let k = 0; k < 2; k++) {
    const x = ((T * (95 + k * 45) + k * 820) % 2700) - 800;
    g.save();
    g.translate(x, 960);
    g.transform(1, 0, -0.34, 1, 0, 0);
    const lg = g.createLinearGradient(-260, 0, 260, 0);
    lg.addColorStop(0, 'rgba(190,210,255,0)');
    lg.addColorStop(0.5, `rgba(190,210,255,${k ? 0.05 : 0.075})`);
    lg.addColorStop(1, 'rgba(190,210,255,0)');
    g.fillStyle = lg;
    g.fillRect(-260, -1100, 520, 2200);
    g.restore();
  }
  g.restore();
  // Vignettage
  const v = g.createRadialGradient(540, 960, 380, 540, 960, 1280);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.6)');
  g.fillStyle = v;
  g.fillRect(0, 0, 1080, 1920);
}

/* ---------- Verre dépoli : le fond redessiné en très basse définition derrière chaque panneau ---------- */
let frost: ReturnType<typeof makeCanvas> | null = null;
let frostKey = '';
function frostLayer(c: Ctx) {
  frost ??= makeCanvas(270, 480);
  const key = `${c.T}|${c.pal.red}`;
  if (key !== frostKey) {
    const fg = frost.getContext('2d') as Ctx2D;
    fg.setTransform(0.25, 0, 0, 0.25, 0, 0);
    background(fg, c);
    frostKey = key;
  }
  return frost;
}

/** Contour d'un panneau à coins coupés (haut droit, bas gauche), signature des habillages télé. */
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
function glass(g: Ctx2D, c: Ctx, x: number, y: number, w: number, h: number, o: { cut?: number; accent?: string; tint?: number } = {}) {
  const cut = o.cut ?? 22;
  g.save();
  chamfer(g, x, y, w, h, cut);
  g.clip();
  g.imageSmoothingEnabled = true;
  g.drawImage(frostLayer(c), 0, 0, 1080, 1920);
  g.fillStyle = `rgba(8,12,20,${o.tint ?? 0.5})`;
  g.fillRect(x, y, w, h);
  const lg = g.createLinearGradient(x, y, x + w * 0.4, y + h);
  lg.addColorStop(0, 'rgba(255,255,255,0.13)');
  lg.addColorStop(0.45, 'rgba(255,255,255,0.03)');
  lg.addColorStop(1, 'rgba(255,255,255,0.07)');
  g.fillStyle = lg;
  g.fillRect(x, y, w, h);
  if (o.accent) {
    g.fillStyle = o.accent;
    g.fillRect(x, y, w, 5);
  }
  g.restore();
  chamfer(g, x, y, w, h, cut);
  g.strokeStyle = 'rgba(255,255,255,0.2)';
  g.lineWidth = 1.5;
  g.stroke();
}

/** Révélation par masque net : le contenu apparaît derrière un bord qui avance. */
function mask(g: Ctx2D, x: number, y: number, w: number, h: number, p: number, dir: 'l' | 'r', f: () => void) {
  if (p <= 0) return;
  g.save();
  g.beginPath();
  if (dir === 'l') g.rect(x, y, w * p, h);
  else g.rect(x + w * (1 - p), y, w * p, h);
  g.clip();
  f();
  g.restore();
}
/** Ligne de texte qui monte derrière le bord haut de sa boîte. */
function lineReveal(g: Ctx2D, x: number, top: number, w: number, lh: number, p: number, f: () => void) {
  if (p <= 0) return;
  g.save();
  g.beginPath();
  g.rect(x, top - 4, w, lh + 8);
  g.clip();
  g.translate(0, (1 - p) * lh * 0.9);
  g.globalAlpha *= Math.min(1, p * 3);
  f();
  g.restore();
}
/** Reflet : bande de lumière oblique qui traverse la boîte (à appeler sous un clip). */
function glint(g: Ctx2D, p: number, x: number, y: number, w: number, h: number, strength = 0.3) {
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
function glintOn(g: Ctx2D, p: number, x: number, y: number, w: number, h: number, cut = 22, strength = 0.3) {
  g.save();
  chamfer(g, x, y, w, h, cut);
  g.clip();
  glint(g, p, x, y, w, h, strength);
  g.restore();
}

/* ---------- Coin d'écran : pastille « programme » façon logo de chaîne ---------- */
function bug(g: Ctx2D, { T, pal, texts, assets, tl }: Ctx) {
  const p = prog(T, 0.15, 0.6, linexpo);
  if (p <= 0) return;
  const y = SAFE_TOP + 12, h = 60;
  g.save();
  g.translate(0, 0);
  mask(g, 48, y - 10, 700, 120, p, 'l', () => {
    crest(g, assets, texts.kicker, pal, 48, y - 6, 72, true, BIG_SHOULDERS);
    const x1 = 136;
    g.font = font(700, 26, INSTRUMENT);
    const w1 = measure(g, 'PROGRAMME', 3) + 40;
    g.fillStyle = pal.red;
    g.fillRect(x1, y, w1, h);
    text(g, 'PROGRAMME', x1 + 20, y + (h - 26) / 2, 26, 700, INSTRUMENT, WHITE, 'left', 3);
    const label = shortDate(tl.days);
    g.font = font(700, 28, PLEX_MONO);
    const w2 = measure(g, label, 2) + 40;
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.fillRect(x1 + w1, y, w2, h);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fillRect(x1 + w1, y, 2, h);
    text(g, label, x1 + w1 + 20, y + (h - 28) / 2, 28, 700, PLEX_MONO, WHITE, 'left', 2);
    text(g, texts.kicker, x1, y + h + 12, 20, 500, PLEX_MONO, DIM, 'left', 5);
  });
  glintOn(g, prog(T, 0.55, 0.7), 48, y - 6, 560, h + 12, 0, 0.35);
  g.restore();
}

/* ---------- Intro : carton titre ---------- */
function intro(g: Ctx2D, c: Ctx, u: number) {
  const { tl, pal, texts } = c;
  const d = dateHeadline(tl.days);
  const f1 = fitText(g, 'PROCHAINES', { maxW: 860, maxH: 240, max: 240, weight: 900, family: BIG_SHOULDERS, lh: LH, maxLines: 1 });
  const f2 = fitText(g, 'RENCONTRES', { maxW: 860, maxH: 240, max: 240, weight: 900, family: BIG_SHOULDERS, lh: LH, maxLines: 1 });
  const size = Math.min(f1.size, f2.size), lh = size * LH, top = 660, x = 112;
  // Bande d'accent verticale qui se déploie
  const ps = prog(u, 0.05, 0.7, ease.expoOut);
  g.fillStyle = pal.red;
  g.fillRect(60, top + lh * 2 * (1 - ps) * 0.5, 14, lh * 2 * ps);
  const kick = prog(u, 0.1, 0.5, linexpo);
  mask(g, x, top - 90, 860, 60, kick, 'l', () => text(g, texts.kicker, x, top - 80, 28, 500, PLEX_MONO, DIM, 'left', 7));
  [f1, f2].forEach((f, i) => {
    const t = top + i * lh, p = prog(u, 0.2 + i * 0.12, 0.6, ease.expoOut);
    lineReveal(g, x, t, 900, lh, p, () => drawFit(g, { ...f, size }, { x, w: 860, top: t, weight: 900, family: BIG_SHOULDERS, color: i ? 'rgba(255,255,255,0.92)' : WHITE, lh: LH }));
  });
  // Bandeau bas : date, nombre de rencontres, horaires
  const by = top + lh * 2 + 70, bw = 960, bh = 190, bp = prog(u, 0.6, 0.55, linexpo);
  mask(g, 48, by - 10, bw + 24, bh + 20, bp, 'l', () => {
    glass(g, c, 60, by, bw, bh, { accent: pal.red });
    const fd = fitText(g, d.long, { maxW: bw - 60, maxH: 84, max: 84, weight: 900, family: BIG_SHOULDERS, maxLines: 1 });
    drawFit(g, fd, { x: 90, w: bw - 60, top: by + 26, weight: 900, family: BIG_SHOULDERS, color: WHITE });
    const hours = tl.days.map((x) => x.hours.split(' · ').map(clock).join('  ')).join('   /   ');
    text(g, `${tl.n} RENCONTRE${tl.n > 1 ? 'S' : ''}`, 90, by + 130, 28, 700, INSTRUMENT, pal.lightA(1), 'left', 5);
    text(g, hours, 60 + bw - 30, by + 126, 32, 700, PLEX_MONO, WHITE, 'right', 1);
  });
  glintOn(g, prog(u, 1.0, 0.8), 60, by, bw, bh);
  glint(g, prog(u, 0.75, 0.9), 40, top - 60, 1000, lh * 2 + 80, 0.12);
}

/* ---------- Face-à-face d'une rencontre ---------- */
const PX = [48, 552], PW = 480, PY = 500, PH = 630;
function matchScene(g: Ctx2D, sc: BroadcastScreen, c: Ctx, u: number) {
  const { tl, pal, texts, assets } = c, m = sc.m;
  g.save();
  const push = 1 + 0.012 * u;
  g.translate(540, 900);
  g.scale(push, push);
  g.translate(-540, -900);

  // En-tête : n° de rencontre, catégorie (une fois), compétition
  const hp = prog(u, 0.05, 0.5, linexpo), hy = 372, hh = 70;
  mask(g, 48, hy - 4, 984, hh + 8, hp, 'l', () => {
    g.fillStyle = pal.red;
    g.fillRect(48, hy, 8, hh);
    text(g, `${String(sc.i + 1).padStart(2, '0')}`, 76, hy + 6, 50, 700, PLEX_MONO, WHITE, 'left');
    text(g, `/${String(tl.n).padStart(2, '0')}`, 76 + 62, hy + 24, 28, 500, PLEX_MONO, DIM, 'left');
    const cat = m.cat.toUpperCase(), cx = 228;
    g.font = font(700, 30, INSTRUMENT);
    const cw = measure(g, cat, 3) + 40;
    g.fillStyle = 'rgba(255,255,255,0.14)';
    g.fillRect(cx, hy + 6, cw, hh - 12);
    g.fillStyle = pal.red;
    g.fillRect(cx, hy + 6, 4, hh - 12);
    text(g, cat, cx + 22, hy + (hh - 30) / 2, 30, 700, INSTRUMENT, WHITE, 'left', 3);
    // Phase finale : pastille dorée du stade après la catégorie.
    const sw = m.stage ? stagePill(g, m.stage, cx + cw + 18, hy + 6, hh - 12, 30, 700, INSTRUMENT, '#141012', 3) + 18 : 0;
    const compX = cx + cw + 28 + sw, compW = 1032 - compX;
    const fc = fitText(g, m.comp.toUpperCase(), { maxW: compW, maxH: hh - 6, max: 28, weight: 600, family: INSTRUMENT, lh: 1.1, maxLines: 2, ls: 0.04 });
    drawFit(g, fc, { x: compX, w: compW, top: hy + (hh - fc.lines.length * fc.size * 1.1) / 2, weight: 600, family: INSTRUMENT, color: DIM, lh: 1.1, align: 'right', ls: 0.04 });
  });

  // Deux colonnes. Le club garde son blason ; l'adversaire montre son logo s'il en a un, sinon une
  // composition purement typographique (le nom en grand, jamais d'initiales).
  const iw = PW - 48;
  const oppLogo = opponentLogo(m, assets.images);
  const nameOf = (side: 0 | 1) => (side ? m.opp.name : texts.homeName);
  const LOGO_H = 190, NAME_TOP = PY + 285;
  // Sans logo, le nom adverse laisse 44 px côté losange VS pour ne jamais passer dessous.
  const inset = oppLogo ? 0 : 44;
  const fitName = (s: 0 | 1, o: { maxH: number; max: number }) =>
    fitText(g, nameOf(s), { maxW: s && inset ? iw - inset : iw, maxH: o.maxH, max: o.max, weight: 900, family: BIG_SHOULDERS, lh: LH, maxLines: 3 });
  // Avec logo : même taille de nom des deux côtés. Sans logo : le nom adverse occupe la place du blason.
  const typo = !oppLogo;
  const club0 = fitName(0, { maxH: LOGO_H, max: 120 }), opp0 = fitName(1, { maxH: LOGO_H, max: 120 });
  const size = Math.min(club0.size, opp0.size);
  const nameFits = [fitName(0, { maxH: LOGO_H, max: size }), typo ? fitName(1, { maxH: 300, max: 150 }) : fitName(1, { maxH: LOGO_H, max: size })];
  const sizes = [nameFits[0].size, nameFits[1].size];
  const maxLines = Math.max(nameFits[0].lines.length, nameFits[1].lines.length);
  const nameTops = [NAME_TOP + (LOGO_H - nameFits[0].lines.length * sizes[0] * LH) / 2, typo ? PY + 78 + (360 - nameFits[1].lines.length * sizes[1] * LH) / 2 : NAME_TOP + (LOGO_H - maxLines * sizes[1] * LH) / 2];
  if (!typo) nameTops[0] = nameTops[1];

  [0, 1].forEach((s) => {
    const x = PX[s], p = prog(u, 0.12 + s * 0.1, 0.55, linexpo), club = s === 0;
    mask(g, x - 4, PY - 4, PW + 8, PH + 8, p, club ? 'l' : 'r', () => {
      glass(g, c, x, PY, PW, PH, { accent: club ? pal.red : 'rgba(255,255,255,0.55)' });
      // Phase finale : panneau du club cerclé d'or.
      if (club && m.stage) { g.save(); chamfer(g, x, PY, PW, PH, 22); g.lineWidth = 6; g.strokeStyle = GOLD; g.stroke(); g.restore(); }
      const role = (club ? m.home : !m.home) ? 'RECEVANT' : 'VISITEUR';
      text(g, role, x + 24, PY + 30, 22, 500, PLEX_MONO, DIM, 'left', 5);
      const cs = 180, cxm = x + (PW - cs) / 2, cym = PY + 78;
      if (club) crest(g, assets, texts.kicker, pal, cxm, cym, cs, true, BIG_SHOULDERS);
      else if (oppLogo) logoPlate(g, oppLogo, cxm, cym, cs);
      else {
        // Typographie : filet d'accent en tête, nom répété en contour dégradé au-dessus et au-dessous
        // (effet d'écho des cartons de générique), le nom plein au centre.
        const rp = ease.expoOut(prog(u, 0.3, 0.6));
        g.fillStyle = 'rgba(255,255,255,0.22)';
        g.fillRect(x + 24, PY + 66, iw * rp, 2);
        g.fillStyle = pal.red;
        g.fillRect(x + 24, PY + 64, 64 * rp, 6);
        const ef = nameFits[1], base = g.globalAlpha, step = ef.lines.length * sizes[1] * LH + 18, ep = prog(u, 0.55, 0.7, ease.expoOut);
        g.save();
        g.beginPath();
        g.rect(x + 6, PY + 80, PW - 12, 404);
        g.clip();
        for (let k = 1; k <= 3; k++) for (const dir of [-1, 1]) {
          g.globalAlpha = base * ep * [0, 0.34, 0.16, 0.07][k];
          drawFit(g, ef, { x: x + 24 + inset, w: iw - inset, top: nameTops[1] + dir * k * step, weight: 900, family: BIG_SHOULDERS, color: '#fff', lh: LH, align: 'center', stroke: 1.6 });
        }
        g.restore();
      }
      // Nom : monte derrière un masque, auto-ajusté
      const nf = nameFits[s], sz = sizes[s], lh = sz * LH, np = prog(u, 0.32 + s * 0.08, 0.6, ease.expoOut);
      nf.lines.forEach((line, i) => {
        const t = nameTops[s] + i * lh;
        lineReveal(g, x + 12, t, PW - 24, lh, clamp(np * 1.3 - i * 0.15, 0, 1), () =>
          drawFit(g, { lines: [line], size: sz, widths: [nf.widths[i]] }, { x: x + 24 + (s && inset ? inset : 0), w: s && inset ? iw - inset : iw, top: t, weight: 900, family: BIG_SHOULDERS, color: WHITE, lh: LH, align: 'center' }));
      });
      g.fillStyle = 'rgba(255,255,255,0.18)';
      g.fillRect(x + 24, PY + 494, iw * ease.expoOut(prog(u, 0.5, 0.5)), 2);
      const tag = club ? m.team : m.opp.sub || ' ';
      const ft = fitText(g, tag, { maxW: iw, maxH: 62, max: 32, weight: 700, family: INSTRUMENT, lh: 1.05, maxLines: 2, ls: 0.1 });
      const tp = prog(u, 0.55, 0.4, linexpo);
      g.save();
      g.globalAlpha *= tp;
      drawFit(g, ft, { x: x + 24, w: iw, top: PY + 506 + (62 - ft.lines.length * ft.size * 1.05) / 2, weight: 700, family: INSTRUMENT, color: club ? pal.lightA(1) : DIM, lh: 1.05, align: 'center', ls: 0.1 });
      g.restore();
    });
  });

  // Médaillon VS, losange net entre les deux panneaux
  const vp = prog(u, 0.45, 0.45, ease.expoOut);
  if (vp > 0) {
    g.save();
    g.translate(540, PY + 168);
    g.scale(vp, vp);
    g.rotate(Math.PI / 4);
    g.fillStyle = '#0a0e15';
    g.fillRect(-48, -48, 96, 96);
    g.strokeStyle = pal.red;
    g.lineWidth = 4;
    g.strokeRect(-48, -48, 96, 96);
    g.rotate(-Math.PI / 4);
    text(g, 'VS', 0, -29, 58, 900, BIG_SHOULDERS, WHITE, 'center', 2);
    g.restore();
    const ring = prog(u, 0.45, 0.7, ease.expoOut);
    if (ring < 1) {
      g.save();
      g.strokeStyle = `rgba(255,255,255,${0.5 * (1 - ring)})`;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(540, PY + 168, 60 + 110 * ring, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
  }

  // Barre centrale : horaire tabulaire + lieu
  const by = PY + PH - 30, bh = 160, bp = prog(u, 0.62, 0.55, linexpo), timeW = 340;
  mask(g, 40, by - 6, 1000, bh + 12, bp, 'l', () => {
    glass(g, c, 48, by, 984, bh, { cut: 26, tint: 0.62 });
    g.save();
    chamfer(g, 48, by, 984, bh, 26);
    g.clip();
    const ag = g.createLinearGradient(48, by, 48 + timeW, by + bh);
    ag.addColorStop(0, pal.red);
    ag.addColorStop(1, pal.shadeA(1, 30));
    g.fillStyle = ag;
    g.fillRect(48, by, timeW, bh);
    g.fillStyle = 'rgba(255,255,255,0.28)';
    g.fillRect(48 + timeW, by, 3, bh);
    g.restore();
    text(g, 'COUP D’ENVOI', 48 + timeW / 2, by + 18, 20, 500, PLEX_MONO, 'rgba(255,255,255,0.8)', 'center', 5);
    text(g, clock(m.time), 48 + timeW / 2 + 4, by + 46, 92, 700, PLEX_MONO, WHITE, 'center');
    const vx = 48 + timeW + 36, vw = 984 - timeW - 72;
    icon(g, m.home ? HOUSE : PLANE, vx, by + 44, 58, WHITE);
    const label = m.home ? 'À DOMICILE' : 'DÉPLACEMENT';
    const fv = fitText(g, label, { maxW: vw - 84, maxH: 74, max: 74, weight: 900, family: BIG_SHOULDERS, maxLines: 1 });
    drawFit(g, fv, { x: vx + 84, w: vw - 84, top: by + 28, weight: 900, family: BIG_SHOULDERS, color: WHITE });
    text(g, m.home ? 'AU CLUB' : 'CHEZ L’ADVERSAIRE', vx + 86, by + 108, 24, 500, PLEX_MONO, DIM, 'left', 5);
  });

  // « À suivre » : tous les horaires du jour, la rencontre courante en accent
  const cp = prog(u, 0.85, 0.5, linexpo);
  const gap = 12, cwid = Math.min(200, (984 - gap * (tl.n - 1)) / tl.n), cy = 1330;
  if (cp > 0 && cwid >= 100) {
    g.save();
    g.globalAlpha *= cp;
    const total = cwid * tl.n + gap * (tl.n - 1), x0 = 540 - total / 2;
    tl.screens.forEach((o, i) => {
      const x = x0 + i * (cwid + gap), cur = i === sc.i;
      g.fillStyle = cur ? pal.red : 'rgba(255,255,255,0.07)';
      g.fillRect(x, cy, cwid, 62);
      if (!cur) {
        g.strokeStyle = 'rgba(255,255,255,0.18)';
        g.lineWidth = 1.5;
        g.strokeRect(x + 0.75, cy + 0.75, cwid - 1.5, 60.5);
      }
      text(g, clock(o.m.time), x + cwid / 2, cy + 15, Math.min(30, cwid * 0.2), 700, PLEX_MONO, cur ? WHITE : i < sc.i ? 'rgba(255,255,255,0.35)' : DIM, 'center', 1);
    });
    g.restore();
  }

  // Reflets sur les révélations
  const gp = prog(u, 0.75, 0.7);
  PX.forEach((x) => glintOn(g, gp, x, PY, PW, PH));
  glintOn(g, prog(u, 0.95, 0.7), 48, by, 984, bh, 26);
  g.restore();
}

/* ---------- Compo : panneau de verre « composition d'équipe », une ligne par joueur ---------- */
const pad2 = (n: number) => String(n).padStart(2, '0');
function lineupScene(g: Ctx2D, sc: BroadcastScreen, c: Ctx, u: number) {
  const { tl, pal, assets, T } = c, m = sc.m, ps = m.players ?? [];
  g.save();
  const push = 1 + 0.012 * u;
  g.translate(540, 900);
  g.scale(push, push);
  g.translate(-540, -900);

  // En-tête : n° de rencontre, « COMPO », équipe et adversaire
  const hp = prog(u, 0.05, 0.5, linexpo), hy = 372, hh = 70;
  mask(g, 48, hy - 4, 984, hh + 8, hp, 'l', () => {
    g.fillStyle = pal.red;
    g.fillRect(48, hy, 8, hh);
    text(g, pad2(sc.i + 1), 76, hy + 6, 50, 700, PLEX_MONO, WHITE, 'left');
    text(g, `/${pad2(tl.n)}`, 76 + 62, hy + 24, 28, 500, PLEX_MONO, DIM, 'left');
    const cx = 228, tag = 'COMPO';
    g.font = font(700, 30, INSTRUMENT);
    const cw = measure(g, tag, 3) + 40;
    g.fillStyle = 'rgba(255,255,255,0.14)';
    g.fillRect(cx, hy + 6, cw, hh - 12);
    g.fillStyle = pal.red;
    g.fillRect(cx, hy + 6, 4, hh - 12);
    text(g, tag, cx + 22, hy + (hh - 30) / 2, 30, 700, INSTRUMENT, WHITE, 'left', 3);
    const rx = cx + cw + 28, rw = 1032 - rx;
    const fr = fitText(g, `${m.team} · VS ${m.opp.name}`.toUpperCase(), { maxW: rw, maxH: hh - 6, max: 28, weight: 600, family: INSTRUMENT, lh: 1.1, maxLines: 2, ls: 0.04 });
    drawFit(g, fr, { x: rx, w: rw, top: hy + (hh - fr.lines.length * fr.size * 1.1) / 2, weight: 600, family: INSTRUMENT, color: DIM, lh: 1.1, align: 'right', ls: 0.04 });
  });

  const px = 48, py = 470, pw = 984, pp = prog(u, 0.08, 0.55, linexpo);
  const heading = (right: string) => {
    text(g, 'COMPOSITION D’ÉQUIPE', px + 28, py + 30, 22, 500, PLEX_MONO, DIM, 'left', 6);
    if (right) text(g, right, px + pw - 28, py + 30, 22, 500, PLEX_MONO, DIM, 'right', 6);
  };
  if (!ps.length) {
    // Compo pas encore saisie : trois lignes fantômes dans le panneau, balayées par un reflet
    const ph = 690;
    mask(g, px - 4, py - 4, pw + 8, ph + 8, pp, 'l', () => {
      glass(g, c, px, py, pw, ph, { accent: pal.red });
      heading('');
      lineupRows(3, { x: px + 24, y: py + 90, w: pw - 48, h: 3 * 112 + 2 * 14 }, { gap: 14, maxH: 112 }).forEach((r, i) => {
        g.fillStyle = 'rgba(255,255,255,0.04)';
        g.fillRect(r.x, r.y, r.w, r.h);
        g.strokeStyle = 'rgba(255,255,255,0.14)';
        g.lineWidth = 1.5;
        g.setLineDash([10, 8]);
        g.strokeRect(r.x + 0.75, r.y + 0.75, r.w - 1.5, r.h - 1.5);
        g.setLineDash([]);
        g.fillStyle = 'rgba(255,255,255,0.08)';
        g.fillRect(r.x + 24, r.y + (r.h - 72) / 2, 72, 72);
        g.fillStyle = 'rgba(255,255,255,0.10)';
        g.fillRect(r.x + 124, r.y + r.h / 2 - 22, 300 - i * 50, 14);
        g.fillRect(r.x + 124, r.y + r.h / 2 + 8, 170 - i * 20, 10);
      });
      const fl = fitText(g, 'COMPO À VENIR', { maxW: pw - 80, maxH: 130, max: 130, weight: 900, family: BIG_SHOULDERS, maxLines: 1 });
      const lp = prog(u, 0.4, 0.55, ease.expoOut);
      g.save();
      g.globalAlpha *= lp;
      drawFit(g, fl, { x: px + 40, w: pw - 80, top: py + 90 + 3 * 112 + 28 + 36 + (1 - lp) * 30, weight: 900, family: BIG_SHOULDERS, color: WHITE, align: 'center' });
      g.restore();
    });
    glintOn(g, prog(u, 0.7, 0.9), px, py, pw, ph);
    g.restore();
    return;
  }

  const gap = 12, rh = Math.min(ps.length <= 3 ? 210 : ps.length === 4 ? 190 : 170, (900 - gap * (ps.length - 1)) / ps.length), areaH = ps.length * rh + (ps.length - 1) * gap, ph = 80 + areaH + 28;
  mask(g, px - 4, py - 4, pw + 8, ph + 8, pp, 'l', () => {
    glass(g, c, px, py, pw, ph, { accent: pal.red });
    heading(`${pad2(ps.length)} JOUEUR${ps.length > 1 ? 'S' : ''}`);
  });
  const rows = lineupRows(ps.length, { x: px + 24, y: py + 80, w: pw - 48, h: areaH }, { gap, maxH: rh });
  ps.forEach((p, i) => {
    const r = rows[i], rp = prog(u, 0.22 + i * 0.09, 0.5, linexpo);
    mask(g, r.x - 2, r.y - 2, r.w + 4, r.h + 4, rp, 'l', () => {
      g.fillStyle = 'rgba(255,255,255,0.055)';
      g.fillRect(r.x, r.y, r.w, r.h);
      g.fillStyle = p.captain ? pal.red : 'rgba(255,255,255,0.28)';
      g.fillRect(r.x, r.y, 6, r.h);
      text(g, pad2(i + 1), r.x + 30, r.y + (r.h - 28) / 2, 28, 500, PLEX_MONO, DIM, 'left');
      // Portrait carré : photo en travelling lent, ou monogramme sur aplat de verre
      const sz = r.h - 20, ix = r.x + 92, iy = r.y + 10;
      g.save();
      g.beginPath();
      g.rect(ix, iy, sz, sz);
      g.clip();
      const img = playerPhoto(p, assets.images);
      if (img) drawPlayerPhoto(g, img, ix, iy, sz, sz, T, sc.s, sc.e - sc.s, { index: i });
      else {
        const mg = g.createLinearGradient(ix, iy, ix + sz, iy + sz);
        mg.addColorStop(0, 'rgba(255,255,255,0.16)');
        mg.addColorStop(1, 'rgba(255,255,255,0.05)');
        g.fillStyle = mg;
        g.fillRect(ix, iy, sz, sz);
        text(g, p.initials, ix + sz / 2, iy + sz * 0.2, sz * 0.46, 900, BIG_SHOULDERS, WHITE, 'center', sz * 0.01);
        g.fillStyle = pal.red;
        g.fillRect(ix, iy + sz - 5, sz, 5);
      }
      g.restore();
      g.strokeStyle = 'rgba(255,255,255,0.25)';
      g.lineWidth = 1.5;
      g.strokeRect(ix + 0.75, iy + 0.75, sz - 1.5, sz - 1.5);
      // Classement à droite, chiffres tabulaires
      const rkW = p.rank ? 200 : 0;
      if (p.rank) {
        const rx = r.x + r.w - 28;
        text(g, 'CLASSEMENT', rx, r.y + r.h / 2 - 50, 16, 500, PLEX_MONO, DIM, 'right', 4);
        text(g, p.rank, rx, r.y + r.h / 2 - 26, Math.min(60, r.h * 0.4), 700, PLEX_MONO, WHITE, 'right');
      }
      // Nom en grand (auto-ajusté), prénom et capitaine dessous
      const x0 = ix + sz + 26, nameW = r.x + r.w - 28 - rkW - 16 - x0;
      const small = playerSmall(p).toUpperCase(), ss = Math.min(26, Math.max(20, r.h * 0.17));
      const fn = fitText(g, playerBig(p), { maxW: nameW, maxH: r.h * 0.52, max: r.h * 0.52, weight: 900, family: BIG_SHOULDERS, lh: LH, maxLines: 1, ls: 0.01 });
      const hasSub = !!small || p.captain, total = fn.size * LH + (hasSub ? ss + 10 : 0), top = r.y + (r.h - total) / 2;
      drawFit(g, fn, { x: x0, w: nameW, top, weight: 900, family: BIG_SHOULDERS, color: WHITE, lh: LH, ls: 0.01 });
      if (hasSub) {
        const sy = top + fn.size * LH + 10;
        let sx = x0;
        if (small) {
          const fs = fitText(g, small, { maxW: Math.max(60, nameW - (p.captain ? 190 : 0)), maxH: ss + 4, max: ss, weight: 600, family: INSTRUMENT, maxLines: 1, ls: 0.1 });
          drawFit(g, fs, { x: sx, w: fs.widths[0] ?? 0, top: sy, weight: 600, family: INSTRUMENT, color: DIM, ls: 0.1 });
          sx += (fs.widths[0] ?? 0) + 18;
        }
        if (p.captain) {
          g.font = font(500, 17, PLEX_MONO);
          const cw = measure(g, 'CAPITAINE', 3) + 24;
          g.strokeStyle = pal.red;
          g.lineWidth = 2;
          g.strokeRect(sx + 1, sy, cw - 2, ss + 2);
          text(g, 'CAPITAINE', sx + 12, sy + (ss + 2 - 17) / 2, 17, 500, PLEX_MONO, WHITE, 'left', 3);
        }
      }
      if (i < ps.length - 1) {
        g.fillStyle = 'rgba(255,255,255,0.08)';
        g.fillRect(r.x, r.y + r.h + gap / 2 - 0.5, r.w, 1);
      }
    });
  });
  glintOn(g, prog(u, 0.7, 0.9), px, py, pw, ph);
  g.restore();
}

/* ---------- Récap : grille horaire ---------- */
function recapScene(g: Ctx2D, c: Ctx, u: number) {
  const { tl, pal } = c, d = dateHeadline(tl.days);
  const x = 112;
  const ps = prog(u, 0.05, 0.6, ease.expoOut);
  g.fillStyle = pal.red;
  g.fillRect(60, 372, 14, 140 * ps);
  const ft = fitText(g, 'LE PROGRAMME', { maxW: 860, maxH: 120, max: 120, weight: 900, family: BIG_SHOULDERS, lh: LH, maxLines: 1 });
  lineReveal(g, x, 372, 900, ft.size * LH, prog(u, 0.12, 0.55, ease.expoOut), () => drawFit(g, ft, { x, w: 860, top: 372, weight: 900, family: BIG_SHOULDERS, color: WHITE, lh: LH }));
  mask(g, x, 372 + ft.size * LH + 6, 940, 40, prog(u, 0.25, 0.5, linexpo), 'l', () =>
    text(g, `${d.long}  ·  ${tl.n} RENCONTRE${tl.n > 1 ? 'S' : ''}`, x, 372 + ft.size * LH + 14, 22, 500, PLEX_MONO, DIM, 'left', 2));

  const rows = tl.screens, n = rows.length;
  const ty = 590, tx = 48, tw = 984, headH = 62;
  const rowH = Math.min(170, (1480 - ty - headH - 24) / n), th = headH + rowH * n + 24;
  const tp = prog(u, 0.3, 0.55, linexpo);
  mask(g, tx - 6, ty - 6, tw + 12, th + 12, tp, 'l', () => {
    glass(g, c, tx, ty, tw, th, { accent: pal.red, tint: 0.58 });
    text(g, 'HEURE', tx + 36, ty + 24, 20, 500, PLEX_MONO, DIM, 'left', 5);
    text(g, 'RENCONTRE', tx + 250, ty + 24, 20, 500, PLEX_MONO, DIM, 'left', 5);
    text(g, 'LIEU', tx + tw - 36, ty + 24, 20, 500, PLEX_MONO, DIM, 'right', 5);
    g.fillStyle = 'rgba(255,255,255,0.16)';
    g.fillRect(tx + 24, ty + headH - 4, tw - 48, 2);
  });
  // Surbrillance qui parcourt les lignes une fois le tableau en place
  const settle = 0.5 + 0.14 * n + 0.5;
  const cur = u > settle ? Math.floor((u - settle) / 0.55) % n : -1;
  rows.forEach((sc, i) => {
    const m = sc.m, y = ty + headH + i * rowH, p = prog(u, 0.5 + i * 0.14, 0.5, linexpo), h = rowH;
    mask(g, tx, y, tw, h, p, 'l', () => {
      if (cur === i) {
        const hl = g.createLinearGradient(tx, 0, tx + tw, 0);
        hl.addColorStop(0, pal.redA(0.4));
        hl.addColorStop(1, pal.redA(0.04));
        g.fillStyle = hl;
        g.fillRect(tx + 6, y + 4, tw - 12, h - 8);
        g.fillStyle = pal.red;
        g.fillRect(tx + 6, y + 4, 6, h - 8);
      }
      if (i) {
        g.fillStyle = 'rgba(255,255,255,0.1)';
        g.fillRect(tx + 24, y, tw - 48, 1.5);
      }
      const ts = Math.min(64, h * 0.4);
      text(g, clock(m.time), tx + 36, y + (h - ts) / 2, ts, 700, PLEX_MONO, WHITE, 'left');
      const rl = opponentLogo(m, c.assets.images), ls = Math.min(76, h - 36), nx = rl ? tx + 250 + ls + 22 : tx + 250;
      if (rl) logoPlate(g, rl, tx + 250, y + (h - ls) / 2, ls);
      const midW = tw - (nx - tx) - 36 - 190;
      const meta = h > 110 ? 26 : 22;
      const sw = m.stage ? stagePill(g, m.stage, nx, y + 13, meta + 6, meta, 700, INSTRUMENT, '#141012', 2) + 12 : 0;
      text(g, `${m.team} · ${m.cat.toUpperCase()}`, nx + sw, y + 16, meta, 600, INSTRUMENT, pal.lightA(1), 'left', 2);
      // Phase finale : filet doré à gauche de la ligne.
      if (m.stage) { g.fillStyle = GOLD; g.fillRect(tx + 14, y + 8, 6, h - 16); }
      const fn = fitText(g, m.oppFull, { maxW: midW, maxH: h - meta - 36, max: 60, weight: 900, family: BIG_SHOULDERS, lh: LH, maxLines: 2 });
      drawFit(g, fn, { x: nx, w: midW, top: y + meta + 20 + (h - meta - 36 - fn.lines.length * fn.size * LH) / 2, weight: 900, family: BIG_SHOULDERS, color: WHITE, lh: LH });
      const cw = 158, ch = 54, cx = tx + tw - 36 - cw, cyy = y + (h - ch) / 2;
      g.fillStyle = m.home ? pal.red : 'rgba(255,255,255,0.08)';
      g.fillRect(cx, cyy, cw, ch);
      if (!m.home) {
        g.strokeStyle = 'rgba(255,255,255,0.4)';
        g.lineWidth = 1.5;
        g.strokeRect(cx + 0.75, cyy + 0.75, cw - 1.5, ch - 1.5);
      }
      icon(g, m.home ? HOUSE : PLANE, cx + 16, cyy + 13, 28, WHITE);
      text(g, m.home ? 'CLUB' : 'EXT.', cx + 56, cyy + 14, 26, 700, PLEX_MONO, WHITE, 'left', 2);
    });
  });
  glintOn(g, prog(u, 0.9, 0.9), tx, ty, tw, th, 22, 0.16);
}

/* ---------- Clôture : encouragement, bilan, bandeau de partenaires ---------- */
function outroScene(g: Ctx2D, c: Ctx, u: number) {
  const { tl, pal, assets } = c, x = 112, top = 400;
  const f1 = fitText(g, 'VENEZ NOUS', { maxW: 860, maxH: 200, max: 200, weight: 900, family: BIG_SHOULDERS, lh: LH, maxLines: 1 });
  const f2 = fitText(g, 'ENCOURAGER !', { maxW: 860, maxH: 200, max: 200, weight: 900, family: BIG_SHOULDERS, lh: LH, maxLines: 1 });
  const size = Math.min(f1.size, f2.size), lh = size * LH;
  const ps = prog(u, 0.05, 0.7, ease.expoOut);
  g.fillStyle = pal.red;
  g.fillRect(60, top + lh * (1 - ps), 14, lh * 2 * ps);
  [f1, f2].forEach((f, i) => {
    const t = top + i * lh;
    lineReveal(g, x, t, 900, lh, prog(u, 0.15 + i * 0.12, 0.6, ease.expoOut), () => drawFit(g, { ...f, size }, { x, w: 860, top: t, weight: 900, family: BIG_SHOULDERS, color: WHITE, lh: LH }));
  });

  const tiles: [string, number, string, string][] = [];
  if (tl.nHome) tiles.push([HOUSE, tl.nHome, 'AU CLUB', 'À DOMICILE']);
  if (tl.nAway) tiles.push([PLANE, tl.nAway, 'EN DÉPLACEMENT', 'À L’EXTÉRIEUR']);
  const gap = 24, tw = (984 - gap * (tiles.length - 1)) / tiles.length, ty = top + lh * 2 + 70, th = 290;
  tiles.forEach(([ic, count, label, sub], i) => {
    const tx = 48 + i * (tw + gap), p = prog(u, 0.55 + i * 0.12, 0.55, linexpo);
    mask(g, tx - 4, ty - 4, tw + 8, th + 8, p, 'l', () => {
      glass(g, c, tx, ty, tw, th, { accent: i ? 'rgba(255,255,255,0.55)' : pal.red });
      icon(g, ic, tx + 30, ty + 36, 54, i ? WHITE : pal.lightA(1));
      text(g, sub, tx + tw - 28, ty + 44, 20, 500, PLEX_MONO, DIM, 'right', 4);
      text(g, String(count).padStart(2, '0'), tx + 28, ty + 84, 104, 700, PLEX_MONO, WHITE, 'left');
      const fl = fitText(g, label, { maxW: tw - 56, maxH: 52, max: 52, weight: 900, family: BIG_SHOULDERS, maxLines: 1, ls: 0.04 });
      drawFit(g, fl, { x: tx + 30, w: tw - 56, top: ty + th - 76, weight: 900, family: BIG_SHOULDERS, color: WHITE, ls: 0.04 });
    });
    glintOn(g, prog(u, 1.0 + i * 0.15, 0.7), tx, ty, tw, th);
  });

  // Bandeau de partenaires défilant (ticker), au-dessus de la zone sûre basse
  const parts = assets.partners;
  if (parts.length) {
    const by = ty + th + 70, bh = 170, bp = prog(u, 1.0, 0.55, linexpo);
    mask(g, 40, by - 40, 1000, bh + 50, bp, 'l', () => {
      text(g, 'PARTENAIRES', 60, by - 32, 22, 500, PLEX_MONO, DIM, 'left', 6);
      glass(g, c, 48, by, 984, bh, { tint: 0.45 });
      g.save();
      g.beginPath();
      g.rect(60, by + 8, 960, bh - 16);
      g.clip();
      const pw = 230, ph = 126, pg = 26, period = (pw + pg) * parts.length;
      const reps = Math.ceil(960 / period) + 1, off = ((Math.max(0, u - 1.0) * 130) % period);
      for (let r = 0; r < reps; r++) {
        parts.forEach((img, i) => {
          const px = 60 + 18 + r * period + i * (pw + pg) - off;
          if (px > 1040 || px + pw < 40) return;
          g.fillStyle = '#fff';
          g.fillRect(px, by + (bh - ph) / 2, pw, ph);
          drawContain(g, img, px + 14, by + (bh - ph) / 2 + 10, pw - 28, ph - 20);
        });
      }
      // Fondu sur les bords du bandeau
      for (const [x0, x1, a, b] of [[60, 150, 0.9, 0], [930, 1020, 0, 0.9]] as const) {
        const eg = g.createLinearGradient(x0, 0, x1, 0);
        eg.addColorStop(0, `rgba(10,14,22,${a})`);
        eg.addColorStop(1, `rgba(10,14,22,${b})`);
        g.fillStyle = eg;
        g.fillRect(x0, by + 8, x1 - x0, bh - 16);
      }
      g.restore();
    });
  }
}

/* ---------- Balayage entre deux séquences : bord net oblique, traînée de lumière, liseré d'accent ---------- */
const SLANT = 0.229;
function edge(x: number): (y: number) => number {
  return (y) => x - (y - 960) * SLANT;
}
function wipeClip(g: Ctx2D, x: number) {
  const e = edge(x);
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(e(0), 0);
  g.lineTo(e(1920), 1920);
  g.lineTo(0, 1920);
  g.closePath();
  g.clip();
}
function wipeFlare(g: Ctx2D, x: number, pal: AnimPalette, p: number) {
  const fade = Math.min(1, (1 - p) * 4, p * 8);
  g.save();
  g.globalAlpha = fade;
  g.translate(x, 960);
  g.transform(1, 0, -SLANT, 1, 0, 0);
  const tr = g.createLinearGradient(-220, 0, 0, 0);
  tr.addColorStop(0, 'rgba(255,255,255,0)');
  tr.addColorStop(1, 'rgba(255,255,255,0.22)');
  g.fillStyle = tr;
  g.fillRect(-220, -1000, 220, 2000);
  g.fillStyle = pal.red;
  g.fillRect(0, -1000, 16, 2000);
  g.fillStyle = '#fff';
  g.fillRect(16, -1000, 4, 2000);
  const hl = g.createLinearGradient(20, 0, 70, 0);
  hl.addColorStop(0, 'rgba(255,255,255,0.35)');
  hl.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = hl;
  g.fillRect(20, -1000, 50, 2000);
  g.restore();
}

/** Dessine l'instant `T` de la story « Broadcast TV ». Même signature que `renderRencontresFrame`. */
export function renderBroadcastFrame(g: Ctx2D, tl: BroadcastTimeline, T: number, pal: AnimPalette, texts: RencontresTexts, assets: FrameAssets) {
  const c: Ctx = { tl, T, pal, texts, assets };
  g.save();
  g.beginPath();
  g.rect(0, 0, tl.W, tl.H);
  g.clip();
  background(g, c);

  const draw = (s: BroadcastSeg, u: number) => {
    if (s.kind === 'intro') intro(g, c, u);
    else if (s.kind === 'match') matchScene(g, s.screen!, c, u);
    else if (s.kind === 'lineup') lineupScene(g, s.screen!, c, u);
    else if (s.kind === 'recap') recapScene(g, c, u);
    else outroScene(g, c, u);
  };
  let k = 0;
  tl.segs.forEach((s, i) => { if (T >= s.from) k = i; });
  const cur = tl.segs[k], u = T - cur.from;
  const wp = k > 0 ? (T - cur.from) / WIPE : 1;
  if (k > 0 && wp < 1) {
    const prev = tl.segs[k - 1];
    draw(prev, T - prev.from);
    const x = lerp(-400, 1080 + 460, linexpo(wp));
    g.save();
    wipeClip(g, x);
    background(g, c);
    draw(cur, u);
    g.restore();
    wipeFlare(g, x, pal, wp);
  } else draw(cur, u);

  bug(g, c);
  filmGrain(g, T, 0.07);
  const out = prog(T, tl.total - 0.45, 0.45, ease.sineInOut);
  if (out > 0) {
    g.globalAlpha = out;
    g.fillStyle = '#05070b';
    g.fillRect(0, 0, tl.W, tl.H);
  }
  g.restore();
}
