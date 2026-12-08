import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useClub } from '../../contexts/ClubContext';
import ProgrammationImagePage, { type FeuilleMatch } from '../../pages/ProgrammationImagePage';
import { formatIsoDateFr } from '../../lib/dates';
import { formatJourCourt, jourDuProgramme, todayIso, tournoiJours } from '../../lib/tournois';
import type { Tournoi } from '../../types';

interface JourRow {
  jour: string;
  matches: FeuilleMatch[];
}

type SaveState =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'saved'; jour: string; horsDates: boolean }
  | { kind: 'error'; message: string };

// ---------------------------------------------------------------------------
// Programme : un jour choisi, la page de programmation existante montée sur son programme.
// ---------------------------------------------------------------------------

// Monté par l'onglet Programme d'un tournoi (`TournoiPage`) et par le type Tournoi de Visuels
// (`MediaGeneratorPage`) quand un tournoi y est choisi.
export default function TournoiProgramme({ tournoi }: { tournoi: Tournoi }) {
  const { clubId } = useClub();
  const [jours, setJours] = useState<Map<string, JourRow> | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [save, setSave] = useState<SaveState>({ kind: 'idle' });
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    supabase
      .from('tournoi_jours')
      .select('jour, matches')
      .eq('tournoi_id', tournoi.id)
      .order('jour')
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          setLoadError(error.message);
          return;
        }
        const map = new Map((data as JourRow[]).map((r) => [r.jour, r]));
        setJours(map);
        // Aujourd'hui pendant le tournoi, sinon le dernier jour importé, sinon le premier jour.
        const today = todayIso();
        const all = tournoiJours(tournoi);
        const lastImported = [...map.keys()].at(-1);
        setSelected(all.includes(today) ? today : lastImported ?? all[0] ?? tournoi.date_debut);
      });
    return () => {
      cancelled = true;
    };
  }, [tournoi]);

  // Jours du tournoi, plus un jour importé hors dates (feuille mal datée), pour ne pas le cacher.
  const days = useMemo(() => {
    const set = new Set(tournoiJours(tournoi));
    jours?.forEach((_, jour) => set.add(jour));
    return [...set].sort();
  }, [tournoi, jours]);

  async function handleImported(matches: FeuilleMatch[], source: 'pdf' | 'csv') {
    if (!selected) return;
    const { jour, horsDates } = jourDuProgramme(tournoi, matches[0]?.date ?? '', selected);
    setSave({ kind: 'saving' });
    const { error } = await supabase
      .from('tournoi_jours')
      .upsert({ tournoi_id: tournoi.id, club_id: clubId, jour, matches, source });
    if (error) {
      setSave({ kind: 'error', message: error.message });
      return;
    }
    setJours((prev) => new Map(prev).set(jour, { jour, matches }));
    setSave({ kind: 'saved', jour, horsDates });
    // La feuille est datée d'un autre jour : on y passe (la page se remonte sur ce programme).
    if (jour !== selected) setSelected(jour);
  }

  if (loadError) {
    return (
      <main className="container mx-auto px-4 py-8">
        <p className="text-sm text-destructive">Impossible de charger les programmes : {loadError}</p>
      </main>
    );
  }
  if (!jours || !selected) return <div className="py-12 text-center text-muted-foreground">Chargement…</div>;

  const current = jours.get(selected);

  return (
    <>
      <div className="container mx-auto space-y-3 px-4 pt-6">
        <div role="group" aria-label="Jour du programme" className="flex flex-wrap gap-2">
          {days.map((day) => {
            const row = jours.get(day);
            const active = day === selected;
            return (
              <button
                key={day}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setSelected(day);
                  setSave({ kind: 'idle' });
                }}
                className={`rounded-lg border px-3 py-1.5 text-sm transition ${
                  active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-muted'
                }`}
              >
                <span className="inline-block font-medium first-letter:uppercase">{formatJourCourt(day)}</span>
                <span className={`ml-2 text-xs ${active ? 'opacity-80' : 'text-muted-foreground'}`}>
                  {row ? `${row.matches.length} match${row.matches.length > 1 ? 's' : ''}` : '—'}
                </span>
              </button>
            );
          })}
        </div>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {save.kind === 'saving' && 'Enregistrement du programme…'}
          {save.kind === 'saved' &&
            `Programme du ${formatIsoDateFr(save.jour)} enregistré.${
              save.horsDates ? ' Attention : cette date est en dehors des dates du tournoi.' : ''
            }`}
          {save.kind === 'idle' &&
            (current
              ? `Programme du ${formatIsoDateFr(selected)} enregistré. Importer une nouvelle feuille le remplace.`
              : `Aucun programme pour le ${formatIsoDateFr(selected)} : importez la feuille de pointage exportée de Moja.`)}
        </p>
        {save.kind === 'error' && (
          <p className="text-sm text-destructive">Programme non enregistré : {save.message}</p>
        )}
      </div>
      <ProgrammationImagePage
        key={selected}
        tournoi={{
          id: tournoi.id,
          nom: tournoi.nom,
          eventId: tournoi.event_id,
          initialMatches: current?.matches ?? [],
          onImported: handleImported,
        }}
      />
    </>
  );
}
