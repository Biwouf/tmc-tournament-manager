import { useQuery } from '@tanstack/react-query';
import { readMatchInterviews } from '../../lib/interviews';
import InterviewGroupCard from '../actu/InterviewGroupCard';
import '../interviews/interviews.css';

/**
 * Zone mixte d'un live terminé : la carte du fil des actus, une ligne par joueur interviewé, chacune
 * vers la page de l'interview (lecture complète, partage et retrait s'y trouvent).
 */
export default function LiveInterviews({ matchId, clubId, userId }: { matchId: string; clubId: string; userId: string | null }) {
  const interviews = useQuery({
    queryKey: ['live-interviews', clubId, matchId, userId],
    queryFn: () => readMatchInterviews(matchId, clubId),
  });
  const players = (interviews.data ?? []).filter((i) => i.items.length);
  if (!players.length) return null;
  return (
    <section className="mixed-zone" aria-label="Zone mixte">
      <InterviewGroupCard group={{
        kind: 'interviews',
        key: `live:${matchId}`,
        at: players.reduce((last, p) => (p.published_at > last ? p.published_at : last), players[0].published_at),
        context: players[0].context,
        count: players.length,
        players,
      }} />
    </section>
  );
}
