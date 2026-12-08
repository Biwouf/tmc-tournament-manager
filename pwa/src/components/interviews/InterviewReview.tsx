import { useEffect, useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import { correctionDiff } from '../../../../shared/interviewCorrection';
import { answerInterview, type Interview, type InterviewAnswer, type PublishVersion } from '../../lib/interviews';
import { uiMessage } from '../../lib/uiMessage';

/**
 * Étape « Relis avant d'envoyer » (D1, maquette m5) : à la place des zones de texte, la version
 * corrigée de chaque réponse, mots modifiés soulignés. Un seul choix pour toute l'interview, envoyé
 * aussitôt au club, qui la publiera (D6). Rien n'est envoyé tant que le joueur n'a pas choisi ; la proposition est gardée côté
 * serveur et revient à la réouverture.
 */
export default function InterviewReview({ interview, answers, corrected, onPublished }: {
  interview: Interview;
  answers: InterviewAnswer[];
  corrected: InterviewAnswer[];
  onPublished: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const publish = useMutation({
    mutationFn: (version: PublishVersion) => answerInterview(interview.id, answers, version),
    onSuccess: onPublished,
  });
  const text = (list: InterviewAnswer[], id: string) => (list.find((a) => a.question_id === id)?.texte ?? '').trim();
  const rows = interview.questions
    .map((q, index) => ({ q, index, original: text(answers, q.id), fixed: text(corrected, q.id) }))
    .filter((r) => r.original);
  const changed = rows.filter((r) => r.fixed && r.fixed !== r.original).length;

  return (
    <div className="interview-form">
      <div>
        <h2 ref={heading} tabIndex={-1} className="interview-review-title">Relis avant d’envoyer</h2>
        <p className="interview-intro">
          On a corrigé l’orthographe de {changed} réponse{changed > 1 ? 's' : ''} sur {rows.length}. Rien n’est envoyé tant
          que tu n’as pas choisi.
        </p>
        <p className="sr-only" role="status">Version corrigée proposée</p>
      </div>
      {rows.map(({ q, index, original, fixed }) => {
        const diff = fixed && fixed !== original ? correctionDiff(original, fixed) : null;
        return (
          <section key={q.id} className="interview-question" aria-labelledby={`review-${q.id}`}>
            <span id={`review-${q.id}`} className="interview-question-text">
              <span className="interview-question-index">Question {index + 1}</span>
              {q.texte}
            </span>
            <div className="interview-review-block">
              {diff && (
                <span className="interview-review-kicker">
                  VERSION CORRIGÉE · {diff.changes} correction{diff.changes > 1 ? 's' : ''}
                </span>
              )}
              <p className="interview-review-text">
                {diff ? diff.parts.map((p, i) => (p.ins ? <ins key={i}>{p.text}</ins> : <span key={i}>{p.text}</span>)) : original}
              </p>
              {diff ? (
                <p className="sr-only">Corrections : {diff.summary.join(', ')}.</p>
              ) : (
                <p className="interview-review-none">Aucune correction</p>
              )}
            </div>
            {diff && (
              <details className="interview-review-original">
                <summary>Voir mon texte d’origine</summary>
                <p>{original}</p>
              </details>
            )}
          </section>
        );
      })}
      {publish.isError && (
        <p className="booking-error" role="alert">{uiMessage(publish.error, 'L’envoi n’a pas abouti. Réessaie.')}</p>
      )}
      <button type="button" className="booking-button primary booking-wide" disabled={publish.isPending}
        onClick={() => publish.mutate('corrected')}>
        {publish.isPending && publish.variables === 'corrected' ? 'Envoi…' : 'Envoyer la version corrigée'}
      </button>
      <button type="button" className="interview-review-keep" disabled={publish.isPending}
        onClick={() => publish.mutate('original')}>
        {publish.isPending && publish.variables === 'original' ? 'Envoi…' : 'Envoyer mon texte d’origine'}
      </button>
    </div>
  );
}
