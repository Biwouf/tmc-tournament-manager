import { Link, useLocation } from 'react-router-dom';
import { fromHere } from '../layout/useGoBack';
import { usePendingInterviews } from '../../hooks/usePendingInterviews';
import { useSolicitationSlot } from '../../hooks/useSolicitationSlot';
import './interviews.css';

/**
 * Interviews d'après-match qui attendent le joueur connecté : en tête de l'onglet Live, et
 * sur la page du live concerné (`matchId`), où mène la notification.
 */
export default function InterviewInvite({ clubId, userId, matchId }: { clubId: string | null; userId: string | null; matchId?: string }) {
  const location = useLocation();
  const pending = usePendingInterviews(clubId, userId);
  const list = (pending.data ?? []).filter((i) => !matchId || i.live_match_id === matchId);
  // Passe avant les autres sollicitations, sauf une action en cours (brief accueil §2.5 C).
  const shown = useSolicitationSlot('interview', list.length > 0);
  if (!shown) return null;
  return (
    <>
      {list.map((i) => (
        <Link key={i.id} to={`/interviews/${i.id}`} state={fromHere(location)} className="interview-invite">
          <span className="interview-invite-icon" aria-hidden="true">🎙️</span>
          <span>
            <strong>Une interview t’attend</strong>
            <span className="interview-invite-sub">
              {i.result === 'win' ? 'Ta victoire' : 'Ton match'} contre {i.opponent}
            </span>
          </span>
          <span className="interview-invite-arrow" aria-hidden="true">→</span>
        </Link>
      ))}
    </>
  );
}
