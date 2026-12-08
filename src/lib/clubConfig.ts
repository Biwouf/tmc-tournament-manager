// Multi-tenant — PR6a : contrat de `club_settings.config` (MULTI_TENANT.md §6.1).
//
// Source unique du schéma, des défauts et de la lecture. Écrit pour être déplaçable tel quel
// dans un paquet partagé avec l'app `web/` (PR9) : aucun import React, aucun import Supabase.
//
// Trois règles non négociables (brief §5) :
//   1. Tout est optionnel, tout a un défaut. Un club fraîchement provisionné par la console a
//      `config = '{}'` — c'est le cas NOMINAL, pas un cas limite.
//   2. La lecture ne jette jamais. `safeParse` + fusion avec les défauts : une config
//      incomplète ou malformée doit rendre un BO fonctionnel, pas un écran blanc. La
//      validation stricte est pour l'ÉCRITURE (PR6b), pas pour la lecture.
//   3. Les clés inconnues sont TOLÉRÉES et préservées telles quelles (cf. `parseClubConfig`).
//
// Périmètre des groupes : `brand`, `home`, `contact` (PR6a), puis `social`, `partners`,
// `legal`, `settings` (PR6c) — le chrome du site vitrine —, et enfin `club`, `infra`,
// `pricing` (PR6d) — les trois pages de contenu. Les dix groupes du `web_site_brief.md` §5 y
// sont, et PR9 a de quoi rendre la vitrine : LE CONTRAT DE LA VITRINE EST CLOS.
//
// `posters` (PR7) est le onzième groupe, et il est D'UNE AUTRE NATURE : ces images ne sortent
// nulle part sur la vitrine, elles servent de fond aux affiches générées par le BO. Il est à
// part plutôt que glissé dans `brand` précisément pour que PR9 n'ait pas à ignorer deux clés
// au milieu de l'identité du club. Chaque ajout de groupe est resté ADDITIF, donc sans
// incrément de version.
//
// PR9-ter n'ajoute aucun groupe : elle pose une CLÉ SŒUR optionnelle à côté de chaque image
// RECADRÉE par la vitrine — `hero_image_focal` à côté de `hero_image` (cf. `focal` plus bas).
// Additif au même titre que les groupes ci-dessus : la clé image ne change pas de type, une clé
// sœur absente vaut le centre, et `CLUB_CONFIG_VERSION` reste donc à 1.

import { z } from 'zod';

/** Version de forme du JSONB. Incrémenter uniquement pour un changement non rétro-compatible. */
export const CLUB_CONFIG_VERSION = 1;

const text = z.string().catch('');
const optionalText = z.string().optional().catch(undefined);
/**
 * Un MONTANT, dans l'esprit de `text` et de `flag` — PR6d, `pricing.*` (§5.5).
 *
 * Absent ≠ zéro : un tarif que le club n'a pas renseigné n'est pas gratuit, et `0` s'afficherait
 * comme un prix. La clé est donc omise, et l'écriture l'omet elle aussi plutôt que d'écrire `0`
 * (`clubConfigWrite.ts`, `amountSchema`). Un `"120"` (chaîne) retombe sur `undefined` plutôt que
 * d'être coercé : la vitrine verrait sinon passer un type que le contrat ne décrit pas.
 */
const amount = z.number().optional().catch(undefined);

// ── Point d'intérêt d'une image — PR9-ter ────────────────────────────────────
/**
 * Le point d'intérêt d'une image RECADRÉE (`object-fit: cover`), en pourcentages. MÊME FORME
 * qu'`ActuFocalPoint` (`src/types.ts:143`), pour que `focalPointStyle` se réutilise tel quel.
 *
 * Posé en CLÉ SŒUR de la clé image — `hero_image` → `hero_image_focal` — plutôt qu'en
 * remplaçant `image: string` par un objet : l'ajout reste ADDITIF (pas de migration, pas
 * d'incrément de `CLUB_CONFIG_VERSION`), les clés existantes ne bougent pas, et une clé sœur
 * ABSENTE rend exactement le comportement d'avant — `50% 50%`, le centre.
 *
 * Seules les images RECADRÉES en portent une. Un logo est rendu en `contain` (il n'est jamais
 * coupé) et les fonds d'affiche de `posters` ne sortent pas sur la vitrine : ni l'un ni l'autre
 * n'a de clé sœur.
 */
