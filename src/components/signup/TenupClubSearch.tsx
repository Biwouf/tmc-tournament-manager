import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { formatClubName } from '../../../shared/clubName.mjs';
import { cityQuery } from '../../../shared/tenupClubSearch.mjs';
import {
  distanceLabel, fetchTenupCities, filterClubs, searchTenupClubs,
  type ClubSearchOutcome, type TenupCity, type TenupSearchClub,
} from '../../lib/tenupClubSearch';
import Turnstile, { type TurnstileHandle } from './Turnstile';

// Retrouver son club Ten'Up sans coller de lien (07/12/2026) : ville ou code postal → villes
// proposées → clubs à 15 km (lecture du worker, 3 à 10 s) → clic sur son club. Le parent lit
// ensuite le club comme un lien collé. Son propre Turnstile (invisible) : un jeton par recherche,
// chargé seulement quand le visiteur commence à taper (le lien collé n'en a pas besoin).
// Mêmes écrans dans le tunnel (`fl-*`, fond sombre) et les premiers pas (`fs-*`) : classes passées
// par `ui`. 08/12/2026 : chaque attente a sa ligne (spinner + phrase, `role="status"`) — villes,
// vérification anti-robot, recherche des clubs, lecture du club cliqué — et `initial` reprend la
// ville choisie sur la landing (recherche lancée dès le jeton) ou sa seule saisie (villes proposées).

export type ClubSearchUi = {
  field: string; label: string; input: string; small: string; error: string;
  list: string; option: string; optionMeta: string; link: string;
  /** Ligne d'attente (spinner + phrase) et le spinner lui-même. */
  status: string; spin: string;
};

export type ClubSearchStart = { query: string; city: TenupCity | null };

const FILTER_FROM = 8;

