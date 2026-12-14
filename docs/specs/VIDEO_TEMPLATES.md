# Bibliothèque de modèles vidéo

> Statut : **VT0** (PR #303) et **VT1** (sélecteur, défaut du club, 3 modèles de rencontres en `preview`, 02/12/2026) livrés ; les 3 modèles passent en `live` le 02/12/2026, avec le sélecteur dans les premiers pas (recette Chrome + Safari faite en production, pas avant). Module concerné : section « Visuels » du BO
> (`/medias`, types Tournoi et Matchs par équipe) et premiers pas (`AffichesStep`).
> Specs liées : `GEN_PROG.md` (affiches et stories actuelles), `MULTI_TENANT.md` §6.1 (config club).

## 1. Objectif

Aujourd'hui, chaque sujet n'a **qu'un seul modèle de vidéo**, écrit en dur :

| Sujet | Code actuel | Variantes |
|---|---|---|
| Tournoi (programme du jour) | `src/components/programmeAnimation/` (avant VT0) | story / carré |
| Matchs par équipe (prochaines rencontres) | `src/components/rencontresAnimation/` (avant VT0) | avec / sans compo |

On veut une **bibliothèque** : plusieurs modèles par sujet, parmi lesquels l'utilisateur choisit le
rendu au moment de générer. L'équipe feelike ajoute de nouveaux modèles au fil du temps.

## 2. Décisions (30/11/2026)

| # | Décision | Conséquence |
|---|---|---|
| V-D1 | **Un modèle s'ajoute par le code** : un dossier dans le dépôt, une PR, un déploiement. Pas d'upload de code ni de format déclaratif à l'exécution. | Toute la liberté du Canvas 2D reste disponible (impacts, effet derby, grain…). Un nouveau modèle naît, comme les deux premiers, d'une skill Claude portée en code. |
| V-D2 | **Tous les clubs voient toute la bibliothèque.** Pas de filtrage par club ni par offre. | Pas de table de catalogue : le registre de code fait foi. Le seul filtre est le statut du modèle (`preview` réservé au super-admin, cf. §4.2). |
| V-D3 | **Le choix est mémorisé comme défaut du club**, un défaut par sujet, et reste modifiable à chaque génération. | Nouvelle clé additive `config.videos` dans `club_settings.config`, sans migration (cf. §6). |
| V-D4 | **Les vidéos d'abord.** Les affiches fixes (JPEG) restent hors périmètre. | Le contrat est nommé et rangé pour pouvoir accueillir plus tard des modèles d'affiche, sans rien prévoir de plus aujourd'hui. **Assoupli le 07/12/2026 pour le récap du week-end (§9)** : un modèle peut déclarer `buildStills`, ses images fixes sont des images de sa vidéo (même `render`, à `posterTime`). |

Les variantes d'un modèle (story ou carré, avec ou sans compo) sont des **options de ce modèle**, pas
des modèles distincts.

**Image fixe des rencontres = le programme (14/12/2026).** Le `posterTime` des 4 modèles de
rencontres tombe sur le **récap** s'il y en a un, sinon sur l'écran de la rencontre unique (Classique :
l'écran des cartes tenu, ou de la compo) ; l'écran de fin « Venez nous encourager ! » n'est plus
l'image fixe, sauf sans rencontre. Elle sert de vignette du sélecteur, d'image story (BO et app) et
d'image figée des premiers pas. Testé par `video-templates.test.mjs`.

**Compo masquée par rencontre (14/12/2026).** Avec l'option `compo`, une rencontre marquée
`TeamMatch.compoHidden` (équipe jeune sans accord) n'a **aucun écran de compo** : `players` vaut
`null` (`toTplRencontre`), et Affiche, Court et Broadcast sautent son écran ou sa carte de compo
(durées et coupes recalculées, écrans retrouvés par l'indice `i` de la rencontre). Classique garde
son écran de rencontre, sans joueurs ni « Compo à venir ». `[]` reste « Compo à venir ».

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

### 4.1 Arborescence (livrée en VT0)

**Dans `shared/` depuis le 14/12/2026** (ex-`src/videoTemplates`, avec `stillImage.ts` et `bitmaps.ts`
sortis de `src/components/videoExport`) : la PWA en tire l'image story de l'annonce
(`pwa/src/lib/announceStory.ts`, chargé à la demande). Les modèles importent encore `src/types.ts`,
`src/lib/theme.ts` et `teamMatchLabels.ts` du BO (suivis par l'`ignoreCommand` de la PWA) ; leurs
polices `@fontsource` sont aussi des dépendances de `pwa/`, résolues par `resolve.dedupe`.

```
shared/videoTemplates/
  types.ts              contrat VideoTemplate, données et textes par sujet, BaseTimeline
  registry.ts           registre statique : templateById, getTemplate, listTemplates, DEFAULT_TEMPLATE
  _kit/                 primitives partagées (ex-exports de programmeAnimation)
    draw.ts             calques, ombres, rr/fillRR/clip, textLine, ellipsize, grain, court, shine…
    motion.ts           clamp, Easing, M, decay
    format.ts           formatHeure, formatDateLabel
    storyParts.ts       STORY_MAX_SECONDS, splitStoryParts, shareableStory (premiers pas)
    fonts.ts            polices embarquées
    palette.ts          animationPalette (palette du club : rôles, contraste, secondaire)
    partners.ts         partenaires 0–10 : partnerRows, partnerCells, partnerPlates
  tournoi-classique/    l'animation d'origine du programme
    index.ts            l'objet VideoTemplate
    timeline.ts
    renderFrame.ts
  rencontres-classique/ la story d'origine des rencontres
    index.ts
    timeline.ts
    renderFrame.ts
src/components/videoExport/
  encodeAnimation.ts    moteur générique, piloté par templateId
  exportWorker.ts
  exportMp4.ts
  bitmaps.ts
  storyPublish.ts
  useVideoExport.ts     hook commun (polices, logos, encodeur, export, annulation)
src/components/programmeAnimation/ProgrammeAnimationSection.tsx   sujet tournoi (UI + données)
src/components/rencontresAnimation/RencontresAnimationSection.tsx sujet rencontres (UI)
src/components/rencontresAnimation/useRencontresVideo.ts          sujet rencontres (textes, compo) sur useVideoExport
```

Les sections et `useRencontresVideo` **restent à leur place** : ce sont les enveloppes de chaque
sujet (données, textes, compo, interface), sans plus aucun code de rendu ni d'export.
`useRencontresVideo` garde sa signature (`encode(timeline, suffixe, débit?)`), ce qui épargne les
premiers pas. VT1 y ajoutera le sélecteur (`VideoTemplatePicker`, dans `components/videoExport/`).

### 4.2 Le contrat

```ts
type VideoDomain = 'tournoi' | 'rencontres';
type VideoFormat = 'story' | 'carre';
type BaseTimeline = { W: number; H: number; total: number };

/** Entrées d'un sujet : identiques pour tous les modèles de ce sujet. */
type VideoInput = {
  tournoi:    { matches: ProgrammeMatch[]; homeClub: string | null };
  rencontres: { matches: TeamMatch[] };          // TeamMatch.compo chargée par l'appelant
};
type VideoTexts = { tournoi: TournoiTexts; rencontres: RencontresTexts };
type BuildOptions = { format: VideoFormat; compo: boolean; partners: number };

interface VideoTemplate<D extends VideoDomain = VideoDomain, Tl extends BaseTimeline = BaseTimeline> {
  id: string;                      // 'tournoi-classique' — stable, sert de clé en base
  domain: D;
  label: string;                   // « Classique »
  description?: string;
  status: 'live' | 'preview';      // preview : visible du super-admin seulement
  formats: VideoFormat[];          // formats proposés, le premier par défaut
  compo: boolean;                  // sait montrer la compo (sujet rencontres)
  buildTimeline(input: VideoInput[D], o: BuildOptions): Tl;
  buildStoryParts(input: VideoInput[D], maxSeconds: number, o: BuildOptions): Tl[];
  posterTime(tl: Tl): number;      // image fixe (vignette, prefers-reduced-motion, image story)
  warnings?(tl: Tl, o: BuildOptions): string[];
  render(g: Ctx2D, tl: Tl, T: number, pal: AnimPalette, texts: VideoTexts[D], assets: FrameAssets): void;
}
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
- Un modèle ignore les réglages qu'il ne propose pas : `compo` hors `template.compo` est forcé à `false`
  par l'appelant, un format absent de `formats` n'est pas proposé.

### 4.3 Le registre

`registry.ts` importe **statiquement** chaque modèle et expose :

- `templateById(id)` : pour le worker d'export ;
- `getTemplate(domain, id?)` : le modèle demandé, sinon `DEFAULT_TEMPLATE[domain]` (id inconnu, retiré,
  ou d'un autre sujet) ;
- `listTemplates(domain, { superAdmin })` : les modèles proposés, `preview` pour le super-admin seul.

**Écart à la première version de cette spec** : elle prévoyait un `import()` paresseux par modèle.
Le lecteur, l'aperçu des premiers pas et le worker ont besoin du modèle de façon synchrone ; un
chargement asynchrone aurait ajouté un état « modèle en cours de chargement » à chaque écran. Rien
ne change par rapport à avant VT0 : `/medias` n'est pas chargée à la demande et embarquait déjà les
deux animations dans le bundle principal. On passera à `import()` (ou on chargera `/medias` à la
demande) quand la bibliothèque grossira (repère : le worker d'export fait 86 ko avec les deux modèles).

### 4.4 Le moteur

`ExportJob` devient `{ templateId; tl; color; texts; assets; bitrate? }`. Le moteur appelle
`templateById(templateId)`, puis `template.render(…)` pour chaque image. Le reste ne change pas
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
- **Premiers pas (`AffichesStep`)** : depuis le 02/12/2026, le même `VideoTemplatePicker` (« Style de la
  vidéo », sous le lecteur, désactivé pendant l'encodage, absent sans rencontre cochée) et le même
  `useTemplateChoice` : présélection sur le défaut du club, `remember()` à la création de la vidéo
  (le fondateur est admin). Changer de modèle relance l'aperçu et invalide la vidéo déjà encodée ;
  le fichier est suffixé par le modèle comme dans `/medias`. L'aperçu (`StoryPlayer`) dessine avec `template.render` et fige l'image
  `template.posterTime` ; la story partagée vient de `shareableStory` (`_kit/storyParts.ts`).

## 4.6 Couleurs du club (08/12/2026)

Tous les modèles (vidéos, affiches HTML des rencontres et du programme, visuels de résultat)
dérivent leurs couleurs du back-office : `brand.color` (principale) et `brand.color_secondary`, à
défaut `brand.color_accent` (secondaire). Le calcul est dans **`shared/clubPalette.ts`** (partagé BO,
worker d'export et PWA) ; `_kit/palette.ts` l'étend pour les vidéos (`AnimPalette`).

- **Texte sur un aplat du club** : `onPrimary` / `onAccent` / `textOn(fond)` : blanc ou encre selon la
  luminance, le plus contrasté ; si aucun n'atteint 4,5:1 (rose vif, gris moyen), noir pur.
- **Couleur du club en texte** : `primaryInk` (sur blanc), `primaryOnDark` (sur fond sombre),
  `primaryOnText` (sur `onPrimary`), `toneOn(couleur, fond, min)` : même teinte et même saturation,
  luminosité décalée pas à pas jusqu'à 4,5:1. Les très grands titres d'affiche peuvent se contenter
  du seuil « grand texte » WCAG de 3:1 (`secondOnPrimary`) : c'est ce qui garde le noir sur rouge.
- **Cas limites** : principale très claire (`primaryLight`) → fond de dégradé `edge` assombri pour
  rester lisible en encre, pas d'ombre portée blanche, court de tennis assombri à 3:1 sous ses
  lignes blanches ; principale très sombre → `dark` garde 7:1 avec le blanc ; secondaire absente,
  illisible ou trop proche de la principale (ΔE < 18) → l'accent reprend la principale ;
  secondaire dont le ton lisible dérive trop (ΔE > 40, ex. blanc devenu gris) → ton de la principale.
- **Caractère des modèles** : Broadcast reste du verre sombre, mais teinté de la principale, avec
  lueur et filets dans la secondaire ; Tableau (Court) garde ses palettes noires, lettrées dans
  l'accent du club. Seules couleurs fixes admises : neutres (encre, papier, gris, noirs), l'or des
  phases finales (`FINALE_GOLD`) et la balle de tennis.
- **Test** : `npm run test:couleurs-sponsors` dessine chaque modèle sous trois palettes (marine/or,
  rouge/blanc, vert citron/vert sombre) dans un contexte qui consigne toutes les couleurs posées, et
  refuse toute couleur vive qui n'a la teinte ni de la principale ni de la secondaire.

## 4.7 Partenaires (08/12/2026)

De **0 à 10** logos partout où les partenaires apparaissent (`MAX_VIDEO_PARTNERS`, même plafond que
le tirage des affiches `MAX_POSTER_PARTNERS` et le visuel de résultat). Aucune limite en base ni en
back-office : `config.partners` n'est pas plafonné, le tirage en retient 10.

- **Disposition** (`_kit/partners.ts`) : une rangée jusqu'à 5, deux rangées équilibrées au-delà
  (6 → 3 + 3, 7 → 4 + 3, 10 → 5 + 5) ; plaques de taille uniforme, centrées.
- **Plaques claires** plutôt que logos monochromes : le partenaire reconnaît ses couleurs, le logo se
  lit sur tous les fonds, et le rendu ne dépend pas de `ctx.filter` (absent de Safari, irrégulier en
  worker). Logo **contenu** dans sa plaque (rapport d'aspect respecté, jamais recadré).
- **Carton de fin** : chaque vidéo finit sur les partenaires, tous visibles en même temps (Broadcast :
  panneau de verre fixe à la place de l'ancien défilant qui n'en montrait que 4). Le bloc grandit à
  deux rangées au-delà de 5 logos et remonte pour rester dans la zone sûre : 270 px du bas (14 %,
  Meta) pour les Classique, `SAFE_BOTTOM` (1540) pour Affiche, Court et Broadcast. Les parties de
  story restent sous 30 s.

## 5. Ajouter un modèle (procédure)

1. Créer `shared/videoTemplates/<id>/` avec `index.ts`, qui exporte par défaut un `VideoTemplate`, ainsi
   que sa `timeline.ts` et son `renderFrame.ts`.
2. Le passer en `status: 'preview'` : seul le super-admin le voit en production, ce qui permet de le
   tester avec les données réelles d'un club.
3. L'ajouter à `TEMPLATES` dans `registry.ts`.
4. Tests : la timeline au minimum (durée, découpage en parties de 30 s au plus), sur le modèle des
   tests existants (`test:programme-animation`, `test:rencontres-animation`). Le modèle entre de
   lui-même dans `test:couleurs-sponsors` (couleurs du club, 10 partenaires) : il doit le passer.
5. Une fois validé, passer en `status: 'live'` dans une PR dédiée.

Un modèle ne doit jamais modifier `_kit/` d'une manière qui change le rendu des autres. Si une
primitive doit évoluer, on ajoute une option, ou on la copie dans le modèle.

## 6. Défaut du club

Nouvelle clé **additive** dans `club_settings.config`, déclarée dans `src/lib/clubConfig.ts` (lecture
tolérante, avec sa copie `web/src/lib/clubConfig.ts`) :

```ts
videos: { defaults: { tournoi?: string; rencontres?: string; recap?: string } }
```

- **Pas de migration** : comme les autres groupes, `config = '{}'` reste le cas nominal, et
  `CLUB_CONFIG_VERSION` ne change pas.
- **Lecture** : `defaultTemplateFor(domain, config.videos.defaults[domain], { superAdmin })`. Si la
  clé est absente, si l'id est inconnu du registre, ou si le modèle est en `preview` et que le visiteur
  n'est pas super-admin, on prend `DEFAULT_TEMPLATE[domain]`. Les premiers pas lisent ce défaut sans
  jamais retenir un modèle `preview`.
- **Écriture** (`useTemplateChoice.remember`) : au **lancement d'un export ou d'une publication**
  (pas à chaque clic dans le sélecteur), si le modèle diffère du défaut enregistré et qu'il est `live`
  (un modèle `preview` ne devient jamais le défaut : les admins ne le verraient pas). Elle passe par
  `updateClubConfigKey(clubId, 'videos', …)`, qui relit la ligne brute et ne réécrit que cette clé ;
  pas de schéma d'écriture strict, la valeur venant du registre et non d'une saisie.
- ⚠️ **Droits.** `/medias` est ouvert à tout membre connecté, mais la RLS de `club_settings` ne permet
  l'`UPDATE` qu'à l'admin du club (et au super-admin). Le choix d'un membre **n'est donc pas enregistré** :
  l'écriture n'est même pas tentée, ce qui évite une erreur silencieuse. Seul le choix d'un admin
  devient le défaut du club. C'est cohérent avec §4 de `MULTI_TENANT.md` : la config club appartient
  à l'admin.

## 7. Découpage en PR

| PR | Contenu | Changement visible | Vérification |
|---|---|---|---|
| **VT0** ✅ | Contrat (`types.ts`), `_kit/`, registre, moteur piloté par `templateId`. Les deux modèles actuels deviennent `tournoi-classique` et `rencontres-classique`, avec un **rendu identique**. `useVideoExport` porte le moteur ; `useRencontresVideo` devient l'enveloppe du sujet rencontres, `ProgrammeAnimationSection` celle du tournoi. Mise à jour de `CODEBASE.md` et `GEN_PROG.md`. | Aucun | Les tests existants passent sans modification de leurs attentes. Fait : journal de **tous les appels de dessin** (contextes 2D et OffscreenCanvas, dégradés compris) sur 1 696 images (8 cas : story, carré, sans club, partie de story, rencontres avec et sans compo et partenaires ; 2 jeux de logos ; 2 couleurs), **identique** avant et après (1,9 M d'appels). Les pixels, eux, varient d'une passe à l'autre sur le même code (Chrome bascule le canvas entre GPU et CPU) : ils ne prouvent rien. Exporter un MP4 de chaque sujet et le publier en story sur DEV. |
| **VT1** ✅ | `VideoTemplatePicker` (vignettes), `useTemplateChoice`, groupe `config.videos` (lecture et écriture), défaut appliqué dans `/medias` et les premiers pas. Fusionné avec la première livraison de modèles : **Affiche matchday**, **Court en caméra**, **Broadcast TV** (prototype validé du 28/11/2026, porté tel quel, cf. `GEN_PROG.md` « Modèles de la story ») en `preview`. `useVideoExport` décode les images propres au sujet (`images` → `assets.images`) pour les logos adverses. | Visible du super-admin seul tant que les 3 modèles sont en `preview` | `npm run test:video-templates` (registre, défaut, `config.videos`, contrat de chaque modèle) et `test:rencontres-templates` (11 tests du prototype). Appels de dessin des deux modèles classiques identiques à la référence. Export MP4 réel des 4 modèles de rencontres, avec et sans logos (dont une URL en 404), dans le worker. Sélecteur monté seul : vignettes et sélection. **Non vérifié** : `/medias` connecté, écriture du défaut par un admin, Safari. |
| **Récap** | Sujet `recap` (§9) : sélection des rencontres terminées d'un week-end, 4 modèles en `preview` (images 4:5 et story, vidéo), type « Récap du week-end » de `/medias`. | Visible du super-admin seul | `npm run test:recap-weekend`, `test:video-templates` |
| **Suite** | ✅ Passage des 3 modèles en `live` (02/12/2026, avec le sélecteur des premiers pas), sans recette Chrome + Safari préalable ; logos adverses côté données (migration `logo_path`, worker Ten'Up, données des rencontres, `posterHelpers`) dans un chantier séparé. | Choix ouvert à tous les clubs | §5 |

VT0 est la plus risquée : c'est un déplacement d'environ 3 500 lignes. On n'y change **aucune**
logique de rendu. Les renommages de fichiers et la création du kit se font dans des commits séparés
des modifications de code, pour que la revue reste lisible (`git diff -M`).

## 8. Hors périmètre

- **Affiches fixes hors récap.** Le récap du week-end (§9) a ouvert le contrat aux images fixes
  (`buildStills`) ; les visuels de fin de rencontre (`shared/renderResultPoster.ts`, modèles `photo` et
  `details`) et l'affiche des rencontres à venir restent hors catalogue.
- **Upload de modèles sans déploiement, éditeur visuel, modèles propres à un club.** Écartés par
  V-D1 et V-D2.
- **Musique.** La piste audio reste possible dans le moteur (cf. le commentaire dans
  `encodeAnimation`), mais elle n'est liée à aucun modèle ici.
- **Vidéos de fin de rencontre ou de résultats.** Hors périmètre aujourd'hui. Ce seraient de nouveaux
  sujets (`VideoDomain`), avec leur propre type d'entrée.

## 9. Récap du week-end (sujet `recap`, images et vidéo)

Demande du 07/12/2026 : récapituler un week-end entier, juste avec le score de chaque rencontre, en
images **et** en motion, toujours avec plusieurs versions au choix.

**Données** (`src/components/teamMatches/recap/weekendRecap.ts`, calcul pur) :

- **Période** : un week-end au sens de `weekend.ts` (vendredi 18:00 → dimanche 23:59, heure locale),
  ou une période libre (du jour J 00:00 au jour J' 23:59). Présélection : le week-end en cours s'il a
  déjà des résultats (dimanche soir), sinon le dernier week-end, sinon le plus récent qui a des
  résultats. Le sélecteur ne liste que les week-ends qui ont au moins une rencontre terminée.
- **Rencontre retenue** : même règle que les visuels de fin de rencontre (`isRencontreFinished`, partagée
  avec `SeasonResultPicker`) : tous les points du format attribués, WO compris, ou rencontre confirmée.
  Étapes exemptes ignorées.
- **Rencontres sans résultat définitif** (à venir, non saisies, score partiel) : **écartées** de l'image
  et de la vidéo, et **comptées** sous le sélecteur (« 1 rencontre de la période n'a pas de résultat
  définitif… »). Une image publiée ne montre que des résultats définitifs.
- **Ligne** (`RecapRow`) : équipe (« ÉQUIPE 2 »), catégorie courte et division de l'équipe, adversaire
  (nom complet jamais tronqué, logo `tenup_clubs.logo_path` s'il est connu, sinon typographie seule),
  domicile / extérieur, score **toujours lu côté club** (points du club – points de l'adversaire),
  résultat V / N / D, WO, stade de phase finale. Ordre : date, puis numéro d'équipe.
- **Bilan** : « 3 victoires · 1 nul · 2 défaites » (un compte nul est omis).

**Catalogue** (`shared/videoTemplates/recap-{affiche,court,broadcast,tableau}/`, statut `preview`) :
**Affiche** (aplat couleur du club, Big Shoulders, plaques papier), **Court** (court du club en
perspective, carte blanche, Prompt), **Broadcast TV** (verre dépoli, IBM Plex Mono), **Tableau
d'affichage** (palettes split-flap, nouveau). Les quatre partagent `_kit/recap.ts` :

- **Formats** : `feed` 1080 × 1350 (publication 4:5, nouveau `VideoFormat`) et `story` 1080 × 1920
  (zones sûres 220 – 1540 px). Le programme du tournoi ignore `feed`.
- **Mise en page adaptative** : hauteur de ligne entre un minimum et un maximum par modèle, plus haute
  quand il y a peu de rencontres (×1,4 jusqu'à 2, ×1,2 jusqu'à 4), liste centrée sous l'en-tête,
  bandeau partenaires réservé s'il y en a (0 à 10 logos sur plaques claires, `_kit/partners.ts` :
  une rangée jusqu'à 5, deux au-delà, bandeau plus haut si la liste tient encore à sa hauteur
  minimale, sinon deux rangées plus petites dans le bandeau d'une rangée). Au-delà de **6 rencontres en 4:5 / 8 en story**, carrousel
  en pages équilibrées (12 → 6 + 6) ; numérotation continue d'une page à l'autre.
- **Vidéo** : en-tête, puis les lignes une à une (décompte du score, pastille du résultat qui tombe, bilan
  qui se remplit), maintien, page suivante, courte sortie qui n'efface rien. 9 s pour 6 rencontres,
  16 s pour 12 (story), toujours sous 30 s jusqu'à 12 ; au-delà, `buildStoryParts` coupe entre deux
  pages.
- **Image fixe** = **dernière image de la vidéo**, dessinée par le même `render` : `buildStills` rend une
  timeline par page (bilan complet sur chacune), `posterTime` = fin de la timeline. Aucune image à
  maintenir à part (`shared/videoTemplates/stillImage.ts` pour le PNG).
- Contrat : `VideoTemplate.buildStills?` (optionnel ; absent = vidéo seule), `VideoInput.recap`,
  `VideoTexts.recap` (`kicker` club, `title`, `dateLabel`). Fabrique commune `recapTemplate(meta, style)`.
- **Couleurs** (§ 4.6) : victoire dans la couleur du club, nul en or, défaite neutre ; Affiche :
  ombre portée des plaques dans la secondaire ; Court : pastille de dates dans la secondaire, court
  assombri pour une principale claire ; Broadcast : verre teinté du club, victoire dans l'accent lisible
  sur fond sombre ; Tableau : lettrage des palettes dans l'accent du club (plus d'ambre fixe).

**Interface** : type « Récap du week-end » de `/medias` (carte affichée dès qu'un modèle `recap` est
proposé au visiteur, donc au super-admin seul tant qu'ils sont en `preview`), saison puis
`WeekendRecapPanel` : période, case partenaires, sélecteur de modèle (vignettes), format 4:5 / story,
aperçu de l'image (onglets du carrousel) et « Télécharger l'image / les N images (PNG) », lecteur vidéo,
« Télécharger la vidéo (MP4) » et, en story, « Publier en story Facebook » (mêmes règles que les autres
vidéos). Fichiers : `recap-AAAA-MM-JJ-<format>[-<modèle>][-<page>].png|mp4` (modèle omis s'il est le
défaut). Défaut du club : `config.videos.defaults.recap`.

**Restes ouverts** : passage en `live` après recette ; récap aussi dans la PWA (partage depuis
« Matches par équipe ») ; légende de publication (texte du post) non générée.