export type ClubConfigFocalPoint = { x: number; y: number };

const percent = z.number().min(0).max(100);
const focalObject = z.object({ x: percent, y: percent });
/** Règle 2 : un focal malformé, incomplet ou hors bornes retombe sur `undefined` — donc sur le
 *  centre — et ne fait jamais échouer la lecture du groupe qui le porte. */
const focal = focalObject.optional().catch(undefined);
/**
 * La variante des LISTES DE SCALAIRES — `infra.clubhouse.images` est un `list<image>`, ses
 * entrées sont des chaînes et n'ont donc AUCUNE place pour une clé sœur. Le focal y vit dans un
 * TABLEAU PARALLÈLE, `images_focal`, indexé comme `images` : c'est exactement le patron
 * d'`actus.image_focal_points`. `null` tient la place d'une image sans point d'intérêt, pour
 * que les deux tableaux restent alignés — et le `.catch(null)` est posé sur l'ÉLÉMENT, sans
 * quoi une entrée malformée coûterait tout le tableau.
 */
const focalOrNull = focalObject.nullable().catch(null);

// ── brand.* — identité & marque (web_site_brief §5.1) ────────────────────────
const brandSchema = z.object({
  name: text,
  short_name: optionalText,
  sport: text,
  city: text,
  region: optionalText,
  /** Clé Storage ou URL publique. L'upload est PR6b, le rendu PR7-bis / PR9. */
  logo: optionalText,
  logo_inverse: optionalText,
  /**
   * W3 (onboarding Ten'Up, brief SAAS_11 §13.4), posées par `club-signup` seulement : l'original
   * Ten'Up quand le logo a été retouché, et les variantes PNG du retouché (`clean-1024`,
   * `maskable-512`…, URL publiques). Absentes pour la plupart des clubs (le CAC compris) ; non
   * éditables dans le panneau (Configuration › Identité les propose en bascule, `LogoVariantSwitch`).
   */
  logo_original: optionalText,
  logo_variants: z.record(z.string(), z.string()).optional().catch(undefined),
  /**
   * Les trois couleurs du thème — elles pilotent les tokens CSS du BO ET de la PWA
   * (`src/lib/theme.ts`). Défaut VIDE, volontairement : sans couleur principale, les deux
   * `index.css` gardent leurs valeurs plutôt que de recevoir une couleur de plateforme que
   * personne n'a arbitrée.
   *
   * Seule `color` est structurante : `color_secondary` et `color_accent` laissées vides sont
   * DÉRIVÉES d'elle. Les saisir sert aux clubs dont la charte impose ses propres teintes.
   */
  color: optionalText,
  color_secondary: optionalText,
  color_accent: optionalText,
  legal_form: optionalText,
  copyright: optionalText,
});

// SEO : publication automatique si du contenu existe ; deux surcharges facultatives.
const pageSeoFields = {
  published: z.boolean().catch(true).default(true),
  seo_title: optionalText,
  seo_description: optionalText,
};

// ── home.* — page d'accueil vitrine (web_site_brief §5.2) ────────────────────
const statSchema = z.object({ value: text, label: text });
const infraTeaserSchema = z.object({
  label: text,
  detail: optionalText,
  image: optionalText,
  image_focal: focal,
});

