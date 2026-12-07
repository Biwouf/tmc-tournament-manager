import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase, tenupLookupEndpoint, turnstileSiteKey } from '../../lib/supabase';
import type { Club } from '../../contexts/ClubContext';
import type { TeamEquipe } from '../../types';
import { ensureSeason, errorMessage, missingFields, refreshOpponentLogos, seasonCompetitions, type CompetitionDraft } from '../teamMatches/teamImport';
import {
  groupClubTeams, importClubTeams, prepareClubCompetitions,
  type ClubGroup, type ClubTeamRow, type ImportItem, type PreparedGroup, type TeamOutcome,
} from '../teamMatches/clubImport';
import { isTenupClubUrl, normalizeTenupClubUrl } from '../../../shared/tenupClub.mjs';
import { previewTenupClub } from '../../../shared/tenupClubClient';
import { startTenupSiteBackground } from '../../lib/tenupSiteClient';
import { logOnboardingEvent } from '../../lib/onboardingEvents';
import { rememberedTenupLink } from '../../lib/clubSignup';
import DraftFields from './DraftFields';
import TenupClubSearch, { type ClubSearchUi } from '../signup/TenupClubSearch';

// 07/12/2026 : sans identifiant Ten'Up ni lien retenu, le club se cherche par ville (même Edge
// publique que le tunnel) ; le lien collé reste derrière « J'ai le lien ». Sans clé Turnstile, le lien.
const SEARCH_ENDPOINT = tenupLookupEndpoint;
const SITE_KEY = turnstileSiteKey;
const SEARCH_UI: ClubSearchUi = {
  field: 'fs-group', label: 'fs-label', input: 'fs-input', small: 'fs-small', error: 'fs-error',
  list: 'fs-options', option: 'fs-option', optionMeta: 'fs-option-meta', link: 'fs-link',
  status: 'fs-progress-line', spin: 'fs-spin',
};

// SaaS S6b — toutes les équipes du club depuis la page Ten'Up de ses rencontres : lecture de la
// page (1 lecture), choix (tout coché), compétitions (1 lecture par championnat nouveau, champs
// manquants demandés), puis une lecture et une création par poule. Logique : `clubImport.ts`.
// Onboarding P1 : `tenupClubId` connu → aucun champ, la page des rencontres est lue d'office
// (`autoRead`, une fois) ; sinon le champ est prérempli du lien saisi au tunnel (`rememberedTenupLink`).
// Onboarding P2 (`variant="ready"`, écran « Votre app est prête ») : toutes les équipes cochées, une
// ligne de confirmation (« 8 équipes trouvées dans 3 championnats. Importer mes équipes · Choisir »),
// puis une barre « Import des équipes · N sur M » ; la liste à cocher reste derrière « Choisir ».

type Phase = 'idle' | 'reading' | 'select' | 'preparing' | 'needs' | 'importing' | 'done';
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;

