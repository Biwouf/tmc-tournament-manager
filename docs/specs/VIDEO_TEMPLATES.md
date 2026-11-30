# Bibliothèque de modèles vidéo

> Statut : **spec, rien de livré** (30/11/2026). Module concerné : section « Visuels » du BO
> (`/medias`, types Tournoi et Matchs par équipe) et premiers pas (`AffichesStep`).
> Specs liées : `GEN_PROG.md` (affiches et stories actuelles), `MULTI_TENANT.md` §6.1 (config club).

## 1. Objectif

Aujourd'hui, chaque sujet n'a **qu'un seul modèle de vidéo**, écrit en dur :

| Sujet | Code actuel | Variantes |
|---|---|---|
| Tournoi (programme du jour) | `src/components/programmeAnimation/` | story / carré |
| Matchs par équipe (prochaines rencontres) | `src/components/rencontresAnimation/` | avec / sans compo |

On veut une **bibliothèque** : plusieurs modèles par sujet, parmi lesquels l'utilisateur choisit le
rendu au moment de générer. L'équipe feelike ajoute de nouveaux modèles au fil du temps.

## 2. Décisions (30/11/2026)

| # | Décision | Conséquence |
|---|---|---|
| V-D1 | **Un modèle s'ajoute par le code** : un dossier dans le dépôt, une PR, un déploiement. Pas d'upload de code ni de format déclaratif à l'exécution. | Toute la liberté du Canvas 2D reste disponible (impacts, effet derby, grain…). Un nouveau modèle naît, comme les deux premiers, d'une skill Claude portée en code. |
| V-D2 | **Tous les clubs voient toute la bibliothèque.** Pas de filtrage par club ni par offre. | Pas de table de catalogue : le registre de code fait foi. Le seul filtre est le statut du modèle (`preview` réservé au super-admin, cf. §4.2). |
| V-D3 | **Le choix est mémorisé comme défaut du club**, un défaut par sujet, et reste modifiable à chaque génération. | Nouvelle clé additive `config.videos` dans `club_settings.config`, sans migration (cf. §6). |
| V-D4 | **Les vidéos d'abord.** Les affiches fixes (JPEG) restent hors périmètre. | Le contrat est nommé et rangé pour pouvoir accueillir plus tard des modèles d'affiche, sans rien prévoir de plus aujourd'hui. |

Les variantes d'un modèle (story ou carré, avec ou sans compo) sont des **options de ce modèle**, pas
des modèles distincts.

## 3. Ce qui existe et ce qui bloque

Le moteur d'export est déjà commun. `encodeAnimation` (dans un worker, avec un repli sur le thread
principal) dessine chaque image dans un OffscreenCanvas, l'encode en H.264 et produit le MP4. Ce qui
empêche d'avoir plusieurs modèles :

1. **Le choix de la scène est codé en dur.** `ExportJob` est une union `kind: 'programme' | 'rencontres'`
   et `encodeAnimation` fait `if (job.kind === 'rencontres') … else …`. Chaque nouveau modèle
   obligerait à toucher au moteur.
2. **Les primitives de dessin vivent dans un modèle.** Calques, textes, ombres, court, grain et easings
   sont exportés par `programmeAnimation/renderFrame.ts` et `timeline.ts`, que la story des
   rencontres importe déjà. Un troisième modèle dépendrait du code d'un autre.
3. **L'interface et le pilotage de l'export sont dupliqués.** `ProgrammeAnimationSection` contient sa
   propre logique d'export, tandis que `useRencontresVideo` sert à la fois `/medias` et les premiers pas.

## 4. Architecture

### 4.1 Arborescence cible

```
src/videoTemplates/
  types.ts              contrat VideoTemplate, données par sujet, BaseTimeline
  registry.ts           id → import() paresseux, liste par sujet
  _kit/                 primitives partagées (ex-exports de programmeAnimation)
    draw.ts             calques, ombres, rr/fillRR/clip, textLine, ellipsize, grain, court…
    motion.ts           clamp, Easing, M, decay, BEAT
    fonts.ts            polices embarquées (ex-programmeAnimation/fonts.ts)
    palette.ts          animationPalette (ex-programmeAnimation/palette.ts)
    storyParts.ts       splitStoryParts, STORY_MAX_SECONDS
  tournoi-classique/    l'animation actuelle du programme
    index.ts            l'objet VideoTemplate
    timeline.ts
    renderFrame.ts
  rencontres-classique/ la story actuelle des rencontres
    index.ts
    timeline.ts
    renderFrame.ts
src/components/videoExport/
  encodeAnimation.ts    moteur générique (ex-programmeAnimation)
  exportWorker.ts
  exportMp4.ts
  bitmaps.ts
  storyPublish.ts
  useVideoExport.ts     hook générique (ex-useRencontresVideo + logique de ProgrammeAnimationSection)
  VideoTemplatePicker.tsx
```

Les dossiers `programmeAnimation/` et `rencontresAnimation/` disparaissent. Leurs sections
(`ProgrammeAnimationSection`, `RencontresAnimationSection`) deviennent de fines enveloppes
propres à chaque sujet : elles préparent les données et les textes, puis délèguent au hook et au
sélecteur.

