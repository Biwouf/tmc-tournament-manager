// Écran Partenaires (brief admin du site, PR2 — D4, D5, §4) : une ligne compacte par partenaire
// (logo · nom · site web · ⋯), SANS AUCUN ORDRE à régler — le site tire l'ordre au hasard à chaque
// visite (`web/…/PartnersSection.tsx`), les affiches aussi (`shared/posterPartners.ts`).
//
// - « Ajouter un partenaire » insère la ligne EN HAUT, met le focus sur « Choisir un logo » et
//   l'annonce (« Nouveau partenaire ajouté, ligne 1 sur N »).
// - « Retirer » (menu ⋯) : la ligne part tout de suite, un toast « Annuler » la remet au même rang
//   pendant 8 s. Le fichier n'est supprimé du Storage qu'après publication (`useGroupEditor`).
// - Logo réduit à 480 px de large au choix du fichier (`prepareConfigLogo`), SVG tel quel.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { entryPath, type useGroupEditor } from './useGroupEditor';
import type { FieldSpec, ListEntry, ListSpec } from '../../lib/clubConfigWrite';
import { CONFIG_LOGO_TYPES, prepareConfigLogo } from '../../lib/signupImage';
import { useToast } from '../ui/useToast';
import RowMenu from './RowMenu';

type Editor = ReturnType<typeof useGroupEditor>;
type FocusRequest = { index: number; target: 'logo' | 'menu' };

const INPUT =
  'min-h-11 w-full rounded-lg border border-transparent bg-transparent px-2.5 text-sm text-foreground outline-none transition placeholder:text-muted-foreground/70 hover:border-input focus-visible:border-input focus-visible:bg-background focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive sm:min-h-10';
const ADD =
  'inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition hover:opacity-90';

/** `exemple.fr` → `https://exemple.fr` (brief §4) ; une adresse avec protocole reste telle quelle. */
function normalizeUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed || /^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export default function PartnersList({
  list,
  editor,
  fieldErrors,
}: {
  list: ListSpec;
  editor: Editor;
  fieldErrors: Record<string, string>;
}) {
  const toast = useToast();
  const entries = editor.entriesOf(list);
  const field = (key: string) => list.fields.find((f) => f.key === key)!;
  const [announcement, setAnnouncement] = useState('');
  const [pickError, setPickError] = useState<{ index: number; message: string } | null>(null);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);

  // Le focus suit la ligne APRÈS le rendu qui l'insère ou la retire.
  useEffect(() => {
    if (!focusRequest) return;
    const rows = listRef.current?.querySelectorAll<HTMLElement>(':scope > li') ?? [];
    if (rows.length === 0) {
      addRef.current?.focus();
      return;
    }
    const row = rows[Math.min(focusRequest.index, rows.length - 1)];
    const target = row.querySelector<HTMLElement>(`[data-focus="${focusRequest.target}"]`);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
  }, [focusRequest]);

  const add = () => {
    editor.addEntry(list, { atStart: true });
    setPickError(null);
    setAnnouncement(`Nouveau partenaire ajouté, ligne 1 sur ${entries.length + 1}`);
    setFocusRequest({ index: 0, target: 'logo' });
  };

  const remove = (index: number) => {
    const name = entries[index]?.name?.trim();
    const removed = editor.removeEntry(list, index);
    setPickError(null);
    setAnnouncement('');
    // Le focus va à la ligne qui prend la place (ou à la précédente, ou au bouton d'ajout).
    setFocusRequest({ index, target: 'menu' });
    toast.show({
      message: name ? `Partenaire « ${name} » retiré` : 'Partenaire sans nom retiré',
      actionLabel: 'Annuler',
      // Le toast garde le `editor` du rendu du retrait : `restoreEntry` lit la liste actuelle.
      onAction: () => setFocusRequest({ index: editor.restoreEntry(list, removed), target: 'menu' }),
    });
  };

  const pick = async (index: number, file: File) => {
    try {
      const prepared = await prepareConfigLogo(file);
      setPickError(null);
      editor.pickFile(field('logo'), entryPath(list.key, index, 'logo'), prepared);
    } catch (error) {
      setPickError({ index, message: error instanceof Error ? error.message : 'Image illisible.' });
    }
  };

  const change = (index: number, key: string, value: string) =>
    editor.setEntries(list, entries.map((entry, i) => (i === index ? { ...entry, [key]: value } : entry)));

  const addButton = (
    <button ref={addRef} type="button" onClick={add} className={ADD}>
      <span aria-hidden>+&nbsp;</span>Ajouter un partenaire
    </button>
  );

  return (
    <section aria-label="Partenaires">
      <p className="sr-only" aria-live="polite">{announcement}</p>
      {entries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card/90 px-5 py-10 text-center">
          <p className="m-0 mb-4 text-sm text-muted-foreground">
            Aucun partenaire pour l’instant. Tant que la liste est vide, la bande « Ils soutiennent le club » n’apparaît pas sur le site.
          </p>
          {addButton}
        </div>
      ) : (
        <>
          <div className="mb-3 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="m-0 text-sm text-muted-foreground">
              {entries.length} {entries.length > 1 ? 'partenaires' : 'partenaire'} ·{' '}
              <strong className="font-medium text-foreground">affichés dans un ordre aléatoire</strong> sur le site
            </p>
            {addButton}
          </div>
          <div className="rounded-2xl border bg-card/90 shadow-sm">
            <div
              aria-hidden
              className="hidden grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,1.3fr)_2.75rem] gap-3 border-b px-3 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase sm:grid"
            >
              <span>Logo</span>
              <span className="px-2.5">Nom</span>
              <span className="px-2.5">Site web</span>
              <span />
            </div>
            <ul ref={listRef} className="m-0 list-none divide-y p-0">
              {entries.map((entry, index) => (
                <PartnerRow
                  key={index}
                  line={index + 1}
                  entry={entry}
                  file={editor.files[entryPath(list.key, index, 'logo')] ?? null}
                  nameSpec={field('name')}
                  urlSpec={field('url')}
                  errors={{
                    logo: fieldErrors[entryPath(list.key, index, 'logo')],
                    name: fieldErrors[entryPath(list.key, index, 'name')],
                    url: fieldErrors[entryPath(list.key, index, 'url')],
                  }}
                  pickError={pickError?.index === index ? pickError.message : undefined}
                  onPick={(file) => void pick(index, file)}
                  onChange={(key, value) => change(index, key, value)}
                  onRemove={() => remove(index)}
                />
              ))}
            </ul>
          </div>
        </>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        Le site affiche vos partenaires dans un ordre aléatoire. Le nom est lu par les lecteurs d’écran ; l’adresse rend le logo cliquable.
        Logo : PNG, JPEG, WebP ou SVG, 2 Mo au plus, réduit à 480 px de large à l’envoi.
      </p>
    </section>
  );
}

