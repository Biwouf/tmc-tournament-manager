// Données communes aux modèles de la story « Prochaines rencontres » : rencontres tirées de
// `TeamMatch[]`, regroupement par jour, libellés, nom d'adversaire découpé, logos adverses. Calcul
// pur, sans dessin ni DOM (testé sous Node par `npm run test:rencontres-templates`).
import type { TeamMatch } from '../../../src/types';
import { formatCategorie } from '../../../src/components/teamMatches/teamMatchLabels.ts';
import { formatHeure } from './format.ts';
import { FINALE_GOLD } from '../../resultPoster.ts';
import { toTplPlayers, type TplPlayer } from './lineup.ts';

/** Or de la phase finale (liserés et pastilles), lu avec un texte encre. */
export const GOLD = FINALE_GOLD;

export type AnimOpponent = { name: string; sub: string };

const JOURS = ['DIMANCHE', 'LUNDI', 'MARDI', 'MERCREDI', 'JEUDI', 'VENDREDI', 'SAMEDI'];
const MOIS = ['JANVIER', 'FÉVRIER', 'MARS', 'AVRIL', 'MAI', 'JUIN', 'JUILLET', 'AOÛT', 'SEPTEMBRE', 'OCTOBRE', 'NOVEMBRE', 'DÉCEMBRE'];

const cap = (s: string) => s.charAt(0) + s.slice(1).toLocaleLowerCase('fr-FR');

/** « 2026-11-01 » → jour, « 1er », mois et libellé « Dimanche 1er novembre ». */
export function dayParts(iso: string) {
  const [y, mo, d] = iso.split('-').map(Number);
  const dt = new Date(y, mo - 1, d);
  const day = JOURS[dt.getDay()], month = MOIS[mo - 1], num = d === 1 ? '1er' : String(d);
  return { day, num, month, label: `${cap(day)} ${num} ${month.toLocaleLowerCase('fr-FR')}` };
}

// Mots qui désignent le club et non sa ville : « TENNIS CLUB », « T.C », « RACING »…
const CLUB_WORDS = new Set(['TENNIS', 'CLUB', 'TC', 'T.C', 'T.C.', 'A.S', 'A.S.', 'ASPTT', 'ASSOCIATION', 'PADEL', 'RACING']);

/**
 * Nom d'adversaire Ten'Up → gros nom (la ville) et sous-titre (le reste), comme sur l'affiche :
 * « LAUNAGUET RACING TENNIS CLUB 1 » → LAUNAGUET / RACING TENNIS CLUB 1,
 * « TENNIS CLUB GRISOLLES 1 » → GRISOLLES / TENNIS CLUB 1. Aucun mot de club : tout en gros.
 */
export function splitOpponent(raw: string): AnimOpponent {
  const words = raw.trim().toLocaleUpperCase('fr-FR').split(/\s+/).filter(Boolean);
  if (words.length === 0) return { name: 'À DÉTERMINER', sub: '' };
  const isClub = (w: string) => CLUB_WORDS.has(w);
  let start = 0;
  while (start < words.length && isClub(words[start])) start++;
  let end = start;
  while (end < words.length && !isClub(words[end])) end++;
  // Numéro d'équipe final (« … 1 ») : il reste dans le sous-titre.
  if (end === words.length && end - start > 1 && /^\d+$/.test(words[end - 1])) end--;
  if (end === start) return { name: words.join(' '), sub: '' };
  return { name: words.slice(start, end).join(' '), sub: [...words.slice(0, start), ...words.slice(end)].join(' ') };
}

export const W = 1080, H = 1920, FPS = 30;
/** Zones sûres Instagram / TikTok : rien d'essentiel au-dessus de 220 px ni sous 1540 px. */
export const SAFE_TOP = 220, SAFE_BOTTOM = H - 380;

export type TplRencontre = {
  time: string;
  comp: string;
  /** Catégorie courte, une seule fois : « Seniors H », « +35 ans F », « 13/14 ans G ». */
  cat: string;
  /** « 3 » */
  teamNo: string;
  /** « ÉQUIPE 3 » */
  team: string;
  opp: AnimOpponent;
  /** Nom complet de l'adversaire en majuscules, jamais tronqué (texte auto-ajusté). */
  oppFull: string;
  /** URL du logo du club adverse, `null` si on n'en a pas : les gabarits passent alors en typographie. */
  oppLogo: string | null;
  home: boolean;
  /** Stade de phase finale en majuscules (« 1/4 DE FINALE »), `null` en poule : pastille dorée. */
  stage: string | null;
  /** Compo (option `compo`) : `null` si elle n'est pas demandée ou masquée (`TeamMatch.compoHidden`, aucun écran de compo),
   *  `[]` si elle n'est pas encore saisie (« Compo à venir »). */
  players: TplPlayer[] | null;
};

export type TplDay = { date: string; day: string; num: string; month: string; label: string; hours: string; matches: TplRencontre[] };

const GENRE_SHORT: Record<string, string> = { hommes: 'H', femmes: 'F', mixte: 'Mixte', garcons: 'G', filles: 'F' };

