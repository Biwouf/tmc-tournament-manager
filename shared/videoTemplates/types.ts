// Contrat de la bibliothèque de modèles vidéo (spec : docs/specs/VIDEO_TEMPLATES.md). Un modèle
// est un dossier de `src/videoTemplates/` dont l'`index.ts` exporte par défaut un `VideoTemplate`,
// inscrit dans `registry.ts`. Les entrées dépendent du SUJET (tournoi, rencontres), pas du modèle :
// tous les modèles d'un sujet lisent les mêmes données et les mêmes textes.
import type { TeamMatch } from '../../src/types';
import type { Ctx2D, FrameAssets } from './_kit/draw';
import type { AnimPalette } from './_kit/palette';
import type { AnimOpponent } from './_kit/rencontres';

export type VideoDomain = 'tournoi' | 'rencontres' | 'recap';
/** `story` 1080 × 1920, `carre` 1080 × 1080, `feed` 1080 × 1350 (publication 4:5 Instagram / Facebook). */
export type VideoFormat = 'story' | 'carre' | 'feed';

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

/** Résultat du club sur une rencontre : victoire, défaite, nul. */
export type RecapResult = 'V' | 'D' | 'N';

/** Une rencontre terminée du récap du week-end (calculée par `teamMatches/recap/weekendRecap.ts`). */
export type RecapRow = {
  id: string;
  /** Jour local YYYY-MM-DD. */
  date: string;
  /** « ÉQUIPE 2 » et « 2 ». */
  team: string;
  teamNo: string;
  /** Catégorie courte : « Seniors H », « +35 ans F ». */
  cat: string;
  /** Division de l'équipe (« Pré-nationale »), vide si inconnue. */
  division: string;
  comp: string;
  opp: AnimOpponent;
  /** Nom complet de l'adversaire en majuscules, jamais tronqué (texte auto-ajusté). */
  oppFull: string;
  /** URL du logo du club adverse, `null` sans logo : repli typographique, jamais d'initiales. */
  oppLogo: string | null;
  home: boolean;
  /** Score toujours lu côté club : « points du club – points de l'adversaire ». */
  scoreClub: number;
  scoreOpp: number;
  result: RecapResult;
  wo: boolean;
  /** Stade de phase finale en majuscules, `null` en poule. */
  stage: string | null;
};

/** Récap : toutes les rencontres terminées ; `page` (0…) limite la timeline à une image du carrousel. */
export type RecapInput = { rows: RecapRow[]; page?: number };

export type RecapTexts = {
  /** Nom du club en majuscules. */
  kicker: string;
  /** « RÉSULTATS DU WEEK-END » */
  title: string;
  /** « 5 – 6 DÉCEMBRE » */
  dateLabel: string;
};

/** Données d'un sujet. `TeamMatch.compo` est chargée par l'appelant quand l'option est active. */
export type VideoInput = {
  tournoi: { matches: ProgrammeMatch[]; homeClub: string | null };
  rencontres: { matches: TeamMatch[] };
  recap: RecapInput;
};
export type VideoTexts = { tournoi: TournoiTexts; rencontres: RencontresTexts; recap: RecapTexts };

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
  /** Instant de l'image fixe (vignette, aperçu sans animation, image téléchargée). */
  posterTime(tl: Tl): number;
  /**
   * Images fixes (catalogue d'images, sujet `recap`) : une timeline par image du carrousel, chacune
   * dessinée par `render` à son `posterTime`. Absent : le modèle ne propose que la vidéo.
   */
  buildStills?(input: VideoInput[D], o: BuildOptions): Tl[];
  /** Avertissements à afficher sous l'aperçu (ex. récap qui déborde). */
  warnings?(tl: Tl, o: BuildOptions): string[];
  /** Dessine l'instant `T`. Pur et sans DOM : tourne aussi dans le worker d'export. */
  render(g: Ctx2D, tl: Tl, T: number, pal: AnimPalette, texts: VideoTexts[D], assets: FrameAssets): void;
}