### 4.2 Le contrat

```ts
type VideoDomain = 'tournoi' | 'rencontres';
type VideoFormat = 'story' | 'carre';

/** Ce que tout modèle doit exposer pour le moteur et le lecteur. */
type BaseTimeline = { W: number; H: number; total: number };

/** Entrées d'un sujet : identiques pour tous les modèles de ce sujet. */
type VideoInput = {
  tournoi:    { matches: ProgrammeMatch[]; homeClub: string | null; texts: AnimationTexts };
  rencontres: { matches: TeamMatch[]; texts: RencontresTexts };
};

type VideoTemplate<D extends VideoDomain = VideoDomain, Tl extends BaseTimeline = BaseTimeline> = {
  id: string;                      // 'tournoi-classique' — stable, sert de clé en base
  domain: D;
  label: string;                   // « Classique »
  description?: string;
  status: 'live' | 'preview';      // preview : visible du super-admin seulement
  formats: VideoFormat[];          // formats proposés
  options?: { compo?: boolean };   // options proposées dans l'interface
  /** Instant de l'image fixe utilisée comme vignette dans le sélecteur. */
  posterTime: (tl: Tl) => number;
  buildTimeline(input: VideoInput[D], o: { format: VideoFormat; compo?: boolean; partners: number }): Tl;
  /** Découpage en stories Facebook de `maxSeconds` au plus. */
  buildStoryParts(input: VideoInput[D], maxSeconds: number, o: { compo?: boolean; partners: number }): Tl[];
  render(g: Ctx2D, tl: Tl, T: number, ctx: { pal: AnimPalette; texts: VideoInput[D]['texts']; assets: FrameAssets }): void;
};
```

Règles :

- **`render` et `buildTimeline` sont purs** : aucun accès au DOM, à React ou à Supabase, parce qu'ils
  tournent dans le worker. C'est déjà le cas des deux modèles actuels.
- **Une timeline est clonable** (`structuredClone`), puisqu'elle est envoyée telle quelle au worker.
- **Un modèle n'importe que `_kit/` et ses propres fichiers**, jamais un autre modèle. Le kit s'enrichit
  quand deux modèles ont besoin de la même primitive.
- **L'`id` ne change jamais.** Il est stocké comme défaut du club (§6) ; un modèle renommé garde son id.
  Un modèle retiré du registre fait retomber les clubs concernés sur le modèle par défaut du sujet.
- Les polices propres à un modèle sont déclarées dans le kit (`fonts.ts`) et chargées par le lecteur
  comme par le worker. Il n'y a pas de police par modèle tant qu'aucun n'en a besoin.

### 4.3 Le registre

```ts
// registry.ts
const LOADERS = {
  'tournoi-classique':    () => import('./tournoi-classique'),
  'rencontres-classique': () => import('./rencontres-classique'),
} satisfies Record<string, () => Promise<{ default: VideoTemplate }>>;

export const DEFAULT_TEMPLATE: Record<VideoDomain, TemplateId> = {
  tournoi: 'tournoi-classique',
  rencontres: 'rencontres-classique',
};
export function loadTemplate(id: string): Promise<VideoTemplate>;   // id inconnu → modèle par défaut du sujet
export function listTemplates(domain: VideoDomain, { superAdmin }): Promise<VideoTemplate[]>;
```

- **Un `import()` par modèle** : Vite découpe chaque modèle en morceau séparé, le BO n'embarque pas
  toute la bibliothèque et le worker ne charge que le modèle exporté.
- Les métadonnées (`label`, `status`, `formats`) sont dans le module du modèle. Pour afficher le
  sélecteur, on charge donc tous les modèles du sujet. C'est acceptable tant qu'il y en a une dizaine ;
  au-delà, on sortira ces métadonnées dans un manifeste léger.

### 4.4 Le moteur

`ExportJob` devient `{ templateId; tl; color; texts; assets; bitrate? }`. Le worker appelle
`loadTemplate(templateId)`, puis `template.render(…)` pour chaque image. Le reste ne change pas
(choix de l'encodeur, muxer, annulation, repli sur le thread principal, débits `DEFAULT_BITRATE` et
`SHARE_BITRATE`).

### 4.5 L'interface

- **`VideoTemplatePicker`** apparaît au-dessus du lecteur, dans les deux sections, uniquement s'il y a
  **au moins deux modèles** pour le sujet. Avec un seul modèle, l'interface reste celle d'aujourd'hui.
  Chaque vignette est **l'image `posterTime` rendue avec les données réelles** dans un petit canvas :
  aucune image à maintenir, et l'utilisateur voit son propre programme. Les modèles `preview` portent
  un badge « Aperçu ».
- Le choix d'un modèle **recalcule la timeline** et relance le lecteur. Les formats et options proposés
  (story/carré, compo) dépendent du modèle choisi ; un format absent du modèle retombe sur le premier
  format proposé.
