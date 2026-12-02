// Tableau éditable façon tableur (brief admin du site, D3 et §7) — l'écran Tarifs.
//
// Un `<table>` natif, `<th scope="col">`, `<caption>` masquée, un `<input>` par cellule dont le nom
// accessible dit la colonne ET la ligne (« Prix — Loisir 7 / 11 ans ») : un en-tête de colonne ne
// se lit pas depuis un champ. PAS de `role="grid"` : `Tab` garde son sens natif, on n'ajoute que
// le déplacement vertical.
//
// Clavier :
//   - `Tab` / `Maj+Tab` : cellule suivante / précédente (natif) ;
//   - `Entrée` ou `↓` : même colonne, ligne suivante ; `Maj+Entrée` ou `↑` : ligne précédente.
//     Sur la dernière (ou la première) ligne, rien ne se passe : aucun ajout implicite ;
//   - le contenu est sélectionné à l'arrivée au clavier (on tape par-dessus), pas au clic.
//
// Rendu `cards` (téléphone, maquette 14) : une carte par ligne, le premier champ en titre, les
// autres par deux ; au-delà de quatre cartes, « … N autres » replie le reste.
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { normalizeAmount } from '../../lib/amount';

export type TableColumn = {
  key: string;
  label: string;
  /** `amount` : montant aligné à droite, « € » affiché, normalisé en quittant la cellule. */
  kind?: 'text' | 'amount';
  placeholder?: string;
  /** Largeur relative de la colonne (`<col>`), en fraction de la ligne. */
  width?: string;
};

export type TableRow = Record<string, string | undefined>;

const CELL =
  'min-h-11 w-full rounded-md border border-transparent bg-transparent px-2.5 text-sm text-foreground outline-none transition placeholder:text-muted-foreground/60 hover:border-input focus-visible:border-input focus-visible:bg-background focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive aria-[invalid=true]:bg-destructive/5 lg:min-h-10';
/** Cellule modifiée et non publiée (maquette 02) — la barre dit combien. */
const MODIFIED = 'border-primary-ink/40 bg-primary/5';

/** Cartes affichées avant « … N autres » (téléphone). */
const VISIBLE_CARDS = 4;

