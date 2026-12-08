import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RequireAuth } from '../components/AuthGuards';
import InterviewReadView from '../components/interviews/InterviewReadView';
import InterviewReview from '../components/interviews/InterviewReview';
import { LoadError } from '../components/layout/LoadState';
import { useAuth } from '../hooks/useAuth';
import { uiMessage } from '../lib/uiMessage';
import {
  InterviewError,
  answerInterview,
  declineInterview,
  interviewScore,
  prepareQuestions,
  readDraft,
  readInterview,
  readPublicInterview,
  requestCorrection,
  writeDraft,
  type Interview,
  type InterviewAnswer,
} from '../lib/interviews';
import '../components/courses/courses.css';
import '../components/interviews/interviews.css';

const MAX = 1000;

/**
 * /interviews/:id. Publiée : page de lecture, pour tout le monde (joueur mineur : membres du club
 * seulement, sinon écran « réservée »). Sinon : écran de réponse du joueur, connexion exigée.
 */
export default function InterviewPage() {
  const { id } = useParams<{ id: string }>();
  const { user, loading } = useAuth();
  const userId = user?.id ?? null;
  // Le résultat dépend de qui lit (mineurs, photos, retrait) : la clé porte l'utilisateur.
  const published = useQuery({
    queryKey: ['interview-public', id, userId],
    queryFn: () => readPublicInterview(id!),
    enabled: !!id && !loading,
  });
  if (loading || published.isPending) return <p className="interview-page" role="status">Chargement de l’interview…</p>;
  if (published.isError)
    return <LoadError title="Impossible de charger l’interview" onRetry={() => void published.refetch()} retrying={published.isFetching} />;
  const data = published.data;
  if (data && 'restricted' in data) return <RestrictedNotice signedIn={!!userId} />;
  if (data) return <InterviewReadView interview={data} />;
  return <RequireAuth><PlayerInterview /></RequireAuth>;
}

function RestrictedNotice({ signedIn }: { signedIn: boolean }) {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <div className="interview-page">
      <div className="interview-state">
        <h2>Interview réservée aux membres du club</h2>
        <p>
          {signedIn
            ? 'Elle est visible par les membres du club seulement.'
            : 'Connecte-toi avec ton compte du club pour la lire.'}
        </p>
        {!signedIn && (
          <button type="button" className="booking-button primary booking-wide"
            onClick={() => navigate('/login', { state: { from: location.pathname } })}>
            Se connecter
          </button>
        )}
      </div>
    </div>
  );
}

/** Zone mixte : le joueur répond aux questions du journaliste après son match. */
function PlayerInterview() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const interview = useQuery({
    queryKey: ['interview', id],
    queryFn: () => readInterview(id!),
    enabled: !!id,
    retry: (count, error) => !(error instanceof InterviewError && error.code) && count < 1,
  });
  const data = interview.data;

  const prepare = useMutation({
    mutationFn: () => prepareQuestions(id!),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['interview', id] }),
  });
  const asked = useRef(false);
  useEffect(() => {
    if (data?.status === 'pending' && !asked.current) {
      asked.current = true;
      prepare.mutate();
    }
  }, [data?.status, prepare]);

  if (interview.isPending) return <p className="interview-page" role="status">Chargement de l’interview…</p>;
  if (interview.isError) {
    const error = interview.error;
    if (error instanceof InterviewError && error.code)
      return <Notice title="Interview indisponible">{error.message}</Notice>;
    return <LoadError title="Impossible de charger l’interview" onRetry={() => void interview.refetch()} />;
  }
  if (!data) return null;

  return (
    <div className="interview-page">
      <header className="interview-hero">
        <span className="interview-kicker">🎙️ INTERVIEW D’APRÈS-MATCH</span>
        <h1>
          {data.result === 'win' ? 'Victoire' : data.result === 'loss' ? 'Défaite' : 'Match'} contre {data.opponent}
        </h1>
        {interviewScore(data) && <p className="interview-score">{interviewScore(data)}</p>}
      </header>
      {data.status === 'pending' && (
        prepare.isError ? (
          <div className="interview-state" role="alert">
            <p>{uiMessage(prepare.error, 'Les questions n’ont pas pu être préparées. Réessaie dans un instant.')}</p>
            <button className="booking-button secondary" onClick={() => prepare.mutate()} disabled={prepare.isPending}>
              Réessayer
            </button>
          </div>
        ) : (
          <p className="interview-state" role="status">Le journaliste prépare ses questions…</p>
        )
      )}
      {data.status === 'ready' && <AnswerForm interview={data} />}
      {data.status === 'submitted' && (
        <Notice title="C’est envoyé">
          Tes réponses sont entre les mains du club, qui les publiera bientôt dans l’app. Tu seras prévenu à la publication.
        </Notice>
      )}
      {data.status === 'published' && (
        <Notice title="Interview indisponible">Cette interview n’est pas lisible pour l’instant.</Notice>
      )}
      {data.status === 'declined' && <Notice title="Pas de commentaire">Tu as choisi de ne pas répondre à cette interview.</Notice>}
      {data.status === 'expired' && <Notice title="Interview expirée">Le délai de 48 heures pour répondre est passé.</Notice>}
      {data.status === 'removed' && <Notice title="Interview retirée">Cette interview a été retirée du récap du match.</Notice>}
    </div>
  );
}

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="interview-state">
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  );
}

