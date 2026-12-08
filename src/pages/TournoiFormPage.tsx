import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useClub } from '../contexts/ClubContext';
import PageHeader from '../components/layout/PageHeader';
import type { ClubEvent, Tournoi } from '../types';

/** Valeur du sélecteur d'événement qui crée l'événement à l'enregistrement. */
const NEW_EVENT = '__new__';

const inputClass =
  'mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring';

/** Jour `YYYY-MM-DD` à une heure locale → ISO, pour l'événement créé depuis le tournoi. */
function dayAt(day: string, hour: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, hour).toISOString();
}

// Création et modification d'un tournoi (`/tournois/new`, `/tournois/:id/edit`).
export default function TournoiFormPage() {
  const { id } = useParams<{ id: string }>();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const { clubId } = useClub();

  const [nom, setNom] = useState('');
  const [dateDebut, setDateDebut] = useState('');
  const [dateFin, setDateFin] = useState('');
  const [homologation, setHomologation] = useState('');
  const [tenupUrl, setTenupUrl] = useState('');
  const [eventChoice, setEventChoice] = useState('');
  const [events, setEvents] = useState<Pick<ClubEvent, 'id' | 'titre' | 'date_debut'>[]>([]);
  const [loading, setLoading] = useState(editing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase
      .from('events')
      .select('id, titre, date_debut')
      .eq('club_id', clubId)
      .order('date_debut', { ascending: false })
      .limit(50)
      .then(({ data }) => setEvents(data ?? []));
  }, [clubId]);

  useEffect(() => {
    if (!id) return;
    supabase
      .from('tournois')
      .select('*')
      .eq('id', id)
      .eq('club_id', clubId)
      .single()
      .then(({ data, error: err }) => {
        if (err || !data) {
          setError(err?.message ?? 'Tournoi introuvable.');
        } else {
          const t = data as Tournoi;
          setNom(t.nom);
          setDateDebut(t.date_debut);
          setDateFin(t.date_fin);
          setHomologation(t.homologation ?? '');
          setTenupUrl(t.tenup_url ?? '');
          setEventChoice(t.event_id ?? '');
        }
        setLoading(false);
      });
  }, [id, clubId]);

  function validate(): string | null {
    if (!nom.trim()) return 'Le nom est obligatoire.';
    if (!dateDebut || !dateFin) return 'Les dates de début et de fin sont obligatoires.';
    if (dateFin < dateDebut) return 'La date de fin doit suivre la date de début.';
    if (tenupUrl.trim() && !/^https:\/\//.test(tenupUrl.trim())) return 'Le lien Ten’Up doit commencer par https://';
    return null;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const invalid = validate();
    if (invalid) {
      setError(invalid);
      return;
    }
    setSaving(true);
    setError(null);

    let eventId: string | null = eventChoice && eventChoice !== NEW_EVENT ? eventChoice : null;
    if (eventChoice === NEW_EVENT) {
      const { data, error: err } = await supabase
        .from('events')
        .insert({
          type: 'Tournoi',
          titre: nom.trim(),
          description: '',
          date_debut: dayAt(dateDebut, 9),
          date_fin: dayAt(dateFin, 20),
          club_id: clubId,
        })
        .select('id')
        .single();
      if (err || !data) {
        setSaving(false);
        setError(`Événement non créé : ${err?.message ?? 'erreur inconnue'}`);
        return;
      }
      eventId = data.id;
    }

    const payload = {
      nom: nom.trim(),
      date_debut: dateDebut,
      date_fin: dateFin,
      homologation: homologation.trim() || null,
      tenup_url: tenupUrl.trim() || null,
      event_id: eventId,
    };
    const result = editing
      ? await supabase.from('tournois').update(payload).eq('id', id!).eq('club_id', clubId).select('id').single()
      : await supabase.from('tournois').insert({ ...payload, club_id: clubId }).select('id').single();

    setSaving(false);
    if (result.error || !result.data) {
      setError(result.error?.message ?? 'Enregistrement impossible.');
      // L'événement créé reste : il est visible dans Événements et peut être choisi au prochain essai.
      if (eventChoice === NEW_EVENT && eventId) setEventChoice(eventId);
      return;
    }
    navigate(`/tournois/${result.data.id}`);
  }

  async function handleDelete() {
    if (!id) return;
    if (!window.confirm(`Supprimer le tournoi « ${nom} » et ses programmes enregistrés ? Les matchs du Live Score et l’événement lié sont conservés.`)) return;
    const { error: err } = await supabase.from('tournois').delete().eq('id', id).eq('club_id', clubId);
    if (err) {
      setError(err.message);
      return;
    }
    navigate('/tournois');
  }

  return (
    <div className="min-h-screen">
      <PageHeader
        title={editing ? 'Modifier le tournoi' : 'Créer un tournoi'}
        breadcrumb={[{ label: 'Tournois', to: '/tournois' }]}
      />
      <main className="container mx-auto max-w-2xl px-4 py-8">
        {loading ? (
          <div className="py-12 text-center text-muted-foreground">Chargement…</div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5 rounded-xl border border-border bg-card p-6">
            <div>
              <label htmlFor="tournoi-nom" className="block text-sm font-medium text-foreground">Nom</label>
              <input id="tournoi-nom" className={inputClass} value={nom} maxLength={120}
                placeholder="Open du club 2027" onChange={(e) => setNom(e.target.value)} />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="tournoi-debut" className="block text-sm font-medium text-foreground">Premier jour</label>
                <input id="tournoi-debut" type="date" className={inputClass} value={dateDebut}
                  onChange={(e) => {
                    setDateDebut(e.target.value);
                    if (!dateFin || dateFin < e.target.value) setDateFin(e.target.value);
                  }} />
              </div>
              <div>
                <label htmlFor="tournoi-fin" className="block text-sm font-medium text-foreground">Dernier jour</label>
                <input id="tournoi-fin" type="date" className={inputClass} value={dateFin} min={dateDebut || undefined}
                  onChange={(e) => setDateFin(e.target.value)} />
              </div>
            </div>
            <div>
              <label htmlFor="tournoi-homologation" className="block text-sm font-medium text-foreground">
                Numéro d’homologation <span className="text-muted-foreground">(facultatif)</span>
              </label>
              <input id="tournoi-homologation" className={inputClass} value={homologation} maxLength={40}
                onChange={(e) => setHomologation(e.target.value)} />
            </div>
            <div>
              <label htmlFor="tournoi-tenup" className="block text-sm font-medium text-foreground">
                Lien Ten’Up <span className="text-muted-foreground">(facultatif)</span>
              </label>
              <input id="tournoi-tenup" type="url" className={inputClass} value={tenupUrl}
                placeholder="https://tenup.fft.fr/tournoi/…" onChange={(e) => setTenupUrl(e.target.value)} />
            </div>
            <div>
              <label htmlFor="tournoi-event" className="block text-sm font-medium text-foreground">
                Événement lié <span className="text-muted-foreground">(facultatif)</span>
              </label>
              <select id="tournoi-event" className={inputClass} value={eventChoice}
                onChange={(e) => setEventChoice(e.target.value)}>
                <option value="">Aucun événement</option>
                <option value={NEW_EVENT}>Créer l’événement de ce tournoi</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>{ev.titre}</option>
                ))}
              </select>
              <p className="mt-1 text-xs text-muted-foreground">
                L’événement fait apparaître le tournoi dans l’app du club. Les matchs basculés vers le Live Score y sont rattachés.
              </p>
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              {editing ? (
                <button type="button" onClick={handleDelete} className="text-sm text-destructive underline">
                  Supprimer le tournoi
                </button>
              ) : <span />}
              <div className="flex gap-3">
                <button type="button" onClick={() => navigate(editing ? `/tournois/${id}` : '/tournois')}
                  className="rounded-lg border border-border px-5 py-2 text-sm font-medium hover:bg-muted">
                  Annuler
                </button>
                <button type="submit" disabled={saving}
                  className="rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-40">
                  {saving ? 'Enregistrement…' : 'Enregistrer'}
                </button>
              </div>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
