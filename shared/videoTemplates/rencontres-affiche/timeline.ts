// Gabarit « Affiche matchday » : une rencontre par écran, coupes franches calées sur un tempo
// (0,5 s), typo condensée géante. Calcul pur des séquences à partir de `TeamMatch[]`.
import type { TeamMatch } from '../../../src/types';
import { STORY_MAX_SECONDS } from '../_kit/storyParts.ts';
import { H, W, groupDays, splitByDuration, type TplDay, type TplRencontre } from '../_kit/rencontres.ts';

export type AfficheScreen = { m: TplRencontre; day: TplDay; i: number; s: number; e: number; /** Fond encre (déplacement) ou couleur du club (domicile). */ dark: boolean };
/** Écran de compo (option `compo`), juste après l'écran de sa rencontre. `m.players` est vide : « Compo à venir ». */
export type AfficheLineup = { m: TplRencontre; day: TplDay; i: number; s: number; e: number; dark: boolean };
export type AfficheTimeline = {
  W: number; H: number;
  days: TplDay[];
  n: number;
  intro: { s: number; e: number };
  screens: AfficheScreen[];
  /** Écrans de compo, dans l'ordre des rencontres ; vide sans l'option `compo`. */
  lineups: AfficheLineup[];
  recap: { s: number; e: number } | null;
  outro: { s: number; e: number };
  /** Instants des coupes (transitions en biseau). */
  cuts: number[];
  total: number;
  nHome: number;
  nAway: number;
};

export const AFFICHE_BEAT = 0.5;
/** Écran de compo : 4 s (8 temps), le temps de lire les noms ; compo pas encore saisie : 2 s. */
export const afficheLineupSeconds = (m: TplRencontre) => (m.players?.length ? 4 : 2);
export type AfficheOptions = { compo?: boolean };

export function buildAfficheTimeline(matches: TeamMatch[], { compo = false }: AfficheOptions = {}): AfficheTimeline {
  const days = groupDays(matches, compo);
  const all = days.flatMap((d) => d.matches.map((m) => ({ m, day: d })));
  const n = all.length;
  let t = 0;
  const intro = { s: t, e: (t += 1.5) };
  // Rythme varié : premier et dernier écrans plus longs (2,5 s), les autres 2 s ; seul : 3 s.
  // Avec la compo, chaque écran de rencontre prend un temps de plus (0,5 s) pour rester lisible.
  const lineups: AfficheLineup[] = [];
  const screens: AfficheScreen[] = all.map(({ m, day }, i) => {
    // `m.players` est `null` pour une compo masquée (équipe jeune) : écran de rencontre sans compo.
    const withLineup = compo && m.players !== null;
    const d = (n === 1 ? 3 : i === 0 || i === n - 1 ? 2.5 : 2) + (withLineup ? AFFICHE_BEAT : 0);
    const s = t;
    t += d;
    const scr = { m, day, i, s, e: t, dark: !m.home };
    // Avec la compo : son écran suit la rencontre, même fond, avant la coupe vers la suivante.
    if (withLineup) lineups.push({ m, day, i, s: t, e: (t += afficheLineupSeconds(m)), dark: !m.home });
    return scr;
  });
  let recap: AfficheTimeline['recap'] = null;
  if (n > 1) {
    const d = Math.ceil((2.5 + 0.25 * n) / AFFICHE_BEAT) * AFFICHE_BEAT;
    recap = { s: t, e: (t += d) };
  }
  const outro = { s: t, e: (t += 3) };
  const cuts = [intro.e, ...screens.flatMap((s) => { const lu = lineups.find((l) => l.i === s.i); return lu ? [s.e, lu.e] : [s.e]; })];
  const nHome = all.filter((x) => x.m.home).length;
  return { W, H, days, n, intro, screens, lineups, recap, outro, cuts, total: t, nHome, nAway: n - nHome };
}

/** Stories Facebook de 30 s au plus, coupées entre deux rencontres. */
export function buildAfficheStoryParts(matches: TeamMatch[], maxSeconds = STORY_MAX_SECONDS, o: AfficheOptions = {}): AfficheTimeline[] {
  return splitByDuration(matches, (ms) => buildAfficheTimeline(ms, o).total, maxSeconds).map((ms) => buildAfficheTimeline(ms, o));
}
