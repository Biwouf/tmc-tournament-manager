// Fenêtre de confirmation accessible (motif APG « Dialog (Modal) ») — brief admin du site, D7.
//
// Réservée à ce qui ne se défait pas (« Quitter sans publier ? ») : le reste s'annule par un
// toast. Focus posé sur le bouton d'annulation (le choix sûr), piégé dans la fenêtre, Échap et
// clic sur le voile = annuler, focus rendu à l'élément d'origine à la fermeture.
//
// Le clavier est écouté en CAPTURE sur `window` et ne va pas plus loin : ouverte depuis le tiroir
// mobile (qui écoute Échap sur `document`), Échap ne ferme que la fenêtre. La page derrière ne
// défile pas pendant l'ouverture.
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function ConfirmDialog({
  title,
  description,
  confirmLabel,
  cancelLabel = 'Annuler',
  destructive = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const titleId = useId();
  const descriptionId = useId();
  const box = useRef<HTMLDivElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const cancel = useRef(onCancel);
  useEffect(() => { cancel.current = onCancel; });

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    cancelButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        cancel.current();
        return;
      }
      if (event.key !== 'Tab' || !box.current) return;
      event.stopPropagation();
      const items = Array.from(box.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !box.current.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !box.current.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey, true);
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={(event) => { if (event.target === event.currentTarget) onCancel(); }}
    >
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        className="w-full max-w-md rounded-2xl border bg-card p-6 text-card-foreground shadow-xl"
      >
        <h2 id={titleId} className="mb-2 text-lg font-semibold">{title}</h2>
        {description && <p id={descriptionId} className="text-sm text-muted-foreground">{description}</p>}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onConfirm}
            className={`inline-flex min-h-10 items-center rounded-lg border px-4 text-sm font-medium transition ${
              destructive ? 'border-destructive/40 text-destructive hover:bg-destructive/10' : 'border-border hover:bg-muted'
            }`}
          >
            {confirmLabel}
          </button>
          <button
            ref={cancelButton}
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition hover:opacity-90"
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
