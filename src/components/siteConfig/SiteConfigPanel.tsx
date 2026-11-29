// Multi-tenant — PR6b : un panneau = un groupe de config, avec son propre enregistrement.
//
// PR6d : le panneau se REPLIE (l'écran en porte dix) et affiche son état — « Configuré » /
// « À compléter » d'après ce qui est en base, ou « Modifications non enregistrées » dès qu'une
// saisie est en cours. Replier n'est qu'un masquage : le panneau reste monté, donc sa saisie
// et ses fichiers en attente survivent.
//
// Un bouton par groupe, et non un pour la page : corriger un numéro de téléphone n'a pas à
// réécrire l'identité du club, une erreur de validation sur un groupe ne bloque pas les
// autres, et l'UPDATE ne touche qu'une clé racine — deux onglets ouverts sur deux panneaux
// différents ne s'écrasent plus (brief §5, §7).
import { useState } from 'react';
import {
  asFocal,
  focalKey,
  itemsOf,
  type FieldSpec,
  type GroupSpec,
  type GroupValue,
  type ListEntry,
  type ItemSpec,
  type ListSpec,
} from '../../lib/clubConfigWrite';
import { BoolField, ImageField, LogoVariantSwitch, ScalarField } from './SiteConfigFields';
import { entryPath, useGroupEditor, type PendingFiles } from './useGroupEditor';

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

/**
 * « Configuré » = au moins une valeur saisie — PR6d, l'indicateur du panneau replié.
 *
 * Les drapeaux d'affichage sont IGNORÉS : ils ont toujours une valeur (l'absence vaut `true`),
 * ils ne diraient donc rien de l'avancement. Un groupe qui n'a que des drapeaux — « Affichage »
 * — est de ce fait toujours considéré comme configuré, ce qui est la vérité : il n'y a rien à
 * y remplir.
 */
function isFilled(group: GroupSpec, value: GroupValue): boolean {
  const items = itemsOf(group).filter((item) => !(item.kind === 'field' && item.type === 'bool'));
  if (items.length === 0) return true;
  return items.some((item) =>
    item.kind === 'list'
      ? ((value[item.key] as ListEntry[] | undefined) ?? []).length > 0
      : typeof value[item.key] === 'string' && value[item.key] !== '',
  );
}

