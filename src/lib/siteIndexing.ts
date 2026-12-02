// Brief fin d'onboarding — l'état « Google » du site d'un club self-serve, partagé par la checklist
// du tableau de bord et `SitePublication`, pour que les deux écrans disent la même chose.
// Le site est en ligne dès l'inscription (`noindex`) ; `site_published` ne fait qu'ouvrir
// l'indexation, qui n'a lieu que si le site est complet ET le référencement autorisé
// (`isReadyForIndexing`, shared/siteReadiness.mjs).
import type { ClubConfig } from './clubConfig';

export type IndexingStatus = 'link' | 'google' | 'opened-hidden';

/** `opened-hidden` : ouvert à Google, mais Google ne le montrera pas (manques ou référencement coupé). */
export function indexingStatus(published: boolean, gaps: string[], config: ClubConfig): IndexingStatus {
  if (!published) return 'link';
  return gaps.length || !config.settings.search_indexing ? 'opened-hidden' : 'google';
}

export const INDEXING_TITLE: Record<IndexingStatus, string> = {
  link: 'Visible par lien · pas encore sur Google',
  google: 'Visible sur Google',
  'opened-hidden': 'Ouvert à Google · pas encore visible',
};

/** Le référencement coupé dans « Affichage des sections » : Google ne montrera rien, ouvert ou non. */
export function indexingWarning(config: ClubConfig): string | null {
  return config.settings.search_indexing
    ? null
    : 'Le référencement est désactivé dans « Affichage des sections » : Google ne montrera pas votre site tant que vous ne l’autorisez pas.';
}