export default function ClubImport({ club, tenupClubId = null, autoRead = false, variant = 'list', onImported, onBusy, onSkip }: {
  club: Club;
  /** Identifiant Ten'Up du club (`clubs.tenup_club_id`) : plus de lien à coller. */
  tenupClubId?: string | null;
  /** Avec `tenupClubId`, lit la page dès l'arrivée (pas d'équipe encore importée). */
  autoRead?: boolean;
  /** Une équipe vient d'être créée : la liste et l'aperçu se relisent. */
  onImported: () => void;
  onBusy: (busy: boolean) => void;
  /** P2 : `ready` — confirmation d'une ligne et barre de progression (écran « Votre app est prête »). */
  variant?: 'list' | 'ready';
  /** P2 : « Passer pour l'instant » après un échec de lecture. */
  onSkip?: () => void;
}) {
  const ready = variant === 'ready';
  // P2 : « Choisir » déplie la liste à cocher ; sinon, une ligne suffit.
  const [choosing, setChoosing] = useState(false);
  const known = tenupClubId ? `https://tenup.fft.fr/club/${tenupClubId}/competitions/rencontres` : null;
  const [url, setUrl] = useState(() => {
    if (known) return known;
    try { return rememberedTenupLink(window.localStorage, club.slug) ?? ''; } catch { return ''; }
  });
  const [urlError, setUrlError] = useState<string | null>(null);
  const [byLink, setByLink] = useState(() => Boolean(url) || !SITE_KEY);
  const [phase, setPhaseState] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [saisonId, setSaisonId] = useState<string | null>(null);
  const [groups, setGroups] = useState<ClubGroup[]>([]);
  const [unchecked, setUnchecked] = useState<Set<string>>(new Set());
  const [prepared, setPrepared] = useState<PreparedGroup[]>([]);
  // Par championnat, les champs que TEN'UP n'a pas permis de déduire : eux seuls sont demandés.
  const [asked, setAsked] = useState<Record<string, ReturnType<typeof missingFields>>>({});
  const [outcomes, setOutcomes] = useState<Record<string, TeamOutcome>>({});
  const started = useRef(false);
  const setPhase = (next: Phase) => { setPhaseState(next); onBusy(['reading', 'preparing', 'importing'].includes(next)); };

  const changeUrl = (value: string) => {
    setUrl(value); setError(null);
    if (!value.trim()) { setUrlError(null); return; }
    try { normalizeTenupClubUrl(value); setUrlError(null); } catch (err) { setUrlError(errorMessage(err, 'Lien du club Ten’Up invalide.')); }
  };

  const read = async (link = url) => {
    if (!isTenupClubUrl(link)) return;
    started.current = true;
    setPhase('reading'); setError(null);
    try {
      const saison = await ensureSeason(supabase, club.id);
      setSaisonId(saison.id);
      const page = await previewTenupClub(supabase, club.id, link);
      const competitions = await seasonCompetitions(supabase, club.id, saison.id);
      const { data, error: err } = competitions.length
        ? await supabase.from('team_equipes').select('*').eq('club_id', club.id).in('competition_id', competitions.map((c) => c.id))
        : { data: [], error: null };
      if (err) throw err;
      setGroups(groupClubTeams(page, competitions, (data ?? []) as TeamEquipe[]));
      setUnchecked(new Set());
      setOutcomes({});
      setPhase('select');
    } catch (err) {
      setError(errorMessage(err, 'La page du club n’a pas pu être lue. Réessayez, ou ajoutez vos équipes avec le lien de leur poule.'));
      setPhase('idle');
    }
  };

  useEffect(() => {
    if (known && autoRead && !started.current) void read();
  }, [known, autoRead]); // eslint-disable-line react-hooks/exhaustive-deps

  const selection = groups
    .map((group) => ({ group, teams: group.teams.filter((t) => !t.imported && !unchecked.has(t.key)) }))
    .filter((s) => s.teams.length);
  const selectedCount = selection.reduce((n, s) => n + s.teams.length, 0);
  const newChampionships = selection.filter((s) => !s.group.competition).length;
  const selectedChampionships = selection.length;

  const run = async (items: PreparedGroup[]) => {
    if (!saisonId) return;
    setOutcomes(Object.fromEntries(items.flatMap((p) => p.teams.map((t) => [t.key, { status: 'waiting' } as TeamOutcome]))));
    setPhase('importing');
    const ready = items.flatMap((p): ImportItem[] => (p.competition ? [{ teams: p.teams, competition: p.competition }] : p.draft ? [{ teams: p.teams, draft: p.draft }] : []));
    for (const p of items) if (p.error) p.teams.forEach((t) => setOutcomes((o) => ({ ...o, [t.key]: { status: 'failed', message: p.error! } })));
    void logOnboardingEvent(supabase, club.id, 'teams_import_started');
    let count = 0;
    const equipeIds = await importClubTeams(supabase, club.id, saisonId, ready, (key, outcome) => {
      setOutcomes((o) => ({ ...o, [key]: outcome }));
      if (outcome.status === 'done') { count++; onImported(); }
    });
    void logOnboardingEvent(supabase, club.id, 'teams_imported', { count });
    onImported();
    setPhase('done');
    // SaaS S8b : le worker est libre, le profil du club est lu en tâche de fond pour préremplir son
    // site (`/admin/site`). Pas avant : il ne lit qu'une page à la fois et l'import aurait échoué.
    // Logos des clubs adverses (modèles vidéo) d'abord, une équipe à la fois, puis le profil : deux
    // lectures en même temps se refuseraient le worker.
    void (async () => {
      await refreshOpponentLogos(supabase, club.id, equipeIds);
      if (club.plan !== 'internal') await startTenupSiteBackground(supabase, club.id);
    })();
  };

  const start = async () => {
    if (!saisonId || !selectedCount) return;
    setPhase('preparing'); setError(null);
    try {
      const items = await prepareClubCompetitions(supabase, club.id, saisonId, selection);
      setPrepared(items);
      const missing = Object.fromEntries(items.flatMap((p) => (p.draft && missingFields(p.draft).length ? [[p.group.key, missingFields(p.draft)]] : [])));
      setAsked(missing);
      if (Object.keys(missing).length) { setPhase('needs'); return; }
      await run(items);
    } catch (err) {
      setError(errorMessage(err, 'L’import n’a pas abouti. Réessayez.'));
      setPhase('select');
    }
  };

  const setDraft = (index: number, draft: CompetitionDraft) =>
    setPrepared((items) => items.map((p, i) => (i === index ? { group: p.group, teams: p.teams, draft } : p)));
  const toggle = (team: ClubTeamRow) => setUnchecked((set) => {
    const next = new Set(set);
    if (next.has(team.key)) next.delete(team.key); else next.add(team.key);
    return next;
  });
  const imported = Object.values(outcomes).filter((o) => o.status === 'done').length;
  const failed = Object.entries(outcomes).filter(([, o]) => o.status === 'failed').map(([key]) => key);
  // En fin d'import, les équipes créées sont dans la liste du haut : ne restent ici que les échecs.
  const importedTeams = groups.flatMap((g) => g.teams).filter((t) => outcomes[t.key] && (phase !== 'done' || outcomes[t.key].status === 'failed'));
  // P2 : « Import des équipes · N sur M » — une équipe compte dès qu'elle est réglée (créée, déjà là, en échec).
  const total = Object.keys(outcomes).length;
  const settled = Object.values(outcomes).filter((o) => o.status !== 'waiting' && o.status !== 'reading').length;
  // `progressbar` ne s'annonce pas : une phrase polie, toutes les 15 s au plus (la fin a son message).
  const [spoken, setSpoken] = useState('');
  const progress = useRef('');
  useEffect(() => { progress.current = `${settled} équipe${settled > 1 ? 's' : ''} sur ${total}.`; }, [settled, total]);
  const importing = ready && phase === 'importing';
  const teamLine = (team: ClubTeamRow) => {
    const o = outcomes[team.key];
    return (
      <li key={team.key} className={o.status === 'waiting' ? undefined : 'on'}>
        {o.status === 'reading' ? <span aria-hidden="true" className="fs-spin" />
          : <span aria-hidden="true" className={`fs-mark${o.status === 'done' || o.status === 'already' ? ' ok' : ''}`}>{o.status === 'done' || o.status === 'already' ? '✓' : o.status === 'failed' ? '!' : ''}</span>}
        <span className="fs-team-body">
          <span>{team.team} · {team.competition}</span>
          <span className="fs-team-detail">
            {o.status === 'waiting' ? 'en attente' : o.status === 'reading' ? 'calendrier en cours de lecture' : o.status === 'done' ? `${plural(o.count, 'rencontre')} créée${o.count > 1 ? 's' : ''}` : o.status === 'already' ? 'déjà dans vos équipes' : o.status === 'failed' ? o.message : ''}
          </span>
        </span>
      </li>
    );
  };
  useEffect(() => {
    if (!importing) return;
    const timer = window.setInterval(() => setSpoken(progress.current), 15_000);
    return () => window.clearInterval(timer);
  }, [importing]);

  return <>
    {phase === 'idle' && known && (
      <div className="fs-actions">
        <button type="button" className="fs-btn fs-btn-p" onClick={() => void read()}>{error ? 'Réessayer' : 'Trouver mes équipes'}</button>
        {ready && error && onSkip && <button type="button" className="fs-link" onClick={onSkip}>Passer pour l’instant</button>}
      </div>
    )}

    {phase === 'idle' && !known && !byLink && (
      <div className="fs-group">
        <TenupClubSearch endpoint={SEARCH_ENDPOINT} siteKey={SITE_KEY} ui={SEARCH_UI} label="Ville ou code postal de votre club"
          onPick={(found) => {
            const link = `https://tenup.fft.fr/club/${found.tenup_club_id}/competitions/rencontres`;
            setUrl(link); setUrlError(null); void read(link);
          }} />
        <button type="button" className="fs-link" onClick={() => setByLink(true)}>J’ai le lien Ten’Up de mon club</button>
      </div>
    )}

    {phase === 'idle' && !known && byLink && (
      <div className="fs-group">
        <label className="fs-label" htmlFor="fs-club-url">Lien des rencontres de votre club sur TEN’UP</label>
        <input id="fs-club-url" className="fs-input" type="url" inputMode="url" value={url} aria-invalid={Boolean(urlError)}
          aria-describedby={urlError ? 'fs-club-url-error' : undefined}
          placeholder="https://tenup.fft.fr/club/…/competitions/rencontres"
          onChange={(e) => changeUrl(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && url.trim() && !urlError) void read(); }} />
        {urlError && <span id="fs-club-url-error" role="alert" className="fs-error">{urlError}</span>}
        <details className="fs-help">
          <summary>Où trouver ce lien ?</summary>
          <p>Sur TEN’UP : Espace club › Les équipes de mon club. Copiez l’adresse de la page.</p>
        </details>
        <div className="fs-actions">
          <button type="button" className="fs-btn fs-btn-p" disabled={!url.trim() || Boolean(urlError)} onClick={() => void read()}>Trouver mes équipes</button>
          {SITE_KEY && <button type="button" className="fs-link" onClick={() => setByLink(false)}>Chercher par ville</button>}
        </div>
      </div>
    )}

    {(phase === 'reading' || phase === 'preparing') && (
      <ul className="fs-progress" role="status" aria-live="polite">
        <li className="on"><span aria-hidden="true" className="fs-spin" />
          <span>{phase === 'reading' ? (ready ? 'Recherche de vos équipes sur Ten’Up…' : 'Lecture de la page du club sur TEN’UP — en cours') : `Lecture des championnats — en cours`}</span></li>
      </ul>
    )}

    {phase === 'select' && ready && groups.length === 0 && (
      <p role="status" className="fs-notice">Aucune rencontre à venir sur Ten’Up pour l’instant. Vous pourrez ajouter une équipe depuis le lien de sa poule.</p>
    )}

    {phase === 'select' && ready && groups.length > 0 && !choosing && (
      <div className="fs-confirm">
        <p className="fs-question" role="status">
          {selectedCount
            ? `${plural(selectedCount, 'équipe')} trouvée${selectedCount > 1 ? 's' : ''} dans ${plural(selectedChampionships, 'championnat')}.`
            : 'Toutes vos équipes sont déjà là.'}
        </p>
        {selectedCount > 0 && (
          <div className="fs-actions">
            <button type="button" className="fs-btn fs-btn-p" onClick={start}>Importer mes équipes</button>
            <button type="button" className="fs-link" onClick={() => setChoosing(true)}>Choisir</button>
          </div>
        )}
      </div>
    )}

    {phase === 'select' && (!ready || choosing) && (
      groups.length === 0
        ? <p role="status" className="fs-notice">Aucune rencontre à venir sur la page du club. Ajoutez vos équipes avec le lien de leur poule, ci-dessous.</p>
        : <div className="fs-group">
            <p className="fs-question">{plural(groups.reduce((n, g) => n + g.teams.length, 0), 'équipe')} trouvée{groups.reduce((n, g) => n + g.teams.length, 0) > 1 ? 's' : ''} sur TEN’UP. Décochez celles à laisser de côté :</p>
            {groups.map((group) => (
              <fieldset key={group.key} className="fs-fieldset">
                <legend className="fs-label">{group.name}</legend>
                <div className="fs-choices">
                  {group.teams.map((team) => (
                    <label key={team.key} className={`fs-choice${team.imported ? ' off' : !unchecked.has(team.key) ? ' on' : ''}`}>
                      <input type="checkbox" checked={team.imported || !unchecked.has(team.key)} disabled={team.imported} onChange={() => toggle(team)} />
                      <span className="fs-team-body">
                        <span>{team.team}{team.imported ? ' · déjà ajoutée' : ''}</span>
                        <span className="fs-team-detail">{[team.genre, team.level].filter(Boolean).join(' · ')} · {plural(team.dates.length, 'rencontre')} à venir</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
            <p className="fs-note">Les équipes sans rencontre à venir n’apparaissent pas sur cette page : ajoutez-les avec le lien de leur poule. Les rencontres sont créées à 9 h, à ajuster ensuite.</p>
            <div className="fs-actions">
              <button type="button" className="fs-btn fs-btn-p" disabled={!selectedCount} onClick={start}>
                {selectedCount ? `Importer ${plural(selectedCount, 'équipe')}` : 'Importer'}
              </button>
              <button type="button" className="fs-link" onClick={() => (ready ? setChoosing(false) : setPhase('idle'))}>Annuler</button>
            </div>
            {selectedCount > 0 && <p className="fs-note">Environ {plural(selectedCount + newChampionships, 'lecture')} TEN’UP, une à deux minutes.</p>}
          </div>
    )}

    {phase === 'needs' && (
      <div className="fs-group">
        {prepared.map((p, i) => p.draft && asked[p.group.key]?.length ? (
          <div key={p.group.key} className="fs-group">
            <p className="fs-question">TEN’UP ne précise pas tout pour « {p.draft.nom} ». Complétez :</p>
            <DraftFields draft={p.draft} asked={asked[p.group.key]} onChange={(draft) => setDraft(i, draft)} />
          </div>
        ) : null)}
        <div className="fs-actions">
          <button type="button" className="fs-btn fs-btn-p" disabled={prepared.some((p) => p.draft && missingFields(p.draft).length)} onClick={() => run(prepared)}>Continuer l’import</button>
          <button type="button" className="fs-link" onClick={() => setPhase('select')}>Annuler</button>
        </div>
      </div>
    )}

    {(phase === 'importing' || phase === 'done') && ready && total > 0 && (
      <div className="fs-import">
        <span id="fs-import-label" className="fs-import-label">Import des équipes · {settled} sur {total}</span>
        <div className="fs-import-bar" role="progressbar" aria-labelledby="fs-import-label" aria-valuemin={0} aria-valuemax={total} aria-valuenow={settled}>
          <div style={{ width: `${(settled / total) * 100}%` }} />
        </div>
        <span className="fs-sr" aria-live="polite">{importing ? spoken : ''}</span>
        {/* Retours du 28/11/2026 : la barre seule ne dit pas où en est chaque équipe. */}
        <details className="fs-import-detail">
          <summary>Voir le détail</summary>
          <ul className="fs-progress">{groups.flatMap((g) => g.teams).filter((t) => outcomes[t.key]).map(teamLine)}</ul>
        </details>
      </div>
    )}

    {/* 08/12/2026 : en liste, une ligne d'avancement pendant l'import (création des championnats comprise). */}
    {phase === 'importing' && !ready && (
      <p className="fs-progress-line" role="status"><span className="fs-spin" aria-hidden="true" />
        Import des équipes · {settled} sur {total}. Ne fermez pas la page.</p>
    )}

    {(phase === 'importing' || phase === 'done') && (
      <div className="fs-group">
        {importedTeams.length > 0 && (!ready || phase === 'done') && <ul className="fs-progress" role="status" aria-live="polite" aria-label="Import des équipes">
          {importedTeams.map(teamLine)}
        </ul>}
        {phase === 'done' && <>
          <p role="status" className="fs-notice">{imported ? `${plural(imported, 'équipe')} importée${imported > 1 ? 's' : ''}.` : 'Aucune nouvelle équipe importée.'}{failed.length ? ` ${plural(failed.length, 'équipe')} en échec.` : ''}</p>
          {/* L'import crée le calendrier ; les résultats déjà joués se lisent feuille par feuille. */}
          {imported > 0 && (
            <p className="fs-note">
              Les résultats des rencontres déjà jouées ne sont pas repris ici. Récupérez-les depuis{' '}
              <Link to="/team-matches">Matches par équipe</Link>, menu « Autres actions » › « Synchroniser Ten’Up »
              (une rencontre toutes les 20 secondes environ).
            </p>
          )}
          {failed.length > 0 && (
            <div className="fs-actions">
              <button type="button" className="fs-btn fs-btn-o" onClick={() => {
                // Les équipes créées ou déjà là passent « déjà ajoutées » ; seules les autres restent à cocher.
                const ok = (t: ClubTeamRow) => outcomes[t.key]?.status === 'done' || outcomes[t.key]?.status === 'already';
                setGroups((list) => list.map((g) => ({ ...g, teams: g.teams.map((t) => (ok(t) ? { ...t, imported: true } : t)) })));
                setUnchecked(new Set(groups.flatMap((g) => g.teams).filter((t) => !ok(t) && !failed.includes(t.key)).map((t) => t.key)));
                setPhase('select');
              }}>Réessayer les équipes en échec</button>
            </div>
          )}
        </>}
      </div>
    )}

    {error && <p role="alert" className="fs-error">{error}</p>}
  </>;
}
