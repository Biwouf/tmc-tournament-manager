// Contrat de la bibliothèque de modèles vidéo (spec : docs/specs/VIDEO_TEMPLATES.md). Un modèle
// est un dossier de `src/videoTemplates/` dont l'`index.ts` exporte par défaut un `VideoTemplate`,
// inscrit dans `registry.ts`. Les entrées dépendent du SUJET (tournoi, rencontres), pas du modèle :
// tous les modèles d'un sujet lisent les mêmes données et les mêmes textes.
import type { TeamMatch } from '../types';
import type { Ctx2D, FrameAssets } from './_kit/draw';
import type { AnimPalette } from './_kit/palette';

export type VideoDomain = 'tournoi' | 'rencontres';
export type VideoFormat = 'story' | 'carre';

/** Ce que le moteur et le lecteur lisent d'une timeline ; le reste appartient au modèle. */
export type BaseTimeline = { W: number; H: number; total: number };

/** Sous-ensemble du `Match` de `/medias` dont l'animation du programme a besoin. */
export type ProgrammeMatch = {
  heure: string;
  type_tournoi: string;
  j1_prenom: string;
  j1_nom: string;
  j1_classement: string;
  j1_club: string;
  j2_prenom: string;
  j2_nom: string;
  j2_classement: string;
  j2_club: string;
};

export type TournoiTexts = { title: string; kicker: string; datePrefix: string; dateLabel: string };

export type RencontresTexts = {
  /** Surtitre : nom du club en majuscules. */
  kicker: string;
  title: string;
  /** Nom posé dans le bloc du club sur chaque carte : la ville, en majuscules. */
  homeName: string;
};

/** Données d'un sujet. `TeamMatch.compo` est chargée par l'appelant quand l'option est active. */
export type VideoInput = {
  tournoi: { matches: ProgrammeMatch[]; homeClub: string | null };
  rencontres: { matches: TeamMatch[] };
};
export type VideoTexts = { tournoi: TournoiTexts; rencontres: RencontresTexts };

/** Réglages d'une vidéo. Un modèle ignore ceux qu'il ne propose pas (`formats`, `compo`). */
export type BuildOptions = { format: VideoFormat; compo: boolean; partners: number };

export interface VideoTemplate<D extends VideoDomain = VideoDomain, Tl extends BaseTimeline = BaseTimeline> {
  /** Identifiant stable : il sert de clé en base (défaut du club), ne jamais le changer. */
  id: string;
  domain: D;
  label: string;
  description?: string;
  /** `preview` : visible du seul super-admin, pour essayer un modèle sur les données d'un club. */
  status: 'live' | 'preview';
  /** Formats proposés, le premier par défaut. */
  formats: VideoFormat[];
  /** Le modèle sait montrer la compo de chaque rencontre (sujet `rencontres`). */
  compo: boolean;
  buildTimeline(input: VideoInput[D], o: BuildOptions): Tl;
  /** Stories Facebook de `maxSeconds` au plus, chacune une timeline complète. */
  buildStoryParts(input: VideoInput[D], maxSeconds: number, o: BuildOptions): Tl[];
  /** Instant de l'image fixe (vignette, aperçu sans animation). */
  posterTime(tl: Tl): number;
  /** Avertissements à afficher sous l'aperçu (ex. récap qui déborde). */
  warnings?(tl: Tl, o: BuildOptions): string[];
  /** Dessine l'instant `T`. Pur et sans DOM : tourne aussi dans le worker d'export. */
  render(g: Ctx2D, tl: Tl, T: number, pal: AnimPalette, texts: VideoTexts[D], assets: FrameAssets): void;
}
