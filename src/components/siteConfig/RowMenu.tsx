// Menu ⋯ d'une ligne (brief admin du site, D5) — partagé par la liste des partenaires (PR2) et les
// tableaux de tarifs (PR3). Clavier (APG « menu button ») : Entrée / Espace ouvre et place le focus
// sur la première action, ↑ / ↓ / Début / Fin passent d'une action à l'autre, Échap referme et rend
// le focus au bouton.
import { useEffect, useId, useRef, useState } from 'react';

export type RowMenuItem = { label: string; onSelect: () => void; destructive?: boolean };

export default function RowMenu({
  label,
  items,
  triggerProps,
}: {
  /** Nom accessible du bouton : « Actions — « Loisir » ». */
  label: string;
  items: RowMenuItem[];
  /** Attributs de repérage posés sur le bouton (`data-focus`, `data-row-menu`). */
  triggerProps?: Record<`data-${string}`, string | number>;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuItems = () => [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];

  useEffect(() => {
    if (open) menuItems()[0]?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (!open) return;
    if (event.key === 'Escape') {
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
      return;
    }
    const all = menuItems();
    const current = all.indexOf(document.activeElement as HTMLElement);
    const next =
      event.key === 'ArrowDown' ? (current + 1) % all.length
        : event.key === 'ArrowUp' ? (current - 1 + all.length) % all.length
          : event.key === 'Home' ? 0
            : event.key === 'End' ? all.length - 1
              : null;
    if (next === null) return;
    event.preventDefault();
    all[next]?.focus();
  };

  return (
    <div
      ref={wrapper}
      className="relative"
      onKeyDown={onKeyDown}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        {...triggerProps}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((v) => !v)}
        className="flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground lg:h-10 lg:w-10"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      {open && (
        <div ref={menu} id={id} role="menu" className="absolute right-0 z-30 mt-1 min-w-48 overflow-hidden rounded-lg border border-border bg-card py-1 shadow-lg">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
              className={`block min-h-11 w-full px-4 text-left text-sm font-medium transition sm:min-h-9 ${
                item.destructive ? 'text-destructive hover:bg-destructive/10' : 'text-foreground hover:bg-muted'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
