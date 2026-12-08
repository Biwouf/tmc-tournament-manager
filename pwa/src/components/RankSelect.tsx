import { RANK_NUMBERED, RANK_SERIES } from '../../../shared/tennisRankings.ts';

/** Classement FFT facultatif (« Non précisé » = null), séries regroupées. 16 px : pas de zoom iOS au focus. */
export default function RankSelect({ value, onChange, label, className }: {
  value: string | null; onChange: (rank: string | null) => void; label: string; className: string;
}) {
  return <select value={value ?? ''} onChange={event => onChange(event.target.value || null)} aria-label={label} className={className}>
    <option value="">Non précisé</option>
    <option value="NC">NC</option>
    {RANK_SERIES.map(serie => <optgroup key={serie.label} label={serie.label}>{serie.ranks.map(rank => <option key={rank}>{rank}</option>)}</optgroup>)}
    <option value={RANK_NUMBERED}>{RANK_NUMBERED}</option>
  </select>;
}
