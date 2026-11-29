// Corps d'un écran dédié du site vitrine (brief admin du site, PR1) : les champs du groupe, la
// barre de publication fixe, la garde de sortie et l'annulation rétablissable.
//
// Séparé de la page (`SiteGroupPage`) pour se tester sans contexte de club : il ne reçoit que
// la spec, la valeur publiée, le club et l'adresse du site.
import { useEffect, useRef, useState } from 'react';
import type { GroupSpec, GroupValue } from '../../lib/clubConfigWrite';
import { useUnsavedGuard } from '../../hooks/useUnsavedGuard';
import SaveBar, { type SaveBarState } from '../ui/SaveBar';
import { useToast } from '../ui/useToast';
import GroupFields from './GroupFields';
import { useGroupEditor } from './useGroupEditor';

/** « Modifications annulées · Rétablir » : 5 s (brief §3, point 6). */
export const CANCEL_TOAST_MS = 5000;

/** Premier champ en erreur de l'écran, dans l'ordre de lecture : focus, et dans la vue. */
function focusFirstError(container: HTMLElement | null) {
  const target = container?.querySelector<HTMLElement>('[aria-invalid="true"]');
  if (!target) return;
  target.focus({ preventScroll: true });
  // Un `input[type=file]` est masqué (`sr-only`) : on fait défiler son champ entier.
  (target.closest('label') ?? target).scrollIntoView({ block: 'center' });
}

export default function SiteGroupEditor({
  group,
  initial,
  clubId,
  siteUrl,
  collapseFocal = false,
}: {
  group: GroupSpec;
  initial: GroupValue;
  clubId: string | null;
  siteUrl: string | null;
  collapseFocal?: boolean;
}) {
  const editor = useGroupEditor({ group, initial, clubId, onSaved: () => {} });
  const { dirty, saving, saved, errors, fieldErrors, changeCount } = editor;
  const toast = useToast();
  const { dialog } = useUnsavedGuard(dirty);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const container = useRef<HTMLDivElement>(null);
  // Le focus va au premier champ en erreur APRÈS le rendu qui les marque.
  const [focusRequest, setFocusRequest] = useState(0);
  useEffect(() => {
    if (focusRequest) focusFirstError(container.current);
  }, [focusRequest]);

  const errorCount = Object.keys(fieldErrors).length;
  const state: SaveBarState = saving
    ? 'saving'
    : errorCount > 0
      ? 'error'
      : errors.length > 0
        ? 'failed'
        : dirty
          ? 'dirty'
          : saved
            ? 'saved'
            : 'clean';

  const publish = async () => {
    const outcome = await editor.handleSave();
    if (outcome === 'invalid') setFocusRequest((n) => n + 1);
    if (outcome === 'saved') setSavedAt(new Date());
  };

  const cancel = () => {
    const snapshot = editor.reset();
    toast.show({
      message: 'Modifications annulées',
      actionLabel: 'Rétablir',
      onAction: () => editor.restore(snapshot),
      duration: CANCEL_TOAST_MS,
    });
  };

  return (
    <>
      <div ref={container}>
        {/* Détail d'un échec d'envoi ou d'écriture : la barre dit « Rien n'a été publié ». */}
        {state === 'failed' && (
          <div className="mb-6 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            <ul className="list-disc space-y-0.5 pl-5">
              {errors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          </div>
        )}
        <GroupFields group={group} editor={editor} variant="page" fieldErrors={fieldErrors} collapseFocal={collapseFocal} />
      </div>
      <SaveBar
        state={state}
        count={changeCount}
        errorsCount={errorCount}
        onPublish={() => void publish()}
        onCancel={cancel}
        onFirstError={() => focusFirstError(container.current)}
        savedAt={savedAt}
        siteUrl={siteUrl}
      />
      {dialog}
    </>
  );
}
