// Calcul pur de l'animation « programme du jour » : découpage en écrans, cues, durée, placement
// des cartes, règles joueur du club / derby / bandeau. Portage de la skill Claude
// `tournoi-animation-facebook` (template.html, v2 du 11/10/2026) : mêmes séquences, mêmes durées.
// Aucune dépendance au DOM ni à React — testé par `npm run test:programme-animation`.

import type { ProgrammeMatch, VideoFormat } from '../types.ts';
import { formatHeure } from '../_kit/format.ts';
import { M } from '../_kit/motion.ts';
import { STORY_MAX_SECONDS, splitStoryParts } from '../_kit/storyParts.ts';

/** Le programme ne se décline qu'en story et en carré (le 4:5 `feed` est propre au récap). */
export type AnimationFormat = Exclude<VideoFormat, 'feed'>;

export type AnimPlayer = { first: string; last: string; rank: string; club: string; home: boolean };
export type AnimMatch = { time: string; cat: string; a: AnimPlayer; b: AnimPlayer; derby: boolean; banner: string | null };
export type AnimSlot = { /** Horaires de l'écran, sans doublon. */ times: string[]; matches: AnimMatch[]; derby: boolean; cue: string };
export type AnimCard = { key: string; m: AnimMatch; time: string; s: number; e: number; top: number; impact: number };
export type AnimImpact = { t: number; x: number; y: number; big: boolean };

export type Timeline = {
  format: AnimationFormat;
  story: boolean;
  W: number;
  H: number;
  /** Décalage vertical de l'en-tête : en story, rien d'important dans les 250 px du haut. */
  OY: number;
  slots: AnimSlot[];
  cues: Record<string, number>;
  total: number;
  cards: AnimCard[];
  impacts: AnimImpact[];
  nRows: number;
  homeCount: number;
  club: string;
  /** Logos partenaires montrés (0 à 10) : la place des cartes en dépend. */
  partners: number;
};

export const BEAT = 0.5;
/** Un écran avec derby s'ouvre sur le mot DERBY plein écran. */
export const DERBY_LEAD = 3 * BEAT;
export const TITLE_HIT = 0.5;
export const CARD_H = 240;
const CARD_GAP = 32;
/** Story : panneau partenaires flottant au-dessus de la zone « Envoyer un message ». */
export const PARTNERS_BOTTOM = 270;
export const PARTNERS_H = 140;
/** Hauteur du panneau partenaires (story) ou du bandeau (carré) : deux rangées au-delà de 5 logos. */
export function partnersHeight(n: number, story: boolean): number {
  if (story) return n > 5 ? 236 : PARTNERS_H;
  return n > 5 ? 200 : 150;
}
/** Au-delà, le récap déborde sur les partenaires (réduire les polices n'est pas géré). */
export const MAX_RECAP_ROWS: Record<AnimationFormat, number> = { story: 9, carre: 8 };
/** Deux matchs qui se suivent à cet écart au plus partagent le même groupe d'écrans. */
const CLOSE_MINUTES = 30;

// Même règle que le cartouche de l'affiche (`FEMININE_RE` de ProgrammationImagePage) :
// simple/double dames ou libellé CSV « Femmes » / « Dames ».
const FEMININE_RE = /\b(SD|DD|SF|dames?|femmes?|f[ée]minin\w*)\b/i;

function player(first: string, last: string, rank: string, club: string, homeClub: string | null): AnimPlayer {
  const home = !!homeClub && club.trim().toLowerCase() === homeClub.trim().toLowerCase();
  // Match incomplet (adversaire pas encore connu) : la carte garde sa forme.
  if (!last.trim()) return { first: '', last: 'À DÉTERMINER', rank: '', club: '', home: false };
  return { first: first.trim(), last: last.trim().toUpperCase(), rank: rank.trim(), club: club.trim(), home };
}

function toMinutes(heure: string): number | null {
  const t = /^\s*(\d{1,2})\s*[:hH]\s*(\d{2})?/.exec(heure);
  return t ? +t[1] * 60 + +(t[2] ?? 0) : null;
}

/** `b` suit `a` de 30 min au plus ; un horaire illisible ne se regroupe qu'avec lui-même. */
function isClose(a: string, b: string): boolean {
  if (formatHeure(a) === formatHeure(b)) return true;
  const ma = toMinutes(a), mb = toMinutes(b);
  return ma !== null && mb !== null && mb >= ma && mb - ma <= CLOSE_MINUTES;
}

function toAnimMatch(m: ProgrammeMatch, homeClub: string | null): AnimMatch {
  const a = player(m.j1_prenom, m.j1_nom, m.j1_classement, m.j1_club, homeClub);
  const b = player(m.j2_prenom, m.j2_nom, m.j2_classement, m.j2_club, homeClub);
  const n = (a.home ? 1 : 0) + (b.home ? 1 : 0);
  const women = FEMININE_RE.test(m.type_tournoi);
  const banner = n === 2 ? 'DERBY · ' + (homeClub ?? '').toUpperCase() : n === 1 ? (women ? 'JOUEUSE DU CLUB' : 'JOUEUR DU CLUB') : null;
  return { time: formatHeure(m.heure), cat: m.type_tournoi.trim(), a, b, derby: n === 2, banner };
}

/**
 * Découpage en écrans : les matchs consécutifs d'horaires rapprochés forment un groupe (17h, 17h30
 * et 18h s'enchaînent : chaque écart compte, pas l'écart au premier), découpé en écrans de 3 cartes max en story, 2 en carré, à répartition équilibrée
 * (carré : 3 → 2+1, 4 → 2+2, 5 → 2+2+1 ; story : 4 → 2+2, 5 → 3+2).
 */
