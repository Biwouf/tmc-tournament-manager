import type { TennisRanking } from '../shared/tennisRankings';
export { TENNIS_RANKINGS, type TennisRanking } from '../shared/tennisRankings';
export type Gender = 'homme' | 'femme';

export interface DailyTimeSlot {
  date: string; // ISO date string (YYYY-MM-DD)
  firstMatchStart: string; // Time in HH:mm format
  lastMatchStart: string; // Time in HH:mm format
}

export interface TournamentConfig {
  id: string;
  gender: Gender;
  numberOfPlayers: number;
  minRanking: TennisRanking;
  maxRanking: TennisRanking;
}

export type SlotFillingStrategy = 'smooth' | 'max';

export interface GlobalConfig {
  name: string;
  startDate: string; // ISO date string
  endDate: string; // ISO date string
  numberOfCourts: number;
  matchDuration: number; // Duration in minutes
  dailyTimeSlots: DailyTimeSlot[];
  tournaments: TournamentConfig[];
  // Strategy for filling slots:
  //  - 'smooth' (default): spreads matches evenly across the available period
  //  - 'max': fills each slot to capacity (numberOfCourts) before moving on
  slotFillingStrategy?: SlotFillingStrategy;
}

export type MatchType =
  | 'quarter-final'
  | 'semi-final'
  | 'final'
  | 'ranking-5-8'
  | 'ranking-3-4';

// Bracket lineage. Used by the scheduler to enforce the 4-hour rule per
// player path rather than per absolute round (otherwise the consolante
// finales would block the main finale on asymmetric brackets).
// First round of any consolante is fed by the main bracket — see scheduler.
export type MatchBracket =
  | 'main'
  | 'cons-5-8'
  | 'cons-9-12'
  | 'cons-9-16'
  | 'cons-17-24';

export interface Match {
  id: string;
  tournamentId: string;
  matchType: MatchType;
  bracket: MatchBracket;
  round: number;
  playerSlots: number[]; // Indices of players (to be filled)
  description: string; // e.g., "1/4 finale", "Finale", "Match pour la 3ème place"
}

export interface ScheduledMatch {
  match: Match;
  court: number;
  date: string; // ISO date string
  startTime: string; // Time in HH:mm format
  endTime: string; // Time in HH:mm format
}

export interface Schedule {
  scheduledMatches: ScheduledMatch[];
  tournaments: TournamentConfig[];
  unscheduledMatches?: Match[]; // Matches that couldn't be scheduled
  warnings?: string[]; // Warning messages
  // Tous les créneaux générés par la configuration — utilisés pour afficher
  // les créneaux vides dans la vue calendrier (drop zones persistantes après D&D).
  allTimeSlots?: Array<{ date: string; startTime: string; endTime: string }>;
}

export interface TournamentEntry {
  id: string;
  config: GlobalConfig;
  schedule: Schedule | null;
}

export type EventType = 'Animation' | 'Tournoi' | 'Sortie' | 'Soirée';

export const EVENT_TYPES: EventType[] = ['Animation', 'Tournoi', 'Sortie', 'Soirée'];

export type TeamMatchGender = 'Masculin' | 'Féminin';

export type TeamMatchType =
  | 'Seniors'
  | 'Seniors +35'
  | 'Jeunes 15/16 ans'
  | 'Jeunes 13/14 ans'
  | 'Jeunes 11/12 ans';

export const TEAM_MATCH_TYPES: TeamMatchType[] = [
  'Seniors',
  'Seniors +35',
  'Jeunes 15/16 ans',
  'Jeunes 13/14 ans',
  'Jeunes 11/12 ans',
];

export interface TeamMatch {
  id: string;                // local uuid, used for React keys and reordering
  competitionName: string;
  gender: TeamGenre;
  ageCategory: TeamCategorie;
  teamNumber: number;
  opponent: string;
  location: 'home' | 'away'; // home = Au club, away = Chez l'adversaire
  date: string;              // "YYYY-MM-DD"
  time: string;              // "HH:MM"
  /** Stade de phase finale (« 1/4 de finale »), en pastille dorée sur l'affiche et la story ;
   *  absent ou `null` en poule. */
  stage?: string | null;
  /** Compo de la rencontre, pour la story « Prochaines rencontres » ; absente si non chargée. */
  compo?: TeamMatchPlayer[];
  /** Compo masquée pour cette rencontre (équipe jeune sans accord, brief « visuels d'annonce » §4) :
   *  avec l'option `compo`, la story ne lui donne aucun écran de compo, ni noms ni photos. */
  compoHidden?: boolean;
  /** URL publique du logo du club adverse (Ten'Up, `tenup_clubs.logo_path` dans `content-images`).
   *  Absent ou null : les modèles vidéo passent en typographie (pas de logo inventé). */
  opponentLogo?: string | null;
}

