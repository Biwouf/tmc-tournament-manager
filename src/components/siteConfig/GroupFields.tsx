// Les champs d'UN groupe de config, rendus depuis sa spec (brief admin du site, PR1).
//
// Extrait du corps de `SiteConfigPanel` pour servir à deux habillages :
//   - `panel` : le panneau à accordéon de `/admin/site`, rendu À L'IDENTIQUE d'avant (une
//     carte, sous-titres `h3`, une carte par entrée de liste) ;
//   - `page` : les écrans dédiés (Accueil du site, Tarifs, Partenaires), où chaque `section` de
//     la spec devient une section titrée (`h2`, la page a son `h1`) dans sa propre carte, les
//     champs courts vont par deux, et les erreurs s'affichent SOUS leur champ (`fieldErrors`).
//     Une liste sans ordre (`unordered`, les partenaires) a son rendu compact : `PartnersList` ;
//     une liste `table` (les tarifs) devient un tableau éditable : `TableList`. Une section
//     `collapsed` est repliée (`<details>`).
import { useId, type ReactNode } from 'react';
import {
  asFocal,
  focalKey,
  itemsOf,
  type FieldSpec,
  type GroupSpec,
  type ItemSpec,
  type ListEntry,
  type ListSpec,
} from '../../lib/clubConfigWrite';
import { BoolField, FieldError, ImageField, LogoVariantSwitch, ScalarField } from './SiteConfigFields';
import { entryPath, type PendingFiles, type useGroupEditor } from './useGroupEditor';
import PartnersList from './PartnersList';
import { isIndexingField } from '../../lib/siteScreens';
import TableList from './TableList';

type Editor = ReturnType<typeof useGroupEditor>;

/** Section ajoutée par `clubConfigWrite` à chaque page du site (« Rendre cette page accessible »). */
const PUBLICATION = 'Publication';
type Variant = 'panel' | 'page';

/** Un sous-titre s'ouvre quand la `section` de la spec change ; un item qui n'en porte pas
 *  reste sous la section en cours. */
function withHeadings(items: ItemSpec[]): { item: ItemSpec; heading: string | null }[] {
  let current: string | undefined;
  return items.map((item) => {
    const heading = item.section && item.section !== current ? item.section : null;
    if (item.section) current = item.section;
    return { item, heading };
  });
}

/** Items regroupés par section (écrans dédiés) : les items avant la première section forment
 *  un bloc sans titre. */
function bySection(items: ItemSpec[]): { heading: string | null; items: ItemSpec[] }[] {
  const sections: { heading: string | null; items: ItemSpec[] }[] = [];
  for (const { item, heading } of withHeadings(items)) {
    if (heading || sections.length === 0) sections.push({ heading, items: [] });
    sections[sections.length - 1].items.push(item);
  }
  return sections;
}

/** Sur un écran dédié, un champ court ou une image partage sa ligne ; texte long et liste prennent tout. */
function wide(item: ItemSpec): boolean {
  return item.kind === 'list' || item.type === 'longtext' || item.type === 'bool';
}