- Le **nom du fichier** MP4 contient l'id du modèle quand ce n'est pas le modèle par défaut du sujet
  (`programme-2026-12-06-neon.mp4`), pour que les noms actuels ne changent pas.
- **Publication en story Facebook** : inchangée. Elle envoie les parties de `template.buildStoryParts`.
- **Premiers pas (`AffichesStep`)** : pas de sélecteur. On utilise le modèle par défaut du club, ou à
  défaut celui du sujet.

## 5. Ajouter un modèle (procédure)

1. Créer `src/videoTemplates/<id>/` avec `index.ts`, qui exporte par défaut un `VideoTemplate`, ainsi
   que sa `timeline.ts` et son `renderFrame.ts`.
2. Le passer en `status: 'preview'` : seul le super-admin le voit en production, ce qui permet de le
   tester avec les données réelles d'un club.
3. L'ajouter à `LOADERS` dans `registry.ts`.
4. Tests : la timeline au minimum (durée, découpage en parties de 30 s au plus), sur le modèle des
   tests existants (`test:programme-animation`, `test:rencontres-animation`).
5. Une fois validé, passer en `status: 'live'` dans une PR dédiée.

Un modèle ne doit jamais modifier `_kit/` d'une manière qui change le rendu des autres. Si une
primitive doit évoluer, on ajoute une option, ou on la copie dans le modèle.

## 6. Défaut du club

Nouvelle clé **additive** dans `club_settings.config`, déclarée dans `src/lib/clubConfig.ts` (lecture
tolérante) et `src/lib/clubConfigWrite.ts` (écriture stricte) :

```ts
videos: { defaults: { tournoi?: string; rencontres?: string } }
```

- **Pas de migration** : comme les autres groupes, `config = '{}'` reste le cas nominal, et
  `CLUB_CONFIG_VERSION` ne change pas.
- **Lecture** : `config.videos.defaults[domain]`. Si la clé est absente ou si l'id est inconnu du
  registre, on prend `DEFAULT_TEMPLATE[domain]`.
- **Écriture** : à l'**export ou à la publication** d'une vidéo (pas à chaque clic dans le sélecteur),
  si le modèle diffère du défaut enregistré. L'écriture passe par `saveClubConfigGroup('videos', …)`.
- ⚠️ **Droits.** `/medias` est ouvert à tout membre connecté, mais la RLS de `club_settings` ne permet
  l'`UPDATE` qu'à l'admin du club (et au super-admin). Le choix d'un membre **n'est donc pas enregistré** :
  l'écriture n'est même pas tentée, ce qui évite une erreur silencieuse. Seul le choix d'un admin
  devient le défaut du club. C'est cohérent avec §4 de `MULTI_TENANT.md` : la config club appartient
  à l'admin.

## 7. Découpage en PR

| PR | Contenu | Changement visible | Vérification |
|---|---|---|---|
| **VT0** | Contrat (`types.ts`), `_kit/`, registre, moteur piloté par `templateId`. Les deux modèles actuels deviennent `tournoi-classique` et `rencontres-classique`, avec un **rendu identique**. `useVideoExport` remplace `useRencontresVideo` et la logique d'export de `ProgrammeAnimationSection`. Mise à jour de `CODEBASE.md` et `GEN_PROG.md`. | Aucun | Les tests existants passent sans modification de leurs attentes. Comparer quelques images (`posterTime`, mi-parcours, fin) avant et après le refactoring, pour chaque format et option, à partir des mêmes données. Exporter un MP4 de chaque sujet et le publier en story sur DEV. |
| **VT1** | `VideoTemplatePicker`, statut `preview`, groupe `config.videos` (lecture et écriture), défaut appliqué dans `/medias` et les premiers pas. | Aucun tant qu'il n'y a qu'un modèle par sujet | Tests de `clubConfig` (clé absente, id inconnu, écriture stricte). Un modèle de démonstration en `preview` dans une branche de test : visible du super-admin, invisible d'un admin. Défaut écrit par un admin, non écrit par un membre. |
| **VT2+** | Un modèle par PR, d'abord en `preview`, puis passage en `live`. | Nouveau choix proposé | §5 |

VT0 est la plus risquée : c'est un déplacement d'environ 3 500 lignes. On n'y change **aucune**
logique de rendu. Les renommages de fichiers et la création du kit se font dans des commits séparés
des modifications de code, pour que la revue reste lisible (`git diff -M`).

## 8. Hors périmètre

- **Affiches fixes (JPEG).** Le contrat les accueillera plus tard (un `render` à `T` fixe, sans
  timeline), mais rien n'est prévu dans cette spec.
- **Upload de modèles sans déploiement, éditeur visuel, modèles propres à un club.** Écartés par
  V-D1 et V-D2.
- **Musique.** La piste audio reste possible dans le moteur (cf. le commentaire dans
  `encodeAnimation`), mais elle n'est liée à aucun modèle ici.
- **Vidéos de fin de rencontre ou de résultats.** Hors périmètre aujourd'hui. Ce seraient de nouveaux
  sujets (`VideoDomain`), avec leur propre type d'entrée.
