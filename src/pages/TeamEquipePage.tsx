import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { notifyInboxChanged } from '../lib/inboxSignal';
import { useClub } from '../contexts/ClubContext';
import type {
  TeamCompetition,
  TeamEquipe,
  TeamEtape,
  TeamRencontre,
  TeamSaison,
  TeamStadeFinale,
} from '../types';
import TeamMatchesHeader from '../components/teamMatches/TeamMatchesHeader';
import SectionTitle from '../components/layout/SectionTitle';
import TeamCaptainsSection from '../components/teamMatches/TeamCaptainsSection';
import {
  STADES_FINALE,
  STADE_LABELS,
  SEASONS_CRUMB,
  competitionLabel,
  stadesFromDepart,
} from '../components/teamMatches/teamMatchLabels';
import { syncTenupFinal, tenupFinalMessage } from '../components/teamMatches/tenupFinal';

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function TeamEquipePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { clubId } = useClub();

  const [equipe, setEquipe] = useState<TeamEquipe | null>(null);
  const [competition, setCompetition] = useState<TeamCompetition | null>(null);
  const [saison, setSaison] = useState<TeamSaison | null>(null);
  const [etapes, setEtapes] = useState<TeamEtape[]>([]);
  const [rencontres, setRencontres] = useState<TeamRencontre[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [showQualif, setShowQualif] = useState(false);
  const [finalSync, setFinalSync] = useState<{ busy: boolean; message?: string; error?: boolean }>({ busy: false });

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);

    const { data: eq } = await supabase.from('team_equipes').select('*').eq('id', id).eq('club_id', clubId).single();
    if (!eq) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    const equipeRow = eq as TeamEquipe;
    setEquipe(equipeRow);

    const { data: comp } = await supabase
      .from('team_competitions')
      .select('*')
      .eq('id', equipeRow.competition_id)
      .eq('club_id', clubId)
      .single();
    const compRow = (comp ?? null) as TeamCompetition | null;
    setCompetition(compRow);

    if (compRow) {
      const { data: sai } = await supabase
        .from('team_saisons')
        .select('*')
        .eq('id', compRow.saison_id)
        .eq('club_id', clubId)
        .single();
      setSaison((sai ?? null) as TeamSaison | null);
    }

    const { data: etapeData } = await supabase
      .from('team_etapes')
      .select('*')
      .eq('equipe_id', equipeRow.id)
      .eq('club_id', clubId);
    const etapeRows = (etapeData ?? []) as TeamEtape[];
    setEtapes(etapeRows);

    const etapeIds = etapeRows.map((e) => e.id);
    const { data: rencData } = etapeIds.length
      ? await supabase.from('team_rencontres').select('*').eq('club_id', clubId).in('etape_id', etapeIds)
      : { data: [] };
    setRencontres((rencData ?? []) as TeamRencontre[]);

    setLoading(false);
  }, [id, clubId]);

  useEffect(() => {
    load();
  }, [load]);

  const rencontreByEtape = useMemo(
    () => Object.fromEntries(rencontres.map((r) => [r.etape_id, r])) as Record<string, TeamRencontre>,
    [rencontres]
  );

  const pouleEtapes = useMemo(
    () =>
      etapes
        .filter((e) => e.phase === 'poule')
        .sort((a, b) => (a.numero_journee ?? 0) - (b.numero_journee ?? 0)),
    [etapes]
  );

  const finaleEtapes = useMemo(
    () =>
      etapes
        .filter((e) => e.phase === 'finale')
        .sort(
          (a, b) =>
            STADES_FINALE.indexOf(a.stade_finale as TeamStadeFinale) -
            STADES_FINALE.indexOf(b.stade_finale as TeamStadeFinale)
        ),
    [etapes]
  );

  // Stades de phase finale à afficher : on s'arrête au premier stade perdu
  // (score_club < score_adverse, ce qui couvre aussi le WO défaite). Les stades
  // suivants n'ont plus lieu d'être et sont masqués. La poule n'est pas concernée
  // (toutes les journées s'affichent quel que soit le résultat).
  const finaleEtapesVisibles = useMemo(() => {
    for (let i = 0; i < finaleEtapes.length; i++) {
      const r = rencontreByEtape[finaleEtapes[i].id];
      if (r && r.score_club !== null && r.score_adverse !== null && r.score_club < r.score_adverse) {
        return finaleEtapes.slice(0, i + 1);
      }
    }
    return finaleEtapes;
  }, [finaleEtapes, rencontreByEtape]);

  // Issue de poule non encore tranchée : on peut qualifier / éliminer l'équipe.
  // Pas de prérequis sur les rencontres de poule — permet de configurer
  // directement la phase finale (équipe saisie a posteriori).
  const canQualify = Boolean(equipe && equipe.qualifiee === null);
  // Équipe importée de Ten'Up : sa phase finale se synchronise depuis le tableau Ten'Up.
  const canSyncFinal = Boolean(equipe?.tenup_team_id && equipe.tenup_source_url);

  const handleSyncFinal = async () => {
    if (!equipe || !clubId) return;
    setFinalSync({ busy: true });
    try {
      const result = await syncTenupFinal(supabase, clubId, equipe.id);
      setFinalSync({ busy: false, message: tenupFinalMessage(result) });
      if (result.status === 'ok') {
        notifyInboxChanged();
        load();
      }
    } catch (err) {
      setFinalSync({ busy: false, error: true, message: err instanceof Error ? err.message : 'Synchronisation impossible.' });
    }
  };

  const syncFinalButton = canSyncFinal && (
    <button
      onClick={handleSyncFinal}
      disabled={finalSync.busy}
      className="rounded-lg border bg-card px-4 py-2 text-sm font-medium text-foreground shadow-sm transition hover:bg-muted disabled:opacity-60"
    >
      {finalSync.busy ? 'Lecture Ten’Up…' : 'Synchroniser la phase finale'}
    </button>
  );
  const syncFinalMessage = finalSync.message && (
    <p role="status" className={`mb-4 text-sm ${finalSync.error ? 'text-red-700' : 'text-muted-foreground'}`}>
      {finalSync.message}
    </p>
  );

  const handleDeleteJournee = async (etape: TeamEtape) => {
    if (!equipe) return;
    if (pouleEtapes.length <= 1) {
      alert('Une équipe doit conserver au moins une journée de poule.');
      return;
    }
    if (!window.confirm(`Supprimer la journée J${etape.numero_journee} ?`)) return;

    const { error } = await supabase.from('team_etapes').delete().eq('id', etape.id).eq('club_id', clubId);
    if (error) {
      alert(`Erreur suppression : ${error.message}`);
      return;
    }

    // Renumérote les journées restantes (1..M) et ajuste le nombre de journées.
    const remaining = pouleEtapes.filter((e) => e.id !== etape.id);
    await Promise.all(
      remaining
        .map((e, i) =>
          e.numero_journee === i + 1
            ? null
            : supabase.from('team_etapes').update({ numero_journee: i + 1 }).eq('id', e.id).eq('club_id', clubId)
        )
        .filter((p): p is NonNullable<typeof p> => p !== null)
    );
    await supabase
      .from('team_equipes')
      .update({ nb_journees_poule: remaining.length })
      .eq('id', equipe.id)
      .eq('club_id', clubId);

    load();
  };

  const handleDeleteStade = async (etape: TeamEtape) => {
    const label = STADE_LABELS[etape.stade_finale as TeamStadeFinale];
    if (!window.confirm(`Supprimer le tour « ${label} » ?`)) return;

    const { error } = await supabase.from('team_etapes').delete().eq('id', etape.id).eq('club_id', clubId);
    if (error) {
      alert(`Erreur suppression : ${error.message}`);
      return;
    }
    notifyInboxChanged();
    load();
  };

  const handleAnnulerQualification = async () => {
    if (!equipe) return;
    if (
      !window.confirm(
        'Annuler la qualification ? Tous les stades de phase finale et leurs rencontres seront supprimés. ' +
          "L'équipe repassera à l'état non qualifié."
      )
    )
      return;

    const { error: delErr } = await supabase
      .from('team_etapes')
      .delete()
      .eq('equipe_id', equipe.id)
      .eq('club_id', clubId)
      .eq('phase', 'finale');
    if (delErr) {
      alert(`Erreur suppression : ${delErr.message}`);
      return;
    }

    const { error: updErr } = await supabase
      .from('team_equipes')
      .update({ qualifiee: null, stade_finale_depart: null })
      .eq('id', equipe.id)
      .eq('club_id', clubId);
    if (updErr) {
      alert(`Erreur mise à jour : ${updErr.message}`);
      return;
    }

    load();
  };

  const handleDeleteRencontre = async (rencontre: TeamRencontre) => {
    if (
      !window.confirm(
        `Supprimer la rencontre contre ${rencontre.club_adverse} ? Les matches saisis seront aussi supprimés.`
      )
    )
      return;
    const { error } = await supabase.from('team_rencontres').delete().eq('id', rencontre.id).eq('club_id', clubId);
    if (error) {
      alert(`Erreur suppression : ${error.message}`);
      return;
    }
    notifyInboxChanged();
    load();
  };

  const statusBadge = useMemo(() => {
    if (!equipe) return null;
    if (equipe.qualifiee === false) return { label: 'Éliminée', cls: 'bg-red-100 text-red-700' };
    if (equipe.qualifiee === true)
      return { label: 'Phase finale', cls: 'bg-amber-100 text-amber-800' };
    const done = pouleEtapes.filter((e) => rencontreByEtape[e.id]).length;
    return {
      label: `En poule — J${done}/${equipe.nb_journees_poule}`,
      cls: 'bg-gray-100 text-gray-700',
    };
  }, [equipe, pouleEtapes, rencontreByEtape]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-muted-foreground">
        Chargement...
      </div>
    );
  }

  if (notFound || !equipe || !competition || !saison) {
    return (
      <div className="min-h-screen">
        <TeamMatchesHeader title="Équipe introuvable" parents={[SEASONS_CRUMB]} />
        <main className="container mx-auto px-4 py-12 text-center text-muted-foreground">
          Cette équipe n'existe pas ou a été supprimée.
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <TeamMatchesHeader
        title={competitionLabel(competition)}
        parents={[SEASONS_CRUMB]}
      />

      <main className="container mx-auto max-w-4xl px-4 py-8 space-y-10">
        {/* En-tête équipe */}
        <div className="rounded-2xl border bg-card/90 p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm text-muted-foreground">Saison {saison.label}</p>
              <h2 className="mt-1 text-lg leading-7 font-semibold tracking-tight text-foreground">
                Équipe {equipe.numero} — Division {equipe.division}
              </h2>
            </div>
            {statusBadge && (
              <span className={`rounded-full px-3 py-1 text-sm font-medium ${statusBadge.cls}`}>
                {statusBadge.label}
              </span>
            )}
          </div>
        </div>

        {clubId && <TeamCaptainsSection clubId={clubId} equipeId={equipe.id} />}

        {/* Phase de poule */}
        <section aria-labelledby="section-poule">
          <SectionTitle
            id="section-poule" title="Phase de poule" className="mb-4"
            action={<>
              {equipe.qualifiee !== true && syncFinalButton}
              {canQualify && (
                <button
                  onClick={() => setShowQualif(true)}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition hover:brightness-95"
                >
                  Qualifier pour les phases finales
                </button>
              )}
            </>}
          />
          {equipe.qualifiee !== true && syncFinalMessage}

          <div className="divide-y divide-border rounded-xl border bg-card/90">
            {pouleEtapes.map((etape) => (
              <EtapeRow
                key={etape.id}
                titre={`J${etape.numero_journee}${etape.exempt ? " · Exempte" : ""}`}
                rencontre={rencontreByEtape[etape.id]}
                onCreate={() =>
                  navigate(`/team-matches/rencontre/new?etapeId=${etape.id}`)
                }
                onOpen={(rid) => navigate(`/team-matches/rencontre/${rid}`)}
                onDelete={handleDeleteRencontre}
                onDeleteEtape={() => handleDeleteJournee(etape)}
              />
            ))}
          </div>
        </section>

        {/* Phase finale */}
        {equipe.qualifiee === true && (
          <section aria-labelledby="section-finale">
            <SectionTitle
              id="section-finale" title="Phase finale" className="mb-4"
              action={<>
                {syncFinalButton}
                <button
                  onClick={handleAnnulerQualification}
                  className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 transition hover:bg-red-100"
                >
                  Annuler la qualification
                </button>
              </>}
            />
            {syncFinalMessage}
            <div className="divide-y divide-border rounded-xl border bg-card/90">
              {finaleEtapesVisibles.map((etape) => (
                <EtapeRow
                  key={etape.id}
                  titre={STADE_LABELS[etape.stade_finale as TeamStadeFinale]}
                  rencontre={rencontreByEtape[etape.id]}
                  onCreate={() => navigate(`/team-matches/rencontre/new?etapeId=${etape.id}`)}
                  onOpen={(rid) => navigate(`/team-matches/rencontre/${rid}`)}
                  onDelete={handleDeleteRencontre}
                  onDeleteEtape={() => handleDeleteStade(etape)}
                />
              ))}
            </div>
          </section>
        )}
      </main>

      {showQualif && (
        <QualifModal
          equipe={equipe}
          onClose={() => setShowQualif(false)}
          onDone={() => {
            setShowQualif(false);
            load();
          }}
        />
      )}
    </div>
  );
}

