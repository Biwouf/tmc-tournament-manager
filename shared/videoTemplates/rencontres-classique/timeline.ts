// Calcul pur de la story « Prochaines rencontres » (matches par équipes) : regroupement par jour,
// découpage en écrans, cues, durée, placement des cartes et du récap. Portage de la skill Claude
// `rencontres-equipes-animation` (v1 du 07/11/2026) : mêmes séquences, tenue des écrans de cartes raccourcie le 13/11 ;
// option `compo` (29/11/2026) : un écran par rencontre avec sa compo à la place des cartes. Story
// uniquement (1080 × 1920), comme la skill. Aucune dépendance au DOM ni à React — testé par
// `npm run test:rencontres-animation`.
import type { TeamMatch } from '../../../src/types';
import { GENRE_LABELS, formatCategorie } from '../../../src/components/teamMatches/teamMatchLabels.ts';
import { formatHeure } from '../_kit/format.ts';
import { dayParts, splitOpponent, type AnimOpponent } from '../_kit/rencontres.ts';
import { STORY_MAX_SECONDS, splitStoryParts } from '../_kit/storyParts.ts';
import { sortByRanking } from '../../tennisRankings.ts';

export type AnimRencontre = {
  time: string;
  comp: string;
  /** « HOMMES · SENIORS » */
  tag: string;
  /** « ÉQUIPE 2 » */
  team: string;
  opp: AnimOpponent;
  home: boolean;
  /** Stade de phase finale en majuscules (« 1/4 DE FINALE ») ; absent en poule. */
  stage?: string;
  /** Compo triée par classement, seulement avec l'option `compo` (vide : « Compo à venir »). */
  players?: AnimPlayer[];
};
/** `photo` : URL de la photo (clé de `assets.images`), absente sans photo visible. */
export type AnimPlayer = { first: string; last: string; rank: string; captain: boolean; photo?: string };
/** Écran d'une rencontre et de sa compo (option `compo`), à la place des écrans de cartes. */
export type LineupScreen = { m: AnimRencontre; start: number; end: number; dayLabel: string };
/** `partners` : nombre de logos partenaires, affichés dès le récap (sinon à l'écran final). */
export type RencontresOptions = { compo?: boolean; partners?: number };
export type AnimDay = {
  /** « 2026-11-08 » */
  date: string;
  day: string;
  num: string;
  month: string;
  /** « Dimanche 8 novembre » */
  label: string;
  /** Horaires du jour, sans doublon : « 9h · 14h ». */
  hours: string;
  matches: AnimRencontre[];
  start: number;
  hit: number;
  compact: number;
  end: number;
};
export type RencontreCard = {
  key: number;
  m: AnimRencontre;
  s: number;
  impact: number;
  flip: number;
  top: number;
  /** Hauteur de la carte : 400 px jusqu'à 2 cartes par écran, 320 px à 3. */
  CH: number;
  side: 'L' | 'R';
  out: number;
};
export type RecapItem =
  | { type: 'head'; day: AnimDay; y: number; at: number }
  | { type: 'row'; m: AnimRencontre; y: number; i: number };
export type Recap = { start: number; rows0: number; badges: number; end: number; rowH: number; items: RecapItem[]; partners: boolean };
export type RencontresImpact = { t: number; x: number; y: number; big: boolean };

export type RencontresTimeline = {
  W: number;
  H: number;
  /** Décalage de l'en-tête : rien d'important dans les 250 px du haut d'une story. */
  OY: number;
  days: AnimDay[];
  cards: RencontreCard[];
  /** Début de chaque écran de cartes (balayages entre deux écrans d'un même jour). */
  wipes: number[];
  recap: Recap | null;
  /** Écran final, arrivée des partenaires (dès le récap s'il y en a un), fondu de sortie. */
  end: number;
  partners: number;
  outro: number;
  total: number;
  impacts: RencontresImpact[];
  nHome: number;
  nAway: number;
  /** Écrans « rencontre + compo » ; vide sans l'option `compo`. */
  lineups: LineupScreen[];
};

export const BEAT = 0.5;
export const MAX_PER_SCREEN = 3;
const GAP = 36, AREA_TOP = 590, AREA_BOTTOM = 1640;
/** Récap : lignes de 104 px (+ 14 d'écart), resserrées s'il y en a trop pour la zone sûre. */
/** Écran de compo : entrée de la rencontre, une carte joueur toutes les 0,28 s, tenue ; sans compo, 2,9 s. */
const LINEUP_IN = 0.7, LINEUP_STEP = 0.28, LINEUP_HOLD = 0.4 + 3.2, LINEUP_EMPTY = 2.9, LINEUP_WIPE = 0.3;
export const lineupSeconds = (players: number) => (players ? LINEUP_IN + LINEUP_STEP * players + LINEUP_HOLD : LINEUP_EMPTY);
/** Panneau des partenaires, en bas : une rangée jusqu'à 5 logos, deux au-delà. */
export const partnersPanelH = (n: number) => (n > 5 ? 196 : 96) + 36;
export const partnersPanelTop = (n: number, H = 1920) => H - 270 - partnersPanelH(n);
const RECAP_TOP = 600, RECAP_BOTTOM = 1650, RECAP_ROW = 104, RECAP_GAP = 14, RECAP_HEAD = 64, RECAP_DAY_GAP = 10, RECAP_MIN_ROW = 80;