export function splitScreens<T>(groups: { matches: T[] }[], maxPerScreen: number) {
  return groups.flatMap((g) => {
    const k = Math.ceil(g.matches.length / maxPerScreen);
    const out: { matches: T[] }[] = [];
    let i = 0;
    for (let s = 0; s < k; s++) {
      const n = Math.ceil((g.matches.length - i) / (k - s));
      out.push({ matches: g.matches.slice(i, i + n) });
      i += n;
    }
    return out;
  });
}

/**
 * `matches` : les matchs de l'affiche, dans son ordre (WO déjà exclus).
 * `homeClub` : le club mis en valeur sur l'affiche — `null` ⇒ aucun joueur du club, donc ni
 * bandeau ni derby.
 */
export function buildTimeline(matches: ProgrammeMatch[], homeClub: string | null, format: AnimationFormat, partners = 0): Timeline {
  return layoutTimeline(buildScreens(matches, homeClub, format), homeClub, format, partners);
}

/** Écrans de l'animation, dans l'ordre de l'affiche. */
function buildScreens(matches: ProgrammeMatch[], homeClub: string | null, format: AnimationFormat): AnimMatch[][] {
  const groups: { matches: AnimMatch[] }[] = [];
  matches.forEach((m, i) => {
    const am = toAnimMatch(m, homeClub);
    if (i > 0 && isClose(matches[i - 1].heure, m.heure)) groups[groups.length - 1].matches.push(am);
    else groups.push({ matches: [am] });
  });
  return splitScreens(groups, format === 'story' ? 3 : 2).map((sl) => sl.matches);
}

/**
 * Story Facebook : l'animation en une ou plusieurs parties de `maxSeconds` au plus, coupées entre
 * deux écrans (`splitStoryParts`). Chaque partie est une animation complète (intro, date, ses
 * écrans, son récap, outro) : un récap de tous les matchs déborderait (`MAX_RECAP_ROWS`) dans les
 * cas mêmes qu'on découpe.
 */
export function buildStoryParts(matches: ProgrammeMatch[], homeClub: string | null, maxSeconds = STORY_MAX_SECONDS, partners = 0): Timeline[] {
  const screens = buildScreens(matches, homeClub, 'story');
  const part = (i: number, j: number) => layoutTimeline(screens.slice(i, j), homeClub, 'story', partners);
  const parts = splitStoryParts(screens.length, (i, j) => part(i, j).total, maxSeconds);
  return parts.length ? parts.map(([i, j]) => part(i, j)) : [buildTimeline(matches, homeClub, 'story', partners)]; // aucun match
}

function layoutTimeline(screens: AnimMatch[][], homeClub: string | null, format: AnimationFormat, partners = 0): Timeline {
  const story = format === 'story';
  const W = 1080, H = story ? 1920 : 1080, OY = story ? 250 : 0;

  const slots: AnimSlot[] = screens.map((matches, i) => ({
    matches,
    times: [...new Set(matches.map((m) => m.time))],
    cue: 'Slot' + (i + 1),
    derby: matches.some((m) => m.derby),
  }));

  const nRows = slots.reduce((s, sl) => s + sl.matches.length, 0);
  const homeCount = new Set(
    slots.flatMap((sl) => sl.matches.flatMap((m) => [m.a, m.b])).filter((p) => p.home).map((p) => p.first + ' ' + p.last),
  ).size;

  // Grille rythmique : 1 temps = 0,5 s
  const scenes: [string, number][] = [
    ['Intro', 2 * BEAT],
    ['Date', 2 * BEAT],
    ...slots.map((sl): [string, number] => [sl.cue, (sl.derby ? DERBY_LEAD : 0) + 6 * BEAT + BEAT * sl.matches.length]),
    ['Recap', 6 * BEAT + BEAT * 0.5 * nRows],
  ];
  const cues: Record<string, number> = {};
  let acc = 0;
  for (const [n, d] of scenes) {
    cues[n] = acc;
    acc += d;
  }
  cues.Outro = acc;
  const total = acc + 2 * BEAT;

  // Cartes : départ, sortie, position, instant d'impact du VS
  const area = story ? 640 : 392;
  const pH = partners > 0 ? partnersHeight(partners, story) : story ? PARTNERS_H : 150;
  const avail = (story ? H - PARTNERS_BOTTOM - pH : H - pH) - 24 - area;
  const cards: AnimCard[] = [];
  slots.forEach((sl, si) => {
    const s0 = cues[sl.cue] + (sl.derby ? DERBY_LEAD : 0);
    const e = (slots[si + 1] ? cues[slots[si + 1].cue] : cues.Recap) - 0.3;
    const n = sl.matches.length;
    const top0 = area + Math.max(0, (avail - (n * CARD_H + (n - 1) * CARD_GAP)) / 2);
    sl.matches.forEach((m, mi) => {
      const s = s0 + mi * BEAT;
      cards.push({ key: si + '-' + mi, m, time: m.time, s, e: e + mi * 0.06, top: top0 + mi * (CARD_H + CARD_GAP), impact: s + BEAT });
    });
  });
  const impacts = cards.map((c) => ({ t: c.impact, x: 540, y: c.top + 128, big: c.m.derby }));

  return { format, story, W, H, OY, slots, cues, total, cards, impacts, nRows, homeCount, club: homeClub ?? '', partners };
}

/** Part de « mode derby » (0 → 1) à l'instant T. */
export function derbyOn(tl: Timeline, T: number): number {
  return tl.slots.reduce((a, sl, i) => {
    if (!sl.derby) return a;
    const end = tl.slots[i + 1] ? tl.cues[tl.slots[i + 1].cue] : tl.cues.Recap;
    return Math.max(a, M.draw(T, tl.cues[sl.cue] - 0.1, 0.3) * (1 - M.draw(T, end - 0.4, 0.4)));
  }, 0);
}
