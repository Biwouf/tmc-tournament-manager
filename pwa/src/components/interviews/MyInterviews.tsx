import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { readMyInterviews, type InterviewSummary } from '../../lib/interviews';

const day = (iso: string) =>
  new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Europe/Paris' }).format(new Date(iso));

function hint(i: InterviewSummary & { published_at: string | null }) {
  if (i.status === 'published' && i.published_at) return `Publiée le ${day(i.published_at)}`;
  const hours = Math.max(1, Math.ceil((new Date(i.expires_at).getTime() - Date.now()) / 3_600_000));
  return `À répondre · encore ${hours} h`;
}

/**
 * Section « Mes interviews » de Mon compte : demandes en attente (vers l'écran de réponse) puis
 * les dernières publiées (vers la zone mixte du live). Rien quand le joueur n'en a aucune.
 */
export default function MyInterviews({ clubId, userId, titleClass, cardClass }: {
  clubId: string; userId: string; titleClass: string; cardClass: string;
}) {
  const list = useQuery({
    queryKey: ['interviews-pending', 'list', clubId, userId],
    queryFn: () => readMyInterviews(clubId),
  });
  if (!list.data?.length) return null;
  return (
    <>
      <h2 className={titleClass}>Mes interviews</h2>
      <ul className={cardClass}>
        {list.data.map((i) => {
          const published = i.status === 'published';
          const label = `${i.result === 'win' ? 'Victoire' : i.result === 'loss' ? 'Défaite' : 'Match'} contre ${i.opponent}`;
          return (
            <li key={i.id} className="border-b border-border last:border-b-0">
              <Link to={published ? `/matches/${i.live_match_id}` : `/interviews/${i.id}`}
                className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left active:bg-muted">
                <span aria-hidden="true" className="text-xl">🎙️</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-semibold text-foreground">{label}</span>
                  <span className="block text-[13px] text-muted-foreground">{hint(i)}</span>
                </span>
                <span className={`shrink-0 text-base ${published ? 'text-muted-foreground' : 'font-semibold text-primary'}`}>
                  {published ? 'Voir' : 'Répondre'}
                </span>
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6" /></svg>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