const homeSchema = z.object({
  ...pageSeoFields,
  hero_image: optionalText,
  hero_image_focal: focal,
  hero_eyebrow: optionalText,
  hero_title: text,
  hero_subtitle: text,
  stats: z.array(statSchema).catch([]),
  school_teaser_eyebrow: optionalText,
  school_teaser_title: optionalText,
  school_teaser_text: optionalText,
  school_teaser_cta: optionalText,
  school_teaser_image: optionalText,
  school_teaser_image_focal: focal,
  infra_teaser: z.array(infraTeaserSchema).catch([]),
  cta_title: optionalText,
  cta_text: optionalText,
  cta_button: optionalText,
});

// ── club.* — page « Le Club » (web_site_brief §5.3) ──────────────────────────
// Premiers OBJETS IMBRIQUÉS du contrat (`president`, `coach`) et premières LISTES DE SCALAIRES
// (`values`, `methods`, `levels`, `coach.credentials`). Ce sont bien ces formes-là que le JSONB
// porte et que PR9 lira : côté BO, l'état de formulaire reste plat et ne les connaît qu'aux
// deux points qui lisent et écrivent le JSONB (`clubConfigWrite.ts`).
const presidentSchema = z.object({
  name: text,
  role: text,
  photo: optionalText,
  photo_focal: focal,
  quote: text,
});

const coachSchema = z.object({
  name: text,
  role: text,
  credentials: z.array(text).catch([]),
  bio: text,
  photo: optionalText,
  photo_focal: focal,
});

const programSchema = z.object({
  name: text,
  age: optionalText,
  frequency: optionalText,
  description: optionalText,
  image: optionalText,
  image_focal: focal,
});

const boardMemberSchema = z.object({
  name: text,
  role: text,
  photo: optionalText,
  photo_focal: focal,
});

const clubSchema = z.object({
  ...pageSeoFields,
  page_title: optionalText,
  president: presidentSchema
    .catch(() => presidentSchema.parse({}))
    .default(() => presidentSchema.parse({})),
  values: z.array(text).catch([]),
  coach: coachSchema.catch(() => coachSchema.parse({})).default(() => coachSchema.parse({})),
  methods: z.array(text).catch([]),
  levels: z.array(text).catch([]),
  programs: z.array(programSchema).catch([]),
  board: z.array(boardMemberSchema).catch([]),
});

// ── infra.* — page « Infrastructures » (web_site_brief §5.4) ─────────────────
const courtSchema = z.object({
  count: text,
  label: text,
  detail: optionalText,
  image: optionalText,
  image_focal: focal,
});

const clubhouseSchema = z.object({
  title: optionalText,
  text: optionalText,
  /** Liste de scalaires, d'URL cette fois : `list<image>` et non `list<{ url }>`. */
  images: z.array(text).catch([]),
  /** PR9-ter — le tableau PARALLÈLE des points d'intérêt, aligné sur `images` (cf. `focalOrNull`).
   *  Plus court que `images` (ou absent) : les images sans focal sont simplement centrées. */
  images_focal: z.array(focalOrNull).catch([]),
});

const lockerRoomsSchema = z.object({
  title: optionalText,
  text: optionalText,
  image: optionalText,
  image_focal: focal,
});

const infraSchema = z.object({
  ...pageSeoFields,
  page_title: optionalText,
  courts: z.array(courtSchema).catch([]),
  clubhouse: clubhouseSchema
    .catch(() => clubhouseSchema.parse({}))
    .default(() => clubhouseSchema.parse({})),
  locker_rooms: lockerRoomsSchema
    .catch(() => lockerRoomsSchema.parse({}))
    .default(() => lockerRoomsSchema.parse({})),
});

// ── pricing.* — page « Tarifs » (web_site_brief §5.5) ────────────────────────
/**
 * ⚠️ DEUX champs `price`, DEUX types, et c'est VOULU (web_site_brief §5.5) :
 *   - `lessons[].price` et `membership[].price` sont des NOMBRES — la vitrine les met en forme
 *     elle-même (séparateur, devise) et peut les comparer ou les trier ;
 *   - `other_fees[].price` est du TEXTE, parce que l'unité y est variable : « 15€ / h », « 8€ ».
 * Ne pas « harmoniser » l'un sur l'autre.
 */
