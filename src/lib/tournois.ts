import { formatIsoDateFr } from './dates.ts';

// Section Tournois (brief TOURNOIS) : calculs purs sur les dates d'un tournoi, sans React ni
// Supabase. Les dates sont des jours calendaires `YYYY-MM-DD`, comparés comme du texte.

export type TournoiStatut = 'en_cours' | 'a_venir' | 'passe';

export interface TournoiDates {
  date_debut: string;
  date_fin: string;
}

/** Aujourd'hui en date LOCALE (`toISOString` donnerait la veille après minuit en été). */
export function todayIso(now: Date = new Date()): string {
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${mm}-${dd}`;
}

export function tournoiStatut(t: TournoiDates, today: string): TournoiStatut {
  if (today < t.date_debut) return 'a_venir';
  if (today > t.date_fin) return 'passe';
  return 'en_cours';
}

/** En cours d'abord, puis à venir (le plus proche en tête), puis passés (le plus récent en tête). */
export function sortTournois<T extends TournoiDates>(list: readonly T[], today: string): T[] {
  const rank: Record<TournoiStatut, number> = { en_cours: 0, a_venir: 1, passe: 2 };
  return [...list].sort((a, b) => {
    const sa = tournoiStatut(a, today);
    const sb = tournoiStatut(b, today);
    if (sa !== sb) return rank[sa] - rank[sb];
    return sa === 'passe' ? b.date_debut.localeCompare(a.date_debut) : a.date_debut.localeCompare(b.date_debut);
  });
}

/** Jours du tournoi, du premier au dernier (inclus). */
export function tournoiJours(t: TournoiDates): string[] {
  const out: string[] = [];
  const [y, m, d] = t.date_debut.split('-').map(Number);
  const cursor = new Date(y, m - 1, d);
  // Garde-fou : un tournoi dure au plus quelques semaines.
  for (let i = 0; i < 120; i++) {
    const iso = todayIso(cursor);
    if (iso > t.date_fin) break;
    out.push(iso);
    cursor.setDate(cursor.getDate() + 1);
  }
  return out;
}

export function formatTournoiDates(t: TournoiDates): string {
  if (t.date_debut === t.date_fin) return formatIsoDateFr(t.date_debut);
  return `${formatIsoDateFr(t.date_debut)} → ${formatIsoDateFr(t.date_fin)}`;
}

/** Jour court pour les onglets de jours : « sam. 14 juin ». */
export function formatJourCourt(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
}

/**
 * Jour sous lequel ranger un programme importé : la date lue dans la feuille si elle est valide,
 * sinon le jour affiché. `horsDates` signale une feuille datée hors du tournoi (enregistrée quand
 * même : la date lue dans le PDF peut manquer d'année, mieux vaut ne pas perdre l'import).
 */
export function jourDuProgramme(
  t: TournoiDates,
  dateFeuille: string,
  jourAffiche: string,
): { jour: string; horsDates: boolean } {
  const jour = /^\d{4}-\d{2}-\d{2}$/.test(dateFeuille) ? dateFeuille : jourAffiche;
  return { jour, horsDates: jour < t.date_debut || jour > t.date_fin };
}