export interface TeamMatchPlayer {
  firstName: string;
  lastName: string;              // vide pour un invité saisi par son seul prénom
  ranking: string | null;
  isCaptain: boolean;
  /** URL signée (1 h) de la photo de 512 px, si `team_compo_get` la donne et que Storage accepte
   *  de la signer ; absente : silhouette dans la story. */
  photoUrl?: string;
}

export interface ClubEvent {
  id: string;
  type: EventType;
  titre: string;
  description: string;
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

/** Tournoi homologué du club (section Tournois, table `tournois`). Sans rapport avec `tournaments`
 *  (configurations du planificateur TMC). */
export interface Tournoi {
  id: string;
  nom: string;
  date_debut: string; // YYYY-MM-DD
  date_fin: string; // YYYY-MM-DD
  homologation: string | null;
  tenup_url: string | null;
  event_id: string | null;
  created_at: string;
  updated_at: string;
}

/** Partie d'un événement (ex. animation puis repas), table `event_sections`. */
export interface EventSection {
  id: string;
  event_id: string;
  titre: string;
  position: number;
  heure_debut: string | null;
  prix: number | null;
  capacity: number | null; // null = jauge illimitée
}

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
  image_captions: string[];    // parallel array — caption Facebook par image (BO-only, jamais affichée PWA)
  published: boolean;          // false = brouillon, true = publié
  published_at: string | null; // first publication timestamp, never overwritten
  created_at: string;
  updated_at: string;
}

// ─── Interviews d'après-match : correctifs du club (RPC interview_admin_list, migration 2026120822) ───
export interface AdminInterviewItem {
  question_id: string;
  question: string;
  answer: string;          // texte publié, lu dans l'app
  player_answer: string;   // version publiée par le joueur (son texte, ou la correction qu'il a choisie)
  edited: boolean;         // corrigé par le club
}

export type AdminInterviewContext =
  | { kind: 'rencontre'; rencontre_id: string; equipe: number | null; club_adverse: string | null; competition: string | null; date: string | null }
  | { kind: 'live'; live_match_id: string; match_date: string | null; event: string | null };

export interface AdminInterview {
  id: string;
  player: string;
  status: 'submitted' | 'published'; // envoyée par le joueur, ou publiée par le club (D6)
  submitted_at: string | null;
  published_at: string | null;
  members_only: boolean;   // joueur mineur : visible des membres du club seulement
  published_version: 'original' | 'corrected'; // le joueur a publié la correction orthographique proposée
  result: 'win' | 'loss' | null;
  sets: [number | null, number | null][];
  team: 'j1' | 'j2';
  opponent: string;
  context: AdminInterviewContext;
  edited_at: string | null;
  edited_by_name: string | null;
  items: AdminInterviewItem[];
}

