// Messages brefs du BO (brief admin du site, D5) : « Partenaire « X » retiré · Annuler ».
//
// On annule plutôt que de confirmer : l'action est réversible tant qu'on n'a pas publié. Le
// message reste 8 s, et ce délai est SUSPENDU tant que la souris (pas le toucher) ou le focus
// est dessus (WCAG 2.2.1) — le temps d'atteindre « Annuler » au clavier. Échap le ferme. Trois
// messages au plus : au-delà,
// le plus ancien part. La région `role="status"` est toujours montée et ne prend jamais le focus
// (WCAG 4.1.3).
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { TOAST_DURATION_MS, TOAST_MAX, ToastContext, type ToastOptions } from './useToast';

type ToastItem = ToastOptions & { id: number };

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);
  const show = useCallback((options: ToastOptions) => {
    const id = nextId.current++;
    setToasts((prev) => [...prev, { ...options, id }].slice(-TOAST_MAX));
    return id;
  }, []);
  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        role="status"
        aria-live="polite"
        // Au-dessus de la barre d'enregistrement fixe, quelle que soit sa hauteur (elle passe
        // sur deux lignes en mobile) : `SaveBar` publie `--savebar-h` tant qu'elle est visible.
        style={{ bottom: 'calc(var(--savebar-h, 0px) + 1rem + env(safe-area-inset-bottom))' }}
        className="pointer-events-none fixed inset-x-4 z-50 flex flex-col items-center gap-2 sm:left-auto sm:right-6 sm:items-end"
      >
        {toasts.map((toast) => (
          <Toast key={toast.id} toast={toast} onDone={() => dismiss(toast.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function Toast({ toast, onDone }: { toast: ToastItem; onDone: () => void }) {
  const [paused, setPaused] = useState(false);
  const hovered = useRef(false);
  const focused = useRef(false);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });

  useEffect(() => {
    if (paused) return;
    // Repart de la durée complète après une pause : plus simple, et jamais plus court qu'annoncé.
    const timer = setTimeout(() => done.current(), toast.duration ?? TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [paused, toast.duration]);

  const sync = () => setPaused(hovered.current || focused.current);

  return (
    <div
      // Pause à la SOURIS seulement : un toucher émet `pointerenter` sans `pointerleave` avant le
      // prochain toucher ailleurs, et figerait le message (même règle que la PWA, `AccountToast`).
      onPointerEnter={(event) => { if (event.pointerType !== 'mouse') return; hovered.current = true; sync(); }}
      onPointerLeave={(event) => { if (event.pointerType !== 'mouse') return; hovered.current = false; sync(); }}
      onKeyDown={(event) => { if (event.key === 'Escape') onDone(); }}
      onFocus={() => { focused.current = true; sync(); }}
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        focused.current = false;
        sync();
      }}
      className="pointer-events-auto flex max-w-md items-center gap-3 rounded-xl border border-border bg-foreground px-4 py-3 text-sm text-background shadow-lg"
    >
      <span>{toast.message}</span>
      {toast.actionLabel && toast.onAction && (
        <button
          type="button"
          onClick={() => { toast.onAction?.(); onDone(); }}
          className="min-h-11 shrink-0 px-2 font-semibold underline underline-offset-2 sm:min-h-6"
        >
          {toast.actionLabel}
        </button>
      )}
      <button type="button" onClick={onDone} aria-label="Fermer le message" className="min-h-11 min-w-11 shrink-0 opacity-70 hover:opacity-100 sm:min-h-6 sm:min-w-6">
        ×
      </button>
    </div>
  );
}
