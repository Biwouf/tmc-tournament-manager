import type { FeedType } from '../../lib/interviews';

const CHIPS: { type: FeedType; label: string }[] = [
  { type: 'all', label: 'Tout' },
  { type: 'actus', label: 'Articles' },
  { type: 'interviews', label: 'Interviews' },
];

/**
 * Filtre du fil (brief interviews v4, §4.2) : 3 puces à choix unique, sous les onglets, non collantes.
 * Affiché seulement si le club a publié des articles ET des interviews.
 */
export default function FeedTypeChips({ type, onChange }: { type: FeedType; onChange: (t: FeedType) => void }) {
  return (
    <div role="group" aria-label="Type de contenu" className="flex gap-2">
      {CHIPS.map((chip) => {
        const on = chip.type === type;
        return (
          <button
            key={chip.type}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(chip.type)}
            className="py-1.5"
          >
            <span
              className={`flex h-8 items-center gap-1 rounded-lg px-3 text-sm font-semibold ${
                on ? 'bg-accent text-accent-foreground' : 'border border-border bg-card text-foreground'
              }`}
            >
              {on && (
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
              )}
              {chip.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
