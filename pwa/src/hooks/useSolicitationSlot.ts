import { useEffect, useId, useSyncExternalStore } from 'react';
import {
  grantedSolicitation, installAllowed, nextVisit,
  type SlotOwner, type SolicitationKind, type Visit,
} from '../lib/solicitation';

// Brief accueil §2.5 C : une seule sollicitation visible (bienvenue, missions, profil, alertes,
// installation, invitation d'interview), et une seule entrée par visite. Mémoire : stockage local
// (`fl:visit`, `fl:slot`), sans donnée personnelle.
const VISIT_KEY = 'fl:visit';
const SLOT_KEY = 'fl:slot';
const ACTIVITY_THROTTLE_MS = 60 * 1000;

function read<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null; } catch { return null; }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* best effort */ }
}

// Demandes des composants montés, dans l'ordre d'arrivée.
const requests = new Map<string, SolicitationKind>();
const listeners = new Set<() => void>();
let version = 0;
let visit: Visit | null = null;
let lastTouch = 0;
const notify = () => { version += 1; listeners.forEach((listener) => listener()); };

/** Activité : prolonge la visite ; après 30 minutes d'inactivité, une nouvelle commence. */
function touch(force = false) {
  const now = Date.now();
  if (!force && visit && now - lastTouch < ACTIVITY_THROTTLE_MS) return;
  lastTouch = now;
  const next = nextVisit(read<Visit>(VISIT_KEY), now);
  const changed = next.n !== visit?.n;
  visit = next;
  write(VISIT_KEY, next);
  if (changed) notify();
}

function currentOwner(): SlotOwner | null {
  const owner = read<SlotOwner>(SLOT_KEY);
  return owner && visit && owner.visit === visit.n ? owner : null;
}

if (typeof window !== 'undefined') {
  touch(true);
  window.addEventListener('pointerdown', () => touch(), { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') touch(true); });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** La sollicitation qui a l'entrée en ce moment, ou null. */
function granted(): SolicitationKind | null {
  if (!visit) touch(true);
  const owner = currentOwner();
  const released = owner !== null && owner.kind === null;
  const wanting = [...requests.values()].filter((kind) => kind !== 'install' || installAllowed(visit!, released));
  return grantedSolicitation(wanting, owner?.kind ?? null);
}

/**
 * Libère l'entrée de la visite : après l'activation des alertes, le bandeau d'installation peut
 * suivre dans la même visite.
 */
export function releaseSolicitationSlot() {
  touch(true);
  write(SLOT_KEY, { visit: visit!.n, kind: null } satisfies SlotOwner);
  notify();
}

/**
 * `wants` : le composant a quelque chose à montrer. Renvoie vrai s'il peut l'afficher maintenant.
 * Un seul composant obtient l'entrée, le plus prioritaire, puis le premier arrivé.
 */
export function useSolicitationSlot(kind: SolicitationKind, wants: boolean): boolean {
  const id = useId();
  useEffect(() => {
    if (!wants) return;
    requests.set(id, kind);
    notify();
    return () => { requests.delete(id); notify(); };
  }, [id, kind, wants]);
  useSyncExternalStore(subscribe, () => version, () => version);
  const first = [...requests.entries()].find(([, k]) => k === kind)?.[0];
  const mine = wants && requests.has(id) && first === id && granted() === kind;
  useEffect(() => {
    if (!mine || !visit) return;
    const owner = currentOwner();
    if (owner?.kind !== kind) write(SLOT_KEY, { visit: visit.n, kind } satisfies SlotOwner);
  }, [mine, kind]);
  return mine;
}