// ============================================================
// Ligne d'étape (journée ou stade)
// ============================================================

function EtapeRow({
  titre,
  rencontre,
  onCreate,
  onOpen,
  onDelete,
  onDeleteEtape,
}: {
  titre: string;
  rencontre: TeamRencontre | undefined;
  onCreate: () => void;
  onOpen: (rencontreId: string) => void;
  onDelete: (rencontre: TeamRencontre) => void;
  onDeleteEtape?: () => void;
}) {
  if (!rencontre) {
    return (
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <span className="font-medium text-muted-foreground">{titre}</span>
        <div className="flex items-center gap-2">
          <button
            onClick={onCreate}
            className="rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground transition hover:bg-muted"
          >
            + Créer la rencontre
          </button>
          {onDeleteEtape && (
            <button
              onClick={onDeleteEtape}
              title="Supprimer cette étape"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-sm font-medium text-red-700 transition hover:bg-red-100"
            >
              Supprimer
            </button>
          )}
        </div>
      </div>
    );
  }

  const hasScore = rencontre.score_club !== null && rencontre.score_adverse !== null;

  return (
    <div className="flex items-center gap-2 pr-2 transition hover:bg-muted/50">
      <button
        onClick={() => onOpen(rencontre.id)}
        className="flex min-w-0 flex-1 items-center gap-4 px-4 py-3 text-left"
      >
        <span className="w-16 shrink-0 font-semibold">{titre}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{rencontre.club_adverse}</p>
          <p className="text-xs text-muted-foreground">
            {formatDate(rencontre.date_heure)} · {rencontre.domicile ? 'Au club' : 'Déplacement'}
          </p>
        </div>
        {rencontre.wo ? (
          <span className="rounded-md bg-orange-100 px-2.5 py-1 text-sm font-semibold text-orange-700">
            WO
          </span>
        ) : hasScore ? (
          <span className="rounded-md bg-muted px-2.5 py-1 text-sm font-semibold tabular-nums">
            {rencontre.score_club} – {rencontre.score_adverse}
          </span>
        ) : (
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
            À jouer
          </span>
        )}
      </button>
      <button
        onClick={() => onDelete(rencontre)}
        title="Supprimer la rencontre"
        className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-100"
      >
        Supprimer
      </button>
    </div>
  );
}