function AnswerForm({ interview }: { interview: Interview }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Record<string, string>>(() => readDraft(interview.id));
  const [confirmDecline, setConfirmDecline] = useState(false);
  // Proposition en attente (réouverture) : l'étape de relecture revient telle quelle.
  const [review, setReview] = useState<{ answers: InterviewAnswer[]; corrected: InterviewAnswer[] } | null>(() =>
    interview.answers_corrected ? { answers: interview.answers, corrected: interview.answers_corrected } : null,
  );
  const [checking, setChecking] = useState(false);
  const refresh = () => {
    writeDraft(interview.id, null);
    // Publiée : la page passe d'elle-même en lecture (interview_public_get).
    void queryClient.invalidateQueries({ queryKey: ['interview-public', interview.id] });
    void queryClient.invalidateQueries({ queryKey: ['club-feed'] });
    void queryClient.invalidateQueries({ queryKey: ['interview', interview.id] });
    void queryClient.invalidateQueries({ queryKey: ['interviews-pending'] });
  };
  // Relecture d'abord (4 s au plus côté serveur) ; sans proposition, publication directe.
  const publish = useMutation({
    mutationFn: async () => {
      const answers = interview.questions.map((q) => ({ question_id: q.id, texte: draft[q.id] ?? '' }));
      setChecking(true);
      const corrected = await requestCorrection(interview.id, answers).finally(() => setChecking(false));
      if (corrected) return { answers, corrected };
      await answerInterview(interview.id, answers, 'original');
      return null;
    },
    onSuccess: (proposal) => (proposal ? setReview(proposal) : refresh()),
  });
  const decline = useMutation({ mutationFn: () => declineInterview(interview.id), onSuccess: refresh });
  const busy = publish.isPending || decline.isPending;
  const answered = interview.questions.some((q) => (draft[q.id] ?? '').trim());
  const error = publish.error ?? decline.error;

  if (review) return <InterviewReview interview={interview} {...review} onPublished={refresh} />;

  const change = (question: string, value: string) => {
    const next = { ...draft, [question]: value.slice(0, MAX) };
    setDraft(next);
    writeDraft(interview.id, next);
  };

  return (
    <form
      className="interview-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (answered && !busy) publish.mutate();
      }}
    >
      <p className="interview-intro">
        Réponds à chaud, comme un pro. Tu peux passer une question : le club publiera tes réponses dans
        l’app.
      </p>
      {interview.questions.map((q, index) => (
        <label key={q.id} className="interview-question">
          <span className="interview-question-text">
            <span className="interview-question-index">Question {index + 1}</span>
            {q.texte}
          </span>
          <textarea
            value={draft[q.id] ?? ''}
            onChange={(e) => change(q.id, e.target.value)}
            maxLength={MAX}
            rows={4}
            placeholder="Ta réponse (facultatif)"
            disabled={busy}
          />
        </label>
      ))}
      {error && (
        <p className="booking-error" role="alert">
          {uiMessage(error, 'L’envoi n’a pas abouti. Réessaie.')}
        </p>
      )}
      <button type="submit" className="booking-button primary booking-wide" disabled={!answered || busy}>
        {checking ? 'Relecture…' : publish.isPending ? 'Envoi…' : 'Envoyer mes réponses'}
      </button>
      {confirmDecline ? (
        <div className="interview-decline" role="group" aria-label="Confirmer">
          <p>Rien ne sera envoyé au club et tu ne pourras plus répondre.</p>
          <button type="button" className="booking-button secondary" onClick={() => decline.mutate()} disabled={busy}>
            Confirmer : pas de commentaire
          </button>
          <button type="button" className="booking-button secondary" onClick={() => setConfirmDecline(false)} disabled={busy}>
            Annuler
          </button>
        </div>
      ) : (
        <button type="button" className="booking-button secondary booking-wide" onClick={() => setConfirmDecline(true)} disabled={busy}>
          Pas de commentaire
        </button>
      )}
    </form>
  );
}