export default function EditableTable({
  caption,
  columns,
  rows,
  rowLabel,
  onChange,
  isModified,
  errorOf,
  actions,
  layout = 'table',
  pluralLabel,
  forceExpanded = false,
  footer,
}: {
  /** Nom du tableau, lu par les lecteurs d'écran (`<caption>` masquée). */
  caption: string;
  columns: TableColumn[];
  rows: TableRow[];
  /** Nom de la ligne, pour les noms accessibles : « Loisir 7 / 11 ans », « ligne 3 ». */
  rowLabel: (row: TableRow, index: number) => string;
  onChange: (index: number, key: string, value: string) => void;
  isModified: (index: number, key: string) => boolean;
  errorOf: (index: number, key: string) => string | undefined;
  /** Menu ⋯ de la ligne. */
  actions: (index: number) => ReactNode;
  layout?: 'table' | 'cards';
  /** « formules » : « … 3 autres formules ». */
  pluralLabel: string;
  /** Toutes les cartes dépliées (ajout, duplication). Une erreur sur une carte repliée les déplie aussi. */
  forceExpanded?: boolean;
  footer?: ReactNode;
}) {
  const id = useId();
  const table = useRef<HTMLDivElement>(null);
  /** Vrai entre le `pointerdown` et le `focus` d'un clic : seul le clavier sélectionne le contenu. */
  const pointer = useRef(false);
  const [expanded, setExpanded] = useState(false);

  const moveTo = (row: number, col: number) => {
    const target = table.current?.querySelector<HTMLInputElement>(`[data-cell="${row}:${col}"]`);
    if (!target) return;
    target.focus();
    target.select();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>, row: number, col: number) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return;
    const down = (event.key === 'Enter' && !event.shiftKey) || event.key === 'ArrowDown';
    const up = (event.key === 'Enter' && event.shiftKey) || event.key === 'ArrowUp';
    if (!down && !up) return;
    // Entrée ne soumet rien, même en bout de tableau ; ↑↓ ne ramènent pas le curseur en début de
    // champ.
    event.preventDefault();
    moveTo(down ? row + 1 : row - 1, col);
  };

  const cell = (row: TableRow, index: number, column: TableColumn, col: number, visibleLabel = false) => {
    const error = errorOf(index, column.key);
    const errorId = `${id}-${index}-${column.key}-error`;
    const amount = column.kind === 'amount';
    const value = row[column.key] ?? '';
    const input = (
      <input
        type="text"
        inputMode={amount ? 'decimal' : undefined}
        data-cell={`${index}:${col}`}
        aria-label={`${column.label} — ${rowLabel(row, index)}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        value={value}
        placeholder={column.placeholder}
        onChange={(event) => onChange(index, column.key, event.target.value)}
        onPointerDown={() => { pointer.current = true; }}
        onFocus={(event) => {
          if (!pointer.current) event.target.select();
          pointer.current = false;
        }}
        onBlur={(event) => {
          if (!amount) return;
          const normalized = normalizeAmount(event.target.value);
          if (normalized !== event.target.value) onChange(index, column.key, normalized);
        }}
        onKeyDown={(event) => onKeyDown(event, index, col)}
        // Montant aligné à droite dans le tableau (colonne de chiffres), à gauche dans une carte.
        className={`${CELL} ${amount ? `pr-7 tabular-nums ${visibleLabel ? '' : 'text-right'}` : ''} ${isModified(index, column.key) ? MODIFIED : ''}`}
      />
    );
    return (
      <>
        {visibleLabel && (
          <span aria-hidden className="mb-0.5 block px-2.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            {column.label}
            {amount && ' (€ / an)'}
          </span>
        )}
        {amount ? (
          <div className={`relative ${visibleLabel ? 'max-w-32' : ''}`}>
            {input}
            <span aria-hidden className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-sm text-muted-foreground">€</span>
          </div>
        ) : input}
        {error && (
          <p id={errorId} className="mt-1 mb-0 px-2.5 text-xs font-medium text-destructive">{error}</p>
        )}
      </>
    );
  };

  if (layout === 'cards') {
    // Maquette 14 : le premier champ en titre ; le suivant et le montant par deux (« Sous-titre ·
    // Prix ») ; les textes plus longs (fréquence, public) en pleine largeur.
    const [title, ...rest] = columns;
    const amounts = rest.filter((column) => column.kind === 'amount');
    const texts = rest.filter((column) => column.kind !== 'amount');
    const ordered = amounts.length > 0 ? [texts[0], ...amounts, ...texts.slice(1)].filter(Boolean) : texts;
    const half = (column: TableColumn) => amounts.length > 0 && (column.kind === 'amount' || column === texts[0]);
    const hiddenError = rows.some((_, index) => index >= VISIBLE_CARDS && columns.some((column) => errorOf(index, column.key)));
    const open = expanded || forceExpanded || hiddenError || rows.length <= VISIBLE_CARDS;
    const shown = open ? rows : rows.slice(0, VISIBLE_CARDS);
    const hidden = rows.length - shown.length;
    return (
      <div ref={table}>
        <ul className="m-0 flex list-none flex-col gap-3 p-0" aria-label={caption}>
          {shown.map((row, index) => (
            <li key={index} className="rounded-2xl border bg-card/90 p-3 shadow-sm">
              <div className="flex items-start gap-1">
                <div className="min-w-0 flex-1 font-medium">{cell(row, index, title, 0)}</div>
                {actions(index)}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-2">
                {ordered.map((column) => (
                  <div key={column.key} className={half(column) ? undefined : 'col-span-2'}>
                    {cell(row, index, column, columns.indexOf(column), true)}
                  </div>
                ))}
              </div>
            </li>
          ))}
        </ul>
        {hidden > 0 && (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="mt-3 min-h-11 w-full rounded-2xl border border-dashed border-border text-sm text-muted-foreground transition hover:bg-muted"
          >
            … {hidden} {hidden > 1 ? `autres ${pluralLabel}` : `autre ${pluralLabel.replace(/s$/, '')}`}
          </button>
        )}
        {footer && <div className="mt-3">{footer}</div>}
      </div>
    );
  }

  return (
    <div ref={table} className="rounded-2xl border bg-card/90 shadow-sm">
      <table className="w-full table-fixed border-collapse text-sm">
        <caption className="sr-only">{caption}</caption>
        <colgroup>
          {columns.map((column) => <col key={column.key} style={column.width ? { width: column.width } : undefined} />)}
          <col style={{ width: '3.25rem' }} />
        </colgroup>
        <thead>
          <tr className="border-b">
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={`px-4 py-2.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase ${column.kind === 'amount' ? 'pr-9 text-right' : 'text-left'}`}
              >
                {column.label}
                {column.kind === 'amount' && ' (€)'}
              </th>
            ))}
            <th scope="col"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row, index) => (
            <tr key={index}>
              {columns.map((column, col) => (
                <td key={column.key} className="px-1.5 py-1 align-top">{cell(row, index, column, col)}</td>
              ))}
              <td className="py-1 pr-1.5 align-top">{actions(index)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {footer && <div className="border-t px-3 py-2">{footer}</div>}
    </div>
  );
}