/** Rencontre de l'affiche (`TeamMatch`) → données d'une carte. */
export function toAnimRencontre(m: TeamMatch): AnimRencontre {
  return {
    time: m.time ? formatHeure(m.time) : '',
    comp: m.competitionName.trim(),
    tag: `${GENRE_LABELS[m.gender] ?? m.gender} · ${formatCategorie(m.ageCategory)}`.toLocaleUpperCase('fr-FR'),
    team: `ÉQUIPE ${m.teamNumber}`,
    opp: splitOpponent(m.opponent),
    home: m.location === 'home',
    ...(m.stage ? { stage: m.stage.toLocaleUpperCase('fr-FR') } : {}),
  };
}

/** Compo d'une rencontre, du meilleur classement au moins bon. */
export function toAnimPlayers(m: TeamMatch): AnimPlayer[] {
  return sortByRanking(m.compo ?? [], (p) => p.ranking).map((p) => ({
    first: p.firstName.trim(), last: p.lastName.trim(), rank: p.ranking?.trim() ?? '', captain: p.isCaptain,
    ...(p.photoUrl ? { photo: p.photoUrl } : {}),
  }));
}

/** Rencontres groupées par jour, dans l'ordre des dates reçu ; avec la compo, dans l'ordre horaire au sein du jour. */
function groupByDay(matches: TeamMatch[], compo: boolean): TeamMatch[][] {
  const days: TeamMatch[][] = [];
  for (const tm of matches) {
    const d = days.find((x) => x[0].date === tm.date);
    if (d) d.push(tm);
    else days.push([tm]);
  }
  return compo ? days.map((d) => [...d].sort((a, b) => a.time.localeCompare(b.time))) : days;
}

/**
 * `matches` : les rencontres de l'affiche, par date croissante. Option `compo` : un écran par
 * rencontre avec sa compo (`TeamMatch.compo`) à la place des écrans de cartes ; sans elle, la
 * story d'origine, à l'identique.
 */
