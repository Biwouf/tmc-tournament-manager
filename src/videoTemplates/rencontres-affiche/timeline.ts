// Gabarit « Affiche matchday » : une rencontre par écran, coupes franches calées sur un tempo
// (0,5 s), typo condensée géante. Calcul pur des séquences à partir de `TeamMatch[]`.
import type { TeamMatch } from '../../types';
import { STORY_MAX_SECONDS } from '../_kit/storyParts.ts';
import { H, W, groupDays, splitByDuration, type TplDay, type TplRencontre } from '../_kit/rencontres.ts';

export type AfficheScreen = { m: TplRencontre; day: TplDay; i: number; s: number; e: number; /** Fond encre (déplacement) ou couleur du club (domicile). */ dark: boolean };
export type AfficheTimeline = {
  W: number; H: number;
  days: TplDay[];
  n: number;
  intro: { s: number; e: number };
  screens: AfficheScreen[];
  recap: { s: number; e: number } | null;
  outro: { s: number; e: number };
  /** Instants des coupes (transitions en biseau). */
  cuts: number[];
  total: number;
  nHome: number;
  nAway: number;
};

export const AFFICHE_BEAT = 0.5;

export function buildAfficheTimeline(matches: TeamMatch[]): AfficheTimeline {
  const days = groupDays(matches);
  const all = days.flatMap((d) => d.matches.map((m) => ({ m, day: d })));
  const n = all.length;
  let t = 0;
  const intro = { s: t, e: (t += 1.5) };
  // Rythme varié : premier et dernier écrans plus longs (2,5 s), les autres 2 s ; seul : 3 s.
  const screens: AfficheScreen[] = all.map(({ m, day }, i) => {
    const d = n === 1 ? 3 : i === 0 || i === n - 1 ? 2.5 : 2;
    const s = t;
    t += d;
    return { m, day, i, s, e: t, dark: !m.home };
  });
  let recap: AfficheTimeline['recap'] = null;
  if (n > 1) {
    const d = Math.ceil((2.5 + 0.25 * n) / AFFICHE_BEAT) * AFFICHE_BEAT;
    recap = { s: t, e: (t += d) };
  }
  const outro = { s: t, e: (t += 3) };
  const cuts = [intro.e, ...screens.map((s) => s.e)];
  const nHome = all.filter((x) => x.m.home).length;
  return { W, H, days, n, intro, screens, recap, outro, cuts, total: t, nHome, nAway: n - nHome };
}

/** Stories Facebook de 30 s au plus, coupées entre deux rencontres. */
export function buildAfficheStoryParts(matches: TeamMatch[], maxSeconds = STORY_MAX_SECONDS): AfficheTimeline[] {
  return splitByDuration(matches, (ms) => buildAfficheTimeline(ms).total, maxSeconds).map(buildAfficheTimeline);
}