export default function TenupClubSearch({ endpoint, siteKey, ui, label = 'Ville ou code postal de votre club', disabled = false, initial = null, onPick, children }: {
  endpoint: string; siteKey: string; ui: ClubSearchUi; label?: string;
  /** Saisie de départ (ville choisie sur la landing), lue au premier rendu seulement. */
  initial?: ClubSearchStart | null;
  /** Lecture du club choisi en cours chez le parent : le club cliqué le dit. */
  disabled?: boolean;
  onPick: (club: TenupSearchClub) => void;
  /** Retour du parent après le clic (erreur, repli) : juste au-dessus de la liste, là où l'on regarde. */
  children?: ReactNode;
}) {
  const id = useId();
  const [query, setQuery] = useState(initial?.query ?? '');
  const [cities, setCities] = useState<TenupCity[]>([]);
  // Villes demandées à Ten'Up ; `none` : réponse vide pour une saisie valide (rien ne s'ouvrirait).
  const [cityState, setCityState] = useState<'idle' | 'loading' | 'none'>('idle');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [city, setCity] = useState<TenupCity | null>(initial?.city ?? null);
  const [searching, setSearching] = useState(Boolean(initial?.city));
  const [outcome, setOutcome] = useState<ClubSearchOutcome | null>(null);
  const [filter, setFilter] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [widgetError, setWidgetError] = useState(false);
  const [armed, setArmed] = useState(Boolean(initial));
  const [picked, setPicked] = useState<string | null>(null);
  const turnstile = useRef<TurnstileHandle>(null);
  // Ville choisie avant que le jeton n'arrive : la recherche part dès qu'il est là.
  const pending = useRef<TenupCity | null>(initial?.city ?? null);
  // Saisie venue de la landing sans ville choisie : les villes sont proposées d'office.
  const typed = useRef(Boolean(initial && !initial.city));

  // Villes proposées, 250 ms après la dernière frappe ; une réponse tardive n'écrase pas la suivante.
  useEffect(() => {
    if (!typed.current || !cityQuery(query)) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setCityState('loading');
      const next = await fetchTenupCities(fetch, endpoint, query, controller.signal);
      if (controller.signal.aborted) return;
      setCities(next); setOpen(next.length > 0); setActive(next.length ? 0 : -1);
      setCityState(next.length ? 'idle' : 'none');
    }, 250);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [query, endpoint]);

  async function search(target: TenupCity, withToken: string) {
    pending.current = null;
    setSearching(true); setOutcome(null); setFilter('');
    const result = await searchTenupClubs(fetch, endpoint, target, withToken, navigator.onLine !== false);
    setSearching(false); setOutcome(result);
    if (result.kind !== 'offline') turnstile.current?.reset();
  }

  function choose(target: TenupCity) {
    typed.current = false;
    setCity(target); setQuery(target.label); setOpen(false); setCities([]); setCityState('idle');
    if (widgetError) { setOutcome({ kind: 'turnstile', message: 'La vérification anti-robot ne se charge pas. Vérifiez votre connexion, puis rechargez la page.' }); return; }
    if (token) void search(target, token);
    else { pending.current = target; setSearching(true); setOutcome(null); }
  }

  const listId = `${id}-cities`;
  const clubs = outcome?.kind === 'ok' ? filterClubs(outcome.clubs, filter) : [];
  const total = outcome?.kind === 'ok' ? outcome.clubs.length : 0;

  return (
    <div className={ui.field}>
      <label htmlFor={`${id}-q`} className={ui.label}>{label}</label>
      <input id={`${id}-q`} className={ui.input} type="text" inputMode="search" autoComplete="off" spellCheck={false} maxLength={60}
        placeholder="Ex. Castelsarrasin ou 82100" value={query} readOnly={disabled}
        role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        onFocus={() => setArmed(true)}
        onChange={(event) => {
          typed.current = true; setArmed(true); setQuery(event.target.value); setCity(null); setCityState('idle');
          if (!cityQuery(event.target.value)) { setCities([]); setOpen(false); }
        }}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onKeyDown={(event) => {
          if (!open || !cities.length) return;
          if (event.key === 'ArrowDown') { event.preventDefault(); setActive((a) => (a + 1) % cities.length); }
          else if (event.key === 'ArrowUp') { event.preventDefault(); setActive((a) => (a - 1 + cities.length) % cities.length); }
          else if (event.key === 'Enter' && active >= 0) { event.preventDefault(); choose(cities[active]); }
          else if (event.key === 'Escape') setOpen(false);
        }} />
      {open && (
        <ul id={listId} role="listbox" className={ui.list} aria-label="Villes proposées">
          {cities.map((c, i) => (
            <li key={`${c.label}-${i}`} id={`${listId}-${i}`} role="option" aria-selected={i === active} className={ui.option}
              onMouseDown={(event) => { event.preventDefault(); choose(c); }}>
              {c.label}
            </li>
          ))}
        </ul>
      )}
      {cityState === 'loading' && !open && <p role="status" className={ui.status}><span className={ui.spin} aria-hidden="true" />Recherche des villes…</p>}
      {cityState === 'none' && <p role="status" className={ui.small}>Aucune ville trouvée. Vérifiez l’orthographe, ou tapez le code postal.</p>}
      <span className={ui.small}>Nous cherchons les clubs Ten’Up à 15 km de la ville choisie.</span>

      {armed && <Turnstile ref={turnstile} siteKey={siteKey}
        onToken={(next) => { setToken(next); if (next && pending.current) void search(pending.current, next); }}
        onError={() => {
          setWidgetError(true);
          if (pending.current) { pending.current = null; setSearching(false); setOutcome({ kind: 'turnstile', message: 'La vérification anti-robot ne se charge pas. Vérifiez votre connexion, puis rechargez la page.' }); }
        }} />}

      {searching && (
        <p role="status" className={ui.status}>
          <span className={ui.spin} aria-hidden="true" />
          Recherche des clubs autour de {city?.city ?? 'cette ville'} sur Ten’Up… (jusqu’à 10 secondes)
        </p>
      )}
      {outcome && outcome.kind !== 'ok' && (
        <p role="alert" className={ui.error}>
          {outcome.message}{' '}
          {city && (outcome.kind === 'unavailable' || outcome.kind === 'error') && (
            <button type="button" className={ui.link} disabled={!token} onClick={() => token && void search(city, token)}>Réessayer</button>
          )}
        </p>
      )}
      {outcome?.kind === 'ok' && (
        total === 0
          ? <p role="status" className={ui.small}>Aucun club de tennis à 15 km de {city?.city}. Essayez une ville voisine.</p>
          : <>
              <p role="status" className={ui.small}>
                {total} club{total > 1 ? 's' : ''} à 15 km de {city?.city}{outcome.truncated ? ' (les plus proches)' : ''}. Choisissez le vôtre :
              </p>
              {children}
              {total > FILTER_FROM && (
                <input className={ui.input} type="search" aria-label="Filtrer par nom de club" placeholder="Filtrer par nom"
                  value={filter} onChange={(event) => setFilter(event.target.value)} />
              )}
              <ul className={ui.list} aria-label="Clubs trouvés">
                {clubs.map((club) => (
                  <li key={club.tenup_club_id}>
                    <button type="button" className={ui.option} disabled={disabled} aria-busy={disabled && picked === club.tenup_club_id}
                      onClick={() => { setPicked(club.tenup_club_id); onPick(club); }}>
                      <span>{formatClubName(club.name)}</span>
                      <span className={ui.optionMeta}>{disabled && picked === club.tenup_club_id
                        ? <><span className={ui.spin} aria-hidden="true" />Lecture de la fiche du club sur Ten’Up…</>
                        : [club.city && formatClubName(club.city), distanceLabel(club.distance_km)].filter(Boolean).join(' · ')}</span>
                    </button>
                  </li>
                ))}
                {clubs.length === 0 && <li className={ui.small}>Aucun club ne correspond à « {filter} ».</li>}
              </ul>
            </>
      )}
    </div>
  );
}