export default function SiteConfigPanel({
  group,
  initial,
  clubId,
  defaultOpen,
  focused = false,
  onSaved,
  brandLogos,
}: {
  /** W3 : original Ten'Up et variantes du logo retouché (`brand`), gardés à l'enregistrement. */
  brandLogos?: { original?: string; variants?: Record<string, string> };
  group: GroupSpec;
  initial: GroupValue;
  clubId: string | null;
  /** L'écran porte dix panneaux : ils sont repliés par défaut, sauf le premier. */
  defaultOpen: boolean;
  /** `#panneau-<groupe>` vise ce panneau, y compris après le montage (liens « À compléter »). */
  focused?: boolean;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [wasFocused, setWasFocused] = useState(focused);
  if (focused !== wasFocused) {
    setWasFocused(focused);
    if (focused) setOpen(true);
  }
  const {
    value, persisted, files, errors, saved, saving, dirty,
    edit, entriesOf, setEntries, addEntry, removeEntry, moveEntry, pickFile, clearImage, handleSave,
  } = useGroupEditor({ group, initial, clubId, onSaved, brandLogos });

  const bodyId = `site-config-${group.key}`;

  return (
    <section id={`panneau-${group.key}`} className="scroll-mt-4">
      {/* Motif WAI-ARIA Accordion : le titre CONTIENT le bouton (un titre dans un bouton est
          interdit). Libellé au style des titres de section (18 px, encre). */}
      <h2 className="m-0 mb-3.5">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls={bodyId}
        className="flex w-full flex-wrap items-baseline gap-x-3.5 gap-y-1 text-left"
      >
        <span
          aria-hidden
          className={`text-[0.6rem] text-muted-foreground transition-transform ${open ? 'rotate-90' : ''}`}
        >
          ▶
        </span>
        <span className="flex-1 text-lg leading-7 font-semibold tracking-tight text-foreground">
          {group.label}
        </span>
        <span className="hidden text-xs font-normal text-muted-foreground md:inline">{group.hint}</span>
        {dirty ? (
          <span className="shrink-0 text-xs font-medium text-amber-600">
            Modifications non enregistrées
          </span>
        ) : (
          <span
            className={`shrink-0 text-xs ${isFilled(group, persisted) ? 'text-emerald-700' : 'text-muted-foreground'}`}
          >
            {isFilled(group, persisted) ? 'Configuré' : 'À compléter'}
          </span>
        )}
      </button>
      </h2>

      <div id={bodyId} hidden={!open} className="rounded-2xl border bg-card/90 p-6 shadow-sm">
        {errors.length > 0 && (
          <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            <p className="font-medium">Rien n’a été enregistré :</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              {errors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          </div>
        )}
        {saved && (
          <div className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700">
            {group.label} — enregistré.
          </div>
        )}

        {itemsOf(group).some((item) => item.kind === 'field' && item.advanced) && (
          <details className="mb-5 rounded-lg border border-input p-4">
            <summary className="cursor-pointer text-sm font-medium">Référencement — surcharges facultatives</summary>
            <p className="my-3 text-xs text-muted-foreground">Aucune saisie nécessaire : les titres et descriptions sont calculés depuis vos contenus.</p>
            <div className="flex flex-col gap-4">
              {itemsOf(group).map((item) => item.kind === 'field' && item.advanced ? (
                <ScalarField key={item.key} spec={item} value={(value[item.key] as string) ?? ''}
                  onChange={(text) => edit((prev) => ({ ...prev, [item.key]: text }))} />
              ) : null)}
            </div>
          </details>
        )}

        <div className="flex flex-col gap-5">
          {withHeadings(itemsOf(group).filter((item) => !(item.kind === 'field' && item.advanced))).map(({ item, heading }) => (
            <div key={item.key} className="flex flex-col gap-5">
              {heading && (
                <h3 className="mt-1 text-sm font-semibold text-card-foreground">{heading}</h3>
              )}

              {item.kind === 'list' ? (
                <RepeatableList
                  list={item}
                  entries={entriesOf(item)}
                  files={files}
                  onChangeEntry={(index, fieldKey, fieldValue) =>
                    setEntries(
                      item,
                      entriesOf(item).map((entry, i) =>
                        i === index ? { ...entry, [fieldKey]: fieldValue } : entry,
                      ),
                    )
                  }
                  onPickFile={pickFile}
                  onClearImage={clearImage}
                  onAdd={() => addEntry(item)}
                  onRemove={(index) => removeEntry(item, index)}
                  onMove={(index, delta) => moveEntry(item, index, delta)}
                />
              ) : item.type === 'bool' ? (
                <BoolField
                  spec={item}
                  // L'absence vaut `true` (web_site_brief §5.10), comme à la lecture.
                  value={value[item.key] !== false}
                  onChange={(checked) => edit((prev) => ({ ...prev, [item.key]: checked }))}
                />
              ) : item.type === 'image' ? (
                <ImageField
                  spec={item}
                  value={(value[item.key] as string) ?? ''}
                  file={files[item.key] ?? null}
                  // `asFocal` et non un cast : après un enregistrement, l'état porte la SORTIE
                  // de la validation, où le point d'intérêt est un objet `{ x, y }`.
                  focal={asFocal(value[focalKey(item.key)])}
                  onPick={(file) => pickFile(item, item.key, file)}
                  onClear={() => clearImage(item.key)}
                  onFocalChange={(focal) =>
                    edit((prev) => ({ ...prev, [focalKey(item.key)]: focal }))
                  }
                />
              ) : (
                <ScalarField
                  spec={item}
                  value={(value[item.key] as string) ?? ''}
                  onChange={(fieldValue) => edit((prev) => ({ ...prev, [item.key]: fieldValue }))}
                />
              )}
              {/* W3 : bascule original Ten'Up / logo retouché, sous le logo principal. */}
              {group.key === 'brand' && item.key === 'logo' && brandLogos && !files.logo && (
                <LogoVariantSwitch
                  value={(value.logo as string) ?? ''}
                  original={brandLogos.original}
                  clean={brandLogos.variants?.['clean-1024']}
                  onChange={(url) => edit((prev) => ({ ...prev, logo: url }))}
                />
              )}
            </div>
          ))}
        </div>

        <div className="mt-6 flex items-center gap-3 border-t border-border/70 pt-5">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition hover:brightness-95 disabled:opacity-60"
          >
            {saving ? '...' : `Enregistrer — ${group.label}`}
          </button>
          <span className="text-xs text-muted-foreground">
            Ce bouton n’enregistre que ce panneau.
          </span>
        </div>
      </div>
    </section>
  );
}

function RepeatableList({
  list,
  entries,
  files,
  onChangeEntry,
  onPickFile,
  onClearImage,
  onAdd,
  onRemove,
  onMove,
}: {
  list: ListSpec;
  entries: ListEntry[];
  files: PendingFiles;
  onChangeEntry: (index: number, fieldKey: string, value: string) => void;
  onPickFile: (spec: FieldSpec, path: string, file: File) => void;
  onClearImage: (path: string) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
  onMove: (index: number, delta: number) => void;
}) {
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-foreground">{list.label}</span>
        <button
          type="button"
          onClick={onAdd}
          className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground transition hover:bg-muted"
        >
          Ajouter un {list.singular}
        </button>
      </div>
      {list.help && <p className="mb-2 text-xs text-muted-foreground">{list.help}</p>}

      {entries.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-3 py-2 text-sm text-muted-foreground">
          Aucun {list.singular} pour l’instant.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {entries.map((entry, index) => (
            <div key={index} className="rounded-xl border border-border bg-muted/20 p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {list.singular} n° {index + 1}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onMove(index, -1)}
                    disabled={index === 0}
                    aria-label={`Monter le ${list.singular} n° ${index + 1}`}
                    className="rounded-md border border-border bg-card px-2 py-1 text-xs text-muted-foreground transition hover:bg-muted disabled:opacity-40"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    onClick={() => onMove(index, 1)}
                    disabled={index === entries.length - 1}
                    aria-label={`Descendre le ${list.singular} n° ${index + 1}`}
                    className="rounded-md border border-border bg-card px-2 py-1 text-xs text-muted-foreground transition hover:bg-muted disabled:opacity-40"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemove(index)}
                    className="rounded-md border border-border bg-card px-2 py-1 text-xs font-medium text-destructive transition hover:bg-destructive/10"
                  >
                    Retirer
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-4">
                {list.fields.map((field) => {
                  const path = entryPath(list.key, index, field.key);
                  return field.type === 'image' ? (
                    <ImageField
                      key={field.key}
                      spec={field}
                      value={entry[field.key] ?? ''}
                      file={files[path] ?? null}
                      focal={asFocal(entry[focalKey(field.key)])}
                      onPick={(file) => onPickFile(field, path, file)}
                      onClear={() => onClearImage(path)}
                      onFocalChange={(focal) =>
                        onChangeEntry(index, focalKey(field.key), focal)
                      }
                    />
                  ) : (
                    <ScalarField
                      key={field.key}
                      spec={field}
                      value={entry[field.key] ?? ''}
                      onChange={(fieldValue) => onChangeEntry(index, field.key, fieldValue)}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