export default function GroupFields({
  group,
  editor,
  variant = 'panel',
  fieldErrors = {},
  collapseFocal = false,
  brandLogos,
}: {
  group: GroupSpec;
  editor: Editor;
  variant?: Variant;
  /** Erreurs au champ, par chemin de l'état (`hero_title`, `partners.0.logo`). */
  fieldErrors?: Record<string, string>;
  /** Accueil du site : les points d'intérêt repliés derrière « Recadrer cette image ». */
  collapseFocal?: boolean;
  brandLogos?: { original?: string; variants?: Record<string, string> };
}) {
  // Écran Partenaires (brief PR2) : une liste sans ordre a son propre rendu compact, sans ↑↓.
  if (variant === 'page' && group.kind === 'list' && group.list.unordered) {
    return <PartnersList list={group.list} editor={editor} fieldErrors={fieldErrors} />;
  }
  const { value, files, edit, entriesOf, setEntries, addEntry, removeEntry, moveEntry, pickFile, clearImage } = editor;
  const items = itemsOf(group);
  const advanced = items.filter((item) => item.kind === 'field' && item.advanced);
  const visible = items.filter((item) => !(item.kind === 'field' && item.advanced));

  const renderItem = (item: ItemSpec): ReactNode => {
    if (item.kind === 'list' && item.table && variant === 'page') {
      return <TableList list={item} editor={editor} fieldErrors={fieldErrors} />;
    }
    if (item.kind === 'list') {
      return (
        <RepeatableList
          list={item}
          variant={variant}
          entries={entriesOf(item)}
          files={files}
          fieldErrors={fieldErrors}
          collapseFocal={collapseFocal}
          onChangeEntry={(index, fieldKey, fieldValue) =>
            setEntries(
              item,
              entriesOf(item).map((entry, i) => (i === index ? { ...entry, [fieldKey]: fieldValue } : entry)),
            )
          }
          onPickFile={pickFile}
          onClearImage={clearImage}
          onAdd={() => addEntry(item)}
          onRemove={(index) => removeEntry(item, index)}
          onMove={(index, delta) => moveEntry(item, index, delta)}
        />
      );
    }
    const error = fieldErrors[item.key] ?? fieldErrors[focalKey(item.key)];
    // Au niveau du groupe, le ⬤ n'est qu'un repère (non bloquant) : on ne le montre que sur ce
    // qu'exige l'ouverture du site à Google. Dans une entrée de liste, il bloque et reste affiché.
    const marked = { ...item, required: isIndexingField(group.key, item.key, value), requiredHint: 'attendu pour ouvrir le site à Google' };
    const field =
      item.type === 'bool' ? (
        <BoolField
          spec={item}
          // L'absence vaut `true` (web_site_brief §5.10), comme à la lecture.
          value={value[item.key] !== false}
          onChange={(checked) => edit((prev) => ({ ...prev, [item.key]: checked }))}
          error={error}
        />
      ) : item.type === 'image' ? (
        <ImageField
          spec={marked}
          value={(value[item.key] as string) ?? ''}
          file={files[item.key] ?? null}
          // `asFocal` et non un cast : après un enregistrement, l'état porte la SORTIE
          // de la validation, où le point d'intérêt est un objet `{ x, y }`.
          focal={asFocal(value[focalKey(item.key)])}
          onPick={(file) => pickFile(item, item.key, file)}
          onClear={() => clearImage(item.key)}
          onFocalChange={(focal) => edit((prev) => ({ ...prev, [focalKey(item.key)]: focal }))}
          error={error}
          collapseFocal={collapseFocal}
          compact={variant === 'page'}
        />
      ) : (
        <ScalarField
          spec={marked}
          value={(value[item.key] as string) ?? ''}
          onChange={(fieldValue) => edit((prev) => ({ ...prev, [item.key]: fieldValue }))}
          error={error}
          rows={variant === 'page' ? 3 : undefined}
        />
      );
    return (
      <>
        {field}
        {/* W3 : bascule original Ten'Up / logo retouché, sous le logo principal. */}
        {group.key === 'brand' && item.key === 'logo' && brandLogos && !files.logo && (
          <LogoVariantSwitch
            value={(value.logo as string) ?? ''}
            original={brandLogos.original}
            clean={brandLogos.variants?.['clean-1024']}
            onChange={(url) => edit((prev) => ({ ...prev, logo: url }))}
          />
        )}
      </>
    );
  };

  const advancedBlock = advanced.length > 0 && (
    <details className="mb-5 rounded-lg border border-input p-4">
      <summary className="cursor-pointer text-sm font-medium">Référencement — surcharges facultatives</summary>
      <p className="my-3 text-xs text-muted-foreground">Aucune saisie nécessaire : les titres et descriptions sont calculés depuis vos contenus.</p>
      <div className="flex flex-col gap-4">
        {advanced.map((item) => item.kind === 'field' ? (
          <ScalarField key={item.key} spec={item} value={(value[item.key] as string) ?? ''}
            onChange={(text) => edit((prev) => ({ ...prev, [item.key]: text }))} error={fieldErrors[item.key]} />
        ) : null)}
      </div>
    </details>
  );

  if (variant === 'panel') {
    return (
      <>
        {advancedBlock}
        <div className="flex flex-col gap-5">
          {withHeadings(visible).map(({ item, heading }) => (
            <div key={item.key} className="flex flex-col gap-5">
              {heading && <h3 className="mt-1 text-sm font-semibold text-card-foreground">{heading}</h3>}
              {renderItem(item)}
            </div>
          ))}
        </div>
      </>
    );
  }

  // Écran dédié : « Publication » (page accessible ou non) et le référencement ne se touchent pas
  // à la saison — repliés ensemble dans « Avancé », en bas de page (brief D8, maquette 09).
  const sections = bySection(visible);
  const publication = sections.filter((section) => section.heading === PUBLICATION).flatMap((section) => section.items);
  // Sur grand écran, deux tableaux étroits (trois colonnes au plus) se partagent la ligne.
  return (
    <div className="grid gap-7 xl:grid-cols-2">
      {sections.filter((section) => section.heading !== PUBLICATION).map((section, index) => {
        const key = section.heading ?? `section-${index}`;
        const [first] = section.items;
        if (section.items.length === 1 && first.kind === 'list' && first.table) {
          return (
            <TableSection key={key} heading={section.heading} help={first.help} narrow={first.fields.length <= 3}>
              {renderItem(first)}
            </TableSection>
          );
        }
        const fields = section.items.map((item) => (
          <div key={item.key} className={wide(item) ? 'md:col-span-2' : undefined}>
            {renderItem(item)}
          </div>
        ));
        return first.collapsed ? (
          <details key={key} className="rounded-2xl border bg-card/90 p-5 shadow-sm md:px-6 xl:col-span-2">
            <summary className="cursor-pointer text-sm font-semibold text-foreground">{section.heading}</summary>
            <div className="mt-5 grid gap-5 md:grid-cols-2">{fields}</div>
          </details>
        ) : (
          <PageSection key={key} heading={section.heading}>{fields}</PageSection>
        );
      })}
      {(publication.length > 0 || advanced.length > 0) && (
        <details className="rounded-2xl border bg-card/90 p-5 shadow-sm md:px-6 xl:col-span-2">
          <summary className="cursor-pointer text-sm">
            <span className="font-semibold text-foreground">Avancé</span>
            <span className="text-muted-foreground"> · Référencement, page accessible ou non</span>
          </summary>
          <div className="mt-5 flex flex-col gap-5">
            {publication.map((item) => <div key={item.key}>{renderItem(item)}</div>)}
            {advanced.length > 0 && (
              <p className="m-0 text-xs text-muted-foreground">Aucune saisie nécessaire : les titres et descriptions pour les moteurs sont calculés depuis vos contenus.</p>
            )}
            {advanced.map((item) => <div key={item.key}>{renderItem(item)}</div>)}
          </div>
        </details>
      )}
    </div>
  );
}

