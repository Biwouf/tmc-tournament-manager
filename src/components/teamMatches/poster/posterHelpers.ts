import type {
  TeamCompetition,
  TeamEquipe,
  TeamEtape,
  TeamMatch,
  TeamRencontre,
} from '../../../types';
import { finalStageLabel } from '../../../../shared/resultPoster.ts';

/** Rencontre avec son contexte (étape → équipe → compétition). */
export interface RencontreWithContext extends TeamRencontre {
  etape: {
    equipe: (TeamEquipe & { competition: TeamCompetition | null }) | null;
  } | null;
}

export const MAX_POSTER_MATCHES = 8;

export function formatRencontreDate(iso: string): string {
  const d = new Date(iso);
  const datePart = d.toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
  });
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${datePart}, ${d.getHours()}h${pad(d.getMinutes())}`;
}

/**
 * `publicUrl` convertit un chemin du bucket `content-images` en URL publique (injecté : ce module
 * reste sans client Supabase). Sans `logo_path` (club sans logo, jamais lu) → `null`.
 */
export function rencontreToTeamMatch(
  rencontre: TeamRencontre,
  equipe: TeamEquipe,
  competition: TeamCompetition,
  publicUrl: (path: string) => string = () => '',
  etape?: Pick<TeamEtape, 'phase' | 'stade_finale'>,
): TeamMatch {
  const logoPath = rencontre.opponent_club?.logo_path;
  const dt = new Date(rencontre.date_heure);
  const pad = (n: number) => String(n).padStart(2, '0');

  // date locale YYYY-MM-DD
  const date = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
  // heure locale HH:MM
  const time = `${pad(dt.getHours())}:${pad(dt.getMinutes())}`;

  const teamNumber = equipe.numero;

  return {
    id: rencontre.id,
    competitionName: competition.nom,
    gender: competition.genre,
    ageCategory: competition.categorie,
    teamNumber,
    opponent: rencontre.club_adverse,
    opponentLogo: logoPath ? publicUrl(logoPath) || null : null,
    location: rencontre.domicile ? 'home' : 'away',
    date,
    time,
    stage: etape ? finalStageLabel(etape) : null,
  };
}
