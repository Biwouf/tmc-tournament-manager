// Barre d'enregistrement fixe en bas de l'écran (brief admin du site, D2).
//
// Extraite de `TournamentPage`, qui l'utilise avec ses propres libellés : la barre y garde son
// rendu d'origine (« Modifications non sauvegardées » · « Sauvegarder »). Les écrans du site
// vitrine s'en servent avec les libellés par défaut (« N modifications non publiées » ·
// « Publier ») et les états d'erreur, d'échec et de succès.
//
// La région `aria-live` reste montée même quand la barre est masquée : un message n'est annoncé
// par les lecteurs d'écran que si sa région existait déjà avant lui (WCAG 4.1.3).
import { useEffect, useState } from 'react';

export type SaveBarState = 'clean' | 'dirty' | 'error' | 'saving' | 'failed' | 'saved';

/** Durée d'affichage de l'état « Publié », après quoi la barre se masque. */
export const SAVED_VISIBLE_MS = 6000;

export type SaveBarLabels = {
  /** Texte de l'état modifié ; reçoit le nombre de modifications. */
  dirty?: (count: number) => string;
  publish?: string;
  publishing?: string;
};

const DEFAULT_LABELS: Required<SaveBarLabels> = {
  dirty: (count) => (count > 1 ? `${count} modifications non publiées` : count === 1 ? '1 modification non publiée' : 'Modifications non publiées'),
  publish: 'Publier',
  publishing: 'Publication…',
};

const primary =
  'inline-flex items-center rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60';
const secondary =
  'inline-flex items-center rounded-lg border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60';

function timeOf(date: Date): string {
  return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export default function SaveBar({
  state,
  count = 0,
  errorsCount = 0,
  onPublish,
  onCancel,
  onPreview,
  onFirstError,
  savedAt,
  siteUrl,
  labels,
}: {
  state: SaveBarState;
  count?: number;
  errorsCount?: number;
  onPublish: () => void;
  /** Absent : pas de bouton « Annuler ». */
  onCancel?: () => void;
  /** Absent : pas de bouton « Aperçu ». */
  onPreview?: () => void;
  /** Lien « Aller à la première » de l'état Erreurs. */
  onFirstError?: () => void;
  savedAt?: Date | null;
  siteUrl?: string | null;
  labels?: SaveBarLabels;
}) {
  const text = { ...DEFAULT_LABELS, ...labels };
  // Publication dont l'état « Publié » a fini de s'afficher (repérée par son heure) : une
  // nouvelle publication a une autre heure, et se montre donc de nouveau.
  const savedKey = savedAt?.getTime() ?? 0;
  const [hiddenKey, setHiddenKey] = useState<number | null>(null);

  useEffect(() => {
    if (state !== 'saved') return;
    const timer = setTimeout(() => setHiddenKey(savedKey), SAVED_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [state, savedKey]);

  const visible = state !== 'clean' && !(state === 'saved' && hiddenKey === savedKey);
  const urgent = state === 'error' || state === 'failed';
  const busy = state === 'saving';

  let message = '';
  if (state === 'dirty' || state === 'saving') message = text.dirty(count);
  else if (state === 'error')
    message = errorsCount > 1 ? `${errorsCount} erreurs à corriger avant de publier` : '1 erreur à corriger avant de publier';
  else if (state === 'failed') message = 'Rien n’a été publié. Réessayez.';
  else if (state === 'saved') message = savedAt ? `Publié à ${timeOf(savedAt)}` : 'Publié';

  return (
    <div role={urgent ? 'alert' : 'status'} aria-live={urgent ? 'assertive' : 'polite'} aria-busy={busy || undefined}>
      {visible && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] shadow-lg backdrop-blur lg:left-[var(--sidebar-w,0px)]">
          <div className="container mx-auto flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <p className="text-sm text-foreground">
              {message}
              {state === 'error' && onFirstError && (
                <>
                  {' · '}
                  <button type="button" onClick={onFirstError} className="font-medium text-primary underline underline-offset-2">
                    Aller à la première
                  </button>
                </>
              )}
              {state === 'saved' && siteUrl && (
                <>
                  {' · '}
                  <a href={siteUrl} target="_blank" rel="noreferrer" className="font-medium text-primary underline underline-offset-2">
                    Voir le site ↗
                  </a>
                </>
              )}
            </p>
            {state !== 'saved' && (
              <div className="flex flex-wrap items-center gap-2">
                {onCancel && state !== 'failed' && (
                  <button type="button" onClick={onCancel} disabled={busy} className={secondary}>
                    Annuler
                  </button>
                )}
                {onPreview && (state === 'dirty' || state === 'saving') && (
                  <button type="button" onClick={onPreview} disabled={busy} className={secondary}>
                    Aperçu
                  </button>
                )}
                {state === 'failed' ? (
                  <button type="button" onClick={onPublish} className={primary}>
                    Réessayer
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onPublish}
                    // Désactivé avec sa raison affichée juste à côté (le message d'erreurs), jamais grisé muet.
                    disabled={busy || state === 'error'}
                    className={primary}
                  >
                    {busy ? text.publishing : text.publish}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
