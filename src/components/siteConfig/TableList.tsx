// Une liste de la spec rendue en tableau éditable (`table: true` — les trois tableaux de l'écran
// Tarifs, brief admin du site D3). Branche `EditableTable` sur `useGroupEditor` :
//   - menu ⋯ : Dupliquer · Monter d'une ligne · Descendre d'une ligne · Supprimer ;
//   - « Supprimer » part tout de suite, un toast « Annuler » remet la ligne au même rang (D5) ;
//   - cellule modifiée teintée (écart avec l'état publié, à la même position) ;
//   - téléphone et tablette (< 1024 px) : cartes compactes au lieu du tableau.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ListEntry, ListSpec } from '../../lib/clubConfigWrite';
import { useToast } from '../ui/useToast';
import EditableTable, { type TableColumn, type TableRow } from './EditableTable';
import RowMenu, { type RowMenuItem } from './RowMenu';
import { entryPath, type useGroupEditor } from './useGroupEditor';

type Editor = ReturnType<typeof useGroupEditor>;
type FocusRequest = { index: number; target: 'first' | 'menu' | 'add' };

/** Le tableau à partir de `lg` : en dessous, cinq colonnes ne tiennent pas à côté du menu. */
const WIDE = '(min-width: 1024px)';
function subscribe(onChange: () => void) {
  const query = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(WIDE) : null;
  query?.addEventListener('change', onChange);
  return () => query?.removeEventListener('change', onChange);
}
// Sans `matchMedia` (tests), le tableau.
const isWide = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(WIDE).matches : true);

/** Poids relatifs des colonnes de tarifs, par clé de champ : chaque tableau les ramène à sa
 *  largeur (le menu ⋯ garde la sienne). */
const WEIGHTS: Record<string, number> = { name: 3, label: 3, subtitle: 2.5, frequency: 3, price: 1.6, eligibility: 4 };

const comparable = (v: unknown) => (v === undefined || v === null ? '' : String(v));
const elide = (article: string, word: string) => (/^[aeiouyhéè]/i.test(word) ? `l’${word}` : `${article} ${word}`);
const capitalize = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
const plural = (word: string) => (/[sx]$/.test(word) ? word : `${word}s`);

