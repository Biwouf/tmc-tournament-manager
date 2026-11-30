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

/** Erreur réseau du navigateur (Chrome, Firefox, Safari) : dite « connexion perdue ». */
const NETWORK_ERROR = /failed to fetch|networkerror|load failed|network request failed/i;

/** Cause d'un échec de publication, en clair, pour la barre. */
function failureReasonOf(errors: string[]): string | undefined {
  if (errors.length === 0) return undefined;
  if (errors.some((error) => NETWORK_ERROR.test(error))) return 'connexion perdue';
  const text = errors.join(' ');
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/**
 * Après Publier ou Annuler, les boutons de la barre disparaissent : le focus irait se perdre sur
 * `<body>`. Il revient au titre de la page, sans la faire défiler.
 */
function focusPageTitle() {
  const title = document.querySelector<HTMLElement>('h1');
  if (!title) return;
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
}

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
    if (outcome === 'saved') {
      setSavedAt(new Date());
      focusPageTitle();
    }
  };

  const cancel = () => {
    const snapshot = editor.reset();
    toast.show({
      message: 'Modifications annulées',
      actionLabel: 'Rétablir',
      // Le bouton « Rétablir » disparaît avec le message : le focus revient au titre.
      onAction: () => {
        editor.restore(snapshot);
        focusPageTitle();
      },
    });
    focusPageTitle();
  };

  return (
    <>
      <div ref={container}>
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
        // Toute la cause est dans la barre, visible où qu'on soit dans la page.
        failureReason={state === 'failed' ? failureReasonOf(errors) : undefined}
      />
      {dialog}
    </>
  );
}
