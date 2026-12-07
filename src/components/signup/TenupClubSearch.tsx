import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { formatClubName } from '../../../shared/clubName.mjs';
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
// par `ui`.

export type ClubSearchUi = {
  field: string; label: string; input: string; small: string; error: string;
  list: string; option: string; optionMeta: string; link: string;
};

const FILTER_FROM = 8;

export default function TenupClubSearch({ endpoint, siteKey, ui, label = 'Ville ou code postal de votre club', disabled = false, onPick, children }: {
  endpoint: string; siteKey: string; ui: ClubSearchUi; label?: string;
  /** Lecture du club choisi en cours chez le parent : le club cliqué le dit. */
  disabled?: boolean;
  onPick: (club: TenupSearchClub) => void;
  /** Retour du parent après le clic (erreur, repli) : juste au-dessus de la liste, là où l'on regarde. */
  children?: ReactNode;
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [cities, setCities] = useState<TenupCity[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [city, setCity] = useState<TenupCity | null>(null);
  const [searching, setSearching] = useState(false);
  const [outcome, setOutcome] = useState<ClubSearchOutcome | null>(null);
  const [filter, setFilter] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [widgetError, setWidgetError] = useState(false);
  const [armed, setArmed] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const turnstile = useRef<TurnstileHandle>(null);
  // Ville choisie avant que le jeton n'arrive : la recherche part dès qu'il est là.
  const pending = useRef<TenupCity | null>(null);
  const typed = useRef(false);

  // Villes proposées, 250 ms après la dernière frappe ; une réponse tardive n'écrase pas la suivante.
  useEffect(() => {
    if (!typed.current) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      const next = await fetchTenupCities(fetch, endpoint, query, controller.signal);
      if (controller.signal.aborted) return;
      setCities(next); setOpen(next.length > 0); setActive(next.length ? 0 : -1);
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
    setCity(target); setQuery(target.label); setOpen(false); setCities([]);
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
        onChange={(event) => { typed.current = true; setArmed(true); setQuery(event.target.value); setCity(null); }}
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
      <span className={ui.small}>Nous cherchons les clubs Ten’Up à 15 km de la ville choisie.</span>

      {armed && <Turnstile ref={turnstile} siteKey={siteKey}
        onToken={(next) => { setToken(next); if (next && pending.current) void search(pending.current, next); }}
        onError={() => {
          setWidgetError(true);
          if (pending.current) { pending.current = null; setSearching(false); setOutcome({ kind: 'turnstile', message: 'La vérification anti-robot ne se charge pas. Vérifiez votre connexion, puis rechargez la page.' }); }
        }} />}

      {searching && <p role="status" className={ui.small}>Recherche des clubs autour de {city?.city ?? 'cette ville'} sur Ten’Up…</p>}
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
                        ? 'Lecture de la fiche du club sur Ten’Up…'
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