/** Interviews envoyées d'une rencontre (ou d'un live hors rencontre), à publier par le club. */
export interface AdminInterviewGroup {
  key: string;             // identifiant du groupe pour interview_admin_publish
  context: AdminInterviewContext;
  published_count: number; // interviews de ce groupe déjà publiées
  interviews: AdminInterview[];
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
  /** Tournoi de la section Tournois (`tournois`), rempli par la bascule depuis son programme. */
  tournoi_id?: string | null;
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

// ============================================================
// Module Matches par équipe
// ============================================================

export type TeamCompetitionNom = string;

export type TeamType = 'adultes' | 'jeunes';

export type TeamGenre =
  | 'hommes'
  | 'femmes'
  | 'mixte'
  | 'garcons'
  | 'filles';

// Libellé libre (ex. '+70 ans') ; codes historiques : 'seniors', '35_ans', '60_ans', '17_18'…
export type TeamCategorie = string;

export type TeamFormat =
  | '2S1D'    // 2 simples et 1 double
  | '2S1D2'   // 2 simples et 1 double (double = 2 pts)
  | '3S1D'    // 3 simples et 1 double
  | '3S1D2'   // 3 simples et 1 double (double = 2 pts)
  | '4S1D2'   // 4 simples et 1 double (double = 2 pts)
  | '4S2D';   // 4 simples et 2 doubles

export type TeamDivision = string;

export type TeamStadeFinale = '1/16' | '1/8' | '1/4' | '1/2' | 'finale';

export type TeamMatchLineType = 'simple' | 'double';

export type TeamMatchGagnant = 'club' | 'adverse';

export interface TeamSaison {
  id: string;
  label: string;       // ex. "2025/2026"
  actif: boolean;
  created_at: string;
}

export interface TeamCompetition {
  id: string;
  saison_id: string;
  tenup_url?: string | null;
  nom: TeamCompetitionNom;
  type: TeamType;
  genre: TeamGenre;
  categorie: TeamCategorie;
  format: TeamFormat;
  singles_set3_format: LiveSet3Format | null; // null = règle à renseigner
  singles_set_games: SetGames; // non modifiable dès qu'un match existe
  doubles_set_games: SetGames;
  terminee: boolean;        // championnat clos — sort de la grille active
  created_at: string;
}

export interface TeamEquipe {
  id: string;
  competition_id: string;
  numero: number;           // 1, 2, 3…
  division: TeamDivision;
  tenup_team_id?: string | null;
  tenup_team_name?: string | null;
  tenup_source_url?: string | null;
  nb_journees_poule: number;
  qualifiee: boolean | null; // null = non encore déterminé
  stade_finale_depart: TeamStadeFinale | null;
  created_at: string;
}

export interface TeamEtape {
  id: string;
  equipe_id: string;
  phase: 'poule' | 'finale';
  exempt?: boolean;
  numero_journee: number | null;        // renseigné si phase = 'poule'
  stade_finale: TeamStadeFinale | null;  // renseigné si phase = 'finale'
  created_at: string;
}

export interface TeamJoueur {
  prenom: string;
  nom: string | null;
  classement: string; // ex. "30", "15/2"
}

// Jeux par set : 6, ou sets courts des championnats jeunes (jeu décisif à N-1/N-1).
export type SetGames = 3 | 4 | 6;

export interface TeamMatchLine {
  revision: number;
  slot: number;
  confirmed_at: string | null;
  id: string;
  rencontre_id: string;
  ordre: number;
  match_type: TeamMatchLineType;
  set3_format: LiveSet3Format | null; // règle conservée à la création
  set_games: SetGames; // longueur des sets conservée à la création
  joueurs_club: TeamJoueur[];
  joueurs_adverse: TeamJoueur[];
  live_match_id: string | null;
  score: string | null;         // saisie libre si pas de live
  gagnant: TeamMatchGagnant | null;
  created_at: string;
}

export interface TeamRencontre {
  tenup_url?: string | null;
  tenup_side?: number | null;
  tenup_synced_at?: string | null;
  id: string;
  etape_id: string;
  club_adverse: string;
  date_heure: string;          // ISO 8601
  /** Jour changé par le club : la synchro Ten'Up ne l'écrase pas (migration 2026111802). */
  date_manuelle?: boolean;
  domicile: boolean;
  score_club: number | null;
  score_adverse: number | null;
  wo: boolean;
  photo_urls: string[];
  /** Cadrage du visuel « Esprit d'équipe » par URL de photo (migration 2026111801). */
  photo_crops?: Record<string, PhotoCrop>;
  /** Club Ten'Up de l'adversaire, relié par la lecture des logos adverses (migration 2026120230). */
  adverse_tenup_club_id?: string | null;
  /** Jointure `opponent_club:tenup_clubs(logo_path)` : chemin du logo dans `content-images`. */
  opponent_club?: { logo_path: string | null } | null;
  /** Rencontre confirmée (tous les résultats validés, ou double sans enjeu non joué). */
  confirmed_at?: string | null;
  created_at: string;
  updated_at: string;
}

/** Focus horizontal/vertical en % de la photo, zoom de 1 à 3. */
export interface PhotoCrop { x: number; y: number; zoom: number }

// ─── Clubs (multi-tenant, SaaS S2 — migration 2026102601) ───────────────────
/** `pending` : inscription self-serve pas encore confirmée par le lien magique, jamais résolue. */
export type ClubStatus = 'active' | 'suspended' | 'pending';
/** `internal` : clubs historiques et console, hors facturation ; `trial` : essai self-serve. */
export type ClubPlan = 'internal' | 'trial' | 'saison';
