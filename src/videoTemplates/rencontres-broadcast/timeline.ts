// Gabarit « Broadcast TV » : habillage de retransmission (face-à-face par rencontre, bandeaux,
// tableau des matchs). Calcul pur des séquences à partir de `TeamMatch[]`.
import type { TeamMatch } from '../../types';
import { STORY_MAX_SECONDS } from '../_kit/storyParts.ts';
import { H, W, groupDays, splitByDuration, type TplDay, type TplRencontre } from '../_kit/rencontres.ts';

export type BroadcastScreen = { m: TplRencontre; day: TplDay; i: number; s: number; e: number };
export type BroadcastSeg = { kind: 'intro' | 'match' | 'recap' | 'outro'; s: number; e: number; /** Début du balayage qui l'amène (0 pour la première). */ from: number; screen?: BroadcastScreen };
export type BroadcastTimeline = {
  W: number; H: number;
  days: TplDay[];
  n: number;
  intro: { s: number; e: number };
  screens: BroadcastScreen[];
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

export function buildBroadcastTimeline(matches: TeamMatch[]): BroadcastTimeline {
  const days = groupDays(matches);
  const all = days.flatMap((d) => d.matches.map((m) => ({ m, day: d })));
  const n = all.length;
  let t = 0;
  const intro = { s: 0, e: (t = 2.0) };
  // Rythme varié : premier et dernier écrans plus longs, les autres plus courts ; seul : 3,6 s.
  const screens: BroadcastScreen[] = all.map(({ m, day }, i) => {
    const d = n === 1 ? 3.6 : i === 0 ? 2.9 : i === n - 1 ? 2.8 : 2.3;
    const s = t;
    t += d;
    return { m, day, i, s, e: t };
  });
  let recap: BroadcastTimeline['recap'] = null;
  if (n > 1) recap = { s: t, e: (t += 2.0 + 0.3 * n) };
  const outro = { s: t, e: (t += 3.5) };
  const segs: BroadcastSeg[] = [
    { kind: 'intro', ...intro, from: 0 },
    ...screens.map((screen): BroadcastSeg => ({ kind: 'match', s: screen.s, e: screen.e, from: screen.s - WIPE_LEAD, screen })),
    ...(recap ? [{ kind: 'recap' as const, ...recap, from: recap.s - WIPE_LEAD }] : []),
    { kind: 'outro', ...outro, from: outro.s - WIPE_LEAD },
  ];
  const nHome = all.filter((x) => x.m.home).length;
  return { W, H, days, n, intro, screens, recap, outro, segs, total: t, nHome, nAway: n - nHome };
}

/** Stories Facebook de 30 s au plus, coupées entre deux rencontres. */
export function buildBroadcastParts(matches: TeamMatch[], maxSeconds = STORY_MAX_SECONDS): BroadcastTimeline[] {
  return splitByDuration(matches, (ms) => buildBroadcastTimeline(ms).total, maxSeconds).map(buildBroadcastTimeline);
}