export function toTplRencontre(m: TeamMatch, compo = false): TplRencontre {
  const cat = formatCategorie(m.ageCategory);
  const g = GENRE_SHORT[m.gender] ?? m.gender;
  return {
    time: m.time ? formatHeure(m.time) : '',
    comp: m.competitionName.trim(),
    cat: [cat, g].filter(Boolean).join(' '),
    teamNo: String(m.teamNumber),
    team: `ÉQUIPE ${m.teamNumber}`,
    opp: splitOpponent(m.opponent),
    oppFull: m.opponent.trim().toLocaleUpperCase('fr-FR') || 'À DÉTERMINER',
    oppLogo: m.opponentLogo?.trim() || null,
    home: m.location === 'home',
    stage: m.stage ? m.stage.toLocaleUpperCase('fr-FR') : null,
    players: compo && !m.compoHidden ? toTplPlayers(m.compo) : null,
  };
}

/** Logos adverses à charger (URL sans doublon) : un club qui joue plusieurs fois n'est décodé qu'une fois. */
export function opponentLogoUrls(matches: TeamMatch[]): string[] {
  return [...new Set(matches.map((m) => m.opponentLogo?.trim() ?? '').filter(Boolean))];
}

/** Logo décodé de l'adversaire d'une rencontre, ou `null` (pas de logo, ou chargement échoué) : repli typographique. */
export function opponentLogo<T>(m: Pick<TplRencontre, 'oppLogo'>, logos?: Record<string, T>): T | null {
  return (m.oppLogo && logos?.[m.oppLogo]) || null;
}

/** Rencontres regroupées par jour (ordre d'arrivée conservé). */
export function groupDays(matches: TeamMatch[], compo = false): TplDay[] {
  const days: TplDay[] = [];
  for (const tm of matches) {
    let d = days.find((x) => x.date === tm.date);
    if (!d) days.push((d = { date: tm.date, ...dayParts(tm.date), hours: '', matches: [] }));
    d.matches.push(toTplRencontre(tm, compo));
  }
  for (const d of days) d.hours = [...new Set(d.matches.map((m) => m.time).filter(Boolean))].join(' · ');
  return days;
}

/** Libellé de date de la vidéo : « DIMANCHE 29 NOVEMBRE », ou « 28 – 29 NOVEMBRE » sur plusieurs jours. */
export function dateHeadline(days: TplDay[]): { short: string; long: string } {
  if (!days.length) return { short: '', long: '' };
  const a = days[0], b = days[days.length - 1];
  if (days.length === 1) return { short: `${a.day} ${a.num}`, long: `${a.day} ${a.num} ${a.month}` };
  const span = a.month === b.month ? `${a.num} – ${b.num} ${b.month}` : `${a.num} ${a.month} – ${b.num} ${b.month}`;
  return { short: `${a.num} – ${b.num}`, long: span };
}

/** Découpe générique en stories de `maxSeconds` (coupure entre deux rencontres). */
export function splitByDuration(matches: TeamMatch[], total: (ms: TeamMatch[]) => number, maxSeconds: number): TeamMatch[][] {
  if (total(matches) <= maxSeconds || matches.length <= 1) return [matches];
  const parts: TeamMatch[][] = [];
  let cur: TeamMatch[] = [];
  for (const m of matches) {
    if (cur.length && total([...cur, m]) > maxSeconds) {
      parts.push(cur);
      cur = [];
    }
    cur.push(m);
  }
  if (cur.length) parts.push(cur);
  return parts;
}

const MOIS_COURTS: Record<string, string> = {
  JANVIER: 'JAN', 'FÉVRIER': 'FÉV', MARS: 'MARS', AVRIL: 'AVR', MAI: 'MAI', JUIN: 'JUIN', JUILLET: 'JUIL',
  'AOÛT': 'AOÛT', SEPTEMBRE: 'SEPT', OCTOBRE: 'OCT', NOVEMBRE: 'NOV', 'DÉCEMBRE': 'DÉC',
};
/** Date courte de la pastille d'angle : « DIM 29 NOV », ou « 28 – 29 NOV » sur plusieurs jours. */
export function shortDate(days: TplDay[]): string {
  if (!days.length) return '';
  const a = days[0], b = days[days.length - 1], ma = MOIS_COURTS[a.month] ?? a.month, mb = MOIS_COURTS[b.month] ?? b.month;
  if (days.length === 1) return `${a.day.slice(0, 3)} ${a.num} ${ma}`;
  return a.month === b.month ? `${a.num} – ${b.num} ${mb}` : `${a.num} ${ma} – ${b.num} ${mb}`;
}
/** « 9h » → « 09:00 », « 9h30 » → « 09:30 » : chiffres tabulaires des habillages télé. */
export function clock(time: string): string {
  const m = /^(\d{1,2})h(\d{0,2})$/.exec(time);
  return m ? `${m[1].padStart(2, '0')}:${(m[2] || '00').padStart(2, '0')}` : time;
}
/** Jour court d'une rencontre : « SAM. 12 DÉC. », « DIM. 1ER DÉC. », « SAM. 9 MAI » (point seulement si abrégé). */
export function dayTag(d: Pick<TplDay, 'day' | 'num' | 'month'>): string {
  const ma = MOIS_COURTS[d.month] ?? d.month;
  return `${d.day.slice(0, 3)}. ${d.num.toLocaleUpperCase('fr-FR')} ${ma}${ma === d.month ? '' : '.'}`;
}
