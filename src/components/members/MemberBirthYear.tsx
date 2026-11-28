import { useId, useState, type FormEvent } from 'react';
import { isMinorYear, setMemberBirthYear } from '../../lib/memberAccount';

/**
 * Correction de l'année de naissance par un admin (brief compte/profil §B) : la personne ne la saisit
 * qu'une fois, une faute de frappe ne se corrige qu'ici. Sa propre année : par un autre admin.
 */
export default function MemberBirthYear({ clubId, userId, birthYear, self, onSaved }: {
  clubId: string; userId: string; birthYear: number | null; self: boolean; onSaved: () => void;
}) {
  const [value, setValue] = useState(birthYear ? String(birthYear) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const hint = useId();
  const status = birthYear == null
    ? 'Non renseignée : traitée comme mineure, sans photo.'
    : isMinorYear(birthYear) ? `${birthYear} : mineure (18 ans ou moins dans l’année), sans photo.` : `${birthYear}`;

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setDone(false);
    const year = Number(value);
    if (!/^\d{4}$/.test(value.trim())) return setError(`Saisissez une année entre 1900 et ${new Date().getFullYear()}.`);
    setBusy(true);
    const failure = await setMemberBirthYear(clubId, userId, year);
    setBusy(false);
    if (failure) return setError(failure);
    setDone(true);
    onSaved();
  }

  return (
    <div className="space-y-2 border-t pt-4">
      <h3 className="font-semibold">Année de naissance</h3>
      <p id={hint} className="text-sm text-muted-foreground">
        Elle protège les joueurs mineurs : jusqu’à 18 ans dans l’année, la personne garde ses initiales, sans photo.
        Elle ne la saisit qu’une fois ; une erreur ne se corrige qu’ici. Actuellement : {status}
      </p>
      {self ? (
        <p className="text-sm text-muted-foreground">Votre propre année ne peut être corrigée que par un autre administrateur.</p>
      ) : (
        <form className="flex flex-wrap items-end gap-3" onSubmit={save}>
          <label>
            Année
            <input className="course-field w-28" inputMode="numeric" autoComplete="off" maxLength={4} aria-describedby={hint}
              value={value} onChange={e => { setValue(e.target.value.replace(/\D/g, '')); setDone(false); }} />
          </label>
          <button className="course-primary" disabled={busy || !value || value === String(birthYear ?? '')}>
            {busy ? 'Enregistrement…' : 'Corriger l’année'}
          </button>
        </form>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {done && <p role="status" className="text-sm text-emerald-700">Année enregistrée.</p>}
    </div>
  );
}
