// Interview d'après-match (docs/specs/INTERVIEWS.md) : RPC live_interviews et Edge Function
// generate-interview. Les droits sont contrôlés côté serveur.
import { supabase } from './supabase';
import type { Actu } from '../types';

/** `submitted` : réponses envoyées au club, qui publie quand il le décide (D6). */
export type InterviewStatus = 'pending' | 'ready' | 'submitted' | 'published' | 'declined' | 'removed' | 'expired';
export type InterviewQuestion = { id: string; texte: string };
export type InterviewAnswer = { question_id: string; texte: string };
export type InterviewSummary = {
  id: string;
  club_id: string;
  live_match_id: string;
  side: 'j1' | 'j2' | 'j3' | 'j4';
  status: InterviewStatus;
  expires_at: string;
  opponent: string;
  result: 'win' | 'loss' | null;
  finished_at: string | null;
  sets: [number | null, number | null][];
  team: 'j1' | 'j2';
};
export type Interview = InterviewSummary & {
  questions: InterviewQuestion[];
  answers: InterviewAnswer[];
  /** Correction orthographique proposée, en attente du choix du joueur (D1). */
  answers_corrected: InterviewAnswer[] | null;
};
export type PublishVersion = 'original' | 'corrected';
/** Ligne joueur d'une carte Zone mixte (RPC interview_line, côté serveur). */
export type InterviewLine = Omit<InterviewSummary, 'id' | 'club_id' | 'status' | 'expires_at'> & {
  interview_id: string;
  published_at: string;
  player: string;
  prenom: string | null;
  nom: string | null;
  /** Seulement pour un utilisateur connecté. */
  member_id: string | null;
  tone: number;
  /** Seulement si la photo est lisible par l'appelant (membre d'un club commun, joueur majeur). */
  avatar_path: string | null;
  /** Joueur mineur : interview réservée aux membres du club (jamais envoyée aux autres). */
  members_only: boolean;
  match_type: 'simple' | 'double';
  quote: string | null;
};
export type InterviewGroupContext =
  | { kind: 'rencontre'; rencontre_id: string; equipe: number | null; club_adverse: string | null; competition: string | null; date: string | null }
  | { kind: 'live'; live_match_id: string; match_date: string | null; event: string | null };
/** Interviews d'une même rencontre (ou d'un même live hors rencontre). */
export type InterviewGroup = {
  kind: 'interviews';
  key: string;
  at: string;
  context: InterviewGroupContext;
  count: number;
  players: InterviewLine[];
};
export type FeedItem = { kind: 'actu'; key: string; at: string; actu: Actu } | InterviewGroup;
export type FeedType = 'all' | 'actus' | 'interviews';
export type ClubFeed = { items: FeedItem[]; has_actus: boolean; has_interviews: boolean };
export type FeedCursor = { before: string; key: string };

export type PublishedInterview = InterviewLine & {
  id: string;
  items: { question: string; answer: string }[];
  context: InterviewGroupContext;
  can_delete: boolean;
};

/** Erreur dont le message SQL (français) peut être montré tel quel. */
export class InterviewError extends Error {
  code: string | undefined;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args).abortSignal(AbortSignal.timeout(15000));
  if (error) throw new InterviewError(error.message, error.code);
  return data as T;
}

export const readMyPendingInterviews = (club: string) =>
  rpc<InterviewSummary[]>('interview_my_pending', { p_club: club });

/** Section « Mes interviews » de Mon compte : en attente, puis les 5 dernières publiées. */
export const readMyInterviews = (club: string) =>
  rpc<(InterviewSummary & { published_at: string | null; submitted_at: string | null })[]>('interview_my_list', { p_club: club });

export const readInterview = (id: string) => rpc<Interview>('interview_get', { p_id: id });

export const answerInterview = (id: string, answers: InterviewAnswer[], version: PublishVersion = 'original') =>
  rpc<{ status: 'submitted' }>('interview_answer', { p_id: id, p_answers: answers, p_version: version });

/**
 * Relecture orthographique avant publication (generate-interview, mode `correct`). `null` : rien à
 * proposer, ou relecture impossible (erreur, plus de 6 s) : le texte du joueur est publié tel quel.
 * La relecture ne bloque jamais une publication.
 */
