// Page de lecture d'une interview publiée, en mise en page d'article (brief interviews v4, §4.3.3) :
// surtitre, titre-citation, chapô avec le score, signature, questions en gras et réponses en romain,
// même taille et même couleur, sur fond clair. Lisible sans compte (sauf joueur mineur, cf. serveur).
import { useCallback, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import AccountToast, { type Toast } from '../account/AccountToast';
import { useHeaderAction } from '../layout/HeaderActionContext';
import { fromHere, useGoBack } from '../layout/useGoBack';
import { avatarLoadFailed, useAvatarUrls } from '../../hooks/useAvatarUrls';
import { uiMessage } from '../../lib/uiMessage';
import { deleteInterview, interviewScore, type PublicInterview } from '../../lib/interviews';
import InterviewPlayerRow from '../actu/InterviewPlayerRow';

const PARIS = 'Europe/Paris';

/** « 1 h 31 », « 52 min » ; null sans heures de début et de fin. */
export function matchDuration(start: string | null, end: string | null) {
  if (!start || !end) return null;
  const minutes = Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60_000);
  if (!(minutes > 0)) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
}

/** Chapô : le contexte du match, l'issue en toutes lettres (WCAG 1.4.1). */
export function interviewLede(i: PublicInterview) {
  const score = interviewScore(i);
  const duration = matchDuration(i.match.started_at, i.match.finished_at);
  const outcome = i.result === 'win' ? 'sa victoire' : i.result === 'loss' ? 'sa défaite' : 'son match';
  const after = [`Après ${outcome}`, score, i.opponent && `contre ${i.opponent}`].filter(Boolean).join(' ')
    + (duration ? ` (${duration})` : '');
  const kind = i.match_type === 'double' ? 'en double' : 'en simple';
  const c = i.context;
  const where = c.kind === 'rencontre'
    ? c.club_adverse ? ` ${c.equipe != null ? `avec l’équipe ${c.equipe}` : 'en rencontre par équipes'} face à ${c.club_adverse}` : ''
    : c.event ? ` lors de l’événement « ${c.event} »` : '';
  return `${after}, ${i.player} revient sur son match ${kind}${where}.`;
}

/**
 * Partage : feuille de partage du système, sinon copie du lien. L'aperçu du lien reste celui de
 * l'app (SPA sans rendu serveur) ; jamais de photo du joueur dans un partage.
 */
async function shareInterview(i: PublicInterview, notify: (text: string) => void) {
  const url = `${window.location.origin}/interviews/${i.id}`;
  const text = i.title_quote ? `«\u00a0${i.title_quote}\u00a0»` : `Interview de ${i.player}`;
  if (navigator.share) {
    try {
      await navigator.share({ title: `Interview de ${i.player}`, text, url });
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    notify('Lien copié');
  } catch {
    notify(`Copie impossible. Lien : ${url}`);
  }
}

/**
 * Photo du joueur dans la signature (§4.7) : seulement si le serveur la juge lisible et qu'elle se
 * charge. Sinon rien, pas d'initiales : le nom est écrit juste à côté.
 */
function Portrait({ src }: { src: string | undefined }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) return null;
  return (
    <img src={src} alt="" aria-hidden="true" width={72} height={72} decoding="async" draggable={false}
      onError={() => { setFailed(src); avatarLoadFailed(src); }}
      className="h-[72px] w-[72px] shrink-0 rounded-full object-cover ring-1 ring-border" />
  );
}

function MicIcon() {
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
      strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 10a7 7 0 0 0 14 0M12 17v5" />
    </svg>
  );
}

