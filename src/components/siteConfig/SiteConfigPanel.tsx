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
import { useEffect, useState } from 'react';
import { itemsOf, type GroupSpec, type GroupValue, type ListEntry } from '../../lib/clubConfigWrite';
import GroupFields from './GroupFields';
import { useGroupEditor } from './useGroupEditor';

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
  onDirtyChange,
  brandLogos,
}: {
  /** Brief admin du site, PR1 : la page porte UNE garde de sortie pour tous ses panneaux. */
  onDirtyChange?: (key: string, dirty: boolean) => void;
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
  const editor = useGroupEditor({ group, initial, clubId, onSaved, brandLogos });
  const { persisted, errors, saved, saving, dirty, handleSave } = editor;

  // Signale la saisie en cours à la page, et la retire au démontage (remontage après Ten'Up).
  useEffect(() => {
    if (!dirty || !onDirtyChange) return;
    onDirtyChange(group.key, true);
    return () => onDirtyChange(group.key, false);
  }, [dirty, onDirtyChange, group.key]);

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

        <GroupFields group={group} editor={editor} brandLogos={brandLogos} />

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
