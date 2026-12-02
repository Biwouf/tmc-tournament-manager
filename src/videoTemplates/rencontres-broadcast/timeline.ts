// Gabarit « Broadcast TV » : habillage de retransmission (face-à-face par rencontre, bandeaux,
// tableau des matchs). Calcul pur des séquences à partir de `TeamMatch[]`.
import type { TeamMatch } from '../../types';
import { STORY_MAX_SECONDS } from '../_kit/storyParts.ts';
import { H, W, groupDays, splitByDuration, type TplDay, type TplRencontre } from '../_kit/rencontres.ts';

export type BroadcastScreen = { m: TplRencontre; day: TplDay; i: number; s: number; e: number };
export type BroadcastSeg = { kind: 'intro' | 'match' | 'lineup' | 'recap' | 'outro'; s: number; e: number; /** Début du balayage qui l'amène (0 pour la première). */ from: number; screen?: BroadcastScreen };
export type BroadcastTimeline = {
  W: number; H: number;
  days: TplDay[];
  n: number;
  intro: { s: number; e: number };
  screens: BroadcastScreen[];
  /** Écrans de compo (option `compo`), un par rencontre, juste après son face-à-face ; vide sinon. */
  lineups: BroadcastScreen[];
  recap: { s: number; e: number } | null;
  outro: { s: number; e: number };
  segs: BroadcastSeg[];
  total: number;
  nHome: number;
  nAway: number;
};

/** Durée du balayage entre deux séquences, et avance de la séquence entrante sur sa coupe nominale. */
export const WIPE = 0.5;
export const WIPE_LEAD = 0.25;
export type BroadcastOptions = { compo?: boolean };
/** Écran de compo : 2,7 s ; compo pas encore saisie : 1,8 s. */
export const broadcastLineupSeconds = (m: TplRencontre) => (m.players?.length ? 2.7 : 1.8);

export function buildBroadcastTimeline(matches: TeamMatch[], { compo = false }: BroadcastOptions = {}): BroadcastTimeline {
  const days = groupDays(matches, compo);
  const all = days.flatMap((d) => d.matches.map((m) => ({ m, day: d })));
  const n = all.length;
  let t = 0;
  const intro = { s: 0, e: (t = 2.0) };
  // Rythme varié : premier et dernier écrans plus longs, les autres plus courts ; seul : 3,6 s.
  // Avec la compo, le face-à-face est plus court : la compo a son propre écran juste derrière.
  const lineups: BroadcastScreen[] = [];
  const screens: BroadcastScreen[] = all.map(({ m, day }, i) => {
    const d = compo ? (n === 1 ? 3.2 : i === 0 ? 2.5 : i === n - 1 ? 2.4 : 2.0) : (n === 1 ? 3.6 : i === 0 ? 2.9 : i === n - 1 ? 2.8 : 2.3);
    const s = t;
    t += d;
    const scr = { m, day, i, s, e: t };
    if (compo) lineups.push({ m, day, i, s: t, e: (t += broadcastLineupSeconds(m)) });
    return scr;
  });
  let recap: BroadcastTimeline['recap'] = null;
  if (n > 1) recap = { s: t, e: (t += 2.0 + 0.3 * n) };
  const outro = { s: t, e: (t += 3.5) };
  const segs: BroadcastSeg[] = [
    { kind: 'intro', ...intro, from: 0 },
    ...screens.flatMap((screen, i): BroadcastSeg[] => [
      { kind: 'match', s: screen.s, e: screen.e, from: screen.s - WIPE_LEAD, screen },
      ...(lineups[i] ? [{ kind: 'lineup' as const, s: lineups[i].s, e: lineups[i].e, from: lineups[i].s - WIPE_LEAD, screen: lineups[i] }] : []),
    ]),
    ...(recap ? [{ kind: 'recap' as const, ...recap, from: recap.s - WIPE_LEAD }] : []),
    { kind: 'outro', ...outro, from: outro.s - WIPE_LEAD },
  ];
  const nHome = all.filter((x) => x.m.home).length;
  return { W, H, days, n, intro, screens, lineups, recap, outro, segs, total: t, nHome, nAway: n - nHome };
}

/** Stories Facebook de 30 s au plus, coupées entre deux rencontres. */
export function buildBroadcastParts(matches: TeamMatch[], maxSeconds = STORY_MAX_SECONDS, o: BroadcastOptions = {}): BroadcastTimeline[] {
  return splitByDuration(matches, (ms) => buildBroadcastTimeline(ms, o).total, maxSeconds).map((ms) => buildBroadcastTimeline(ms, o));
}