export function buildRencontresTimeline(matches: TeamMatch[], { compo = false, partners: nPartners = 0 }: RencontresOptions = {}): RencontresTimeline {
  const W = 1080, H = 1920, OY = 250;
  const days: AnimDay[] = groupByDay(matches, compo).map((ms) => ({
    date: ms[0].date, ...dayParts(ms[0].date), hours: '', start: 0, hit: 0, compact: 0, end: 0,
    // Compo masquée (équipe jeune, `compoHidden`) : écran de la rencontre sans `players`, ni compo ni « Compo à venir ».
    matches: ms.map((tm) => (compo && !tm.compoHidden ? { ...toAnimRencontre(tm), players: toAnimPlayers(tm) } : toAnimRencontre(tm))),
  }));

  const all = days.flatMap((d) => d.matches);
  const nHome = all.filter((m) => m.home).length;
  const cards: RencontreCard[] = [], wipes: number[] = [], lineups: LineupScreen[] = [];
  let screens = 0;
  let t = 0.9;
  days.forEach((d, di) => {
    d.hours = [...new Set(d.matches.map((m) => m.time).filter(Boolean))].join(' · ');
    d.start = t;
    d.hit = t + 0.5;
    d.compact = t + 2.0;
    if (di > 0) wipes.push(t);
    t += 2.3;
    if (compo) {
      // Le premier balayage couvre la réduction de la grosse date : pas de temps mort.
      t -= 0.4;
      for (const m of d.matches) {
        wipes.push(t);
        t += LINEUP_WIPE;
        const dur = lineupSeconds(m.players?.length ?? 0);
        lineups.push({ m, start: t, end: t + dur, dayLabel: d.label });
        t += dur;
        screens++;
      }
      d.end = t;
      return;
    }
    // 3 cartes max par écran, répartition équilibrée (4 → 2+2, 5 → 3+2)
    const k = Math.ceil(d.matches.length / MAX_PER_SCREEN);
    let i = 0;
    for (let s = 0; s < k; s++) {
      const n = Math.ceil((d.matches.length - i) / (k - s)), ms = d.matches.slice(i, i + n);
      i += n;
      if (s > 0) {
        wipes.push(t);
        t += 0.3;
      }
      const CH = n >= 3 ? 320 : 400, top0 = AREA_TOP + (AREA_BOTTOM - AREA_TOP - (n * CH + (n - 1) * GAP)) / 2;
      // Tenue une fois la dernière carte retournée : 1,65 s + 1 s par carte (2,65 s à 1 carte,
      // 4,65 s à 3). Raccourcie le 13/11/2026 (la skill tenait 2 s de plus par écran à 3 cartes).
      const dur = (n - 1) * BEAT + 1.5 + 1.0 * n + 1.0, end = t + dur;
      ms.forEach((m, mi) => {
        const st = t + mi * BEAT;
        cards.push({ key: cards.length, m, s: st, impact: st + 0.6, flip: st + 0.85, top: top0 + mi * (CH + GAP), CH, side: mi % 2 ? 'R' : 'L', out: end - 0.4 + mi * 0.06 });
      });
      screens++;
      t = end;
    }
    d.end = t;
  });

  // Récap : seulement si les rencontres occupent plusieurs écrans
  let recap: Recap | null = null;
  if (screens > 1) {
    wipes.push(t);
    const rows0 = t + 0.5, badges = rows0 + 0.2 * all.length + 0.3;
    // Les partenaires s'affichent sous le récap, les lignes s'arrêtant au-dessus de leur panneau,
    // sauf si elles deviendraient trop basses (< 80 px) : partenaires alors à l'écran final seulement.
    const fixed = days.length * (RECAP_HEAD + RECAP_DAY_GAP);
    const stepTo = (bottom: number) => Math.min(RECAP_ROW + RECAP_GAP, (bottom - RECAP_TOP - fixed) / Math.max(1, all.length));
    const withPartners = nPartners > 0 && stepTo(partnersPanelTop(nPartners, H) - 24) - RECAP_GAP >= RECAP_MIN_ROW;
    const step = stepTo(withPartners ? Math.min(RECAP_BOTTOM, partnersPanelTop(nPartners, H) - 24) : RECAP_BOTTOM);
    const items: RecapItem[] = [];
    let y = RECAP_TOP, idx = 0;
    for (const d of days) {
      items.push({ type: 'head', day: d, y, at: rows0 - 0.2 + 0.2 * idx });
      y += RECAP_HEAD;
      for (const m of d.matches) {
        items.push({ type: 'row', m, y, i: idx++ });
        y += step;
      }
      y += RECAP_DAY_GAP;
    }
    recap = { start: t, rows0, badges, end: badges + 5.0, rowH: step - RECAP_GAP, items, partners: withPartners };
    t = recap.end;
  }

  const end = t;
  wipes.push(end);
  // Partenaires dès le récap ; ils restent jusqu'à la fin, par-dessus le balayage vers l'écran final.
  const partners = recap?.partners ? recap.start + 0.3 : end + 0.7, outro = end + 4.2, total = outro + 0.5;
  const impacts: RencontresImpact[] = [
    ...days.map((d) => ({ t: d.hit, x: 540, y: 1000, big: true })),
    ...cards.map((c) => ({ t: c.impact, x: 540, y: c.top + c.CH * 0.6, big: false })),
    ...lineups.map((l) => ({ t: l.start + 0.35, x: 540, y: 470, big: false })),
    { t: end + 0.55, x: 540, y: 980, big: true },
  ];
  return { W, H, OY, days, cards, wipes, recap, end, partners, outro, total, impacts, nHome, nAway: all.length - nHome, lineups };
}

/**
 * Story Facebook : la story en une ou plusieurs parties de `maxSeconds` au plus, coupées entre
 * deux écrans (mêmes écrans que `buildRencontresTimeline` : un jour, 3 rencontres au plus,
 * répartition équilibrée ; avec la compo, une rencontre par écran). Chaque partie est une story
 * complète, avec l'intro de chacun de ses jours : une partie d'un seul écran n'a pas de récap,
 * celle de plusieurs écrans récapitule les siens.
 */
export function buildRencontresStoryParts(matches: TeamMatch[], maxSeconds = STORY_MAX_SECONDS, opts: RencontresOptions = {}): RencontresTimeline[] {
  const days = groupByDay(matches, !!opts.compo);
  const screens = opts.compo ? days.flat().map((m) => [m]) : days.flatMap((d) => {
    const k = Math.ceil(d.length / MAX_PER_SCREEN), out: TeamMatch[][] = [];
    for (let s = 0, i = 0; s < k; s++) {
      const n = Math.ceil((d.length - i) / (k - s));
      out.push(d.slice(i, (i += n)));
    }
    return out;
  });
  const part = (i: number, j: number) => buildRencontresTimeline(screens.slice(i, j).flat(), opts);
  const parts = splitStoryParts(screens.length, (i, j) => part(i, j).total, maxSeconds);
  return parts.length ? parts.map(([i, j]) => part(i, j)) : [buildRencontresTimeline(matches, opts)];
}
