// Données du « Récap du week-end » de /medias : rencontres terminées du club sur une période (un
// week-end par défaut, bornes de `weekend.ts`), en lignes prêtes pour les modèles du sujet `recap`.
// Calcul pur, sans DOM ni client Supabase (`publicUrl` injecté) : testé sous Node par
// `npm run test:recap-weekend`. Spec : docs/specs/VIDEO_TEMPLATES.md §9.
import type { RecapRow } from '../../../../shared/videoTemplates/types';
import type { RencontreEntry } from '../gridTypes';
import { totalPointsFormat } from '../teamMatchLabels.ts';
import { rencontreToTeamMatch } from '../poster/posterHelpers.ts';
import { toTplRencontre } from '../../../../shared/videoTemplates/_kit/rencontres.ts';
import { currentWeekendRange, isInRange, lastWeekendRange, type WeekendRange } from '../weekend.ts';

type Entry = Pick<RencontreEntry, 'rencontre' | 'etape' | 'equipe' | 'competition'>;

/**
 * Rencontre terminée : tous les points du format sont attribués (WO compris), ou rencontre
 * confirmée (un double sans enjeu peut rester non joué, ex. 3–0 en 3S1D). Le score se remplit
 * au fil des matchs, un score partiel (ex. 2–1 en 4S2D) n'est donc pas une fin de rencontre.
 * Même règle que la liste des visuels de fin de rencontre (`SeasonResultPicker`).
 */
export function isRencontreFinished({ rencontre, competition }: Pick<Entry, 'rencontre' | 'competition'>): boolean {
  if (rencontre.score_club === null || rencontre.score_adverse === null) return false;
  return !!rencontre.confirmed_at || rencontre.score_club + rencontre.score_adverse === totalPointsFormat(competition.format);
}

const pad = (n: number) => String(n).padStart(2, '0');
const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Ligne du récap d'une rencontre terminée (score toujours lu côté club). */
export function recapRow(e: Entry, publicUrl: (path: string) => string = () => ''): RecapRow {
  const { rencontre: r, equipe } = e;
  const m = toTplRencontre(rencontreToTeamMatch(r, equipe, e.competition, publicUrl, e.etape));
  const scoreClub = r.score_club ?? 0, scoreOpp = r.score_adverse ?? 0;
  return {
    id: r.id,
    date: localDay(new Date(r.date_heure)),
    team: m.team,
    teamNo: m.teamNo,
    cat: m.cat,
    division: (equipe.division ?? '').trim(),
    comp: m.comp,
    opp: m.opp,
    oppFull: m.oppFull,
    oppLogo: m.oppLogo,
    home: m.home,
    scoreClub,
    scoreOpp,
    result: scoreClub > scoreOpp ? 'V' : scoreClub < scoreOpp ? 'D' : 'N',
    wo: !!r.wo,
    stage: m.stage,
  };
}

export type WeekendRecap = {
  /** Rencontres terminées, dans l'ordre chronologique puis par numéro d'équipe. */
  rows: RecapRow[];
  /** Rencontres de la période sans résultat définitif (à venir, en cours, score partiel) : hors récap. */
  pending: Entry[];
};

/**
 * Rencontres de la période : les terminées font le récap, les autres sont écartées et comptées
 * (l'interface les signale ; l'image ne montre que des résultats définitifs). Étapes exemptes ignorées.
 */
export function selectWeekendRecap(entries: Entry[], range: WeekendRange, publicUrl?: (path: string) => string): WeekendRecap {
  const inRange = entries
    .filter((e) => !e.etape.exempt && isInRange(e.rencontre.date_heure, range))
    .sort((a, b) => a.rencontre.date_heure.localeCompare(b.rencontre.date_heure) || a.equipe.numero - b.equipe.numero
      || a.competition.nom.localeCompare(b.competition.nom));
  const done = inRange.filter(isRencontreFinished);
  return { rows: done.map((e) => recapRow(e, publicUrl)), pending: inRange.filter((e) => !isRencontreFinished(e)) };
}

