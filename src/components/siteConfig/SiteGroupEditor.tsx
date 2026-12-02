// Corps d'un écran dédié du site vitrine (brief admin du site, PR1) : les champs du groupe, la
// barre de publication fixe, la garde de sortie et l'annulation rétablissable.
//
// Séparé de la page (`SiteGroupPage`) pour se tester sans contexte de club : il ne reçoit que
// la spec, la valeur publiée, le club et l'adresse du site.
import { useEffect, useRef, useState } from 'react';
import type { GroupSpec, GroupValue } from '../../lib/clubConfigWrite';
import { PREVIEW_TTL_MS, previewUrlFor, sitePreviewAvailable } from '../../lib/sitePreview';
import { useUnsavedGuard } from '../../hooks/useUnsavedGuard';
import SaveBar, { type SaveBarState } from '../ui/SaveBar';
import { useToast } from '../ui/useToast';
import GroupFields from './GroupFields';
import { useGroupEditor, type PendingFiles } from './useGroupEditor';

/** Aperçu ouvert : la saisie qu'il montre (par référence) et son adresse, à rouvrir telle quelle. */
type OpenPreview = { value: GroupValue; files: PendingFiles; url: string };

/** Onglet vide ouvert AU CLIC (sinon bloqué comme pop-up), redirigé une fois le jeton reçu. */
function openPendingTab(): Window | null {
  const tab = window.open('', '_blank');
  try {
    if (tab) {
      tab.document.title = 'Aperçu…';
      tab.document.body.textContent = 'Préparation de l’aperçu…';
    }
  } catch {
    // Onglet non accessible : il sera redirigé quand même.
  }
  return tab;
}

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
  sitePath = '/',
  collapseFocal = false,
}: {
  group: GroupSpec;
  initial: GroupValue;
  clubId: string | null;
  siteUrl: string | null;
  /** Page du site ouverte par « Aperçu ». */
  sitePath?: string;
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

  // « Aperçu » n'existe que si la migration `site_previews` est appliquée et qu'un site est joignable.
  const [previewAvailable, setPreviewAvailable] = useState(false);
  useEffect(() => {
    let alive = true;
    void sitePreviewAvailable().then((ok) => {
      if (alive) setPreviewAvailable(ok);
    });
    return () => {
      alive = false;
    };
  }, []);
  const [openPreview, setOpenPreview] = useState<OpenPreview | null>(null);
  // Le jeton expire au bout de 30 min : au-delà, « Aperçu » en redemande un.
  useEffect(() => {
    if (!openPreview) return;
    const timer = setTimeout(() => setOpenPreview(null), PREVIEW_TTL_MS - 60_000);
    return () => clearTimeout(timer);
  }, [openPreview]);
  // Toute saisie crée une nouvelle `value` ou de nouveaux `files` : l'aperçu ouvert n'est plus le bon.
  const previewOpen = Boolean(openPreview && openPreview.value === editor.value && openPreview.files === editor.files);

  const preview = async () => {
    if (openPreview && previewOpen) {
      window.open(openPreview.url, '_blank', 'noopener');
      return;
    }
    if (!siteUrl) return;
    const shown = { value: editor.value, files: editor.files };
    const tab = openPendingTab();
    const outcome = await editor.handlePreview();
    if (outcome.status !== 'ready') {
      tab?.close();
      if (outcome.status === 'invalid') setFocusRequest((n) => n + 1);
      else toast.show({ message: `Aperçu impossible : ${outcome.message}` });
      return;
    }
    const url = previewUrlFor(siteUrl, sitePath, outcome.token);
    if (tab && !tab.closed) {
      tab.opener = null;
      tab.location.href = url;
    } else {
      // Pop-up bloquée ou onglet refermé : le lien reste à un clic.
      toast.show({ message: 'Aperçu prêt', actionLabel: 'Ouvrir', onAction: () => void window.open(url, '_blank', 'noopener') });
    }
    setOpenPreview({ ...shown, url });
  };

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
        onPreview={previewAvailable && siteUrl ? () => void preview() : undefined}
        previewOpen={previewOpen}
        previewBusy={editor.previewing}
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
