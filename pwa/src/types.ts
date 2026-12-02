// ─── Types copiés depuis le BO (src/types.ts) ───────────────────────────────
// À maintenir en sync si les types BO évoluent.

export type EventType = 'Animation' | 'Tournoi' | 'Match par équipe' | 'Sortie' | 'Soirée';

export interface ClubEvent {
  id: string;
  type: EventType;
  titre: string;
  description: string;         // Markdown
  date_debut: string;
  date_fin: string | null;
  image_url: string | null;
  prix: number | null;
  registration_enabled: boolean;
  registration_max_per_member: number;
  registration_capacity: number | null;
  registration_deadline: string | null;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  id: string;
  prenom: string;
  nom: string;
}

export type LiveMatchStatus = 'pending' | 'live' | 'finished';
export type LiveMatchType = 'simple' | 'double';
export type LiveSet3Format = 'normal' | 'super_tiebreak';
export type LiveMatchWinner = 'j1' | 'j2';

export interface LiveMatch {
  team_match_line_id?: string | null;
  team_rencontre_id?: string | null;
  team_result_confirmed?: boolean;
  revision: number; // Version serveur pour détecter les écritures concurrentes.
  id: string;
  match_date: string;
  start_time: string | null;
  match_type: LiveMatchType;
  j1_prenom: string;
  j1_nom: string;
  j1_classement: string;
  j1_club: string;
  j2_prenom: string;
  j2_nom: string;
  j2_classement: string;
  j2_club: string;
  j3_prenom: string | null;
  j3_nom: string | null;
  j3_classement: string | null;
  j3_club: string | null;
  j4_prenom: string | null;
  j4_nom: string | null;
  j4_classement: string | null;
  j4_club: string | null;
  event_id: string | null;
  scored_by: string | null;
  type_tournoi: string | null;
  court: string | null;
  status: LiveMatchStatus;
  set1_j1: number | null;
  set1_j2: number | null;
  set1_tb_j1: number | null;
  set1_tb_j2: number | null;
  set2_j1: number | null;
  set2_j2: number | null;
  set2_tb_j1: number | null;
  set2_tb_j2: number | null;
  set3_format: LiveSet3Format | null;
  set_games: SetGames; // figé à la création (6 hors rencontres)
  set3_j1: number | null;
  set3_j2: number | null;
  set3_tb_j1: number | null;
  set3_tb_j2: number | null;
  winner: LiveMatchWinner | null;
  retired_player: LiveMatchWinner | null;
  first_server: LiveMatchWinner | null; // Côté au service au 1er jeu — null si inconnu ; le serveur courant est déduit du score (getServer)
  started_at: string | null;
  finished_at: string | null;
  set1_ended_at: string | null;
  set2_ended_at: string | null;
  created_at: string;
  updated_at: string;
}

// ─── Type spécifique PWA ────────────────────────────────────────────────────

export interface ActuFocalPoint {
  x: number; // 0–100
  y: number; // 0–100
}

export interface Actu {
  id: string;
  titre: string;
  contenu: string;             // Markdown
  image_urls: string[];        // 0..N images
  image_focal_points: (ActuFocalPoint | null)[]; // parallel array — same length as image_urls
  image_captions?: string[];   // parallel array — same length as image_urls
  published: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

// ─── Module Matches par équipe (lecture seule PWA) ──────────────
// Copié depuis le BO (src/types.ts, section Module Matches par équipe).
// À maintenir en sync si les types BO évoluent.

export type TeamCompetitionNom = string;
export type TeamType = 'adultes' | 'jeunes';
export type TeamGenre = 'hommes' | 'femmes' | 'mixte' | 'garcons' | 'filles';
// Libellé libre (ex. '+70 ans') ; codes historiques : 'seniors', '35_ans', '60_ans', '17_18'…
export type TeamCategorie = string;
export type TeamDivision = string;
export type TeamStadeFinale = '1/16' | '1/8' | '1/4' | '1/2' | 'finale';

export interface TeamSaison {
  id: string; label: string; actif: boolean; created_at: string;
}
// Jeux par set : 6, ou sets courts des championnats jeunes (jeu décisif à N-1/N-1).
export type SetGames = 3 | 4 | 6;

export interface TeamCompetition {
  id: string; saison_id: string;
  tenup_url?: string | null;
  nom: TeamCompetitionNom; type: TeamType;
  genre: TeamGenre; categorie: TeamCategorie;
  singles_set3_format: LiveSet3Format | null;
  singles_set_games: SetGames; // non modifiable dès qu'un match existe
  doubles_set_games: SetGames;
  // Composition de la rencontre
  format: '2S1D' | '2S1D2' | '3S1D' | '3S1D2' | '4S1D2' | '4S2D';
  created_at: string;
}
export interface TeamEquipe {
  id: string; competition_id: string;
  numero: number; division: TeamDivision;
  tenup_team_id?: string | null;
  tenup_team_name?: string | null;
  tenup_source_url?: string | null;
  nb_journees_poule: number;
  qualifiee: boolean | null;
  stade_finale_depart: TeamStadeFinale | null;
  created_at: string;
}
export interface TeamEtape {
  id: string; equipe_id: string;
  phase: 'poule' | 'finale';
  exempt?: boolean;
  numero_journee: number | null;
  stade_finale: TeamStadeFinale | null;
  created_at: string;
}
export interface TeamRencontre {
  tenup_url?: string | null;
  tenup_side?: number | null;
  tenup_synced_at?: string | null;
  id: string; etape_id: string;
  club_adverse: string; date_heure: string;
  domicile: boolean;
  score_club: number | null; score_adverse: number | null;
  wo: boolean;
  photo_urls: string[];
  /** Cadrage du visuel « Esprit d'équipe » par photo, réglé dans le BO (migration 2026111801). */
  photo_crops?: Record<string, { x: number; y: number; zoom: number }>;
  confirmed_at: string | null;
  created_at: string; updated_at: string;
}

// ─── Clubs (SaaS S2 — migration 2026102601) ─────────────────────────────────
/** La PWA ne résout que `active` : `pending` (inscription non confirmée) reste invisible. */
export type ClubStatus = 'active' | 'suspended' | 'pending';
