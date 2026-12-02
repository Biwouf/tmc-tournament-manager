// Barre d'enregistrement fixe en bas de l'écran (brief admin du site, D2).
//
// Extraite de `TournamentPage`, qui l'utilise avec ses propres libellés : la barre y garde son
// rendu d'origine (« Modifications non sauvegardées » · « Sauvegarder »). Les écrans du site
// vitrine s'en servent avec les libellés par défaut (« N modifications non publiées » ·
// « Publier ») et les états d'erreur, d'échec et de succès.
//
// Tant qu'elle est visible, la barre publie sa hauteur dans `--savebar-h` (sur `<html>`) : un
// espaceur en flux la réserve en fin de page, `scroll-padding-bottom` (index.css) garde le champ
// en focus au-dessus d'elle (WCAG 2.4.11), et les toasts se posent au-dessus.
//
// Annonces (WCAG 4.1.3) : deux régions TOUJOURS montées et réduites au texte, l'une `status`,
// l'autre `alert` — un lecteur d'écran n'annonce de façon fiable qu'une région qui existait déjà
// avant le message, et ne suit pas un changement de rôle. La barre visuelle n'est pas une région
// live, et l'état « modifié » n'annonce pas le compteur, qui change à chaque frappe.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export type SaveBarState = 'clean' | 'dirty' | 'error' | 'saving' | 'failed' | 'saved';

/** Durée d'affichage de l'état « Publié », après quoi la barre se masque. */
export const SAVED_VISIBLE_MS = 6000;

export type SaveBarLabels = {
  /** Texte de l'état modifié ; reçoit le nombre de modifications (0 = inconnu). */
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
  'inline-flex min-h-11 items-center rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 sm:min-h-0';
const secondary =
  'inline-flex min-h-11 items-center rounded-lg border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-0';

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
  previewOpen = false,
  previewBusy = false,
  onFirstError,
  savedAt,
  siteUrl,
  failureReason,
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
  /** Un aperçu de la saisie actuelle est ouvert (PR4) : « Rouvrir l'aperçu », sans nouvel envoi. */
  previewOpen?: boolean;
  /** Préparation de l'aperçu (envoi des images, dépôt du brouillon). */
  previewBusy?: boolean;
  /** Lien « Aller à la première » de l'état Erreurs. */
  onFirstError?: () => void;
  savedAt?: Date | null;
  siteUrl?: string | null;
  /** État « échec » : la cause, en clair (« connexion perdue »). Absente : « Réessayez. » */
  failureReason?: string;
  labels?: SaveBarLabels;
}) {
  const text = { ...DEFAULT_LABELS, ...labels };

  // Chaque entrée dans l'état « Publié » (ou nouvelle heure de publication) est une publication
  // de plus, même sans `savedAt` : elle se montre 6 s, puis la barre se masque.
  const signature = `${state}|${savedAt?.getTime() ?? ''}`;
  const [publication, setPublication] = useState(state === 'saved' ? 1 : 0);
  const [previousSignature, setPreviousSignature] = useState(signature);
  if (signature !== previousSignature) {
    setPreviousSignature(signature);
    if (state === 'saved') setPublication((n) => n + 1);
  }
  const [hiddenPublication, setHiddenPublication] = useState<number | null>(null);

  useEffect(() => {
    if (state !== 'saved') return;
    const timer = setTimeout(() => setHiddenPublication(publication), SAVED_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [state, publication]);

  const visible = state !== 'clean' && !(state === 'saved' && hiddenPublication === publication);
  const busy = state === 'saving';

  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = bar.current;
    if (!visible || !element) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty('--savebar-h', `${element.getBoundingClientRect().height}px`);
    publish();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(publish);
    observer?.observe(element);
    return () => {
      observer?.disconnect();
      root.style.removeProperty('--savebar-h');
    };
  }, [visible]);

  let message = '';
  if (state === 'dirty' || state === 'saving') message = text.dirty(count);
  // État « Aperçu ouvert » (brief D2) : les modifications ne sont visibles que dans l'aperçu.
  if (state === 'dirty' && previewOpen) message = `${message} · visibles seulement dans l’aperçu`;
  else if (state === 'error')
    message = errorsCount > 1 ? `${errorsCount} erreurs à corriger avant de publier` : '1 erreur à corriger avant de publier';
  else if (state === 'failed') message = failureReason ? `Rien n’a été publié : ${failureReason}` : 'Rien n’a été publié. Réessayez.';
  else if (state === 'saved') message = savedAt ? `Publié à ${timeOf(savedAt)}` : 'Publié';
  // Maquette admin-12 : l'échec dit aussi que rien n'est perdu.
  const detail = state === 'failed' ? 'Vos modifications sont conservées sur cet écran.' : '';

  const urgent = state === 'error' || state === 'failed';
  const announced = !visible ? '' : state === 'dirty' ? text.dirty(0) : state === 'saving' ? text.publishing : detail ? `${message}. ${detail}` : message;

  return (
    <>
      <div role="status" aria-live="polite" className="sr-only">{urgent ? '' : announced}</div>
      <div role="alert" className="sr-only">{urgent ? announced : ''}</div>
      {visible && (
        <>
          <div aria-hidden style={{ height: 'var(--savebar-h, 0px)' }} />
          <div
            ref={bar}
            aria-busy={busy || undefined}
            className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] shadow-lg backdrop-blur lg:left-[var(--sidebar-w,0px)]"
          >
            <div className="container mx-auto flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <p className={`text-sm ${state === 'failed' ? 'font-medium text-destructive' : 'text-foreground'}`}>
                {message}
                {state === 'error' && onFirstError && (
                  <>
                    {' · '}
                    <button type="button" onClick={onFirstError} className="font-medium text-primary-ink underline underline-offset-2">
                      Aller à la première
                    </button>
                  </>
                )}
                {state === 'saved' && siteUrl && (
                  <>
                    {' · '}
                    <a href={siteUrl} target="_blank" rel="noreferrer" className="font-medium text-primary-ink underline underline-offset-2">
                      Voir le site ↗<span className="sr-only"> (nouvel onglet)</span>
                    </a>
                  </>
                )}
                {detail && <span className="block font-normal text-muted-foreground">{detail}</span>}
              </p>
              {state !== 'saved' && (
                <div className="flex flex-wrap items-center gap-2">
                  {onCancel && (
                    <button type="button" onClick={onCancel} disabled={busy} className={secondary}>
                      Annuler
                    </button>
                  )}
                  {onPreview && (state === 'dirty' || state === 'saving') && (
                    <button type="button" onClick={onPreview} disabled={busy || previewBusy} aria-busy={previewBusy || undefined} className={secondary}>
                      {previewBusy ? 'Préparation de l’aperçu…' : previewOpen ? 'Rouvrir l’aperçu' : 'Aperçu'}
                      {!previewBusy && (
                        <>
                          <span aria-hidden>&nbsp;↗</span>
                          <span className="sr-only"> (nouvel onglet)</span>
                        </>
                      )}
                    </button>
                  )}
                  {/* UN seul bouton principal, dont seul le libellé change : le focus y reste pendant la
                      publication puis sur « Réessayer » (un bouton remplacé, ou `disabled`, le perd).
                      En erreurs : désactivé avec sa raison affichée à côté, jamais grisé muet. */}
                  <button
                    type="button"
                    onClick={() => { if (!busy) onPublish(); }}
                    aria-disabled={busy || undefined}
                    disabled={state === 'error'}
                    className={primary}
                  >
                    {state === 'failed' ? 'Réessayer' : busy ? text.publishing : text.publish}
                  </button>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