/** Week-end (vendredi 18:00 → dimanche soir) qui contient l'instant `iso`, ou `null` en semaine. */
function weekendOf(iso: string): WeekendRange | null {
  const range = currentWeekendRange(new Date(iso));
  return isInRange(iso, range) ? range : null;
}

/** Week-ends qui ont au moins une rencontre terminée, du plus récent au plus ancien. */
export function recapWeekends(entries: Entry[]): { range: WeekendRange; count: number }[] {
  const byStart = new Map<number, { range: WeekendRange; count: number }>();
  for (const e of entries) {
    if (e.etape.exempt || !isRencontreFinished(e)) continue;
    const range = weekendOf(e.rencontre.date_heure);
    if (!range) continue;
    const k = range.start.getTime();
    const cur = byStart.get(k) ?? { range, count: 0 };
    cur.count++;
    byStart.set(k, cur);
  }
  return [...byStart.values()].sort((a, b) => b.range.start.getTime() - a.range.start.getTime());
}

/**
 * Période présélectionnée : le week-end en cours s'il a déjà des résultats (dimanche soir), sinon
 * le dernier week-end écoulé, sinon le plus récent qui en a, sinon le dernier week-end (vide).
 */
export function defaultRecapRange(entries: Entry[], now: Date = new Date()): WeekendRange {
  const weekends = recapWeekends(entries);
  const has = (r: WeekendRange) => weekends.some((w) => w.range.start.getTime() === r.start.getTime());
  const current = currentWeekendRange(now), last = lastWeekendRange(now);
  if (now >= current.start && has(current)) return current;
  if (has(last)) return last;
  return weekends.find((w) => w.range.start.getTime() <= now.getTime())?.range ?? last;
}

/** Période libre, du jour `from` 00:00 au jour `to` 23:59:59.999 (heure locale, YYYY-MM-DD). */
export function customRange(from: string, to: string): WeekendRange {
  const [a, b] = from <= to ? [from, to] : [to, from];
  const [ya, ma, da] = a.split('-').map(Number), [yb, mb, db] = b.split('-').map(Number);
  return { start: new Date(ya, ma - 1, da, 0, 0, 0, 0), end: new Date(yb, mb - 1, db, 23, 59, 59, 999) };
}

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const dayNum = (d: Date) => (d.getDate() === 1 ? '1er' : String(d.getDate()));

/**
 * Dates du récap : « 5 – 6 décembre ». Un week-end commence au samedi affiché, ou au vendredi si
 * une rencontre s'y est jouée (vendredi soir) ; une période libre va de son premier à son dernier jour.
 */
export function recapDateLabel(range: WeekendRange, rows: Pick<RecapRow, 'date'>[] = []): string {
  const isWeekend = range.start.getDay() === 5 && range.start.getHours() === 18;
  let first = range.start;
  if (isWeekend) {
    first = new Date(range.start.getFullYear(), range.start.getMonth(), range.start.getDate() + 1);
    const friday = localDay(range.start);
    if (rows.some((r) => r.date === friday)) first = range.start;
  }
  const last = range.end;
  if (localDay(first) === localDay(last)) return `${dayNum(last)} ${MOIS[last.getMonth()]}`;
  return first.getMonth() === last.getMonth()
    ? `${dayNum(first)} – ${dayNum(last)} ${MOIS[last.getMonth()]}`
    : `${dayNum(first)} ${MOIS[first.getMonth()]} – ${dayNum(last)} ${MOIS[last.getMonth()]}`;
}

/** Jour du fichier : premier jour de la période, YYYY-MM-DD (« recap-2026-12-05-affiche.png »). */
export function recapFileDate(range: WeekendRange): string {
  const isWeekend = range.start.getDay() === 5 && range.start.getHours() === 18;
  const d = isWeekend ? new Date(range.start.getFullYear(), range.start.getMonth(), range.start.getDate() + 1) : range.start;
  return localDay(d);
}