export default function TableList({
  list,
  editor,
  fieldErrors,
}: {
  list: ListSpec;
  editor: Editor;
  fieldErrors: Record<string, string>;
}) {
  const toast = useToast();
  const wide = useSyncExternalStore(subscribe, isWide, () => true);
  const entries = editor.entriesOf(list);
  const persisted = (editor.persisted[list.key] as ListEntry[] | undefined) ?? [];
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const [expanded, setExpanded] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);

  // Le focus suit la ligne APRÈS le rendu qui l'insère, la déplace ou la retire.
  useEffect(() => {
    if (!focusRequest) return;
    const root = container.current;
    const target =
      focusRequest.target === 'add' || entries.length === 0
        ? addRef.current
        : focusRequest.target === 'first'
          ? root?.querySelector<HTMLInputElement>(`[data-cell="${Math.min(focusRequest.index, entries.length - 1)}:0"]`)
          : root?.querySelector<HTMLElement>(`[data-row-menu="${Math.min(focusRequest.index, entries.length - 1)}"]`);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
    // Seule la demande déclenche : `entries` est lu au rendu qui la suit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest]);

  const a = list.feminine ? 'une' : 'un';
  const the = list.feminine ? 'la' : 'le';
  const [titleField, subtitleField] = list.fields;
  const rowLabel = (row: TableRow, index: number) =>
    [row[titleField.key], subtitleField?.key === 'subtitle' ? row.subtitle : undefined]
      .map((v) => v?.trim())
      .filter(Boolean)
      .join(' ') || `ligne ${index + 1}`;

  const weight = (key: string) => WEIGHTS[key] ?? 2;
  const total = list.fields.reduce((sum, field) => sum + weight(field.key), 0);
  const columns: TableColumn[] = list.fields.map((field) => ({
    key: field.key,
    label: field.label,
    kind: field.type === 'number' ? 'amount' : 'text',
    placeholder: field.placeholder,
    width: `${((weight(field.key) / total) * 92).toFixed(1)}%`,
  }));
  // « Tarif (texte libre) » : le seul prix dont l'unité se saisit (`other_fees`).
  for (const column of columns) {
    if (column.key === 'price' && column.kind === 'text') column.label = `${column.label} (texte libre)`;
  }

  const change = (index: number, key: string, value: string) =>
    editor.setEntries(list, entries.map((entry, i) => (i === index ? { ...entry, [key]: value } : entry)));

  const add = () => {
    editor.addEntry(list);
    setExpanded(true);
    setFocusRequest({ index: entries.length, target: 'first' });
  };

  // Aucun champ image dans les tarifs : pas de fichier en attente à recopier.
  const duplicate = (index: number) => {
    editor.setEntries(list, [...entries.slice(0, index + 1), { ...entries[index] }, ...entries.slice(index + 1)]);
    setExpanded(true);
    setFocusRequest({ index: index + 1, target: 'first' });
  };

  const move = (index: number, delta: number) => {
    editor.moveEntry(list, index, delta);
    setFocusRequest({ index: index + delta, target: 'menu' });
  };

  const remove = (index: number) => {
    const name = entries[index]?.[titleField.key]?.trim();
    const removed = editor.removeEntry(list, index);
    setFocusRequest({ index, target: 'menu' });
    const label = capitalize(list.singular);
    const done = list.feminine ? 'supprimée' : 'supprimé';
    toast.show({
      message: name ? `${label} « ${name} » ${done}` : `${label} sans nom ${done}`,
      actionLabel: 'Annuler',
      // Le toast garde le `editor` du rendu du retrait : `restoreEntry` lit la liste actuelle.
      onAction: () => setFocusRequest({ index: editor.restoreEntry(list, removed), target: 'menu' }),
    });
  };

  const actions = (index: number) => {
    const items: RowMenuItem[] = [{ label: 'Dupliquer', onSelect: () => duplicate(index) }];
    if (index > 0) items.push({ label: 'Monter d’une ligne', onSelect: () => move(index, -1) });
    if (index < entries.length - 1) items.push({ label: 'Descendre d’une ligne', onSelect: () => move(index, 1) });
    items.push({ label: `Supprimer ${elide(the, list.singular)}`, onSelect: () => remove(index), destructive: true });
    const name = entries[index]?.[titleField.key]?.trim();
    return (
      <RowMenu
        label={`Actions — ${name ? `« ${name} »` : `ligne ${index + 1}`}`}
        items={items}
        triggerProps={{ 'data-row-menu': index }}
      />
    );
  };

  const errorOf = (index: number, key: string) => fieldErrors[entryPath(list.key, index, key)];
  const isModified = (index: number, key: string) =>
    comparable(entries[index]?.[key]) !== comparable(persisted[index]?.[key]);

  const addButton = (
    <button
      ref={addRef}
      type="button"
      onClick={add}
      className={
        wide
          ? 'inline-flex min-h-10 items-center rounded-lg px-2.5 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground'
          : 'inline-flex min-h-11 w-full items-center justify-center rounded-2xl border border-border bg-card text-sm font-medium text-foreground transition hover:bg-muted'
      }
    >
      <span aria-hidden>+&nbsp;</span>Ajouter {a} {list.singular}
    </button>
  );

  return (
    <div ref={container}>
      {entries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card/90 px-5 py-6 text-center">
          <p className="m-0 mb-3 text-sm text-muted-foreground">{list.feminine ? 'Aucune' : 'Aucun'} {list.singular}.</p>
          {addButton}
        </div>
      ) : (
        <EditableTable
          caption={list.label}
          columns={columns}
          rows={entries}
          rowLabel={rowLabel}
          onChange={change}
          isModified={isModified}
          errorOf={errorOf}
          actions={actions}
          layout={wide ? 'table' : 'cards'}
          pluralLabel={plural(list.singular)}
          forceExpanded={expanded}
          footer={
            wide ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                {addButton}
                <p className="m-0 text-xs text-muted-foreground">Tab : cellule suivante · Entrée : même colonne, ligne suivante</p>
              </div>
            ) : addButton
          }
        />
      )}
    </div>
  );
}
