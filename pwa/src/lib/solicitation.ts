// Brief accueil §2.5 C : une seule sollicitation visible, et une seule entrée par visite.
// Une visite va de l'ouverture de l'app jusqu'à 30 minutes d'inactivité. Logique pure, testée sous Node ;
// le hook `useSolicitationSlot` la branche sur le stockage local et les composants.

/** Ordre de priorité : 1 passe avant 7. */
export const SOLICITATION_PRIORITY = {
  /** Feuille ou relance déclenchée par une action de la personne. */
  action: 1,
  /** Invitation d'interview (échéance 48 h). */
  interview: 2,
  /** Carte de bienvenue (visiteur). */
  welcome: 3,
  /** Carte « Votre club en 3 missions » (gestionnaire). */
  missions: 4,
  /** Carte « Complète ton profil » (membre validé). */
  profile: 5,
  /** Bandeaux d'alertes (`LivePushBanner`, `CoursePushPrompt`). */
  alerts: 6,
  /** Bandeau d'installation. */
  install: 7,
} as const;
export type SolicitationKind = keyof typeof SOLICITATION_PRIORITY;

export const VISIT_IDLE_MS = 30 * 60 * 1000;

/** Numéro de visite et dernière activité. */
export type Visit = { n: number; last: number };
/** Sollicitation qui a pris l'entrée de la visite `visit` ; `null` : entrée libérée (après une activation). */
export type SlotOwner = { visit: number; kind: SolicitationKind | null };

/** Visite en cours, ou la suivante après 30 minutes sans activité. */
export function nextVisit(previous: Visit | null, now: number): Visit {
  if (!previous || !Number.isFinite(previous.n) || !Number.isFinite(previous.last)) return { n: 1, last: now };
  return now - previous.last > VISIT_IDLE_MS ? { n: previous.n + 1, last: now } : { n: previous.n, last: now };
}

/**
 * La sollicitation à afficher parmi celles qui le demandent (dans l'ordre d'arrivée), compte tenu de
 * celle qui a déjà pris l'entrée de cette visite : une sollicitation moins prioritaire attend la visite
 * suivante, une plus prioritaire la remplace. Jamais plus d'une.
 */
export function grantedSolicitation(wanting: SolicitationKind[], owner: SolicitationKind | null): SolicitationKind | null {
  let best: SolicitationKind | null = null;
  for (const kind of wanting) if (best === null || SOLICITATION_PRIORITY[kind] < SOLICITATION_PRIORITY[best]) best = kind;
  if (best === null) return null;
  if (owner !== null && SOLICITATION_PRIORITY[best] > SOLICITATION_PRIORITY[owner]) return null;
  return best;
}

/**
 * Le bandeau d'installation ne vient pas à la première visite : à partir de la deuxième, ou juste
 * après l'activation des alertes (entrée libérée dans cette visite).
 */
export const installAllowed = (visit: Visit, released: boolean) => visit.n >= 2 || released;
