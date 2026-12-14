# GEN_PROG — Spec module Programmation Image

> Module : `src/pages/MediaGeneratorPage.tsx` (génération de médias), `src/pages/ProgrammationImagePage.tsx` (type Tournoi)  
> Route : `/medias` (`/programmation-image` y redirige)

---

## Génération de médias

`MediaGeneratorPage` regroupe la génération d'images. L'utilisateur choisit le type de média :

| Type | URL | Contenu |
|---|---|---|
| **Tournoi** | `/medias?type=tournoi` | Cette spec : `ProgrammationImagePage`, avec sa bascule Programmation / Résultats après import |
| **Annonce du week-end** (défaut, 1ʳᵉ carte) | `/medias`, `/medias?type=equipes` | `TeamPosterGenerator` : choix de la saison puis annonce des rencontres à venir (`PosterPanel`, cf. `TEAM_MATCHES.md`) : affiche A4, image story et sa story animée (§ « Story animée des rencontres par équipes ») |
| **Résultat de rencontre** | `/medias?type=resultats` | `TeamPosterGenerator` en mode `resultat` : choix de la saison puis d'une rencontre terminée (`SeasonResultPicker`), et visuel de fin de rencontre (`ResultPosterSection`, monté aussi sur la page rencontre) |

Le type Tournoi est **masqué et non démonté** (prop `hidden`) : changer de type conserve le fichier
importé et les réglages. La saison est mémorisée par club et partagée avec `/team-matches`
(`useTeamSaisons`). `TeamPosterGenerator` monte la grille avec `key={saisonId}` : sans cela, le
hook garderait l'ancienne saison jusqu'à sa réponse et `PosterPanel` présélectionnerait ses
rencontres. L'action « Générer une affiche » de `/team-matches` ouvre cet écran (`&rencontre=<id>`) ; le panneau latéral a disparu le 12/12/2026. `/programmation-image` redirige vers `/medias?type=tournoi`. Le calendrier n'est pas
dans ce module.

