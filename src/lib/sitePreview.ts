// Aperçu éphémère signé du site vitrine (brief admin du site, PR4, §8 option B).
//
// Le BO dépose un brouillon (`create_site_preview`) et ouvre le vrai site avec `?preview=JETON` ;
// le site pose un cookie de 30 min et affiche le brouillon avec un bandeau « APERÇU ».
import { supabase } from './supabase';

let available: Promise<boolean> | null = null;

/**
 * Vrai quand la migration `site_previews` est appliquée. Ordre de déploiement : migration → site
 * → BO ; sans la fonction (PostgREST `PGRST202`), le bouton « Aperçu » reste masqué. Sonde sans
 * effet : un jeton vide ne lit rien. Seul un succès est mémorisé : après le déploiement de la
 * migration, l'écran suivant affiche le bouton sans recharger le BO.
 */
export function sitePreviewAvailable(): Promise<boolean> {
  available ??= Promise.resolve(supabase.rpc('read_site_preview', { p_token: '', p_club_id: null })).then(
    ({ error }) => {
      if (error) available = null;
      return !error;
    },
    () => {
      available = null;
      return false;
    },
  );
  return available;
}

/** Dépose le brouillon et renvoie le jeton (valable 30 min). */
export async function createSitePreview(clubId: string, config: Record<string, unknown>): Promise<string> {
  const { data, error } = await supabase.rpc('create_site_preview', { p_club_id: clubId, p_config: config });
  if (error) throw new Error(error.message);
  if (typeof data !== 'string' || !data) throw new Error('jeton d’aperçu manquant');
  return data;
}

/** Adresse de l'aperçu sur le site du club ; le site retire le jeton de l'adresse aussitôt. */
export function previewUrlFor(siteUrl: string, sitePath: string, token: string): string {
  return `${siteUrl.replace(/\/+$/, '')}${sitePath}?preview=${encodeURIComponent(token)}`;
}

/** Durée de validité d'un aperçu, fixée par `create_site_preview`. */
export const PREVIEW_TTL_MS = 30 * 60 * 1000;
