import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useClub } from '../contexts/ClubContext';
import type { ClubEvent, LiveMatchType } from '../types';
import { useHeaderAction } from '../components/layout/HeaderActionContext';
import { uiMessage } from '../lib/uiMessage';
import RankSelect from '../components/RankSelect';

// Un joueur : nom saisi librement ou membre du club choisi dans les suggestions
// (le membre remplit nom, classement du profil et club ; aucun lien n'est enregistré sur le match).
interface Player {
  name: string;
  classement: string | null;
  club: string;
  member?: { id: string; prenom: string; nom: string };
}
interface Member { id: string; prenom: string; nom: string; classement: string | null }

const emptyPlayer = (): Player => ({ name: '', classement: null, club: '' });

// Saisie libre « Jean Dupont » → prénom Jean, nom Dupont ; un seul mot → nom (les doubles n'affichent que le nom).
function splitName(p: Player): { prenom: string; nom: string } {
  if (p.member) return { prenom: p.member.prenom, nom: p.member.nom };
  const [first, ...rest] = p.name.trim().split(/\s+/);
  return rest.length ? { prenom: first, nom: rest.join(' ') } : { prenom: '', nom: first ?? '' };
}

function formatEventLabel(ev: Pick<ClubEvent, 'titre' | 'date_debut'>): string {
  const date = new Date(ev.date_debut).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  return `${ev.titre} — ${date}`;
}

// 16 px (text-base) : en dessous, Safari iOS zoome au focus.
const inputClass =
  'block min-h-11 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-base text-foreground outline-none transition focus:border-primary-ink focus:ring-2 focus:ring-primary-ink/20';

export default function NewMatchPage() {
  const navigate = useNavigate();
  const { clubId, club } = useClub();

  const [matchType, setMatchType] = useState<LiveMatchType>('simple');
  const [matchDate, setMatchDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [startTime, setStartTime] = useState('');
  const [eventId, setEventId] = useState<string>('');
  // Ordre des colonnes du match : j1, j2, j3, j4 (équipe 1 = j1 + j3, équipe 2 = j2 + j4).
  const [players, setPlayers] = useState<Player[]>(() => [emptyPlayer(), emptyPlayer(), emptyPlayer(), emptyPlayer()]);
  // La recherche est réservée aux membres du club : refusée, on reste en saisie libre sans message.
  const [searchAllowed, setSearchAllowed] = useState(true);
  const denySearch = useCallback(() => setSearchAllowed(false), []);

  const [events, setEvents] = useState<Pick<ClubEvent, 'id' | 'titre' | 'date_debut'>[]>([]);
  const [errors, setErrors] = useState<{ date?: string; players: (string | undefined)[] }>({ players: [] });
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const since = new Date();
    since.setDate(since.getDate() - 30);
    supabase
      .from('events')
      .select('id, titre, date_debut')
      .eq('club_id', clubId)
      .gte('date_debut', since.toISOString())
      .order('date_debut', { ascending: true })
      .then(({ data, error }) => {
        if (!error && data) setEvents(data);
      });
  }, [clubId]);

  const used = matchType === 'double' ? [0, 1, 2, 3] : [0, 1];
  const setPlayer = (index: number, value: Player) =>
    setPlayers((previous) => previous.map((p, i) => (i === index ? value : p)));

  const submit = async () => {
    setSubmitError(null);
    const errs = {
      date: matchDate ? undefined : 'Date obligatoire.',
      players: players.map((p, i) => (used.includes(i) && !p.name.trim() ? 'Nom du joueur obligatoire.' : undefined)),
    };
    setErrors(errs);
    if (errs.date || errs.players.some(Boolean)) return;

    setSaving(true);
    const columns = (index: number) => {
      const key = `j${index + 1}`;
      if (!used.includes(index)) {
        return { [`${key}_prenom`]: null, [`${key}_nom`]: null, [`${key}_classement`]: null, [`${key}_club`]: null };
      }
      const p = players[index];
      const { prenom, nom } = splitName(p);
      return { [`${key}_prenom`]: prenom, [`${key}_nom`]: nom, [`${key}_classement`]: p.classement ?? '', [`${key}_club`]: p.club.trim() };
    };
    const payload = {
      match_date: matchDate,
      start_time: startTime || null,
      match_type: matchType,
      event_id: eventId || null,
      ...columns(0),
      ...columns(1),
      ...columns(2),
      ...columns(3),
      status: 'pending' as const,
      scored_by: null,
      club_id: clubId,
    };

    const { error } = await supabase.from('live_matches').insert(payload);
    if (error) {
      setSubmitError(uiMessage(error, 'Création du match impossible. Réessayez.'));
      setSaving(false);
      return;
    }
    navigate('/matches');
  };

  useHeaderAction({
    kind: 'text',
    label: saving ? 'Création...' : 'Créer',
    accent: true,
    onClick: () => { void submit(); },
  });

  const pickedMembers = players.flatMap((p, i) => (used.includes(i) && p.member ? [p.member.id] : []));
  const playerField = (index: number, label: string, a11y: string) => (
    <PlayerField
      key={index}
      label={label}
      a11y={a11y}
      value={players[index]}
      onChange={(value) => setPlayer(index, value)}
      error={errors.players[index]}
      clubId={searchAllowed && clubId ? clubId : undefined}
      clubName={club?.name ?? ''}
      exclude={pickedMembers}
      onSearchDenied={denySearch}
    />
  );
  const double = matchType === 'double';

  return (
    <div className="p-4 flex flex-col gap-5">
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="space-y-5">
        <div role="radiogroup" aria-label="Type de match" className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-muted p-1">
          {(['simple', 'double'] as const).map((type) => (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={matchType === type}
              onClick={() => setMatchType(type)}
              className={`min-h-11 rounded-lg text-base font-semibold transition ${matchType === type ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'}`}
            >
              {type === 'simple' ? 'Simple' : 'Double'}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground">Date *</label>
            <input
              type="date"
              value={matchDate}
              onChange={(e) => setMatchDate(e.target.value)}
              className={inputClass}
            />
            {errors.date && <p className="mt-1 text-sm text-red-700">{errors.date}</p>}
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground">
              Heure <span className="text-muted-foreground">(opt.)</span>
            </label>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-medium text-foreground">
            Événement lié <span className="text-muted-foreground">(opt.)</span>
          </label>
          <select
            value={eventId}
            onChange={(e) => setEventId(e.target.value)}
            className={inputClass}
          >
            <option value="">Aucun</option>
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {formatEventLabel(ev)}
              </option>
            ))}
          </select>
        </div>

        {double ? (
          <>
            <TeamBlock title="Équipe 1">{[playerField(0, 'Joueur 1', 'Équipe 1, joueur 1'), playerField(2, 'Joueur 2', 'Équipe 1, joueur 2')]}</TeamBlock>
            <TeamBlock title="Équipe 2">{[playerField(1, 'Joueur 1', 'Équipe 2, joueur 1'), playerField(3, 'Joueur 2', 'Équipe 2, joueur 2')]}</TeamBlock>
          </>
        ) : (
          <>
            <TeamBlock title="Joueur 1">{playerField(0, '', 'Joueur 1')}</TeamBlock>
            <TeamBlock title="Joueur 2">{playerField(1, '', 'Joueur 2')}</TeamBlock>
          </>
        )}

        {submitError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {submitError}
          </div>
        )}
      </form>
    </div>
  );
}

function TeamBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-4 rounded-xl border border-border bg-card/60 p-4">
      <legend className="px-2 text-sm font-semibold text-foreground">{title}</legend>
      {children}
    </fieldset>
  );
}

function PlayerField({ label, a11y, value, onChange, error, clubId, clubName, exclude, onSearchDenied }: {
  label: string;
  a11y: string;
  value: Player;
  onChange: (p: Player) => void;
  error?: string;
  clubId?: string;
  clubName: string;
  exclude: string[];
  onSearchDenied: () => void;
}) {
  const [suggestions, setSuggestions] = useState<Member[]>([]);
  const [searchError, setSearchError] = useState(false);
  const query = value.member ? '' : value.name;

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setSearchError(false);
      if (!clubId || query.trim().length < 2) { setSuggestions([]); return; }
      const { data, error: rpcError } = await supabase.rpc('team_member_search', { p_club: clubId, p_search: query });
      if (!active) return;
      if (rpcError?.code === '42501') { setSuggestions([]); onSearchDenied(); return; }
      setSuggestions(rpcError ? [] : (data as Member[] | null) ?? []);
      setSearchError(!!rpcError);
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [clubId, query, onSearchDenied]);

  const visible = suggestions.filter((m) => !exclude.includes(m.id));
  const pick = (m: Member) => {
    onChange({
      name: `${m.prenom} ${m.nom}`.trim(),
      classement: m.classement ?? value.classement,
      club: clubName,
      member: { id: m.id, prenom: m.prenom, nom: m.nom },
    });
    setSuggestions([]);
  };

  return (
    <div className="space-y-3">
      {label && <p className="text-sm font-semibold text-foreground">{label}</p>}
      <div>
        <label className="mb-1 block text-sm font-medium text-muted-foreground">Nom du joueur *</label>
        <input
          type="text"
          autoComplete="off"
          maxLength={120}
          aria-label={`${a11y} — nom`}
          value={value.name}
          // Modifier le nom détache le membre choisi : on repasse en saisie libre.
          onChange={(e) => onChange({ ...value, name: e.target.value, member: undefined })}
          placeholder={clubId ? 'Membre du club ou nom libre' : 'Prénom et nom'}
          className={inputClass}
        />
        {error && <p className="mt-1 text-sm text-red-700">{error}</p>}
        {searchError && <p role="alert" className="mt-1 text-sm text-red-700">Recherche des membres indisponible. Saisissez le nom librement.</p>}
        {visible.length > 0 && (
          <ul className="mt-1 overflow-hidden rounded-lg border border-border bg-background">
            {visible.map((m) => (
              <li key={m.id} className="border-b border-border last:border-b-0">
                <button type="button" onClick={() => pick(m)} className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left text-base hover:bg-muted">
                  <span className="truncate">{m.prenom} {m.nom}</span>
                  {m.classement && <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 text-sm font-semibold tabular-nums">{m.classement}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
        {value.member && <p className="mt-1 text-sm text-muted-foreground">Membre du club · classement du jour à vérifier</p>}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="mb-1 block text-sm font-medium text-muted-foreground">Classement</label>
          <RankSelect
            value={value.classement}
            onChange={(classement) => onChange({ ...value, classement })}
            label={`${a11y} — classement`}
            className={inputClass}
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-muted-foreground">Club</label>
          <input
            type="text"
            value={value.club}
            onChange={(e) => onChange({ ...value, club: e.target.value })}
            aria-label={`${a11y} — club`}
            className={inputClass}
          />
        </div>
      </div>
    </div>
  );
}
