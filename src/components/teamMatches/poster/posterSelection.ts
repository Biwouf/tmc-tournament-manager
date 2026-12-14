import { useMemo, useState } from 'react';
import { toJpeg } from 'html-to-image';
import type { TeamMatch } from '../../../types';
import type { RencontreEntry } from '../gridTypes';
import { currentWeekendRange, formatWeekLabel, formatWeekendLabel, isInRange, weekRange, weekendFileDate, type WeekendRange } from '../weekend';
import { MAX_POSTER_MATCHES, rencontreToTeamMatch } from './posterHelpers';
import { supabase } from '../../../lib/supabase';
import { STORAGE_BUCKETS } from '../../../lib/storage';

const contentImageUrl = (path: string) => supabase.storage.from(STORAGE_BUCKETS.contentImages).getPublicUrl(path).data.publicUrl;

// Sélection des rencontres et export de l'affiche des rencontres, extraits de `PosterPanel` (SaaS
// S7) pour que l'étape « Vos affiches » des premiers pas présélectionne et exporte exactement
// comme le panneau.

export interface PosterGroupe {
  key: string;
  label: string;
  entries: RencontreEntry[];
}

/** États d'une rencontre JOUÉE : score saisi ou WO. `todo` (date passée, score manquant) n'en est pas. */
const PLAYED: ReadonlySet<RencontreEntry['state']> = new Set(['win', 'loss', 'draw', 'wo']);

/**
 * Rencontre encore annonçable : ni jouée, ni passée. Elle est **passée à J+1**, à partir de 0 h
 * (heure locale) le lendemain de sa date : le dimanche soir, une rencontre du dimanche sans score
 * reste annonçable ; le lundi, elle ne l'est plus.
 */
export function isAnnounceable(e: RencontreEntry, now: Date): boolean {
  if (PLAYED.has(e.state)) return false;
  const d = new Date(e.rencontre.date_heure);
  return now < new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
}

/**
 * Semaine (lundi → dimanche) à annoncer : celle de `focusId` s'il est annonçable, sinon celle de la
 * première rencontre annonçable. Sans aucune, la semaine en cours.
 */
export function announceWeek(entries: RencontreEntry[], now: Date, focusId?: string | null): WeekendRange {
  const upcoming = entries.filter((e) => isAnnounceable(e, now));
  const focus = focusId ? upcoming.find((e) => e.rencontre.id === focusId) : undefined;
  const first = focus ?? [...upcoming].sort((a, b) => a.rencontre.date_heure.localeCompare(b.rencontre.date_heure))[0];
  return weekRange(first ? new Date(first.rencontre.date_heure) : now);
}

/** « Week-end du 12 – 13 décembre », ou « Semaine du … » si une rencontre tombe hors du week-end. */
function announceLabel(week: WeekendRange, entries: RencontreEntry[]): string {
  const weekend = currentWeekendRange(week.start);
  return entries.every((e) => isInRange(e.rencontre.date_heure, weekend))
    ? `Week-end du ${formatWeekendLabel(weekend)}`
    : `Semaine du ${formatWeekLabel(week)}`;
}

/**
 * Rencontres annonçables groupées par semaine : la semaine à annoncer (`announceWeek`), la
 * suivante, puis le reste. Les rencontres jouées ou passées n'apparaissent pas.
 */
export function groupByWeek(entries: RencontreEntry[], now: Date, focusId?: string | null): PosterGroupe[] {
  const courante = announceWeek(entries, now, focusId);
  const suivante = weekRange(new Date(courante.start.getFullYear(), courante.start.getMonth(), courante.start.getDate() + 7));
  const aVenir = entries.filter((e) => isAnnounceable(e, now));
  const dans = (range: WeekendRange) => aVenir.filter((e) => isInRange(e.rencontre.date_heure, range));
  const enCours = dans(courante);
  const reste = aVenir.filter(
    (e) => !isInRange(e.rencontre.date_heure, courante) && !isInRange(e.rencontre.date_heure, suivante)
  );
  // Ouvert depuis une rencontre lointaine (`focusId`), le reste compte aussi des rencontres plus proches.
  const avant = reste.some((e) => new Date(e.rencontre.date_heure) < courante.start);

  const groupes: PosterGroupe[] = [
    { key: 'courant', label: announceLabel(courante, enCours), entries: enCours },
    { key: 'suivant', label: `Semaine suivante · ${formatWeekLabel(suivante)}`, entries: dans(suivante) },
    { key: 'plus-tard', label: avant ? 'Autres rencontres' : 'Plus tard', entries: reste },
  ];
  return groupes.filter((g) => g.entries.length > 0);
}

/** Présélection : les rencontres annonçables de la semaine à annoncer, par date, 8 au plus. */
export function initialPosterSelection(entries: RencontreEntry[], now: Date, focusId?: string | null): string[] {
  const week = announceWeek(entries, now, focusId);
  return entries
    .filter((e) => isAnnounceable(e, now) && isInRange(e.rencontre.date_heure, week))
    .sort((a, b) => a.rencontre.date_heure.localeCompare(b.rencontre.date_heure))
    .slice(0, MAX_POSTER_MATCHES)
    .map((e) => e.rencontre.id);
}

/**
 * Groupes, présélection, coches (8 au plus) et rencontres converties pour le rendu. `focusId` : la
 * rencontre d'où l'on vient (« Générer une affiche » de Rencontres), présélectionnée avec sa semaine.
 */
export function usePosterSelection(entries: RencontreEntry[], focusId?: string | null) {
  const now = useMemo(() => new Date(), []);
  const groupes = useMemo(() => groupByWeek(entries, now, focusId), [entries, now, focusId]);
  // Week-end de la semaine à annoncer : nom des fichiers.
  const weekend = useMemo(() => currentWeekendRange(announceWeek(entries, now, focusId).start), [entries, now, focusId]);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => initialPosterSelection(entries, now, focusId));

  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  const atMax = selectedIds.length >= MAX_POSTER_MATCHES;

  const toggle = (id: string) =>
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      // Au-delà de MAX_POSTER_MATCHES le clic est ignoré.
      return prev.length >= MAX_POSTER_MATCHES ? prev : [...prev, id];
    });

  const takeAll = (groupe: PosterGroupe) =>
    setSelectedIds((prev) => {
      const next = [...prev];
      for (const e of groupe.entries) {
        if (next.length >= MAX_POSTER_MATCHES) break;
        if (!next.includes(e.rencontre.id)) next.push(e.rencontre.id);
      }
      return next;
    });

  const selectedMatches = useMemo<TeamMatch[]>(
    () =>
      entries
        .filter((e) => selected.has(e.rencontre.id))
        .sort((a, b) => a.rencontre.date_heure.localeCompare(b.rencontre.date_heure))
        .map((e) => rencontreToTeamMatch(e.rencontre, e.equipe, e.competition, contentImageUrl, e.etape)),
    [entries, selected]
  );

  return { groupes, weekend, selectedIds, selected, atMax, toggle, takeAll, selectedMatches };
}

// toJpeg reste déclenché par une action explicite : à pixelRatio 2 sur une
// A4, l'appeler à chaque coche ferait ramer le panneau.
/** Le JPEG de l'affiche, depuis son nœud monté hors viewport. */
export function exportPosterJpeg(node: HTMLElement): Promise<string> {
  return toJpeg(node, { quality: 0.92, pixelRatio: 2 });
}

/** `affiche-rencontres-<samedi du week-end>.jpg`. */
export function posterFileName(weekend: ReturnType<typeof currentWeekendRange>): string {
  return `affiche-rencontres-${weekendFileDate(weekend)}.jpg`;
}