const lessonSchema = z.object({
  name: text,
  subtitle: optionalText,
  frequency: optionalText,
  price: amount,
  eligibility: optionalText,
});

const membershipSchema = z.object({ name: text, subtitle: optionalText, price: amount });

const otherFeeSchema = z.object({ label: text, price: text });

const pricingSchema = z.object({
  ...pageSeoFields,
  page_title: optionalText,
  season: optionalText,
  note: optionalText,
  lessons: z.array(lessonSchema).catch([]),
  membership: z.array(membershipSchema).catch([]),
  other_fees: z.array(otherFeeSchema).catch([]),
  cta_title: optionalText,
  cta_text: optionalText,
  cta_button: optionalText,
});

// ── contact.* — coordonnées (web_site_brief §5.6) ────────────────────────────
const openingHourSchema = z.object({ day: text, time: text });

const contactSchema = z.object({
  ...pageSeoFields,
  page_title: optionalText,
  address_street: optionalText,
  address_postal_code: optionalText,
  address_city: optionalText,
  phone: optionalText,
  email: optionalText,
  maps_url: optionalText,
  opening_hours: z.array(openingHourSchema).catch([]),
});

// ── social.* — réseaux sociaux (web_site_brief §5.7) ─────────────────────────
const socialSchema = z.object({
  facebook_url: optionalText,
  instagram_url: optionalText,
});

// ── partners — « Ils soutiennent le club » (web_site_brief §5.8) ─────────────
// Une LISTE À LA RACINE, et non un objet de champs : c'est la forme que décrit la spec et que
// PR9 lira. L'écriture la produit telle quelle (`clubConfigWrite.ts`, groupe `kind: 'list'`).
const partnerSchema = z.object({ logo: text, name: optionalText, url: optionalText });

// ── legal.* — mentions légales (web_site_brief §5.9) ─────────────────────────
const legalSchema = z.object({
  publication_director: optionalText,
  host_name: optionalText,
  host_address: optionalText,
});

// ── settings.* — drapeaux d'affichage (web_site_brief §5.10) ─────────────────
/**
 * Défaut POSITIF, à l'inverse de tout le reste du contrat où le défaut est vide : le brief
 * §5.10 veut qu'un club qui n'a rien configuré affiche ses blocs. Clé absente et clé à `true`
 * se lisent donc pareil — seul un `false` explicite masque, ce que l'écriture garantit en
 * enregistrant le booléen plutôt qu'en effaçant la clé.
 *
 * Nommé `flag` et non `bool` : c'est un drapeau d'affichage à défaut positif, pas un booléen
 * neutre. Un booléen dont le défaut serait `false` ne doit PAS réutiliser ce helper.
 */
const flag = z.boolean().catch(true).default(true);

const settingsSchema = z.object({
  search_indexing: flag,
  show_news: flag,
  show_events: flag,
  show_partners: flag,
  show_stats: flag,
});

// ── posters.* — fonds des affiches générées par le BO (PR7) ─────────────────
/**
 * Un fond d'affiche : une image et le NOM qui la désigne au moment de générer.
 *
 * Le nom n'est pas décoratif — c'est ce que lit l'admin dans le sélecteur quand le club a
 * cinq fonds. Les deux clés sont donc du `text` (et non `optionalText`) et l'écriture les
 * exige DANS l'entrée : un fond sans image ne sert à rien, un fond sans nom est impossible à
 * choisir. Même forme que `partners` ou `home.stats` — une liste d'objets.
 */
const posterBackgroundSchema = z.object({ name: text, image: text });
export type PosterBackground = z.infer<typeof posterBackgroundSchema>;

