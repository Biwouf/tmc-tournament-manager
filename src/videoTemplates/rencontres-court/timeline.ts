// Gabarit « Court en caméra » : un court de tennis en perspective (projection 2D maison, pas de
// 3D WebGL) que la caméra survole ; une balle rebondit de spot en spot, chaque rebond fait
// atterrir la carte d'une rencontre. Calcul pur : séquences, trajectoire de la balle (arcs
// paraboliques), images clés de la caméra.
import type { TeamMatch } from '../../types';
import { STORY_MAX_SECONDS } from '../_kit/storyParts.ts';
import { H, W, groupDays, splitByDuration, type TplDay, type TplRencontre } from '../_kit/rencontres.ts';

/** Point au sol du court, en mètres : X latéral (0 = axe), Z profondeur (0 = fond de court proche). */
export type V3 = [number, number, number];
export type BallArc = { t0: number; t1: number; p0: V3; p1: V3; h: number };
export type CamKey = { t: number; pos: V3; target: V3; /** Ordonnée écran où se projette la cible. */ py: number; ease: 'expo' | 'sine' };
export type CourtLeg = { m: TplRencontre; day: TplDay; i: number; s: number; impact: number; e: number; spot: V3 };
export type CourtTimeline = {
  W: number; H: number;
  days: TplDay[];
  n: number;
  intro: { s: number; e: number };
  legs: CourtLeg[];
  recap: { s: number; e: number } | null;
  outro: { s: number; e: number };
  arcs: BallArc[];
  cams: CamKey[];
  total: number;
  nHome: number;
  nAway: number;
};

export const COURT = { L: 23.77, dW: 5.485, sW: 4.115, sv: 6.4, net: 11.885 };
const SPOTS: [number, number][] = [[-2.1, 4.6], [2.3, 8.2], [-2.2, 15.4], [2.1, 19.2], [0.2, 6.5], [-0.3, 17.3]];
const FLIGHT = 0.62;

function camFor(spot: V3, i: number): Omit<CamKey, 't' | 'ease'> {
  const side = i % 2 ? 1 : -1;
  return { pos: [spot[0] * 0.5 + side * 2.2, 6.2, spot[2] - 8.6], target: [spot[0], 0, spot[2]], py: 1300 };
}

export function buildCourtTimeline(matches: TeamMatch[]): CourtTimeline {
  const days = groupDays(matches);
  const all = days.flatMap((d) => d.matches.map((m) => ({ m, day: d })));
  const n = all.length;
  const arcs: BallArc[] = [], cams: CamKey[] = [];
  let t = 0;
  const intro = { s: 0, e: (t = 1.9) };
  cams.push({ t: 0, pos: [0.5, 1.3, -7], target: [0, 1.6, 14], py: 1100, ease: 'sine' });
  cams.push({ t: 1.2, pos: [0, 9, -6], target: [0, 0, 9], py: 1250, ease: 'sine' });
  let ball: V3 = [7, 4.5, 26];
  const legs: CourtLeg[] = all.map(({ m, day }, i) => {
    const [x, z] = SPOTS[i % SPOTS.length];
    const spot: V3 = [x, 0, z];
    // Rythme varié : premier et dernier écrans plus longs.
    const d = n === 1 ? 3.4 : i === 0 ? 3.0 : i === n - 1 ? 2.8 : 2.4;
    const s = t, impact = s + FLIGHT, e = s + d;
    arcs.push({ t0: s, t1: impact, p0: ball, p1: spot, h: i === 0 ? 2.5 : 3.2 });
    // Rebonds amortis vers le spot suivant, puis la balle roule et s'arrête.
    const nx = SPOTS[(i + 1) % SPOTS.length];
    const dx = nx[0] - x, dz = nx[1] - z, len = Math.hypot(dx, dz) || 1;
    const b1: V3 = [x + (dx / len) * 1.5, 0, z + (dz / len) * 1.5];
    const b2: V3 = [x + (dx / len) * 2.1, 0, z + (dz / len) * 2.1];
    arcs.push({ t0: impact, t1: impact + 0.34, p0: spot, p1: b1, h: 0.75 });
    arcs.push({ t0: impact + 0.34, t1: impact + 0.52, p0: b1, p1: b2, h: 0.2 });
    ball = b2;
    const k = camFor(spot, i);
    cams.push({ t: impact + 0.15, ...k, ease: 'expo' });
    cams.push({ t: e, pos: [k.pos[0] - (i % 2 ? 0.6 : -0.6), k.pos[1] - 0.3, k.pos[2] + 0.9], target: k.target, py: k.py, ease: 'sine' });
    t = e;
    return { m, day, i, s, impact, e, spot };
  });
  let recap: CourtTimeline['recap'] = null;
  if (n > 1) {
    recap = { s: t, e: (t += 3 + 0.3 * n) };
    arcs.push({ t0: recap.s, t1: recap.s + 0.7, p0: ball, p1: [0, 0, COURT.net - 1.2], h: 4 });
    ball = [0, 0, COURT.net - 1.2];
    cams.push({ t: recap.s + 0.9, pos: [0, 24, 1], target: [0, 0, 12.2], py: 1180, ease: 'expo' });
    cams.push({ t: recap.e, pos: [0, 25, 2.2], target: [0, 0, 12.2], py: 1180, ease: 'sine' });
  }
  const outro = { s: t, e: (t += 3.2) };
  arcs.push({ t0: outro.s + 0.1, t1: outro.s + 0.8, p0: ball, p1: [0, 0, 3], h: 3.5 });
  arcs.push({ t0: outro.s + 0.8, t1: outro.s + 1.4, p0: [0, 0, 3], p1: [0, 0, -3], h: 2.2 });
  cams.push({ t: outro.s + 1.0, pos: [0, 4.5, -10], target: [0, 1, 8], py: 1250, ease: 'expo' });
  cams.push({ t: outro.e, pos: [0, 4.0, -8.5], target: [0, 1, 8], py: 1250, ease: 'sine' });
  cams.sort((a, b) => a.t - b.t);
  const nHome = all.filter((x) => x.m.home).length;
  return { W, H, days, n, intro, legs, recap, outro, arcs, cams, total: t, nHome, nAway: n - nHome };
}

export function buildCourtStoryParts(matches: TeamMatch[], maxSeconds = STORY_MAX_SECONDS): CourtTimeline[] {
  return splitByDuration(matches, (ms) => buildCourtTimeline(ms).total, maxSeconds).map(buildCourtTimeline);
}
