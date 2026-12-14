// Gabarit « Court en caméra » : un court de tennis en perspective (projection 2D maison, pas de
// 3D WebGL) que la caméra survole ; une balle rebondit de spot en spot, chaque rebond fait
// atterrir la carte d'une rencontre. Calcul pur : séquences, trajectoire de la balle (arcs
// paraboliques), images clés de la caméra.
import type { TeamMatch } from '../../../src/types';
import { STORY_MAX_SECONDS } from '../_kit/storyParts.ts';
import { H, W, groupDays, splitByDuration, type TplDay, type TplRencontre } from '../_kit/rencontres.ts';

/** Point au sol du court, en mètres : X latéral (0 = axe), Z profondeur (0 = fond de court proche). */
export type V3 = [number, number, number];
export type BallArc = { t0: number; t1: number; p0: V3; p1: V3; h: number };
export type CamKey = { t: number; pos: V3; target: V3; /** Ordonnée écran où se projette la cible. */ py: number; ease: 'expo' | 'sine' };
/** Carte de compo (option `compo`) qui atterrit sur un second spot, juste après la carte de la rencontre. */
export type CourtLineup = { s: number; impact: number; e: number; spot: V3 };
export type CourtLeg = { m: TplRencontre; day: TplDay; i: number; s: number; impact: number; e: number; spot: V3; lineup: CourtLineup | null };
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
/** Spots des cartes de compo, plus au centre du court que ceux des rencontres. */
const LINEUP_SPOTS: [number, number][] = [[0.2, 9.8], [-0.2, 14.6]];
const FLIGHT = 0.62;
export type CourtOptions = { compo?: boolean };
/** Carte de compo : 2,7 s (arrivée 0,9 s, 1,8 s de lecture) ; compo pas encore saisie : 1,9 s. */
export const courtLineupSeconds = (m: TplRencontre) => (m.players?.length ? 2.7 : 1.9);

function camFor(spot: V3, i: number): Omit<CamKey, 't' | 'ease'> {
  const side = i % 2 ? 1 : -1;
  return { pos: [spot[0] * 0.5 + side * 2.2, 6.2, spot[2] - 8.6], target: [spot[0], 0, spot[2]], py: 1300 };
}

export function buildCourtTimeline(matches: TeamMatch[], { compo = false }: CourtOptions = {}): CourtTimeline {
  const days = groupDays(matches, compo);
  const all = days.flatMap((d) => d.matches.map((m) => ({ m, day: d })));
  const n = all.length;
  const arcs: BallArc[] = [], cams: CamKey[] = [];
  let t = 0;
  const intro = { s: 0, e: (t = 1.9) };
  cams.push({ t: 0, pos: [0.5, 1.3, -7], target: [0, 1.6, 14], py: 1100, ease: 'sine' });
  cams.push({ t: 1.2, pos: [0, 9, -6], target: [0, 0, 9], py: 1250, ease: 'sine' });
  let ball: V3 = [7, 4.5, 26];
  /** Rebonds amortis vers le spot suivant, puis la balle roule et s'arrête : renvoie sa position finale. */
  const settle = (impact: number, spot: V3, next: [number, number]): V3 => {
    const dx = next[0] - spot[0], dz = next[1] - spot[2], len = Math.hypot(dx, dz) || 1;
    const b1: V3 = [spot[0] + (dx / len) * 1.5, 0, spot[2] + (dz / len) * 1.5];
    const b2: V3 = [spot[0] + (dx / len) * 2.1, 0, spot[2] + (dz / len) * 2.1];
    arcs.push({ t0: impact, t1: impact + 0.34, p0: spot, p1: b1, h: 0.75 });
    arcs.push({ t0: impact + 0.34, t1: impact + 0.52, p0: b1, p1: b2, h: 0.2 });
    return b2;
  };
  const legs: CourtLeg[] = all.map(({ m, day }, i) => {
    const [x, z] = SPOTS[i % SPOTS.length];
    const spot: V3 = [x, 0, z];
    // Rythme varié : premier et dernier écrans plus longs. Avec la compo, la rencontre est plus
    // courte (2,6 / 2,1 / 2,4 s) : la compo a son propre écran juste derrière.
    // `m.players` est `null` pour une compo masquée (équipe jeune) : pas de carte de compo.
    const withLineup = compo && m.players !== null;
    const d = withLineup ? (n === 1 ? 3.0 : i === 0 ? 2.6 : i === n - 1 ? 2.4 : 2.1) : (n === 1 ? 3.4 : i === 0 ? 3.0 : i === n - 1 ? 2.8 : 2.4);
    const s = t, impact = s + FLIGHT, e = s + d;
    arcs.push({ t0: s, t1: impact, p0: ball, p1: spot, h: i === 0 ? 2.5 : 3.2 });
    const k = camFor(spot, i);
    cams.push({ t: impact + 0.15, ...k, ease: 'expo' });
    cams.push({ t: e, pos: [k.pos[0] - (i % 2 ? 0.6 : -0.6), k.pos[1] - 0.3, k.pos[2] + 0.9], target: k.target, py: k.py, ease: 'sine' });
    t = e;
    let lineup: CourtLineup | null = null;
    if (withLineup) {
      // Compo : la balle roule vers un second spot et y fait atterrir la carte de compo.
      const [lx, lz] = LINEUP_SPOTS[i % LINEUP_SPOTS.length], lspot: V3 = [lx, 0, lz];
      ball = settle(impact, spot, [lx, lz]);
      const ls = t, limpact = ls + FLIGHT, le = ls + courtLineupSeconds(m);
      arcs.push({ t0: ls, t1: limpact, p0: ball, p1: lspot, h: 2.6 });
      const kl = camFor(lspot, i + 1);
      cams.push({ t: limpact + 0.15, ...kl, ease: 'expo' });
      cams.push({ t: le, pos: [kl.pos[0] - ((i + 1) % 2 ? 0.6 : -0.6), kl.pos[1] - 0.3, kl.pos[2] + 0.9], target: kl.target, py: kl.py, ease: 'sine' });
      lineup = { s: ls, impact: limpact, e: le, spot: lspot };
      t = le;
      ball = settle(limpact, lspot, SPOTS[(i + 1) % SPOTS.length]);
    } else ball = settle(impact, spot, SPOTS[(i + 1) % SPOTS.length]);
    return { m, day, i, s, impact, e, spot, lineup };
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

export function buildCourtStoryParts(matches: TeamMatch[], maxSeconds = STORY_MAX_SECONDS, o: CourtOptions = {}): CourtTimeline[] {
  return splitByDuration(matches, (ms) => buildCourtTimeline(ms, o).total, maxSeconds).map((ms) => buildCourtTimeline(ms, o));
}