function PartnerRow({
  line,
  entry,
  file,
  nameSpec,
  urlSpec,
  errors,
  pickError,
  onPick,
  onChange,
  onRemove,
}: {
  line: number;
  entry: ListEntry;
  file: File | null;
  nameSpec: FieldSpec;
  urlSpec: FieldSpec;
  errors: { logo?: string; name?: string; url?: string };
  pickError?: string;
  onPick: (file: File) => void;
  onChange: (key: string, value: string) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  // Aperçu du fichier en attente, révoqué quand il change ou que la ligne part (cf. `ImageField`).
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);
  const shown = preview ?? (entry.logo || null);
  const name = entry.name?.trim();
  const logoError = errors.logo === 'Ce champ est obligatoire.' ? 'Le logo est obligatoire.' : errors.logo;
  const messages = [
    { key: 'pick', text: pickError, alert: true },
    { key: 'logo', text: logoError },
    { key: 'name', text: errors.name },
    { key: 'url', text: errors.url },
  ].filter((m) => m.text);
  const describedBy = (key: string) => (errors[key as keyof typeof errors] ? `${id}-${key}` : undefined);

  return (
    <li className="px-3 py-2">
      <div className="grid grid-cols-[5.5rem_minmax(0,1fr)_2.75rem] items-center gap-x-3 gap-y-1 sm:grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,1.3fr)_2.75rem]">
        <button
          type="button"
          data-focus="logo"
          onClick={() => input.current?.click()}
          aria-label={`${shown ? 'Remplacer le logo' : 'Choisir un logo'} — ligne ${line}`}
          aria-invalid={logoError ? true : undefined}
          aria-describedby={[describedBy('logo'), pickError ? `${id}-pick` : undefined].filter(Boolean).join(' ') || undefined}
          className={`row-span-2 flex h-14 w-full items-center justify-center overflow-hidden rounded-lg border bg-background p-1 text-xs font-medium text-muted-foreground transition hover:bg-muted sm:row-span-1 sm:h-11 ${
            shown ? 'border-border' : 'border-2 border-dashed border-primary-ink/60'
          } ${logoError ? 'border-destructive' : ''}`}
        >
          {shown ? <img src={shown} alt="" className="max-h-full max-w-full object-contain" /> : <span aria-hidden>+ Logo</span>}
        </button>
        <input
          ref={input}
          type="file"
          accept={CONFIG_LOGO_TYPES.join(',')}
          tabIndex={-1}
          aria-hidden
          className="sr-only"
          onChange={(event) => {
            const picked = event.target.files?.[0];
            event.target.value = '';
            if (picked) onPick(picked);
          }}
        />
        <input
          type="text"
          aria-label={`${nameSpec.label} — ligne ${line}`}
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={describedBy('name')}
          value={entry.name ?? ''}
          onChange={(event) => onChange('name', event.target.value)}
          placeholder={`${nameSpec.label} (facultatif)`}
          className={INPUT}
        />
        <div className="col-start-3 row-span-2 row-start-1 self-start sm:col-start-4 sm:row-span-1 sm:self-center">
          <RowMenu
            label={`Actions — ${name ? `« ${name} »` : `ligne ${line}`}`}
            items={[{ label: 'Retirer', onSelect: onRemove, destructive: true }]}
            triggerProps={{ 'data-focus': 'menu' }}
          />
        </div>
        <input
          type="text"
          inputMode="url"
          aria-label={`${urlSpec.label} — ligne ${line}`}
          aria-invalid={errors.url ? true : undefined}
          aria-describedby={describedBy('url')}
          value={entry.url ?? ''}
          onChange={(event) => onChange('url', event.target.value)}
          onBlur={(event) => {
            const normalized = normalizeUrl(event.target.value);
            if (normalized !== event.target.value) onChange('url', normalized);
          }}
          placeholder={`${urlSpec.label} (facultatif)`}
          className={`${INPUT} col-start-2 sm:col-start-3 sm:row-start-1`}
        />
      </div>
      {messages.map((m) => (
        <p
          key={m.key}
          id={`${id}-${m.key}`}
          role={m.alert ? 'alert' : undefined}
          className="mt-1 mb-0 text-xs font-medium text-destructive sm:pl-[5.25rem]"
        >
          {m.text}
        </p>
      ))}
    </li>
  );
}