**Résultat de rencontre** (09/11/2026) : génération **en lot**. La liste (cases à cocher, « Tout
cocher / décocher ») ne contient que les rencontres de la saison dont le score indique une rencontre
terminée : tous les points du format attribués, `score_club + score_adverse =
totalPointsFormat(format)` (WO compris ; un score partiel en cours de rencontre est exclu), la plus récente d'abord. Seules
les rencontres des 7 derniers jours sont affichées d'emblée, la plus récente cochée ; les plus
anciennes sont repliées sous « Rencontres plus anciennes (n) » (dépliées d'office, sans
présélection, s'il n'y a aucune rencontre récente). Chaque ligne montre l'adversaire, la date,
l'équipe et la compétition, le nombre de photos et le score coloré comme la grille de saison.
« Tout cocher » coche les rencontres affichées. Pour chaque rencontre cochée, ses matchs sont
chargés puis le même `ResultPosterSection` que la page rencontre est monté, aperçu ouvert, avec
ses propres réglages (modèle, photo, cadrage, tirage des partenaires). Dès 2 rencontres cochées,
« Tout télécharger (prêts/cochés) » enregistre les PNG déjà prêts, un fichier par rencontre, à
400 ms d'intervalle (le navigateur peut demander une fois d'autoriser les téléchargements
multiples). Chaque visuel : modèle « Esprit d'équipe » (photo de la
rencontre ou image importée sur le moment, non enregistrée) ou « Résultats détaillés ». Le
modèle « Esprit d'équipe » est présélectionné dès que la rencontre a au moins une photo envoyée
(BO ou PWA), sinon « Résultats détaillés ». Le **cadrage** (focus x/y, zoom) d'une photo de la
rencontre est **enregistré automatiquement** 1 s après le dernier réglage (ou tout de suite au
changement de photo / à la fermeture de l'aperçu) dans `team_rencontres.photo_crops`
(`{ "<url>": { x, y, zoom } }`, migration `2026111801`) et repris partout où la photo resservira :
page rencontre, `/medias`, actu générée (où il se règle aussi, bouton « Recadrer »). Une image importée garde un cadrage local, non enregistré.
Recadrer ne déconfirme pas la rencontre (`guard_team_encounter` ignore `photo_crops`, comme
`photo_urls`).

---

## Objectif

Générer une affiche JPEG de la programmation d'un jour de tournoi à partir d'une feuille FFT/TEN'UP (PDF ou CSV), en appliquant le template graphique du club.

---

## Entrées

Deux modes d'import sont disponibles, tous les deux aboutissent à la même liste de matchs en mémoire.

### Mode PDF — feuille de pointage FFT/TEN'UP

Upload d'un PDF exporté depuis Ten'Up / FFT. Le parsing est géré par `pdfjs-dist`.

**Format attendu** : feuille de pointage au format **portrait**. Chaque match correspond à un **bloc de lignes** ancré par le texte `"N° Court"`.

#### Structure d'un bloc match (coordonnées Y relatives à `N° Court`)

Chaque `N° Court` apparaît à position X ≈ 556, Y variable (`Ync`). Tous les éléments du bloc sont relatifs à `Ync` :

| Offset Y | Plage X | Contenu |
|----------|---------|---------|
| `Ync − 7` | x ≈ 60–90 | Catégorie du tournoi (ex : `"30 15/5"`, `"4eme serie"`, `"30/1"`) |
| `Ync − 7` | x ≈ 150–280 | Nom + Prénom joueur 1 (tokens mixtes) |
| `Ync − 7` | x ≈ 323 | Classement joueur 1 |
| `Ync + 0` | x ≈ 556–567 | `N° Court` (ancre) + numéro de téléphone |
| `Ync + 7` | x ≈ 60–77 | Type de tournoi (ex : `"SM Senior"`, `"SD Senior"`) |
| `Ync + 7` | x ≈ 150–480 | **Club joueur 1** (tokens tout en majuscules) |
| `Ync + 16` | x ≈ 738–780 | Infos prochain match (date + heure) — ignoré pour l'affiche |
| `Ync + 23` | x ≈ 150–280 | Nom + Prénom joueur 2 (tokens mixtes) |
| `Ync + 23` | x ≈ 323 | Classement joueur 2 |
| `Ync + 30` | x ≈ 363–419 | Numéro de téléphone — ignoré |
| `Ync + 34` | x ≈ 65 | **Heure du match** (format `HH:MM`) |
| `Ync + 37` | x ≈ 150–480 | **Club joueur 2** (tokens tout en majuscules) |

Tolérance Y : ± 12 px sur tous les offsets.

#### Extraction du nom complet (`parseFullName`)

Les tokens nom+prénom sont groupés par Y. Le nom de famille est formé des mots consécutifs entièrement en majuscules ; le prénom démarre au premier mot avec des minuscules.

Exemples :
- `"VAN MEENEN Vincent"` → nom : `VAN MEENEN`, prénom : `Vincent`
- `"LAFLORENTIE Romain"` → nom : `LAFLORENTIE`, prénom : `Romain`

#### Extraction du club

Les clubs sont composés de **plusieurs tokens** au même Y, tous en majuscules. Il faut collecter tous les tokens dans la plage X 150–480 à l'offset Y correspondant et les concaténer avec un espace.

Exemples :
- `"VALENCE D'AGEN TENNIS CLUB"` → 4 tokens à y≈Ync+7
- `"TENNIS THEOPOLITAIN LAGARDAIS"` → 3 tokens à y≈Ync+7
- `"SAINT CLAR T.C SAINT CLARAIS"` → 5 tokens à y≈Ync+37

La borne x < 480 permet d'exclure les informations de paiement (ex : `"Chq, Esp, CB"`) qui peuvent apparaître à droite sur la même ligne que club2.

#### Extraction de la date

Ligne d'en-tête de chaque page : texte contenant `"PROGRAMMATION"`, ex. `"PROGRAMMATION DU MARDI 24 FÉVRIER 2026"`. Parsing des mois avec dénormalisation des accents (`stripAccents`).

#### Construction de `type_tournoi`

Deux informations sont disponibles dans le bloc :
- **Catégorie** (y≈Ync−7, x≈60–90) : plage de classement du tableau (ex. `"30 15/5"`, `"4eme serie"`)
- **Type** (y≈Ync+7, x≈60–77) : genre + niveau (ex. `"SM Senior"`, `"SD Senior"`)

La valeur `type_tournoi` concatène les deux : `[catégorie, type].filter(Boolean).join(' ')` → ex. `"30 15/5 SM Senior"`.

#### Gestion des erreurs

Si aucun match n'est trouvé, un message d'erreur est affiché à l'utilisateur. Chaque page est traitée indépendamment.

---

### Mode CSV — saisie manuelle

Copier-coller d'un CSV dans une zone de texte, puis clic sur « Générer l'aperçu ». La section « Données CSV » est un `<details>` **replié par défaut** (l'import PDF est le cas courant) ; un clic sur son titre l'ouvre.

**Schéma attendu** (ligne d'en-tête obligatoire) :

```
date,heure,type_tournoi,j1_prenom,j1_nom,j1_classement,j2_prenom,j2_nom,j2_classement[,wo]
```

| Colonne | Format | Exemple |
|---|---|---|
| `date` | `YYYY-MM-DD` | `2026-05-30` |
| `heure` | `HH:MM` | `09:00`, `14:30` |
| `type_tournoi` | Texte libre | `Hommes 3ème série`, `Femmes 30/3 15/2` |
| `j1_prenom` | Texte | `Jean` |
| `j1_nom` | Texte | `Dupont` |
| `j1_classement` | Classement FFT | `15/4`, `30`, `NC` |
| `j2_prenom` | Texte | `Pierre` |
| `j2_nom` | Texte | `Martin` |
| `j2_classement` | Classement FFT | `15/2` |
| `wo` | Optionnelle | `"WO"`, `"wo"`, `"1"`, `"true"`, `"oui"` → `true` ; sinon → `false` |

> Le club n'est **pas** dans le schéma CSV. Les champs `j1_club` / `j2_club` resteront vides (`""`) pour les matchs importés via CSV.

Un bouton « Charger des données de test » pré-remplit le textarea avec `FAKE_CSV` (8 matchs). La date des matchs de test est générée à l'exécution (`new Date().toISOString().split('T')[0]`) afin de pouvoir tester le basculement vers Live Score sans modifier le CSV manuellement. Le `FAKE_CSV` n'inclut pas de matchs WO.

---

## Modèle de donnée interne

```ts
interface Match {
  date: string;           // "YYYY-MM-DD"
  heure: string;          // "HH:MM"
  type_tournoi: string;   // catégorie + type concaténés
  j1_prenom: string;
  j1_nom: string;
  j1_classement: string;
  j1_club: string;        // vide si import CSV
  j2_prenom: string;
  j2_nom: string;
  j2_classement: string;
  j2_club: string;        // vide si import CSV
  wo: boolean;            // true si walkover — défaut false
  score: string;          // ex. "3/6 6/0 10/8", noté du point de vue du vainqueur — "" si non joué ou CSV
  winner: 1 | 2 | null;   // joueur portant la coupe dans le PDF — null si non joué ou CSV
}
```

Un match incomplet = `Match` avec `j2_nom === ""`. Pas de champ `incomplete` supplémentaire.

---

## Filtrage avant rendu

```ts
// Matchs terminés (mode Résultats), vainqueur ramené en j1 par winnerFirst
const resultMatches = matches.filter(m => !m.wo && m.j2_nom !== "" && m.score && m.winner).map(winnerFirst);

// Matchs affichés (avant pagination) : non-WO en Programmation, résultats en Résultats
const displayMatches = mode === 'resultats' ? resultMatches : matches.filter(m => !m.wo);

// Matchs transférables vers Live Score (complets + non-WO)
const transferableMatches = matches.filter(m => !m.wo && m.j2_nom !== "");
```

`matches` (état React) conserve tous les matchs parsés, WO inclus.

---

## Rendu de l'affiche

### Template

Image de fond : **`config.posters.tmc_backgrounds`** — la **liste** des fonds uploadés par le
club depuis *Admin › Configuration du site › Affiches* (multi-tenant, PR7). Plus de chemin
figé : `/tmcs_pentecote.png` était le fond de CAC, et tout autre club aurait généré ses affiches
à l'entête du premier.

Chaque fond porte un **nom** et une **image**. Un sélecteur de vignettes
(`PosterBackgroundPicker`) s'affiche au-dessus de l'aperçu dès qu'un fond existe : le choix vaut
pour la génération en cours, **n'est pas enregistré**, et retombe sur le premier fond de la
liste. Le club ajoute, réordonne et **supprime** ses fonds depuis l'écran de configuration.

⚠️ **Sans aucun fond configuré, l'affiche ne peut pas être générée** : le bouton « Télécharger »
est désactivé et un message renvoie vers `/admin/site`. C'est délibéré — une affiche sur aplat
uni est un brouillon qu'on diffuse par mégarde, pas un repli acceptable. La garde est aussi dans
`handleDownload`, pas seulement sur le bouton.

Dimensions : **794 × 1123 px** (A4 portrait, 96 dpi) — dimensions du **rendu**, et **minimum**
attendu du fond. Le fond n'a pas à faire cette taille au pixel près : ce qui est exigé, ce sont
les **proportions A4** (ratio ≈ 0,707, tolérance 2 %) et une définition au moins égale. Un
1414 × 2000 ou un 2480 × 3508 conviennent.

**Le fond est un cadre, pas un décor.** Les textes sont écrits en position absolue à des
coordonnées figées : une image au mauvais gabarit rend l'affiche inutilisable, texte par-dessus
graphisme. Zones à laisser libres :

| Zone | Occupée par |
|---|---|
| `y = 170` | La date, en surimpression sur toute la largeur |
| `y = 0 → 255` | Le haut du template (header : logos, titre) |
| `y = 255 → ~982`, marges de 18 px | La grille des cellules de match |
| `y ≈ 1000 → 1123` | Le bandeau partenaires (logos ajoutés par l'app) |

### Bandeau partenaires

Les logos de **`config.partners`** (*Admin › Configuration du site › Partenaires*) sont posés
dans le bas de l'affiche par le composant partagé `PosterPartnersBand` (`src/components/`, aussi utilisé par l'affiche des rencontres à venir) : **le fond ne doit plus dessiner les
partenaires**, sans quoi ils seraient en double. Une case **« Afficher les partenaires en bas de
l'affiche »** sous le sélecteur de fond, **cochée par défaut**, non enregistrée (comme le choix du
fond), vaut pour les deux modes (Programmation et Résultats). Elle n'apparaît pas si aucun
partenaire n'a de logo. Le bandeau sort même si `settings.show_partners` masque les partenaires
sur la vitrine, comme pour l'affiche résultats par équipe.

- **10 logos au maximum** (`MAX_POSTER_PARTNERS`, `src/lib/posterPartners.ts`) : au-delà,
  **10 sont tirés au hasard**. Quel que soit leur nombre, l'**ordre est tiré au hasard** (pas
  celui de `/admin/site`, qui figeait les premiers logos). Le tirage est fait à l'ouverture de
  la page (graine en state : l'aperçu est l'export) ; dès 2 partenaires, un message sous la case
  le dit et propose **« Autre tirage »**. Même règle sur l'affiche résultat par équipe.
- Mise en page : **2 rangées de 5** au plus, centrées, ancrées à 14 px du bas
  (`PARTNERS_BOTTOM`), rangées de 44 px (`PARTNER_ROW_H`) espacées de 10 px. Jusqu'à 5 logos,
  une seule rangée ; au-delà, partage équilibré (6 → 3 + 3, 7 → 4 + 3). Chaque logo occupe une
  case d'1/5 de la largeur utile, rendu en `contain`.
- Pas de titre « Ils soutiennent le club » : il coûterait ~20 px dans une zone déjà serrée.
- Un partenaire sans logo est ignoré (cas qui ne se présente pas, le logo étant ⬤).
- Les `<img>` portent `crossOrigin="anonymous"`, pour la même raison que le fond (Storage).

Le gabarit est donc **contrôlé avant l'upload** (`SiteConfigFields.tsx`) : **proportions A4 à
2 % près** — sinon l'image serait déformée sous des textes posés à coordonnées fixes — et
largeur **au moins** égale à 794 px, l'export se faisant à `pixelRatio: 2`. Un fichier refusé
l'est en nommant le **ratio** attendu et celui reçu. ⚠️ Ne pas durcir en égalité exacte : aucune
définition A4 en pixels ne tombe juste (794 × 1123 = 0,70703, 1414 × 2000 = 0,70700), et un
contrôle exact refuse le même format venu d'une autre définition. Rien de la mise en page n'est
configurable — ni coordonnées, ni zones, ni recadrage.

Aucun repli sur `/tmcs_pentecote.png` — ce serait servir l'identité de CAC à tout autre club
depuis le code. Un club sans fond est **bloqué et prévenu**, pas silencieusement dégradé.

⚠️ L'`<img>` de fond porte **`crossOrigin="anonymous"`**. Le fond vient désormais du Storage
Supabase, donc d'une **autre origine** : `html-to-image` inline les images avant de rendre le
canvas, et sans cet attribut (ou sans en-tête CORS à la source) le **JPEG exporté** sortirait
sans fond — pendant que l'aperçu à l'écran resterait parfait. Vérifier une régression de ce
genre demande d'ouvrir le fichier téléchargé, pas de regarder l'écran.

### Date

Affichée en haut de chaque page :  
`"Programme du <jour> <numéro> <mois>"` — ex. `"Programme du samedi 28 mars"` ; en mode
Résultats : `"Résultats du <jour> <numéro> <mois>"`.  
La date est celle du premier match de la page (`matches[0].date`).

### Cellule match (`MatchCell`)

Chaque cellule affiche :

1. **Heure** — badge rouge arrondi, format condensé :
   - `"09:00"` → `"9h"`
   - `"10:30"` → `"10h30"`
2. **Type de tournoi** — texte rouge à côté du badge heure
3. Pour chaque joueur (disposition symétrique autour de l'icône VS) :
   - Prénom
   - Nom
   - Classement (rouge, gras)
   - **Club** — affiché sous le classement

Le prénom et le nom occupent **une ligne chacun** (`white-space: nowrap`), soit
**deux lignes maximum** ; tout débordement est tronqué par une ellipse (`…`).
Cela garde une hauteur de cellule constante quels que soient les noms longs.

#### Affichage du club

- Position : sous le classement, dans la continuité de la fiche joueur
- Style : texte gris (muted), taille réduite par rapport au classement
- Noms longs : **taille de police adaptative** (`font-size` réduit automatiquement) pour tenir sur une ligne — pas de troncature, pas de retour à la ligne forcé
- Si `club` est vide (import CSV) : ne rien afficher (pas de ligne vide)

#### Icône VS

SVG inline entre les deux joueurs, avec effet "éclair" masqué. Centré verticalement sur la hauteur des blocs joueurs et ancré par un filet vertical (`VS_RULE` : 1,5 px, `rgba(200, 16, 46, 0.25)`) au-dessus et en dessous, sur toute cette hauteur — sans lui, le VS flotte dans le vide entre deux blocs hauts.

### Highlight par club

Quand un PDF est importé, les matchs portent `j1_club` / `j2_club`. L'utilisateur peut sélectionner un club « hôte » dans un `<select>` (« Mettre en valeur un club ») positionné juste au-dessus de la zone « Envoyer vers Live Score ».

**Condition d'affichage du sélecteur** : `availableClubs.length > 0`. Pour un import CSV, les clubs sont vides → le sélecteur n'apparaît pas.

`availableClubs` est calculé via `useMemo` à partir des `j1_club` / `j2_club` non vides, dédupliqués puis triés alphabétiquement. La valeur `""` du sélecteur correspond à `highlightedClub = null` (option « Aucun »).

À chaque changement de `matches` (nouveau PDF/CSV), `highlightedClub` est réinitialisé à `null` (même logique que `transferStatus`).

#### Trois états par cellule

Dans `MatchCell`, à partir de `highlightedClub` :

```ts
const j1Home = !!highlightedClub && match.j1_club === highlightedClub;
const j2Home = !!highlightedClub && match.j2_club === highlightedClub;
const bothHome = j1Home && j2Home;
const anyHome  = j1Home || j2Home;
```

| Condition | Passe-partout blanc | Cartouche en pied | Fond rosé joueur | ClubLabel rouge |
|---|:---:|:---:|:---:|:---:|
| Aucun joueur du club | — | — | — | — |
| 1 joueur du club | ✓ | « JOUEUR DU CLUB » / « JOUEUSE DU CLUB » | Côté joueur local uniquement | Côté joueur local uniquement |
| 2 joueurs du club (derby) | ✓ | « DERBY · \<club\> » | Les deux côtés | Les deux côtés |

Les matchs hors club sélectionné restent strictement inchangés.

#### Effets visuels

> Remplace (oct. 2026) l'ancienne couronne de 12 étoiles, le ruban diagonal « CLUB » et le bandeau « ★ DERBY ★ » en pied de cellule, jugés trop chargés.

- **Passe-partout blanc** (`anyHome`) : `outline: 2px solid white` + `outline-offset: 5px` sur la cellule. Le contour suit l'arrondi de la cellule et se détache sur le fond rouge de l'affiche sans rien ajouter dans la cellule. Il tient dans le `GRID_GAP` (20 px).
- **Cartouche en pied** (`anyHome`, composant `ClubBanner`) : bande pleine largeur de 16 px (`BANNER_H`) en `position: absolute` au bas de la cellule, fond bordeaux (`palette.dark`, `#8E0B20` avec le rouge de repli), texte blanc 9 px gras, espacement 2 px, ellipse si trop long (nom de club long en derby). Le padding bas de la cellule passe de 16 à `BANNER_H + BANNER_GAP` = 30 px : **+14 px par rangée**, ce qui laisse ~10 px d'air entre le cartouche et le fond rosé (collés à +4 px, c'était laid). Libellé :
  - derby (`bothHome`) → `DERBY · <highlightedClub>` ;
  - sinon → `JOUEUSE DU CLUB` si le tournoi est féminin, `JOUEUR DU CLUB` sinon.
- ⚠️ **Budget de hauteur** : sur les fonds du club, le bandeau partenaires commence vers y ≈ 1000 ; la grille standard (4 rangées de 152 px) finissait à 973 avec `GRID_TOP = 305` — il ne restait que ~25 px pour 4 rangées. Depuis `GRID_TOP = 255`, elle finit à 923. Le premier cartouche, **en tête** (24 px + fond rosé paddé, +31 px par rangée), poussait la grille à y ≈ 1096, en plein sur les partenaires. En pied, pire cas mesuré (4 rangées concernées) : y = 982. Tout ajout vertical dans une cellule doit être mesuré contre cette limite. Les cellules d'une même rangée ont la même hauteur (étirement de la grille) : le cartouche reste au ras du bas, sans réservation chez la voisine.
- **Genre du tournoi** : `FEMININE_RE` testé sur `type_tournoi` — `SD` / `DD` (PDF FFT : « SD Senior »…) ou `Dames` / `Femmes` / `Féminin…` (libellés libres du CSV). Le double mixte et tout le reste retombent sur le masculin.
- **Fond rosé** : le bloc du joueur du club (`j1Home` / `j2Home`) reçoit un fond rosé (`palette.soft`, `#FCEBEB` avec le rouge de repli), `border-radius: 10`, pour désigner *quel* joueur est du club. Son padding vertical (4 px) est annulé par une marge négative : le fond déborde sans agrandir la cellule.
- **`ClubLabel`** accepte une prop `home?: boolean` : couleur du club (`palette.brand`), `font-weight: 700`, `font-size: 9.5` quand `home`, sinon gris `#6b6b6b`.
- **Box-shadow** : constant (`5px 6px 0px`, `palette.shadow` = couleur du club à 30 %). Une bordure rouge avait été envisagée mais se fond dans le fond rouge de l'affiche → écartée.

Tous les effets sont du CSS / SVG pur → exportables par `html-to-image`.

#### Couleurs du club

L'affiche suit **`brand.color`** (lu par `useClubConfig()`), plus aucun rouge en dur. Tout ce
qui est « rouge » dans cette spec (fond de l'affiche, badge d'heure, type de tournoi,
classements, score, VS, `ClubLabel` local) prend cette couleur. `posterPalette(color)`
construit les cinq teintes passées de `PosterPage` à `MatchCell` (prop `palette`) :

| Clé | Usage | Dérivation |
|---|---|---|
| `brand` | fond, badge, textes, VS | `brand.color` ; repli `#c8102e` (l'ancien rouge de l'affiche) si vide ou illisible |
| `dark` | cartouche `ClubBanner` | `clubTint(brand, 86, 30)` |
| `soft` | fond du joueur du club | `clubTint(brand, 74, 95.5)` |
| `rule` | filets du VS | `brand` à 25 % |
| `shadow` | ombre des cellules | `brand` à 30 % |

`clubTint` (`lib/theme.ts`) applique la règle des tokens du thème : on garde la teinte de la
couleur principale, la saturation est plafonnée par la sienne et la luminosité est fixe. Avec
le repli `#c8102e`, on retrouve `#8E0B20` et `#FCEBEB` à 1 ou 3 unités près sur le bleu.
⚠️ CAC a `brand.color = #e51828`, comme le thème BO/PWA : son affiche passe donc de
`#C8102E` à `#E51828` (choix validé le 16/10/2026). Limite : la luminosité de `dark` est
fixée à 30 %. Pour une couleur de club plus foncée que ça, le cartouche est donc un peu
**plus clair** que la couleur principale.

### Pagination

- **MAX_PER_PAGE = 8** (grille 2 colonnes × 4 lignes)
- Les matchs sont découpés séquentiellement : page 1 = matchs 1–8, page 2 = matchs 9–16, etc.
- Toutes les pages partagent la même date (celle du premier match importé).

### Layout de la grille

```
GRID_TOP   = 255 px  (depuis le haut de l'affiche ; 305 jusqu'en oct. 2026, jugé trop loin de la date)
GRID_LEFT  = 18 px
GRID_RIGHT = 18 px
GRID_GAP   = 20 px   (entre les cellules)
```

---

## Export

Le bouton « Télécharger » est en tête de l'aperçu, au-dessus des images (à côté du titre « Aperçu — N matchs · P pages »), avec le message « aucun fond configuré » le cas échéant. Clic → une image JPEG par page est générée via `html-to-image` (`toJpeg`, qualité 0.92, pixelRatio 2).

- 1 page → fichier nommé `programmation.jpg` (`resultats.jpg` en mode Résultats)
- N pages → fichiers nommés `programmation-page-1.jpg`, `programmation-page-2.jpg`, etc. (`resultats-page-N.jpg`)

Les téléchargements sont déclenchés séquentiellement.

---

## Animation vidéo (story / carré)

Portage dans le BO de la skill Claude `tournoi-animation-facebook` (v2 du 11/10/2026, avec l'extension
`tournoi-animation-facebook-multi-matchs`) : mêmes séquences, mêmes durées, rendu fonction pure du temps `T`.
Code : modèle `shared/videoTemplates/tournoi-classique/` (timeline, rendu), section
`src/components/programmeAnimation/`, moteur `src/components/videoExport/` — cf. `VIDEO_TEMPLATES.md`
(bibliothèque de modèles, VT0 du 01/12/2026).

### Disponibilité

- Mode **Programmation** uniquement.
- La section n'est active qu'une fois **l'affiche téléchargée avec les réglages courants**. `handleDownload` mémorise
  une signature (`mode`, matchs affichés, `highlightedClub`, `showPartners`, `partnerSeed`, `backgroundIndex`) ;
  si elle ne correspond plus, la section demande de régénérer l'affiche. La vidéo n'a donc aucun réglage propre, sauf
  le **format** et le **titre**.
- Case **« Générer aussi la vidéo dans la foulée »** sous le bouton « Télécharger l'image » (mode Programmation,
  cochée par défaut, non enregistrée) : après le téléchargement, la page incrémente `videoRequest`, passé en prop
  `exportRequest` à la section. La section lance l'export une fois prête (polices, images, détection de l'encodeur),
  fait défiler jusqu'à elle, et le format en cours (story par défaut). Titre vide : pas d'export, message.