// ============================================================
// Modale de qualification
// ============================================================

function QualifModal({
  equipe,
  onClose,
  onDone,
}: {
  equipe: TeamEquipe;
  onClose: () => void;
  onDone: () => void;
}) {
  const { clubId } = useClub();
  const [qualifiee, setQualifiee] = useState(true);
  const [stade, setStade] = useState<TeamStadeFinale>('1/8');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    setError(null);
    setSaving(true);

    const { error: updErr } = await supabase
      .from('team_equipes')
      .update({
        qualifiee,
        stade_finale_depart: qualifiee ? stade : null,
      })
      .eq('id', equipe.id)
      .eq('club_id', clubId);

    if (updErr) {
      setError(updErr.message);
      setSaving(false);
      return;
    }

    if (qualifiee) {
      // Génère une étape par stade depuis le départ jusqu'à la finale.
      const etapes = stadesFromDepart(stade).map((s) => ({
        equipe_id: equipe.id,
        phase: 'finale' as const,
        stade_finale: s,
        club_id: clubId,
      }));
      const { error: insErr } = await supabase.from('team_etapes').insert(etapes);
      if (insErr) {
        setError(`Statut mis à jour mais erreur sur les stades : ${insErr.message}`);
        setSaving(false);
        return;
      }
    }

    onDone();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-xl">
        <h3 className="mb-4 text-lg font-semibold">Issue de la phase de poule</h3>

        <div className="space-y-4">
          <div className="inline-flex rounded-lg border border-border p-0.5">
            <button
              type="button"
              onClick={() => setQualifiee(true)}
              className={`rounded-md px-4 py-1.5 text-sm font-medium transition ${
                qualifiee ? 'bg-emerald-600 text-white' : 'text-muted-foreground hover:bg-muted'
              }`}
            >
              Qualifiée
            </button>
            <button
              type="button"
              onClick={() => setQualifiee(false)}
              className={`rounded-md px-4 py-1.5 text-sm font-medium transition ${
                !qualifiee ? 'bg-red-600 text-white' : 'text-muted-foreground hover:bg-muted'
              }`}
            >
              Éliminée
            </button>
          </div>

          {qualifiee && (
            <div>
              <label className="block text-sm font-medium text-foreground">Stade de départ</label>
              <select
                value={stade}
                onChange={(e) => setStade(e.target.value as TeamStadeFinale)}
                className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              >
                {STADES_FINALE.map((s) => (
                  <option key={s} value={s}>
                    {STADE_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

        <div className="mt-6 flex justify-end gap-3">
          <button
            onClick={onClose}
            className="min-h-11 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted"
          >
            Annuler
          </button>
          <button
            onClick={handleSubmit}
            disabled={saving}
            className="rounded-lg bg-primary px-5 py-2 text-sm font-medium text-primary-foreground shadow-sm transition hover:brightness-95 disabled:opacity-50"
          >
            {saving ? 'Validation...' : 'Valider'}
          </button>
        </div>
      </div>
    </div>
  );
}
