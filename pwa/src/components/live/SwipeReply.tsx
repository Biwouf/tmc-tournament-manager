import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

/** Distance (px) à partir de laquelle relâcher déclenche la réponse. */
export const SWIPE_REPLY_THRESHOLD = 56;
const MAX_OFFSET = 84;

/**
 * Publication du fil qu'on glisse vers la droite pour y répondre (doigt ou stylet ; la souris
 * passe par le bouton « Répondre »). Le défilement vertical reste au navigateur (`pan-y`).
 *
 * iOS ne respecte pas `pan-y` à lui seul : dès que le doigt dérive vers le bas, Safari fait
 * défiler la page et envoie `pointercancel`, ce qui annule le glissement. Un `touchmove` non
 * passif bloque donc le défilement dès que le geste part vers la droite (même méthode que le
 * tirer-pour-actualiser).
 */
export default function SwipeReply({
  enabled,
  onReply,
  id,
  className,
  children,
}: {
  enabled: boolean;
  onReply: () => void;
  id: string;
  className: string;
  children: ReactNode;
}) {
  const [offset, setOffset] = useState(0);
  const start = useRef<{ x: number; y: number; pointer: number } | null>(null);
  const horizontal = useRef(false);
  const armed = useRef(false);
  // Un glissement ne doit pas ouvrir la photo ni toucher une réaction au relâcher.
  const swiped = useRef(false);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onTouchMove = (e: TouchEvent) => {
      const from = start.current;
      const touch = e.touches[0];
      if (!from || !touch || !e.cancelable) return;
      const dx = touch.clientX - from.x;
      const dy = touch.clientY - from.y;
      // Seuil 2:1 avant verrouillage : un défilement vertical qui part de travers reste libre.
      if (horizontal.current || (dx > 0 && dx > Math.abs(dy) * 2)) e.preventDefault();
    };
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => el.removeEventListener('touchmove', onTouchMove);
  }, []);
  function reset() {
    start.current = null;
    horizontal.current = false;
    armed.current = false;
    setOffset(0);
  }
  return (
    <article
      ref={ref}
      id={id}
      className={`${className}${enabled ? ' swipe-reply' : ''}`}
      onPointerDown={(e) => {
        if (!enabled || e.pointerType === 'mouse' || !e.isPrimary) return;
        swiped.current = false;
        start.current = { x: e.clientX, y: e.clientY, pointer: e.pointerId };
      }}
      onPointerMove={(e) => {
        const from = start.current;
        if (!from || from.pointer !== e.pointerId) return;
        const dx = e.clientX - from.x;
        const dy = e.clientY - from.y;
        if (!horizontal.current) {
          if (Math.abs(dy) > 10) return reset();
          if (dx < 10 || dx < Math.abs(dy) * 1.5) return;
          horizontal.current = true;
          swiped.current = true;
          // Garde le geste même si le doigt sort de la publication ; facultatif.
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            /* pointeur déjà relâché */
          }
        }
        const next = Math.max(0, Math.min(MAX_OFFSET, dx * 0.7));
        if (next >= SWIPE_REPLY_THRESHOLD && !armed.current) {
          armed.current = true;
          navigator.vibrate?.(8);
        } else if (next < SWIPE_REPLY_THRESHOLD) armed.current = false;
        setOffset(next);
      }}
      onPointerUp={() => {
        if (armed.current) onReply();
        reset();
      }}
      onPointerCancel={reset}
      onClickCapture={(e) => {
        if (!swiped.current) return;
        swiped.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
      style={
        offset
          ? ({ '--swipe': `${offset}px`, '--swipe-progress': Math.min(1, offset / SWIPE_REPLY_THRESHOLD) } as CSSProperties)
          : undefined
      }
      data-swiping={offset ? (offset >= SWIPE_REPLY_THRESHOLD ? 'armed' : 'true') : undefined}
    >
      {enabled && (
        <span className="swipe-hint" aria-hidden="true">
          ↩
        </span>
      )}
      <div className="swipe-content">{children}</div>
    </article>
  );
}