### Données

| Animation | Source |
|---|---|
| Matchs | `displayMatches` (WO exclus), dans l'ordre de l'affiche. Deux matchs consécutifs à 30 min d'écart au plus restent dans le même groupe (17h, 17h30, 18h : un seul écran), de proche en proche ; chaque carte garde son horaire |
| Joueurs du club (`home`) | club du joueur égal à `highlightedClub` (insensible à la casse et aux espaces). Aucun club mis en valeur ⇒ ni bandeau ni derby |
| Bandeau | 2 joueurs du club → `DERBY · <club>` ; 1 → `JOUEUSE DU CLUB` si tableau dames (`SD`, `DD`, `SF`, dames, femmes, féminin), sinon `JOUEUR DU CLUB` |
| Adversaire inconnu | carte conservée, joueur « À DÉTERMINER » |
| Titre | titre de l'événement choisi dans « Envoyer vers Live Score », modifiable (40 caractères max) |
| Surtitre | `brand.name` (à défaut le nom du club), en majuscules |
| Date | « Programme du mardi 13 octobre » (`formatDateLabel`) |
| Logo | en-tête : `brand.logo_inverse` tel quel, sinon `brand.logo` dans un disque blanc, sinon initiales ; cartes et pastille du récap : `brand.logo` |
| Partenaires | les logos déjà tirés pour l'affiche (vide si la case est décochée) : une rangée jusqu'à 5, deux au-delà |
| Couleurs | `brand.color` (repli `#c8102e`) ; bordeaux, halo, voiles et ombres dérivés par `clubTint` (`palette.ts`) |