/**
 * Deux LISTES de fonds, deux écrans du back-office — PAS de la vitrine
 * (`ProgrammationImagePage` et `TeamMatchImagePreview`). Le seul groupe du contrat dans ce cas,
 * d'où sa place à part.
 *
 * PLUSIEURS fonds par affiche, et non un seul : un club a une affiche d'été, une de tournoi,
 * une de fin de saison, et choisit au moment de générer. La liste porte aussi la suppression,
 * sans une ligne de plus (le panneau retire l'entrée et l'objet Storage devenu orphelin).
 *
 * ⚠️ Liste VIDE = plus « pas de fond, on génère quand même » : la génération est **refusée**
 * côté écrans. C'est un revirement assumé par rapport au premier jet de PR7 — une affiche sur
 * aplat uni n'est pas un repli acceptable, c'est un brouillon qu'on diffuse par mégarde. Le
 * contrat, lui, ne change pas de règle : `[]` reste une valeur valide et la LECTURE ne jette
 * jamais ; c'est l'écran qui décide qu'on ne génère pas. Toujours aucun défaut pointant sur
 * `/tmcs_pentecote.png`, qui réinstallerait l'identité de CAC en dur dans le code.
 *
 * Le défaut d'un club self-serve (SaaS S7) n'est PAS un repli dans le rendu : c'est un vrai fond,
 * « Aux couleurs du club », dessiné dans le navigateur (`lib/clubPosterBackground.ts` : en-tête
 * avec logo ou initiales, titre et nom ; dégradé et lignes de court, donc pas un aplat), téléversé
 * comme un fond ajouté à la main et inscrit dans `team_match_backgrounds` par les premiers pas
 * (`lib/defaultPosterBackground.ts`), seulement si la liste est vide et jamais pour un club
 * `internal`. Une liste vide reste donc un refus de générer ; le club garde, supprime ou remplace
 * ce fond depuis « Configuration du site › Affiches ».
 *
 * ⚠️ Le fond n'est pas un décor : les textes des deux affiches sont écrits en position absolue
 * à des coordonnées FIGÉES. Les proportions attendues et les zones à laisser libres sont
 * portées par les specs d'écriture, qui les contrôlent avant l'upload.
 */
const postersSchema = z.object({
  tmc_backgrounds: z.array(posterBackgroundSchema).catch([]),
  team_match_backgrounds: z.array(posterBackgroundSchema).catch([]),
});

// ── videos.* — modèle de vidéo par défaut du club (bibliothèque de modèles, VT1) ─
/**
 * Un identifiant de modèle par sujet (`src/videoTemplates/registry.ts`), écrit par les sections
 * vidéo de /medias quand un ADMIN exporte ou publie avec un autre modèle que le défaut enregistré
 * (la RLS refuse l'écriture aux autres rôles : leur choix vaut pour la session). Un id inconnu ou
 * retiré du registre retombe sur le modèle par défaut du sujet à la lecture (`defaultTemplateFor`).
 * Pas une donnée de la vitrine ; lisible par `anon` comme le reste de `config`, rien de sensible.
 */
const videosSchema = z.object({
  defaults: z
    .object({ tournoi: optionalText, rencontres: optionalText, recap: optionalText })
    .catch(() => ({}))
    .default(() => ({})),
});

// ── onboarding.* — avancement des premiers pas d'un club self-serve (SaaS S5) ─
/**
 * État EXPLICITE, jamais déduit des données : une actu supprimée ne rouvre pas le parcours.
 * Ni la vitrine ni la PWA ne le lisent, et l'écran de configuration du site ne l'écrit pas :
 * seuls les premiers pas et la checklist du tableau de bord (`src/lib/firstSteps.ts`) l’écrivent.
 *
 * `config` étant lisible par `anon`, ce groupe l'est aussi : des identifiants d'étapes et deux
 * dates, rien de sensible (même raisonnement que `posters`, `20260909_club_settings_public_read`).
 */
