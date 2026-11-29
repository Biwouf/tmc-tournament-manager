import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { isMinorYear, parisYear, setMemberBirthYear } from '../../lib/memberAccount';

/** Conséquence d'un changement d'année sur la photo ; `null` si le statut ne change pas. */
function consequence(from: number | null, to: number, prenom: string): { ask: string; done: string } | null {
  const who = prenom || 'Cette personne';
  const wasMinor = isMinorYear(from), isMinor = isMinorYear(to);
  if (wasMinor === isMinor) return null;
  return isMinor
    ? { ask: `${who} passera mineur : sa photo ne sera plus visible dans les compos.`,
        done: `Année enregistrée. La photo de ${prenom || 'cette personne'} n’est plus visible.` }
    : { ask: `${who} pourra de nouveau ajouter une photo, visible des membres du club. Vérifiez l’année.`,
        done: `Année enregistrée. ${who} peut de nouveau ajouter une photo.` };
}

/**
 * Correction de l'année de naissance par un admin (brief compte/profil §B) : la personne ne la saisit
 * qu'une fois, une faute de frappe ne se corrige qu'ici. Un changement qui fait passer de majeur à
 * mineur (ou l'inverse) est d'abord confirmé, avec sa conséquence. Sa propre année : par un autre admin.
 */
export default function MemberBirthYear({ clubId, userId, prenom, birthYear, self, onSaved }: {
  clubId: string; userId: string; prenom: string; birthYear: number | null; self: boolean; onSaved: () => void;
}) {
  const [value, setValue] = useState(birthYear ? String(birthYear) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ year: number; text: string; done: string } | null>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const hint = useId();
  useEffect(() => { if (confirm) confirmButton.current?.focus(); }, [confirm]);
  const status = birthYear == null
    ? 'Non renseignée : traitée comme mineure, sans photo.'
    : isMinorYear(birthYear) ? `${birthYear} : mineure (18 ans ou moins dans l’année), sans photo.` : `${birthYear}`;

  async function save(year: number, message: string) {
    setConfirm(null);
    setBusy(true);
    const failure = await setMemberBirthYear(clubId, userId, year);
    setBusy(false);
    if (failure) return setError(failure);
    setDone(message);
    onSaved();
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setDone(null);
    const year = Number(value);
    if (!/^\d{4}$/.test(value.trim()) || year < 1900 || year > parisYear()) return setError(`Saisissez une année entre 1900 et ${parisYear()}.`);
    const change = consequence(birthYear, year, prenom);
    if (change) return setConfirm({ year, text: change.ask, done: change.done });
    void save(year, 'Année enregistrée.');
  }

  return (
    <div className="space-y-2 border-t pt-4">
      <h3 className="font-semibold">Année de naissance</h3>
      <p id={hint} className="text-sm text-muted-foreground">
        Elle protège les joueurs mineurs : jusqu’à 18 ans dans l’année, la personne garde ses initiales, sans photo.
        Elle ne la saisit qu’une fois ; une erreur ne se corrige qu’ici. Actuellement : {status}
      </p>
      {self ? (
        <p className="text-sm text-muted-foreground">
          Votre propre année ne peut être corrigée que par un autre administrateur. Aucun autre administrateur ? Contactez le support de Feelike.
        </p>
      ) : (
        <form className="flex flex-wrap items-end gap-3" onSubmit={submit}>
          <label>
            Année
            <input className="course-field w-28" inputMode="numeric" autoComplete="off" maxLength={4} aria-describedby={hint}
              value={value} disabled={!!confirm}
              onChange={e => { setValue(e.target.value.replace(/\D/g, '')); setDone(null); }} />
          </label>
          {!confirm && (
            <button className="course-primary" disabled={busy || !value || value === String(birthYear ?? '')}>
              {busy ? 'Enregistrement…' : 'Corriger l’année'}
            </button>
          )}
        </form>
      )}
      {confirm && (
        <div role="group" aria-label="Confirmer l’année" className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
          <p className="text-sm">Passer {birthYear ?? 'l’année inconnue'} à {confirm.year} : {confirm.text}</p>
          <div className="flex gap-2">
            <button ref={confirmButton} type="button" className="course-primary" onClick={() => void save(confirm.year, confirm.done)}>Confirmer</button>
            <button type="button" className="course-button" onClick={() => setConfirm(null)}>Annuler</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <p role="status" className="text-sm text-emerald-700">{done}</p>
    </div>
  );
}