/** Section d'un tableau éditable : titre et aide sur une ligne, le tableau porte sa carte. */
function TableSection({ heading, help, narrow, children }: { heading: string | null; help?: string; narrow: boolean; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={heading ? id : undefined} className={narrow ? undefined : 'xl:col-span-2'}>
      <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        {heading && <h2 id={id} className="m-0 text-lg leading-7 font-semibold tracking-tight text-foreground">{heading}</h2>}
        {help && <p className="m-0 text-xs text-muted-foreground">{help}</p>}
      </div>
      {children}
    </section>
  );
}

function PageSection({ heading, children }: { heading: string | null; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={heading ? id : undefined} className="xl:col-span-2">
      {heading && (
        <h2 id={id} className="mb-3.5 text-lg leading-7 font-semibold tracking-tight text-foreground">
          {heading}
        </h2>
      )}
      <div className="grid gap-5 rounded-2xl border bg-card/90 p-5 shadow-sm md:grid-cols-2">{children}</div>
    </section>
  );
}

function RepeatableList({
  list,
  variant,
  entries,
  files,
  fieldErrors,
  collapseFocal,
  onChangeEntry,
  onPickFile,
  onClearImage,
  onAdd,
  onRemove,
  onMove,
}: {
  list: ListSpec;
  variant: Variant;
  entries: ListEntry[];
  files: PendingFiles;
  fieldErrors: Record<string, string>;
  collapseFocal: boolean;
  onChangeEntry: (index: number, fieldKey: string, value: string) => void;
  onPickFile: (spec: FieldSpec, path: string, file: File) => void;
  onClearImage: (path: string) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
  onMove: (index: number, delta: number) => void;
}) {
  const page = variant === 'page';
  // Accord : « un chiffre clé » / « une formule », « le » / « la », « Aucun » / « Aucune ».
  const a = list.feminine ? 'une' : 'un';
  const the = list.feminine ? 'la' : 'le';
  const none = list.feminine ? 'Aucune' : 'Aucun';
  // Mobile : cibles d'au moins 44 px pour le doigt, taille compacte dès `sm`.
  const touch = 'inline-flex min-h-11 min-w-11 items-center justify-center sm:min-h-0 sm:min-w-0';
  const listErrorId = `${useId()}-error`;

  const actions = (index: number) => (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => onMove(index, -1)}
        disabled={index === 0}
        aria-label={`Monter ${the} ${list.singular} n° ${index + 1}`}
        className={`${touch} rounded-md border border-border bg-card px-2 py-1 text-xs text-muted-foreground transition hover:bg-muted disabled:opacity-40`}
      >
        ↑
      </button>
      <button
        type="button"
        onClick={() => onMove(index, 1)}
        disabled={index === entries.length - 1}
        aria-label={`Descendre ${the} ${list.singular} n° ${index + 1}`}
        className={`${touch} rounded-md border border-border bg-card px-2 py-1 text-xs text-muted-foreground transition hover:bg-muted disabled:opacity-40`}
      >
        ↓
      </button>
      <button
        type="button"
        onClick={() => onRemove(index)}
        aria-label={page ? `Retirer ${the} ${list.singular} n° ${index + 1}` : undefined}
        className={`${touch} rounded-md border border-border bg-card px-2 py-1 text-xs font-medium text-destructive transition hover:bg-destructive/10`}
      >
        Retirer
      </button>
    </div>
  );

  const fields = (entry: ListEntry, index: number) =>
    list.fields.map((field) => {
      const path = entryPath(list.key, index, field.key);
      const error = fieldErrors[path] ?? fieldErrors[entryPath(list.key, index, focalKey(field.key))];
      // Sur un écran dédié, le nom accessible dit à quelle entrée appartient le champ.
      const ariaLabel = page ? `${field.label} — ${list.singular} n° ${index + 1}` : undefined;
      return field.type === 'image' ? (
        <div key={field.key}>
          <ImageField
            spec={field}
            value={entry[field.key] ?? ''}
            file={files[path] ?? null}
            focal={asFocal(entry[focalKey(field.key)])}
            onPick={(file) => onPickFile(field, path, file)}
            onClear={() => onClearImage(path)}
            onFocalChange={(focal) => onChangeEntry(index, focalKey(field.key), focal)}
            error={page ? error : undefined}
            ariaLabel={ariaLabel}
            collapseFocal={collapseFocal}
            compact={page}
          />
        </div>
      ) : (
        <div key={field.key} className={page && field.type === 'longtext' ? 'md:col-span-2' : undefined}>
          <ScalarField
            spec={field}
            value={entry[field.key] ?? ''}
            onChange={(fieldValue) => onChangeEntry(index, field.key, fieldValue)}
            error={page ? error : undefined}
            ariaLabel={ariaLabel}
            rows={page ? 3 : undefined}
          />
        </div>
      );
    });

  // Écran dédié : une entrée à deux champs courts (chiffre clé, horaire) tient sur une demi-ligne ;
  // à trois champs ou plus, ils vont par trois sur grand écran (image comprise).
  const short = list.fields.length <= 2 && list.fields.every((f) => f.type !== 'image' && f.type !== 'longtext');
  const fieldColumns = list.fields.length >= 3 ? 'md:grid-cols-2 xl:grid-cols-3' : 'md:grid-cols-2';

  const addButton = (
    <button
      type="button"
      onClick={onAdd}
      className={`${touch} rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground transition hover:bg-muted`}
    >
      Ajouter {a} {list.singular}
    </button>
  );

  return (
    <div>
      {page ? (
        // Écran dédié : la section titrée nomme déjà la liste ; aide et ajout sur une ligne.
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="sr-only">{list.label}</span>
          <p className="m-0 text-xs text-muted-foreground">{list.help}</p>
          {addButton}
        </div>
      ) : (
        <>
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-sm font-medium text-foreground">{list.label}</span>
            {addButton}
          </div>
          {list.help && <p className="mb-2 text-xs text-muted-foreground">{list.help}</p>}
        </>
      )}
      {page && <FieldError id={listErrorId} error={fieldErrors[list.key]} />}

      {entries.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-3 py-2 text-sm text-muted-foreground">
          {none} {list.singular} pour l’instant.
        </p>
      ) : page ? (
        <div className={`grid gap-3 ${short ? 'xl:grid-cols-2' : ''}`}>
          {entries.map((entry, index) => (
            // Écran dédié : les actions à droite des champs plutôt qu'au-dessus, une ligne de moins
            // par entrée. Le groupe porte le numéro que l'en-tête de carte affichait.
            <div
              key={index}
              role="group"
              aria-label={`${list.singular} n° ${index + 1}`}
              className="flex flex-col gap-3 rounded-xl border border-border bg-muted/20 p-3 sm:flex-row sm:items-start"
            >
              <div className={`grid min-w-0 flex-1 gap-4 ${fieldColumns}`}>{fields(entry, index)}</div>
              <div className="sm:pt-7">{actions(index)}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {entries.map((entry, index) => (
            <div key={index} className="rounded-xl border border-border bg-muted/20 p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {list.singular} n° {index + 1}
                </span>
                {actions(index)}
              </div>
              <div className="flex flex-col gap-4">{fields(entry, index)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
