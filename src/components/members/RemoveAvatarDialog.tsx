import { useState, type FormEvent } from 'react';
import Modal from '../dashboard/Modal';
import { AVATAR_REMOVAL_REASONS, type AvatarRemovalReason } from '../../lib/memberAccount';

/** « Retirer la photo de … ? » (maquette bo-13) : un motif parmi trois, envoyé à la personne. */
export default function RemoveAvatarDialog({ name, firstName, busy, error, onConfirm, onClose }: {
  name: string; firstName: string; busy: boolean; error: string | null;
  onConfirm: (reason: AvatarRemovalReason) => void; onClose: () => void;
}) {
  const [reason, setReason] = useState<AvatarRemovalReason>(AVATAR_REMOVAL_REASONS[0]);
  const submit = (e: FormEvent) => { e.preventDefault(); onConfirm(reason); };
  return (
    <Modal title={`Retirer la photo de ${name} ?`} onClose={() => { if (!busy) onClose(); }}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-muted-foreground">
          La photo disparaît de tous ses clubs. {firstName || 'La personne'} reçoit un e-mail avec le motif et peut en ajouter une autre.
        </p>
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-semibold">Motif</legend>
          {AVATAR_REMOVAL_REASONS.map(option => (
            <label key={option} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm ${reason === option ? 'border-foreground' : 'border-border'}`}>
              <input type="radio" name="reason" value={option} checked={reason === option} onChange={() => setReason(option)} />
              {option}
            </label>
          ))}
        </fieldset>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="course-button" disabled={busy} onClick={onClose}>Annuler</button>
          <button type="submit" disabled={busy}
            className="rounded-lg bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground shadow-sm transition hover:brightness-95 disabled:opacity-60">
            {busy ? 'Retrait…' : 'Retirer la photo'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