export async function requestCorrection(id: string, answers: InterviewAnswer[]): Promise<InterviewAnswer[] | null> {
  const call = supabase.functions
    .invoke('generate-interview', { body: { interview_id: id, mode: 'correct', answers } })
    .then(({ data, error }) => (error ? null : ((data as { corrections?: InterviewAnswer[] | null })?.corrections ?? null)))
    .catch(() => null);
  const late = new Promise<null>((resolve) => setTimeout(() => resolve(null), 6000));
  const corrected = await Promise.race([call, late]);
  return corrected?.some((c) => c.texte !== (answers.find((a) => a.question_id === c.question_id)?.texte ?? '').trim())
    ? corrected
    : null;
}

export const declineInterview = (id: string) => rpc<null>('interview_decline', { p_id: id });

export const deleteInterview = (id: string) => rpc<null>('interview_delete', { p_id: id });

export const readMatchInterviews = (match: string, club: string) =>
  rpc<PublishedInterview[]>('live_match_interviews', { p_match: match, p_club: club });

type PlayerRef = { prenom: string | null; nom: string | null; classement: string | null };
/** Page de lecture /interviews/:id (RPC interview_public_get). */
export type PublicInterview = InterviewLine & {
  id: string;
  club_id: string;
  items: { question_id: string; question: string; answer: string }[];
  title_quote: string | null;
  match: {
    live_match_id: string;
    started_at: string | null;
    finished_at: string | null;
    j1: PlayerRef; j2: PlayerRef; j3: PlayerRef | null; j4: PlayerRef | null;
  };
  context: InterviewGroupContext;
  others: InterviewLine[];
  can_delete: boolean;
};
/** Interview publiée d'un joueur mineur, lue par qui n'est pas membre du club : aucune donnée. */
export type RestrictedInterview = { restricted: true };

/** null : pas (ou plus) publiée, ou club inactif. */
export const readPublicInterview = (id: string) =>
  rpc<PublicInterview | RestrictedInterview | null>('interview_public_get', { p_id: id });

export const FEED_PAGE_SIZE = 10;

/** Fil de l'onglet Actualités : actus publiées et groupes d'interviews, du plus récent au plus ancien. */
export const readClubFeed = (club: string, type: FeedType, cursor: FeedCursor | null) =>
  rpc<ClubFeed>('club_feed', {
    p_club: club, p_type: type, p_before: cursor?.before ?? null, p_before_key: cursor?.key ?? null, p_limit: FEED_PAGE_SIZE,
  });

/** Fait préparer les questions par le journaliste (Claude), une seule fois par interview. */
export async function prepareQuestions(id: string): Promise<InterviewQuestion[]> {
  const { data, error } = await supabase.functions.invoke('generate-interview', { body: { interview_id: id } });
  if (error) {
    const context = (error as { context?: Response }).context;
    const body = context instanceof Response ? await context.json().catch(() => null) : null;
    throw new InterviewError(body?.error ?? 'Les questions n’ont pas pu être préparées. Réessaie dans un instant.');
  }
  return (data as { questions: InterviewQuestion[] }).questions;
}

/** Score du match du point de vue du joueur : « 6–4 3–6 10–8 ». */
export function interviewScore(i: Pick<InterviewSummary, 'sets' | 'team'>) {
  return i.sets
    .filter(([a, b]) => a !== null && b !== null && a + b > 0)
    .map(([a, b]) => (i.team === 'j1' ? `${a}–${b}` : `${b}–${a}`))
    .join(' ');
}

const DRAFT = (id: string) => `interview-draft:${id}`;

export function readDraft(id: string): Record<string, string> {
  try {
    const value = JSON.parse(localStorage.getItem(DRAFT(id)) ?? '{}');
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

export function writeDraft(id: string, draft: Record<string, string> | null) {
  try {
    if (draft) localStorage.setItem(DRAFT(id), JSON.stringify(draft));
    else localStorage.removeItem(DRAFT(id));
  } catch {
    // stockage indisponible : le brouillon reste en mémoire
  }
}
