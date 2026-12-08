// Registre des modèles vidéo : la bibliothèque proposée aux clubs, tous sujets confondus. Ajouter un
// modèle = un dossier, une ligne ici (procédure : docs/specs/VIDEO_TEMPLATES.md §5). Import
// statique : le worker d'export et le lecteur retrouvent un modèle par son id sans attente.
import recapAffiche from './recap-affiche/index';
import recapBroadcast from './recap-broadcast/index';
import recapCourt from './recap-court/index';
import recapTableau from './recap-tableau/index';
import rencontresAffiche from './rencontres-affiche/index';
import rencontresBroadcast from './rencontres-broadcast/index';
import rencontresClassique from './rencontres-classique/index';
import rencontresCourt from './rencontres-court/index';
import tournoiClassique from './tournoi-classique/index';
import type { VideoDomain, VideoTemplate } from './types';

const TEMPLATES: VideoTemplate[] = [
  tournoiClassique, rencontresClassique, rencontresAffiche, rencontresCourt, rencontresBroadcast,
  // Récap du week-end (images et vidéo), en aperçu super-admin.
  recapAffiche, recapCourt, recapBroadcast, recapTableau,
] as VideoTemplate[];

/** Modèle d'un sujet quand le club n'en a pas choisi, ou que son choix n'existe plus. */
export const DEFAULT_TEMPLATE: Record<VideoDomain, string> = {
  tournoi: tournoiClassique.id,
  rencontres: rencontresClassique.id,
  // Tous les modèles du récap sont en `preview` : seul le super-admin voit le sujet.
  recap: recapAffiche.id,
};

/** Modèle par id, tous sujets confondus (worker d'export). */
export function templateById(id: string): VideoTemplate | undefined {
  return TEMPLATES.find((t) => t.id === id);
}

/** Modèle `id` du sujet, ou le modèle par défaut du sujet s'il est inconnu ou d'un autre sujet. */
export function getTemplate<D extends VideoDomain>(domain: D, id?: string | null): VideoTemplate<D> {
  const t = (id && TEMPLATES.find((x) => x.id === id && x.domain === domain)) || TEMPLATES.find((x) => x.id === DEFAULT_TEMPLATE[domain])!;
  return t as VideoTemplate<D>;
}

/** Modèle à présélectionner : le défaut enregistré par le club s'il existe et est proposé à ce
 *  visiteur (un modèle `preview` ne l'est qu'au super-admin), sinon le modèle par défaut du sujet. */
export function defaultTemplateFor(domain: VideoDomain, saved: string | null | undefined, { superAdmin = false } = {}): string {
  return listTemplates(domain, { superAdmin }).find((t) => t.id === saved)?.id ?? DEFAULT_TEMPLATE[domain];
}

/** Modèles proposés pour un sujet, dans l'ordre du registre ; `preview` pour le super-admin seul. */
export function listTemplates<D extends VideoDomain>(domain: D, { superAdmin = false } = {}): VideoTemplate<D>[] {
  return TEMPLATES.filter((t) => t.domain === domain && (t.status === 'live' || superAdmin)) as VideoTemplate<D>[];
}