Polices : Prompt (600/700/800) et Manrope (600/800) **embarquées** via `@fontsource` sous les noms « Anim Prompt » /
« Anim Manrope » (sous-ensembles latin et latin-ext), chargées en `FontFace` dans la page et dans le worker d'export
(un worker n'a pas accès aux feuilles de style de la page). Le VS est en « Arial Black » italique, police système.

### Séquences (grille de 0,5 s)

1. Intro 1 s — logo, surtitre lettre par lettre, titre.
2. Date 1 s — date soulignée, onglets horaires (un par horaire ; un écran d'horaires rapprochés en allume plusieurs), partenaires.
3. Un écran par groupe d'horaires rapprochés (découpé au-delà du maximum de cartes) : 3 s + 0,5 s par match (+ 1,5 s d'ouverture « DERBY » si l'écran contient un derby).
   3 cartes max en story, 2 en carré, répartition équilibrée (carré : 3 → 2+1, 4 → 2+2, 5 → 2+2+1 ; story : 4 → 2+2, 5 → 3+2).
4. Récap : 3 s + 0,25 s par ligne, puis « N JOUEURS DU CLUB EN LICE ».
5. Outro 1 s, fondu pour boucler.

Affiche du 13/10/2026 (7 matchs) : 20,25 s en story, 23,25 s en carré (`npm run test:programme-animation`).
Au-delà de 9 lignes en story ou 8 en carré, le récap déborde : un avertissement s'affiche (réduction non gérée).

### Rendu et export MP4

Rendu **Canvas 2D** (`renderFrame.ts`), le même pour le lecteur et pour l'export. Il remplace depuis le 31/10/2026 la
scène React rastérisée par `html-to-image` (~140 ms par image, export en pause onglet caché) ; il en reproduit la mise en
page boîte par boîte. Comparaison image par image avec l'ancien rendu (3 jeux × story/carré × 11 instants : derby,
sans club mis en valeur, adversaire inconnu, noms longs, 0 / 3 / 10 partenaires) : écart moyen ≤ 3/255, limité aux
bords des glyphes (lignes de base arrondies au pixel par la mise en page de Chrome, < 1 px).

- **Lecteur** : `<canvas>` à la taille de l'aperçu × `devicePixelRatio`, redessiné à chaque `T`.
- **Export** (`exportMp4.ts`) : dans un **Web Worker** (`exportWorker.ts`) — OffscreenCanvas 1080 px, polices chargées
  dans le worker, `VideoEncoder` (WebCodecs) en H.264 (High 5.0 de préférence, 8 Mb/s par défaut, 30 i/s, image clé toutes les 2 s ;
  débit réglable par `ExportJob.bitrate`, 4 Mb/s pour le partage depuis les premiers pas, `SAAS_ONBOARDING.md` §11.4)
  et `mp4-muxer` → `programme-<slug du club>-<date>-<story|carre>.mp4`. Le logo et les partenaires sont décodés **côté
  page** en `ImageBitmap` (un worker ne décode pas le SVG), rastérisés à 512 px de côté au plus, puis clonés vers le worker.
- **Repli** : si le worker n'a pas OffscreenCanvas 2D, `VideoEncoder` H.264 ou `self.fonts`, la même boucle
  (`encodeAnimation.ts`) tourne sur le thread principal. Elle rend la main par `MessageChannel` (un `setTimeout` est
  bridé à 1 s onglet caché).
- Navigateur sans `VideoEncoder` ou sans configuration H.264 acceptée : bouton désactivé et message. Pas de repli serveur
  (les Edge Functions ne font tourner ni Chromium ni ffmpeg).
- **Onglet caché : l'export continue** (plus de pause). Bouton Annuler (arrête le worker).
- `letterSpacing` du canvas (Chrome 99, Firefox 115, Safari 18.4) ; à défaut, texte espacé dessiné lettre par lettre
  (sans crénage).

Durées mesurées le 31/10/2026 (Chrome, Mac Apple Silicon), story de 20,25 s (affiche du 13/10, 608 images) :

| Chemin | Onglet visible | Onglet caché |
|---|---|---|
| Ancien rendu DOM (`html-to-image`) | ~90 s | en pause |
| Worker Canvas | 4,2 à 5,7 s | même cadence (~0,75 s / 100 images, mesurée sur les 300 premières images d’un export lancé onglet caché) |
| Repli thread principal | 4,5 s | non mesuré |

Rendu d'une image : 0,5 à 6 ms selon l'instant ; l'encodage H.264 matériel domine.

Hors périmètre : mode Résultats, musique.

### Publication en story Facebook (07/11/2026, rencontres le 08/11)

En format **story**, un bouton **« Publier en story Facebook »** (admin, manager ou super-admin du club ; masqué pour
un `member`) publie l'animation sur la page Facebook connectée dans *Admin → Comptes sociaux*. Même bouton sur la story
des rencontres par équipes (§ suivant), avec la même logique ; seuls le découpage en écrans et l'emplacement du numéro
de partie changent. Logique d'envoi partagée : `videoExport/storyPublish.ts`. Facebook seulement (pas
d'Instagram), vidéo seulement (pas l'affiche en story photo).

- **Durée** : `STORY_MAX_SECONDS = 30` (`timeline.ts`). Meta Business Suite bloque à 30 s ; l'API en accepte 60 à 90
  selon les pages de sa doc — on s'aligne sur la plus stricte, une constante à changer si besoin.
- **Découpage** (`buildStoryParts`, sur `splitStoryParts` générique) : au-delà, l'animation part en plusieurs stories, **coupées entre deux écrans**, en
  aussi peu de parties que possible puis la plus longue aussi courte que possible (programmation dynamique sur les
  écrans ; 8 écrans d'un match → 4 + 4, pas 6 + 2). Chaque partie est une **animation complète** : intro, date suivie de
  « · 1/2 », ses écrans, **son propre récap**, outro. Un récap de tous les matchs à la fin déborderait (9 lignes au plus
  en story) précisément dans les cas qu'on découpe. La section annonce le découpage (« 2 parties (24 s + 20 s) ») ; le
  lecteur montre l'animation entière, pas les parties.
- **Ordre** : confirmation (« visible 24 h »), puis **toutes les parties sont générées** avant le premier envoi — un échec
  d'encodage ne laisse pas une story 1/2 sans sa suite. Envoi ensuite partie par partie, dans l'ordre ; en cas d'échec
  au milieu, le message dit combien de stories sont déjà publiées. Annuler possible pendant la génération seulement.
- **Edge Function `post-story-to-facebook`** : `multipart/form-data` (`club_id`, `video` MP4 ≤ 100 Mo), une partie par
  appel. Mêmes contrôles que `post-to-facebook` (club actif, admin/manager ou super-admin), **avant** tout appel à
  Facebook ; token lu en service role dans `club_social_credentials`. Graph API `v19.0` : `/{page_id}/video_stories`
  `upload_phase=start` → envoi binaire sur l'`upload_url` (`rupload.facebook.com`, en-têtes `offset` / `file_size`) →
  `upload_phase=finish`. Le fichier transite par la function : le token de la page ne descend jamais dans le navigateur.
  Tests : `npm run test:security` (autorisation, page et token du club) et `npm run test:programme-animation` (découpage).

---

## Story animée des rencontres par équipes

> Rencontres de phase finale : liseré doré autour de la carte et pastille dorée du stade sur les
> cartes, le récap et l'écran compo, et l'équivalent sur les modèles Affiche, Court et Broadcast, cf.
> `TEAM_MATCHES.md` § « Phase finale sur les visuels ». Même traitement sur l'affiche et les
> visuels de résultat.

Portage dans le BO de la skill Claude `rencontres-equipes-animation` (v1 du 07/11/2026) : mêmes
séquences et mêmes durées que son gabarit, rendu Canvas fonction pure du temps `T`, export par le
**même pipeline** que l'animation du programme (worker, `VideoEncoder`, `mp4-muxer`, repli thread
principal). Code : modèle `shared/videoTemplates/rencontres-classique/` (timeline, rendu), section et
hook dans `src/components/rencontresAnimation/` ; les primitives de dessin (calques d'opacité,
texte, ombres, court, grain) viennent de `videoTemplates/_kit/draw.ts`, et `ExportJob` porte le
`templateId` du modèle (cf. `VIDEO_TEMPLATES.md`).

