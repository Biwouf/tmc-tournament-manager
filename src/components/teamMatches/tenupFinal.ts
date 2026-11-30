// Phase finale Ten'Up d'une équipe importée (page équipe, et menu « ⋮ » de l'onglet Rencontres pour
// toute la saison) : l'Edge `tenup-sync` lit le tableau et l'applique aussitôt (qualification,
// étapes, rencontres dont l'adversaire est connu).
import type { TeamCompetition, TeamEquipe, TeamStadeFinale } from '../../types';
import type { CompetitionBlock } from './gridTypes';
import { STADE_LABELS } from './teamMatchLabels';

interface Client {
  functions: {
    invoke: (name: string, options: { body: Record<string, unknown> }) => Promise<{ data: unknown; error: unknown }>;
  };
}

export type TenupFinalResult =
  | { status: 'absent' }
  | { status: 'ok'; phase: string; depart: TeamStadeFinale; created: number; updated: number; eliminated: boolean };

export async function syncTenupFinal(client: Client, clubId: string, equipeId: string): Promise<TenupFinalResult> {
  const { data, error } = await client.functions.invoke('tenup-sync', {
    body: { kind: 'final', club_id: clubId, equipe_id: equipeId },
  });
  if (error) {
    const context = (error as { context?: Response }).context;
    const body = context instanceof Response ? await context.json().catch(() => null) : null;
    throw new Error(body?.error ?? 'Impossible de lire la phase finale Ten’Up.');
  }
  return data as TenupFinalResult;
}

/** Message affiché après la synchro. */
export function tenupFinalMessage(result: TenupFinalResult): string {
  if (result.status === 'absent') return 'L’équipe ne figure pas (encore) dans un tableau final Ten’Up.';
  const changes = [
    result.created && `${result.created} rencontre${result.created > 1 ? 's' : ''} ajoutée${result.created > 1 ? 's' : ''}`,
    result.updated && `${result.updated} mise${result.updated > 1 ? 's' : ''} à jour`,
  ].filter(Boolean);
  const head = `${result.phase} — départ en ${STADE_LABELS[result.depart]}`;
  if (result.eliminated) return `${head}. Équipe éliminée${changes.length ? ` · ${changes.join(', ')}` : ''}.`;
  return `${head}. ${changes.length ? changes.join(', ') : 'Aucune nouvelle rencontre : la suivante sera ajoutée dès que Ten’Up connaîtra l’adversaire'}.`;
}

export type TenupFinalCandidate = { equipe: TeamEquipe; competition: TeamCompetition };

/** Équipes de la saison dont la phase finale peut avoir bougé sur Ten'Up : importées de Ten'Up, ni
 *  éliminées (en poule ou sur un stade perdu), et déjà qualifiées ou dont toutes les rencontres de
 *  poule sont passées. Une équipe encore en poule ne peut pas figurer dans un tableau. */
export function tenupFinalCandidates(blocks: CompetitionBlock[], now = new Date()): TenupFinalCandidate[] {
  return blocks.flatMap(({ competition, equipes }) => equipes.flatMap(({ equipe, cells }) => {
    if (!equipe.tenup_team_id || !equipe.tenup_source_url || equipe.qualifiee === false) return [];
    const played = (phase: 'poule' | 'finale') => cells.filter((c) => c.etape?.phase === phase && c.rencontre).map((c) => c.rencontre!);
    if (played('finale').some((r) => r.score_club !== null && r.score_adverse !== null && r.score_club < r.score_adverse)) return [];
    const poule = played('poule');
    const poolOver = poule.length > 0 && poule.every((r) => new Date(r.date_heure).getTime() <= now.getTime());
    return equipe.qualifiee === true || poolOver ? [{ equipe, competition }] : [];
  }));
}

export type TenupFinalOutcome =
  | { status: 'waiting' | 'reading' }
  | { status: 'done'; result: TenupFinalResult }
  | { status: 'failed'; message: string };

const QUOTA = /Réessayez dans une minute/;
// Le worker ne lit qu'une page à la fois : un appel pendant une autre lecture revient « indisponible ».
const BUSY = /indisponible/i;

/** Une équipe après l'autre ; quota par minute ou worker occupé : réessayé après une pause. */
export async function runTenupFinalBatch(
  equipeIds: string[],
  options: {
    sync: (equipeId: string) => Promise<TenupFinalResult>;
    onUpdate: (equipeId: string, outcome: TenupFinalOutcome) => void;
    shouldStop: () => boolean;
    pause?: (ms: number) => Promise<void>;
  },
): Promise<void> {
  const pause = options.pause ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  for (const id of equipeIds) {
    if (options.shouldStop()) return;
    options.onUpdate(id, { status: 'reading' });
    for (let attempt = 0; ; attempt++) {
      try {
        options.onUpdate(id, { status: 'done', result: await options.sync(id) });
        break;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Synchronisation impossible.';
        if (QUOTA.test(message) && attempt < 2) { await pause(30_000); continue; }
        if (BUSY.test(message) && attempt < 2) { await pause(15_000); continue; }
        options.onUpdate(id, { status: 'failed', message });
        break;
      }
    }
  }
}