export default function InterviewReadView({ interview: i }: { interview: PublicInterview }) {
  const location = useLocation();
  const queryClient = useQueryClient();
  const goBack = useGoBack('/actu?tab=actus');
  const photos = useAvatarUrls(i.others.map((o) => o.avatar_path), 40);
  const portrait = useAvatarUrls([i.avatar_path], 72).get(i.avatar_path ?? '');
  const [toast, setToast] = useState<Toast | null>(null);
  const closeToast = useCallback(() => setToast(null), []);
  // Interview réservée aux membres (joueur mineur) : jamais de partage.
  useHeaderAction(i.members_only ? null : {
    kind: 'icon', icon: 'share', label: 'Partager l’interview',
    onClick: () => void shareInterview(i, (text) => setToast({ text })),
  });
  const remove = useMutation({
    mutationFn: () => deleteInterview(i.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['club-feed'] });
      void queryClient.invalidateQueries({ queryKey: ['live-interviews'] });
      void queryClient.invalidateQueries({ queryKey: ['interview-public', i.id] });
      goBack();
    },
  });
  const me = i.match[i.side as 'j1' | 'j2' | 'j3' | 'j4'];
  const published = new Date(i.published_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: PARIS });
  const competition = i.context.kind === 'rencontre' ? i.context.competition : null;
  const firstName = i.prenom?.trim() || i.player;
  return (
    <article className="min-h-full bg-card px-5 pb-12">
      <p className="flex items-center gap-1.5 pt-6 text-[13px] font-extrabold uppercase tracking-[0.08em] text-primary-ink">
        <MicIcon /> Zone mixte
      </p>
      <h1 className="mt-2.5 text-[28px] font-extrabold leading-[1.18] tracking-[-0.01em] text-foreground [overflow-wrap:anywhere]">
        {i.title_quote ? <>«&nbsp;{i.title_quote}&nbsp;»</> : `Interview de ${i.player}`}
      </h1>
      <p className="mt-4 text-[18px] leading-[1.45] text-foreground">{interviewLede(i)}</p>

      <div className="mt-5 flex items-center gap-3 border-t border-border pt-4">
        <Portrait src={portrait} />
        <div className="min-w-0">
          <p className="text-[15px] text-foreground">
            <span className="font-bold">{i.player}</span>
            {me?.classement && <span className="text-muted-foreground"> · {me.classement}</span>}
          </p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            {[`Publiée le ${published}`, competition, i.members_only && '🔒 Membres seulement'].filter(Boolean).join(' · ')}
          </p>
        </div>
      </div>

      {i.items.map((item, n) => (
        <section key={item.question_id} className="mt-7">
          <h2 className="text-[18px] font-extrabold leading-[1.5] text-foreground">
            <span className="sr-only">Question {n + 1} sur {i.items.length} : </span>
            {item.question}
          </h2>
          <p className="mt-1.5 whitespace-pre-line text-[18px] leading-[1.55] text-foreground [overflow-wrap:anywhere]">
            <span className="sr-only">Réponse de {firstName} : </span>
            {item.answer}
          </p>
        </section>
      ))}

      <p className="mt-7 border-t border-border pt-4 text-[13px] text-muted-foreground">
        Questions préparées automatiquement à partir des données du match, réponses écrites par le joueur.
      </p>

      {i.others.length > 0 && (
        <section className="mt-8" aria-labelledby="interview-others">
          <h2 id="interview-others" className="text-[13px] font-extrabold uppercase tracking-[0.08em] text-muted-foreground">
            Aussi dans cette rencontre
          </h2>
          <div className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border">
            {i.others.map((o) => (
              <InterviewPlayerRow key={o.interview_id} line={o} photo={o.avatar_path ? photos.get(o.avatar_path) : undefined} />
            ))}
          </div>
        </section>
      )}

      <Link
        to={`/matches/${i.match.live_match_id}`}
        state={fromHere(location)}
        className="mt-8 flex min-h-12 items-center justify-center rounded-xl border border-border text-[15px] font-bold text-primary-ink active:bg-muted"
      >
        Revoir le match en live
      </Link>

      {i.can_delete && (
        <div className="mt-6 text-center">
          <button
            type="button"
            className="min-h-11 px-2 text-[13px] font-bold text-muted-foreground underline"
            disabled={remove.isPending}
            onClick={() => {
              if (window.confirm('Retirer cette interview ? Elle ne sera plus visible dans l’app.')) remove.mutate();
            }}
          >
            {remove.isPending ? 'Retrait…' : 'Retirer l’interview'}
          </button>
          {remove.isError && (
            <p className="booking-error" role="alert">{uiMessage(remove.error, 'Le retrait n’a pas abouti. Réessaie.')}</p>
          )}
        </div>
      )}
      <AccountToast toast={toast} onClose={closeToast} />
    </article>
  );
}
