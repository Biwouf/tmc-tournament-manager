import { useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useClub } from '../../contexts/ClubContext';
import Modal from '../dashboard/Modal';
import type { CompetitionBlock } from './gridTypes';
import {
  runTenupFinalBatch, syncTenupFinal, tenupFinalCandidates, tenupFinalMessage,
  type TenupFinalCandidate, type TenupFinalOutcome,
} from './tenupFinal';

// Menu « ⋮ » de l'onglet Rencontres : la phase finale Ten'Up de toutes les équipes concernées de la
// saison affichée, une équipe après l'autre (même lecture que le bouton de la page équipe).
// Même fond animé que la synchro des résultats (index.css, `TenupBatchSync`).
const ROW_CLASSES: Record<TenupFinalOutcome['status'], string> = {
  waiting: '', reading: 'tenup-row-running', done: 'tenup-row-imported', failed: 'tenup-row-failed',
};
const LABELS: Record<TenupFinalOutcome['status'], string> = {
  waiting: 'En attente', reading: 'Lecture…', done: 'Synchronisée', failed: 'Non synchronisée',
};

export default function TenupFinalBatchSync({ blocks, onDone, className }: {
  /** Compétitions actives de la saison affichée. */
  blocks: CompetitionBlock[];
  onDone: () => void;
  className: string;
}) {
  const { clubId } = useClub();
  const [open, setOpen] = useState(false);
  // Liste figée au lancement : le rechargement de la grille ne la modifie pas.
  const [rows, setRows] = useState<(TenupFinalCandidate & { outcome: TenupFinalOutcome })[] | null>(null);
  const [running, setRunning] = useState(false);
  const stopRef = useRef(false);

  const candidates = tenupFinalCandidates(blocks);
  const shown = rows ?? candidates.map((c) => ({ ...c, outcome: { status: 'waiting' } as TenupFinalOutcome }));

  const start = async () => {
    if (running || !clubId || !candidates.length) return;
    stopRef.current = false;
    setRunning(true);
    setRows(candidates.map((c) => ({ ...c, outcome: { status: 'waiting' } })));
    await runTenupFinalBatch(candidates.map((c) => c.equipe.id), {
      sync: (equipeId) => syncTenupFinal(supabase, clubId, equipeId),
      shouldStop: () => stopRef.current,
      onUpdate: (equipeId, outcome) =>
        setRows((prev) => prev?.map((row) => (row.equipe.id === equipeId ? { ...row, outcome } : row)) ?? prev),
    });
    setRunning(false);
    onDone();
  };

  const close = () => {
    if (running) return;
    setOpen(false);
    setRows(null);
  };

  return <>
    <button type="button" onClick={() => setOpen(true)} className={className}>
      Synchroniser les phases finales
    </button>
    {/* Hors du menu d'actions, qui se referme au clic (portail du Modal). */}
    {open && (
      <Modal title="Synchroniser les phases finales" onClose={close}>
        <p className="mb-4 text-sm text-muted-foreground">
          Équipes importées de Ten’Up, qualifiées ou dont la poule est terminée. Chaque équipe trouvée
          dans un tableau final passe qualifiée ; les rencontres dont l’adversaire est connu sont
          ajoutées. Le tour suivant n’est connu qu’après une victoire : relancez après chaque tour.
        </p>
        {shown.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
            Aucune équipe concernée pour l’instant.
          </p>
        ) : (
          <ul className="space-y-2">
            {shown.map(({ equipe, competition, outcome }) => (
              <li key={equipe.id} className={`rounded-lg border border-border p-3 text-sm transition-colors ${ROW_CLASSES[outcome.status]}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">{competition.nom} · Éq. {equipe.numero}</span>
                  <span className="text-xs font-semibold text-muted-foreground">{LABELS[outcome.status]}</span>
                </div>
                {outcome.status === 'done' && <p className="text-xs text-muted-foreground">{tenupFinalMessage(outcome.result)}</p>}
                {outcome.status === 'failed' && <p className="text-xs text-score-loss-fg">{outcome.message}</p>}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          {running ? (
            <button type="button" onClick={() => (stopRef.current = true)}
              className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-muted">
              Arrêter après l’équipe en cours
            </button>
          ) : (
            <button type="button" onClick={close}
              className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-muted">
              Fermer
            </button>
          )}
          {rows === null && (
            <button type="button" onClick={() => void start()} disabled={!candidates.length}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
              Synchroniser ({candidates.length})
            </button>
          )}
        </div>
      </Modal>
    )}
  </>;
}