### Disponibilité

- Écran **Annonce du week-end** de `/medias` uniquement (`PosterPanel`). Depuis le 12/12/2026,
  la section n'est montée qu'au clic **« Préparer la vidéo (MP4) »** et ne lance aucun export
  seule : plus de dépendance à l'affiche générée ni de case « dans la foulée ». Elle suit la
  sélection, les partenaires, le modèle et la compo choisis dans la colonne d'export. L'**image
  story** (même modèle, `stillPng` au `posterTime`) se télécharge sans la vidéo.
- **Deux versions**, case « Avec la compo » de la colonne d'export (29/11/2026, déplacée le 12/12) : **« Sans la compo »** (la story
  d'origine : écrans de cartes ; `buildRencontresTimeline` sans option `compo` donne la même
  timeline, vérifié par test) et **« Avec la compo »** (par défaut ; un écran par rencontre, §
  « Écrans de compo »). Aperçu, téléchargement et publication suivent la version choisie ; chacune
  se génère séparément (`story-rencontres-<samedi>.mp4` / `…-compo.mp4`). La compo, réservée aux connectés avant le match (migration
  `2026111901`), devient publique dès que la story est publiée, et c'est accepté pour les adultes.
  **Équipes jeunes (14/12/2026)** : `isYouthMatch` (genre `garcons` / `filles`, catégorie jeune ou
  inconnue) marque leurs rencontres `compoHidden` : ni compo chargée, ni écran de compo, ni photos,
  rencontre par rencontre (les adultes gardent la leur). Un encart le dit et propose la case « J'ai
  l'accord des personnes concernées et de leurs représentants légaux », jamais mémorisée.
- **Story uniquement** (1080 × 1920), comme la skill ; pas de titre modifiable.
- Fichier : `story-rencontres-<samedi du week-end>.mp4`.

### Données

| Animation | Source |
|---|---|
| Rencontres | `selectedMatches` de l'affiche (`TeamMatch`), par date croissante, regroupées par jour |
| Heure | `formatHeure` (« 9h », « 14h30 ») ; pastille du jour = horaires sans doublon |
| Catégorie | `GENRE · CATÉGORIE` en majuscules (`GENRE_LABELS`, `formatCategorie`) |
| Équipe | `ÉQUIPE n` |
| Adversaire | `splitOpponent(club_adverse)` : la ville en gros, le reste en sous-titre (`LAUNAGUET RACING TENNIS CLUB 1` → LAUNAGUET / RACING TENNIS CLUB 1 ; `TENNIS CLUB GRISOLLES 1` → GRISOLLES / TENNIS CLUB 1). Mots de club reconnus : TENNIS, CLUB, TC, T.C, A.S, ASPTT, ASSOCIATION, PADEL, RACING. Aucun : tout en gros |
| Bloc du club (toujours à gauche) | `brand.city`, à défaut `brand.short_name`, puis `brand.name`, en majuscules |
| Domicile / déplacement | `location` : bandeau bordeaux + maison « À DOMICILE · AU CLUB » ou noir + avion « DÉPLACEMENT » (icônes vectorielles) |
| Surtitre | `brand.name` en majuscules ; titre fixe « Prochaines rencontres » |
| Logo | en-tête et bloc du club rempli : `brand.logo_inverse`, sinon `brand.logo` dans un disque blanc ; fond clair : `brand.logo` |
| Partenaires | logos déjà tirés pour l'affiche (une rangée jusqu'à 5, deux au-delà), révélés colonne par colonne. **Dès le récap** s'il y en a un (29/11/2026), puis gardés jusqu'à la fin ; les lignes du récap s'arrêtent au-dessus du panneau. S'il n'y a pas de récap, ou si les lignes passeraient sous 80 px (8 rencontres sur 3 jours avec 2 rangées), écran final seulement |
| Couleurs | `animationPalette(brand.color)`, comme l'animation du programme |

Polices : Prompt 600/700/800 **et 800 italique** (VS, « VENEZ NOUS ENCOURAGER ! »), Manrope 600,
ajoutées au jeu embarqué de `fonts.ts`.

### Séquences

1. Intro 0,9 s — logo, surtitre lettre par lettre, titre.
2. Par jour : grosse date 2,3 s (jour, numéro qui claque — « 1er » le premier du mois —, mois,
   pastille horaires, « N RENCONTRES »), qui se range ensuite en ligne compacte sous le titre.
3. Écrans de cartes : 3 cartes max par écran, répartition équilibrée (4 → 2+2, 5 → 3+2), cartes de
   400 px (≤ 2) ou 320 px (3). Durée = 0,5 × (n − 1) + 1,5 + n + 1 s, soit 1,65 s + 1 s par
   carte de tenue une fois la dernière carte retournée (raccourcie le 13/11/2026 : la skill
   tenait 1,5 × n + 1,5 s, jugé trop long). Balayage diagonal entre deux écrans.
4. **Récap** seulement si les rencontres occupent plusieurs écrans (partenaires en bas, cf. Données) : lignes groupées par jour,
   badges AU CLUB / EXT. colorés en cascade, ~5 s de tenue. Lignes de 104 px, resserrées pour
   tenir au-dessus de la zone sûre basse (y ≤ 1650) : 8 rencontres sur 3 jours tiennent.
5. Clôture 4,2 s : logo, « VENEZ NOUS ENCOURAGER ! », pastilles « N au club » / « N en
   déplacement », partenaires ; fondu 0,5 s.

### Écrans de compo (option `compo`, 29/11/2026)

Validés sur prototype (vidéo du 29/11, 4 rencontres, 33 s). `buildRencontresTimeline(matches, { compo: true })` :

- **Données** : `TeamMatch.compo` (`TeamMatchPlayer` : prénom, nom, classement, `isCaptain`,
  `photoUrl?`), chargée par `useRencontresVideo` avec `fetchLineup(clubId,
  rencontreId)` pour chaque rencontre (`TeamMatch.id` = id de la rencontre ; 8 appels au plus, en
  parallèle). Une compo qui ne se charge pas reste absente → « Compo à venir » ; l'export attend
  la fin du chargement (« Chargement des compos… »).
