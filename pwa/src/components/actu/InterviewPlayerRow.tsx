// Ligne joueur d'une carte Zone mixte : avatar, nom, résultat, citation. Lien vers /interviews/:id.
import { useId } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Avatar from '../Avatar';
import { fromHere } from '../layout/useGoBack';
import { ResultChip } from '../matchesEquipes/ResultChip';
import { interviewScore, type InterviewLine } from '../../lib/interviews';

/** Libellé lu par le lecteur d'écran : l'issue y est dite en toutes lettres (la puce est décorative). */
export function interviewRowLabel(line: InterviewLine) {
  const score = interviewScore(line);
  const result = line.result === 'win' ? 'victoire' : line.result === 'loss' ? 'défaite' : null;
  return [
    `Interview de ${line.player}`,
    [result, score, line.opponent && `contre ${line.opponent}`].filter(Boolean).join(' '),
    line.members_only && 'réservée aux membres du club',
  ].filter(Boolean).join(', ');
}

export default function InterviewPlayerRow({ line, photo }: { line: InterviewLine; photo?: string }) {
  const location = useLocation();
  const quoteId = useId();
  const score = interviewScore(line);
  return (
    <Link
      to={`/interviews/${line.interview_id}`}
      state={fromHere(location)}
      aria-label={interviewRowLabel(line)}
      aria-describedby={line.quote ? quoteId : undefined}
      className="flex min-h-[88px] gap-3 px-4 py-3.5 transition-colors active:bg-muted"
    >
      <Avatar person={{ id: line.member_id ?? line.interview_id, prenom: line.prenom, nom: line.nom }}
        size={40} src={photo} tone={line.tone} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-[15px] font-bold text-foreground">{line.player}</span>
          {line.members_only && <span className="text-xs text-muted-foreground">🔒 Membres seulement</span>}
        </p>
        <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs">
          {line.result && <ResultChip issue={line.result === 'win' ? 'win' : 'lose'} decorative />}
          {score && <span className="shrink-0 font-semibold tabular-nums text-foreground">{score}</span>}
          {line.opponent && <span className="truncate text-muted-foreground">contre {line.opponent}</span>}
        </p>
        {line.quote && (
          <p id={quoteId} className="mt-1.5 line-clamp-3 text-[15px] leading-snug text-foreground">
            «&nbsp;{line.quote}&nbsp;»
          </p>
        )}
      </div>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round" className="mt-2.5 shrink-0 text-muted-foreground">
        <path d="m9 18 6-6-6-6" />
      </svg>
    </Link>
  );
}