const onboardingSchema = z.object({
  completed_steps: z.array(z.string()).catch([]),
  /** Étapes passées (« Passer cette étape », S6) : reportées, pas terminées ; S8 les reproposera. */
  skipped_steps: z.array(z.string()).catch([]),
  postponed_at: optionalText,
  finished_at: optionalText,
  /** Étapes terminées APRÈS avoir quitté le parcours, depuis la checklist (S8) : elles y restent, cochées. */
  resumed_steps: z.array(z.string()).catch([]),
  /** « Partager l'app » de la checklist (S8) : lien copié ou QR affiché. */
  app_shared_at: optionalText,
  /** Cartes confirmées sur l’ancien écran « Votre site en 3 vérifications » ; plus écrit depuis la PR B de SITE_AUTO_TENUP, gardé pour les données existantes. */
  site_reviewed: z.array(z.string()).catch([]),
  /** Proposition Ten'Up appliquée d'office (brief SITE_AUTO_TENUP) : une seule fois par club. */
  tenup_applied_at: optionalText,
});
export type OnboardingState = z.infer<typeof onboardingSchema>;

/**
 * Schéma de LECTURE. Chaque groupe a un défaut, donc `{}` est valide et rend l'arbre complet.
 * `.catch()` sur les feuilles : une clé au mauvais type retombe sur son défaut au lieu
 * d'invalider tout le groupe — c'est la règle 2 appliquée feuille par feuille. Une LISTE
 * retombe en revanche sur `[]` en bloc dès qu'une de ses entrées est malformée : la
 * granularité s'arrête au tableau. Acceptable en lecture ; c'est à la validation stricte de
 * PR6b de refuser l'entrée fautive à l'écriture plutôt que de laisser perdre la liste.
 */
export const clubConfigSchema = z.object({
  version: z.number().int().catch(CLUB_CONFIG_VERSION).default(CLUB_CONFIG_VERSION),
  brand: brandSchema.catch(() => brandSchema.parse({})).default(() => brandSchema.parse({})),
  home: homeSchema.catch(() => homeSchema.parse({})).default(() => homeSchema.parse({})),
  club: clubSchema.catch(() => clubSchema.parse({})).default(() => clubSchema.parse({})),
  infra: infraSchema.catch(() => infraSchema.parse({})).default(() => infraSchema.parse({})),
  pricing: pricingSchema
    .catch(() => pricingSchema.parse({}))
    .default(() => pricingSchema.parse({})),
  contact: contactSchema
    .catch(() => contactSchema.parse({}))
    .default(() => contactSchema.parse({})),
  social: socialSchema.catch(() => socialSchema.parse({})).default(() => socialSchema.parse({})),
  partners: z.array(partnerSchema).catch([]),
  legal: legalSchema.catch(() => legalSchema.parse({})).default(() => legalSchema.parse({})),
  settings: settingsSchema
    .catch(() => settingsSchema.parse({}))
    .default(() => settingsSchema.parse({})),
  posters: postersSchema
    .catch(() => postersSchema.parse({}))
    .default(() => postersSchema.parse({})),
  onboarding: onboardingSchema
    .catch(() => onboardingSchema.parse({}))
    .default(() => onboardingSchema.parse({})),
  videos: videosSchema.catch(() => videosSchema.parse({})).default(() => videosSchema.parse({})),
});

export type ClubConfig = z.infer<typeof clubConfigSchema>;

/** L'arbre par défaut — ce que rend un club dont `config = '{}'`. */
export function defaultClubConfig(): ClubConfig {
  return clubConfigSchema.parse({});
}

/**
 * Lit un `club_settings.config` brut. **Ne jette jamais** (règle 2).
 *
 * Les clés inconnues du schéma sont préservées à l'identique dans l'objet rendu : PR6b et PR9
 * ajouteront des groupes, et un BO en ancienne version ne doit pas les effacer en réécrivant
 * la ligne. C'est la contrepartie du périmètre restreint ci-dessus.
 */
export function parseClubConfig(raw: unknown): ClubConfig {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const result = clubConfigSchema.safeParse(source);
  const parsed = result.success ? result.data : defaultClubConfig();
  return { ...source, ...parsed } as ClubConfig;
}