- **Photos des joueurs (02/12/2026)** : `team_compo_get` donne `avatar_path` seulement si
  `avatar_readable` l'autorise (co-membre d'un club actif, majeur ; `null` sinon, migration
  `2026112810`). Les chemins, sans doublon, sont signés en un appel (`signMemberAvatars(paths, 512)`,
  bucket privé `avatars`, fichier de 512 px, 1 h, session de l'admin : la règle de lecture de
  Storage s'applique aussi) ; `toStoryPlayers` (`rencontresAnimation/storyCompo.ts`) ne pose
  `photoUrl` que si l'URL a été signée. Les URLs (`playerPhotoUrls`) sont décodées avec les logos
  adverses (`images` de `useVideoExport`), puis transmises au worker dans `assets.images` ;
  `canExport` attend que les images décodées soient celles de la compo chargée. Une signature
  refusée, un chargement ou un décodage en échec laissent la silhouette, sans bloquer l'export.
  Rendu : la photo couvre la zone photo de la carte et le cercle du récap. La carte (476 × 268
  à deux colonnes) est bien plus large que la photo carrée : le recadrage y est **ancré vers le
  haut** (`drawCover(…, 0.25)` : un quart du surplus coupé au-dessus, trois quarts en dessous),
  pour garder le visage d'une photo en pied (05/12/2026). Un voile blanc **radial**, limité au
  coin du numéro, le garde lisible sans masquer le haut de la photo. Le cercle du récap reste
  centré (carré dans carré, rien n'est coupé). Sans photo, les appels de dessin sont
  exactement ceux d'avant (comparés par journal, `tests/story-compo-photos.test.mjs`), avec ou
  sans compo.
- **Tri des joueurs** : `sortByRanking` (`shared/tennisRankings.ts`), du meilleur au moins bon
  (numéroté, -15 … 0, 1/6 … 15, 15/1 … 40, 40/1, 40/2, NC, puis sans classement), stable (à
  égalité, l'ordre par nom de `team_compo_get`).
- **Ordre** : jours par date, rencontres d'un jour **par heure**.
- **Déroulé** : intro du jour inchangée ; puis, pour chaque rencontre, balayage 0,3 s et un écran :
  compétition, pastille « ÉQUIPE n », « VS ADVERSAIRE » (chute + impact, nom réduit s'il est
  long), sous-titre (`splitOpponent`), pastilles « JOUR DATE · HEURE » et « AU CLUB » /
  « DÉPLACEMENT », intertitre « LA COMPO », puis les cartes joueurs (2 colonnes jusqu'à 4, 3
  au-delà ; photo ou silhouette, numéro, classement, badge CAPITAINE, prénom + NOM, ou le prénom seul en
  grand pour un invité sans nom), entrées une à une en alternance par les côtés. Sans compo : cadre
  en pointillé « COMPO À VENIR ». Le premier balayage part 0,4 s plus tôt et couvre la réduction de
  la grosse date. Pendant ces écrans, l'en-tête général remonte en s'effaçant ; la date compacte
  n'apparaît pas.
- **Durées** (`lineupSeconds`) : 0,7 + 0,28 × joueurs + 3,6 s avec compo (3 joueurs 5,14 s),
  2,9 s sans.
- **Récap** dès 2 rencontres (un écran chacune), avec les visages de la compo (photo ou
  silhouette ; 4 au plus, puis « +N ») à gauche du badge AU CLUB / EXT. ; rien pour une rencontre sans compo.
- Écran final et partenaires inchangés.

Durées (`npm run test:rencontres-animation`) : 1 jour / 1 rencontre 11,4 s ; 1 jour / 3 rencontres
14,4 s ; 1 jour / 6 rencontres 28,2 s (une seule story) ; 2 jours / 3 + 3 rencontres 30,2 s. Export mesuré le 07/11/2026 (Chrome, Mac Apple
Silicon, worker) : story de 34,8 s (5 rencontres sur 2 jours, 10 partenaires) en ~18 s, ~35 Mo.

---

### Publication en story Facebook

Même bouton que pour le tournoi (§ « Publication en story Facebook »). `buildRencontresStoryParts` coupe entre deux
écrans (mêmes écrans que la timeline : un jour, 3 rencontres au plus) via `splitStoryParts`. La story dépasse 30 s dès
deux écrans (récap ≈ 7 s), le découpage est donc courant : un jour de 6 → deux stories d'un écran, **sans récap** ; deux
jours de 4 → une story par jour, chacune avec son récap. Le numéro « · 1/2 » suit le **surtitre** (nom du club) : le
grand titre « Prochaines rencontres » n'a pas la place.

Avec la compo, chaque rencontre est un écran : la coupure tombe entre deux rencontres, jamais au
milieu, et chaque partie, story complète, rejoue l'intro de chacun de ses jours (4 rencontres de 4
joueurs, 37 s → 2 + 2). `shareableStory` (premiers pas) prend la même option ; l'étape « Vos
affiches » ne l'active pas.

### Modèles de la story (VT1, 02/12/2026)

Sélecteur « Modèle de la vidéo » au-dessus du lecteur, une vignette par modèle (l'image `posterTime`
dessinée avec les rencontres du club) : **Classique** (la story ci-dessus), **Affiche matchday**,
**Court en caméra**, **Broadcast TV**. Les quatre savent montrer la compo (voir « Compo dans les trois
modèles » plus bas). Les trois derniers sont en statut
`preview` : visibles du seul super-admin tant qu'ils n'ont pas été validés en production (Safari
compris). Le choix d'un admin devient le défaut du club (`config.videos.defaults.rencontres`) ; cf.
`VIDEO_TEMPLATES.md`. Mêmes données (`TeamMatch[]`, palette, textes, logos, partenaires), même export
et même découpe en stories de 30 s (coupure entre deux rencontres). Code :
`shared/videoTemplates/rencontres-{affiche,court,broadcast}/`, données communes `_kit/rencontres.ts`,
effets communs `_kit/fx.ts`. Direction artistique validée le 28/11/2026 : ne pas la retoucher.

- Catégorie affichée une seule fois, en court (« Seniors H », « +35 ans F »).
- Noms jamais tronqués : `fitText` cherche la plus grande taille sur 1 à 3 lignes équilibrées.
- Rien d'essentiel au-dessus de 220 px ni sous 1540 px (interfaces Instagram / TikTok).
- Rythme varié (premier et dernier écrans plus longs), ressorts et courbes expo, traînées de mouvement.
- Durées pour 4 rencontres un même jour, sans la compo : affiche 17 s, court 19,9 s, broadcast 19 s.
- Polices ajoutées au jeu embarqué (`_kit/fonts.ts`) : Big Shoulders Display 800/900, Instrument Sans
  600/700, IBM Plex Mono 500/700.
- Broadcast TV : pastille d'angle « PROGRAMME · DIM 29 NOV », un face-à-face par rencontre (club à
  gauche, adversaire à droite, barre centrale horaire + lieu), récap en grille horaire, clôture avec
  bilan AU CLUB / EN DÉPLACEMENT et partenaires en bandeau défilant. Le verre dépoli est le fond
  redessiné en basse définition (aucun filtre canvas, donc identique dans le worker et sur Safari).
- **Logo adverse** (`TeamMatch.opponentLogo`, URL publique ; donnée fournie par le worker Ten'Up,
  cf. § « Logo du club adverse » ci-dessous) : décodé une fois par URL par
  `useVideoExport` (`assets.images`), posé sur une pastille claire (Affiche : 250 px à droite du nom ;
  Court : 100 px à gauche de la ligne adverse ; Broadcast : 180 px dans le panneau adverse et petite
  pastille dans le récap). Sans logo, ou si le chargement échoue, composition typographique : nom du
  club adverse en grand, auto-ajusté sur 1 à 3 lignes, ligne secondaire (ville / numéro d'équipe) ; en
  Broadcast, nom répété en contour dégradé en écho. Jamais d'initiales pour l'adversaire.
- **Affiche matchday sur plusieurs jours** (12/12/2026) : quand les rencontres tombent sur plusieurs
  jours, le jour (`dayTag` : « SAM. 12 DÉC. », point seulement si le mois est abrégé) est écrit
  partout : horaires de l'intro précédés de leur jour, cartouche papier au-dessus de l'heure de chaque
  face-à-face (seule l'heure descend de 30 px, le bas de l'écran ne bouge pas), jour en tête de la
  ligne de rappel de l'écran de compo, intertitre de jour suivi d'un filet dans le récap. Un seul jour :
  rendu inchangé.


#### Compo dans les trois modèles (03/12/2026)

Même interrupteur et mêmes données que Classique : `BuildOptions.compo` (bascule « Avec / Sans la
compo » de `RencontresAnimationSection`, `true` par défaut) et `TeamMatch.compo` chargée par
`useRencontresVideo` (`fetchLineup` → `team_compo_get`, tri `sortByRanking`). `template.compo` passe à
`true` pour Affiche, Court et Broadcast. Sans l'option, les timelines sont **inchangées**.

- Un **écran de compo par rencontre**, juste après son face-à-face (qui est raccourci d'environ 0,4 s) ;
  compo pas encore saisie : écran bref « Compo à venir » (places vides en pointillés), jamais d'écran vide.
- **Affiche** : titre « LA COMPO » qui claque, une rangée papier en biseau par joueur (portrait carré, nom
  géant auto-ajusté, prénom, classement en pastille d'accent), coupes sur le tempo de 0,5 s (écran de
  compo : 4 s ; « à venir » : 2 s ; chaque face-à-face gagne 0,5 s, et 4 rencontres passent donc en 2
  stories). **Court** : la balle roule vers un second spot et y fait atterrir
  une carte de compo (portraits ronds en grille 1 × 3, 2 × 2 ou 2 × 3, anneau d'accent ; 2,7 s ; « à
  venir » 1,9 s). **Broadcast** : panneau de verre « composition d'équipe », une ligne par joueur
  (n°, portrait, nom, classement tabulaire), 2,7 s ; « à venir » 1,8 s.
- 2 à 6 joueurs (au-delà, tailles réduites jusqu'à 9) ; nom très long sur une ligne auto-ajustée ;
  invité sans nom : son prénom en grand ; capitaine : pastille « CAPITAINE » à côté du prénom, jamais sur
  le visage. Calcul des positions dans `_kit/lineup.ts` (`lineupRows`, `lineupGrid`), testé.
- **Photos** : `TeamMatch.compo[].photoUrl` (URL décodée par `useVideoExport` dans `assets.images`) ; sans photo, monogramme (initiales), jamais de silhouette inventée. Alimentation : `useCompos` (voir « photos des joueurs » ci-dessus).
- Durées pour 4 rencontres un même jour avec compos de 6, 4 et 3 joueurs et une compo à venir : affiche
  26 s, court 28,5 s, broadcast 27,5 s ; plus de rencontres : découpe en stories de 30 s comme avant.

**Classique, travelling lent.** Chaque photo de carte de compo fait un Ken Burns : poussée douce de 9 % et dérive
vers un coin, courbe sinus, `kenBurnsRect` de `_kit/lineup.ts`, fonction pure de `T`, calée sur le
`photoCrop` de `shared/resultPoster.ts`. Cadrage de base de la carte : celui du correctif du 05/12
(ancré vers le haut, un quart du surplus coupé au-dessus), traduit en `{ x, y, zoom }` ; les visages du
récap restent fixes (`drawCover`). Ailleurs, le cadrage par défaut est `FACE_CROP` `{ x: 50, y: 42, zoom: 1 }` ; le rectangle source reste dans le cadrage de base, donc dans l'image,
sans bord noir. Durée de la timeline inchangée ; sans photo, rendu identique à avant.

### Logo du club adverse (données, 02/12/2026)

`TeamMatch.opponentLogo?: string | null` : URL publique du logo du club adverse, `null` ou absente →
repli typographique des modèles. Seul `rencontreToTeamMatch` (`poster/posterHelpers.ts`) la
renseigne, à partir de la jointure `opponent_club:tenup_clubs(logo_path)` lue par
`useTeamSeasonGrid` ; `logo_path` est converti en URL publique du bucket `content-images`
(fonction injectée par `posterSelection.ts`).

D'où vient le logo (Ten'Up ne donne dans une poule que des identifiants d'équipe) :

1. Après un import d'équipes (lien de poule, « Synchroniser Ten'Up » de l'admin des rencontres,
   premiers pas), et à la fin de la synchro groupée des résultats (« Matches par équipe » ›
   « Autres actions » › « Synchroniser Ten'Up », pour toutes les équipes Ten'Up de la saison
   affichée, `tenupLogoTeams` — seul chemin pour les équipes déjà importées), le BO appelle
   `tenup-sync` `{ kind: 'opponent-logos', club_id, equipe_id }`, une équipe à la fois, en
   arrière-plan (`refreshOpponentLogos`, `teamImport.ts`). Aux premiers pas, avant la lecture du
   profil du club (`tenup-site`), qui compterait un worker occupé comme un échec.
2. SQL (`team_tenup_opponent_logos_begin`, admin du club) ne laisse lire que s'il manque un club
   adverse sur une rencontre de poule de l'équipe, ou qu'un logo a plus de 30 jours ; une lecture au
   plus toutes les 6 h par équipe (`team_equipes.tenup_logos_read_at`). Hors quota Ten'Up.
3. Le worker (`kind: 'opponent-logos'`, lien de la poule) lit le payload Next.js de la poule
   (toutes les rencontres), puis, par `fetch` de même origine dans la page, la page de chaque équipe
   (`codeClub` = id du club Ten'Up) et la page `/club/<id>` (JSON-LD `logo`).
4. L'Edge relie chaque rencontre de poule à son club adverse (`team_rencontres.adverse_tenup_club_id`,
   `team_tenup_opponent_links_apply`, clé service), puis copie le logo de chaque club adverse dont
   la dernière tentative a plus de 30 jours dans `content-images/_tenup-clubs/<id>/logo` (chemin
   stable, `upsert`) et met à jour `tenup_clubs` (cache **par club**, partagé entre clubs feelike).

Garde-fous (`shared/tenupOpponentLogos.mjs`) : logo `cmsclub.fft.fr` seulement, png / jpeg / webp /
svg (sans script ni gestionnaire d'événement), 2 Mo au plus, 5 s, sans redirection. Pas de logo sur
Ten'Up (champ `logo` absent du JSON-LD, constaté pour Castelsarrasin 60820056) ou URL hors du CMS
des clubs (visuel générique) → `logo_path = null`. Téléchargement ou dépôt en échec → l'ancien logo
reste, la tentative est datée (pas de nouvel essai avant 30 jours) et journalisée. Worker occupé :
8 essais espacés de 4 s au plus, puis abandon ; jamais d'erreur visible, jamais d'import bloqué.
Les rencontres de phase finale ne sont pas reliées (pas dans le payload de la poule) : repli
typographique.

## Montage depuis un tournoi (08/12/2026)

`ProgrammationImagePage` est aussi monté dans l'onglet Programme d'un tournoi (`/tournois/:id`,
spec `TOURNOIS.md`) avec la prop `tournoi` (`ProgrammationTournoi` : `id`, `nom`, `eventId`,
`initialMatches`, `onImported`) : l'état part du programme enregistré du jour, chaque import est
remonté par `onImported` pour être enregistré dans `tournoi_jours`, le sélecteur « Événement lié »
est masqué (les matchs basculés prennent `eventId` et `tournoi_id`) et le titre par défaut de la
vidéo est le nom du tournoi. Depuis la PR2, le type Tournoi de `/medias` commence par le choix du tournoi
(`MediaTournoiSection`) et monte le même `TournoiProgramme` que la page du tournoi ; sans
`tournoi` (choix « Sans tournoi »), rien ne change : pas de persistance, `tournoi_id` jamais
écrit. La prop `hidden` a disparu : `MediaGeneratorPage` masque le bloc entier. Le type `Match` local est exporté sous le nom
`FeuilleMatch`.

## État React (local, pas de persistance)

| State | Type | Rôle |
|---|---|---|
| `csvText` | `string` | Contenu de la zone de texte CSV |
| `matches` | `Match[]` | Liste des matchs parsés (PDF ou CSV) |
| `isGenerating` | `boolean` | Désactive le bouton pendant l'export |
| `isParsing` | `boolean` | Désactive l'input pendant la lecture PDF |
| `pdfError` | `string` | Message d'erreur PDF |
| `events` | `{ id, titre, date_debut }[]` | Liste des événements pour le sélecteur de basculement |
| `eventsLoading` | `boolean` | Désactive le `<select>` d'événement pendant le fetch |
| `selectedEventId` | `string` | UUID de l'événement choisi (`""` = aucun) |
| `transferStatus` | `'idle'\|'loading'\|'done'\|'error'` | État du bouton « Basculer vers Live Score » |
| `transferError` | `string \| null` | Message d'erreur du transfert |
| `highlightedClub` | `string \| null` | Club sélectionné dans le sélecteur « Mettre en valeur un club ». `null` = aucun. Repassé à `null` à chaque changement de `matches`. |
| `mode` | `'programmation' \| 'resultats'` | Type d'affiche. Repassé à `'programmation'` à chaque changement de `matches`. |
| `selectedMatchIndices` | `Set<number>` | Indices dans `transferableMatches` sélectionnés. Initialisé avec tous les indices. Réinitialisé à chaque changement de `matches`. |

---

## Basculement vers Live Score

### Contexte & objectif

Le module GEN_PROG structure les matchs en mémoire (joueurs, classements, clubs, horaires) mais les isole de Live Score, où la création est manuelle champ par champ. Ce bridge permet de basculer tous les matchs détectés vers Live Score en un clic.

**Mesure de succès :** l'utilisateur transfère N matchs en moins de 30 secondes, sans aucune ressaisie.

### Périmètre

**In scope**
- Basculement global (tous les matchs d'un coup).
- Sélecteur d'événement optionnel avant confirmation.
- Création des entrées `live_matches` avec `status = 'pending'`.
- Feedback visuel après transfert (bouton désactivé "Ajoutés ✓").
- `FAKE_CSV` avec date dynamique (`new Date().toISOString().split('T')[0]`) pour pouvoir tester sans modifier le CSV.

**Out of scope**
- Basculement match par match.
- Création d'un événement à la volée.
- Démarrage automatique du live.
- Dé-duplication automatique, rollback.

### Interface — zone "Envoyer vers Live Score"

**Condition d'affichage :** `transferableMatches.length > 0`. Positionnée au-dessus de l'affiche.

Composants (dans l'ordre) :
1. **Titre** "Envoyer vers Live Score"
2. **`<select>` événement** — chargé au montage depuis `events` (tri `start_date` DESC). Option par défaut : "Aucun événement". Désactivé après transfert réussi.
3. **Liste de sélection des matchs** (composant inline, pas de modale)
4. **Bouton de transfert**

### Liste de sélection

**En-tête** : case à cocher maître (`indeterminate` si sélection partielle) + libellé "Tout sélectionner".
- Coché ou indéterminé → clic déselectionne tout.
- Décoché → clic sélectionne tout.

**Lignes** : une par match de `transferableMatches`. Chaque ligne : case individuelle · heure · type de tournoi · joueurs (`j1_prenom j1_nom vs j2_prenom j2_nom`). Clic sur la ligne entière → toggle.

### Bouton de transfert

| État | Libellé |
|---|---|
| Idle, N > 0 | `"Basculer N match(s) vers Live Score"` |
| Idle, N = 0 | `"Basculer 0 match(s) vers Live Score"` (désactivé) |
| Loading | `"Envoi…"` (désactivé) |
| Done | `"N match(s) ajouté(s) ✓"` (désactivé, style succès) |
| Error | Libellé idle réactivé + message d'erreur inline |

L'état `transferStatus` et `selectedMatchIndices` se réinitialisent à chaque changement de `matches`.

### Mapping Match → LiveMatch

Pour chaque `Match` sélectionné (`transferableMatches.filter((_, i) => selectedMatchIndices.has(i))`), insérer dans `live_matches` :

| Champ `live_matches` | Valeur |
|---|---|
| `match_date` | `match.date` |
| `start_time` | `match.heure` (ou `null` si vide) |
| `match_type` | `'simple'` |
| `tournoi_id` | id du tournoi, **seulement** quand la page est montée depuis un tournoi (clé absente sinon) |
| `j1_*` / `j2_*` | depuis `match` |
| `j1_club` / `j2_club` | `""` si absent (import CSV) |
| `j3_*` / `j4_*` | tous `null` |
| `event_id` | UUID sélectionné ou `null` |
| `type_tournoi` | `match.type_tournoi` (ou `null` si vide) |
| `status` | `'pending'` |
| `winner`, `scored_by`, `finished_at`, `set*` | tous `null` |

**Stratégie :** `supabase.from('live_matches').insert([...allMatches])` — un seul appel pour tous les matchs.

### Cas limites

| Cas | Comportement |
|---|---|
| Erreur Supabase | Message d'erreur inline, bouton reste actif pour retry. |
| Aucun événement disponible | `<select>` affiche "Aucun événement". Transfert possible sans `event_id`. |
| Nouvelle importation après transfert | `transferStatus` repasse à `'idle'`. |
| 0 match après import | La zone n'est pas affichée. |

### Plan de tests

| Scénario | Vérification |
|---|---|
| Import CSV date du jour | Zone apparaît, bouton indique le bon nombre |
| Basculer sans événement | Matchs créés avec `event_id = null`, status `pending` |
| Basculer avec événement | Matchs créés avec le bon `event_id` |
| Vérif dans `/live-score` | Matchs en "En attente" avec bonnes données |
| Nouvelle importation après transfer | Bouton repasse en idle |
| Bouton "Charger données de test" | Matchs avec date du jour |
| Erreur réseau simulée | Message d'erreur, bouton actif |

### Points ouverts

| # | Question |
|---|---|
| 1 | Erreur partielle : tout-ou-rien via un seul `insert([...])` — si Supabase rejette un item, toute la transaction échoue. À confirmer. |
| 2 | Rien n'empêche de transférer deux fois la même affiche (doublons). Pas de dé-duplication en v1 — à surveiller. |

---

## Détection WO (PDF)

Sur un match WO, le token `"WO"` remplace les scores habituels. Calibré sur `public/feuille_de_pointage_wo.pdf` : token `"WO"` à y ≈ 668, dans la slice X `[nc.x - 15, nc.x + 50]`. Scanner tous les items de la slice — `wo: true` si l'un est `"WO"` (insensible à la casse). Aucune contrainte Y supplémentaire.

Les matchs WO sont conservés dans `matches` mais exclus de `displayMatches` (affiche) et de `transferableMatches` (Live Score).

---

## Affiche des résultats (PDF)

Bascule **Programmation / Résultats** (carte « Type d'affiche », visible dès qu'un import a
produit des matchs). « Résultats (n) » est désactivé quand aucun match terminé n'a été détecté
— toujours le cas d'un import CSV, qui ne porte ni score ni vainqueur. Un même PDF peut mêler
matchs joués et non joués : seuls les premiers passent sur l'affiche de résultats.

### Détection

Repère brut du PDF (page pivotée à 90°, mêmes coordonnées que le texte, cf. plus haut) :

- **Score** : un seul token texte dans la slice X `[nc.x - 15, nc.x + 50]`, au-delà de `N° Court`
  (y ≈ 648–670, centré verticalement), de forme `6/4 5/7 14/12`. Il est **noté du point de vue du
  vainqueur** (le dernier set est toujours gagné par le premier chiffre).
- **Vainqueur** : Ten'Up dessine une **petite image de coupe** (≈ 10 × 9) à y ≈ 619, sur la ligne
  du vainqueur. Le texte seul ne permet pas de le savoir (une seule police, pas de gras, et en
  TMC les deux joueurs rejouent ensuite). `findCupCenters` rejoue la pile de transformations
  de `page.getOperatorList()` (`save` / `restore` / `transform`) et retient le centre de chaque
  `paintImageXObject` de moins de 20 unités — le logo d'en-tête est écarté par la taille.
  La coupe de la slice donne `winner = cup.x < slotSplit ? 1 : 2` (même frontière que les noms).

Calibré sur une feuille de 43 matchs (8 pages) : 43 coupes, 40 scores, 3 WO.

### Filtrage

`!wo && j2_nom !== "" && score && winner`. **Les WO sont exclus** (décision produit), bien que
Ten'Up leur pose aussi une coupe.

### Rendu (`MatchCell` avec `result`)

- **Vainqueur toujours à gauche** (`winnerFirst` permute j1/j2) : le score se lit alors de
  gauche à droite.
- Pas de badge d'heure ; l'en-tête garde sa hauteur (`minHeight: 24`) pour l'alignement.
- Le **score remplace l'icône VS** : un set par ligne, entre les filets verticaux. Dans chaque
  set, les jeux de **celui qui a gagné le set** sont en rouge gras, les autres en gris : `5/7`
  → 5 gris (vainqueur du match, à gauche), 7 rouge (côté droit).
- Bloc du perdant à `opacity: 0.5`. Aucun autre signe : la coupe du PDF, essayée, faisait
  pièce rapportée — et Tailwind (`svg { display: block }`) la mettait sur sa propre ligne,
  ce qui faisait déborder la grille sur le bandeau partenaires.
- **Pas de mise en valeur de club** : en mode Résultats le sélecteur est masqué et
  `highlightedClub` passé à `null` (cartouche et fond rosé brouillaient la lecture vainqueur /
  perdant). Le club choisi est conservé pour le retour en Programmation.
- Hauteur de cellule identique à la Programmation sans highlight (152 px, grille jusqu'à y≈923).

---

## Matchs à adversaire unique (PDF)

Certains blocs du PDF Ten'Up ne contiennent qu'un seul joueur identifié — l'adversaire n'est pas encore désigné. Cette section décrit la gestion de ces blocs de bout en bout.

### Cas couverts

| Cas | Exemple PDF (page 5–6) | Comportement |
|---|---|---|
| **j1 connu, j2 absent** | LE BRAS Quentin (16:30) | Conserver le match, j2 laissé vide |
| **j2 connu, j1 absent** | TRESAL MAUROZ Maxime (16:30), DAUZAT Eliott (18:00) | Conserver le match, normaliser (voir ci-dessous) |
| **0 joueur connu** | "Places 17/18" (18:00) | Ignorer le bloc entièrement |

Les blocs "Places 17/18" sont sans joueur mais ont quand même un ancre `N° Court` — ils doivent être filtrés après parsing.

### Parsing PDF — changements

**Condition de validité d'un bloc** : passer de « j1 ET j2 présents » à « au moins un joueur présent ». En pratique : un bloc est conservé dès qu'il porte au moins un nom à `y≈150` ; les blocs « Places X/Y » n'en ont aucun et sont ignorés.

**Repérage des joueurs** : dans la colonne-match ancrée par `N° Court`, le créneau j1 est à `nc.x − 6` et le créneau j2 à `nc.x + 24`. Un nom est rattaché à j1 si `x < nc.x + 9`, sinon à j2. Classement et club suivent le même découpage ; avec un seul joueur, ils lui reviennent intégralement.

**Normalisation** : si seul le créneau j2 est renseigné, permuter j1 et j2 avant de pousser le match dans la liste. Résultat : le joueur connu est **toujours en position j1**. j2_* reste vide.

### Modèle de données

Aucun changement d'interface. Un match incomplet est simplement un `Match` avec `j2_nom === ""` (et `j2_prenom`, `j2_classement`, `j2_club` également vides). Pas de champ `incomplete` supplémentaire.

### Rendu `MatchCell`

Quand `match.j2_nom === ""` :

- **Côté j2** : afficher le texte `"À déterminer"` à la place du bloc joueur (prénom + nom + classement). Style : gris muted, taille identique au prénom, non gras.
- **Icône VS** : conservée entre j1 et le côté "À déterminer".
- **Club j2** : rien (champ vide, comportement déjà existant pour l'import CSV).
- **Highlight club** : le match incomplet ne peut pas être un derby. Si `j1_club === highlightedClub`, les effets club s'appliquent côté j1 normalement. Côté j2, aucun effet (pas de fond rosé, pas de `ClubLabel` coloré).

### Basculement vers Live Score

Les matchs WO et les matchs incomplets (`j2_nom === ""`) sont **exclus** du transfert. Seuls les matchs avec deux joueurs identifiés sont envoyés à Supabase.

Conséquences :
- Le compteur du bouton (`"Basculer N match(s) vers Live Score"`) ne compte que les matchs complets.
- Le payload `insert` ne contient que les matchs complets.
- Si tous les matchs sont incomplets, le bouton affiche `"Basculer 0 match(s) vers Live Score"` et peut rester désactivé.

---

## Points ouverts / évolutions possibles

- Stratégie de pagination alternative : par type de tournoi ou par moment de la journée (vs. découpage séquentiel actuel)
- Permettre de **réordonner** les matchs avant export
- Support multi-dates (actuellement, tous les matchs sont supposés partager la même date)
- Animation vidéo : publication directe en story Facebook / Instagram, récap au-delà de 9 lignes, flou de mouvement optionnel
