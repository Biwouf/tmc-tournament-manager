// Carte « Zone mixte » : les interviews d'une même rencontre (ou d'un même live hors rencontre),
// dans le fil des actus et sous le récap du live. Bandeau noir non cliquable, une ligne par joueur.
import { useId } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { fromHere } from '../layout/useGoBack';
import { useAvatarUrls } from '../../hooks/useAvatarUrls';
import type { InterviewGroup, InterviewGroupContext } from '../../lib/interviews';
import InterviewPlayerRow from './InterviewPlayerRow';

const PARIS = 'Europe/Paris';

/** « 6 DÉC. 2026 », heure de Paris. */
function kickerDate(iso: string) {
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: PARIS }).toUpperCase();
}

export function interviewGroupTitle(context: InterviewGroupContext) {
  if (context.kind === 'rencontre') {
    const team = context.equipe != null ? `Équipe ${context.equipe}` : 'Rencontre';
    return context.club_adverse ? `${team} contre ${context.club_adverse}` : team;
  }
  if (context.event) return context.event;
  if (!context.match_date) return 'Match';
  return `Match du ${new Date(`${context.match_date}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: PARIS })}`;
}

const plural = (n: number) => `${n} interview${n > 1 ? 's' : ''}`;

/** Plus de 3 interviews : les 2 premières, puis un lien vers la 3ᵉ (sa page liste toute la rencontre). */
const VISIBLE_MAX = 3;

export default function InterviewGroupCard({ group }: { group: InterviewGroup }) {
  const location = useLocation();
  const titleId = useId();
  const photos = useAvatarUrls(group.players.map((p) => p.avatar_path), 40);
  const collapsed = group.players.length > VISIBLE_MAX;
  const shown = collapsed ? group.players.slice(0, 2) : group.players;
  const rest = group.players.length - shown.length;
  const subtitle = [group.context.kind === 'rencontre' ? group.context.competition : null, plural(group.count)].filter(Boolean).join(' · ');
  return (
    <article aria-labelledby={titleId} className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <div className="bg-[#121317] px-4 pt-3 pb-3.5 text-white">
        <p className="flex items-center gap-1.5 text-[11px] font-extrabold tracking-[0.08em] text-white/75">
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
            strokeLinecap="round" strokeLinejoin="round">
            <rect x="9" y="2" width="6" height="12" rx="3" />
            <path d="M5 10a7 7 0 0 0 14 0M12 17v5" />
          </svg>
          ZONE MIXTE · {kickerDate(group.at)}
        </p>
        <h2 id={titleId} className="mt-1 text-base font-bold leading-snug">{interviewGroupTitle(group.context)}</h2>
        <p className="mt-0.5 text-xs text-white/70">{subtitle}</p>
      </div>
      <div className="divide-y divide-border">
        {shown.map((line) => (
          <InterviewPlayerRow key={line.interview_id} line={line} photo={line.avatar_path ? photos.get(line.avatar_path) : undefined} />
        ))}
        {collapsed && (
          <Link
            to={`/interviews/${group.players[2].interview_id}`}
            state={fromHere(location)}
            className="flex min-h-12 items-center px-4 text-sm font-bold text-primary-ink active:bg-muted"
          >
            Voir les {rest} autres interviews
          </Link>
        )}
      </div>
    </article>
  );
}
