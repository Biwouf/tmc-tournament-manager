# Spec — Module Matches par équipe

> Statut : intégré (back-office)
> Dernière mise à jour : 2026-06-06

## Écarts d'implémentation vs spec initiale

- **Live Score** : le payload `live_matches` a été corrigé (`j1`…`j4` au lieu de
  `player1`…`player4`) — voir section *Intégration Live Score*.
- **Trigger `updated_at`** : la migration réutilise la fonction partagée `set_updated_at()`
  (définie dans `20260418_events.sql`) au lieu de redéfinir `set_updated_at_team_rencontres()`.
- **Routes** : `/team-matches/rencontre/new` est servie par `TeamRencontreForm` (création),
  `/team-matches/rencontre/:id` par `TeamRencontrePage` (suivi). La spec initiale mappait `new`
  vers `TeamRencontrePage`, ce qui contredisait la section *Formulaire de rencontre*.
- **Nommage** : la page détail d'équipe est `TeamEquipePage.tsx` (cohérent avec l'arborescence
  et les routes), pas `TeamMatcheEquipePage.tsx`.
- Le bucket `team-match-photos` et ses policies sont inclus dans la migration SQL.

---

## Objectif

Créer un module dédié à la gestion des rencontres par équipe dans le back-office. Ces rencontres sont actuellement stockées comme type d'événement, ce qui est inadapté (les joueurs n'ont pas à s'inscrire). Le nouveau module repart de zéro — aucune migration depuis `events`.

---

## Scope

- Back-office uniquement (pas de PWA dans cette version)
- Section Admin : gestion des saisons et compétitions
- CRUD des équipes du club dans chaque compétition
- Création et suivi des rencontres (score, photos)
- Intégration optionnelle avec le module Live Score

Hors scope : exposition PWA, notifications, statistiques de saison.

---

## Intégration dans l'app

- Nouvelle carte sur `AppHomePage` → label **"Matches par équipe"**, description **"Gérer les rencontres interclubs de l'équipe."**
- Route racine : `/team-matches`
- Navigation admin : `/team-matches/admin`
- Page principale : `src/pages/TeamMatchesPage.tsx`

---

## Modèle de données

### Types TypeScript (`src/types.ts`)

```ts
// --- Référentiel ---

export type TeamCompetitionNom = string; // Nom libre administrable (1 à 160 caractères).

export type TeamType = 'adultes' | 'jeunes';

export type TeamGenre =
  | 'hommes'
  | 'femmes'
  | 'mixte'
  | 'garcons'
  | 'filles';

// Libellé libre depuis 2026100403 (ex. '+70 ans') ; codes historiques conservés :
// 'seniors', '35_ans', '60_ans', '17_18', '15_16', '13_14', '11_12'.
export type TeamCategorie = string;

export type TeamFormat =
  | '2S1D'    // 2 simples et 1 double
  | '2S1D2'   // 2 simples et 1 double (double = 2 pts)
  | '3S1D'    // 3 simples et 1 double
  | '3S1D2'   // 3 simples et 1 double (double = 2 pts)
  | '4S1D2'   // 4 simples et 1 double (double = 2 pts)
  | '4S2D';   // 4 simples et 2 doubles

export type TeamDivision = 'R1A' | 'R1B' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6';

export type TeamStadeFinale = '1/16' | '1/8' | '1/4' | '1/2' | 'finale';

export type TeamMatchLineType = 'simple' | 'double';

export type TeamMatchGagnant = 'club' | 'adverse';

// --- Entités ---

export interface TeamSaison {
  id: string;
  label: string;       // ex. "2025/2026"
  actif: boolean;
  created_at: string;
}

export interface TeamCompetition {
  id: string;
  saison_id: string;
  tenup_url?: string | null; // Lien facultatif du championnat utilisé pour le préremplissage.
  nom: TeamCompetitionNom;
  type: TeamType;
  genre: TeamGenre;
  categorie: TeamCategorie;
  format: TeamFormat;
  created_at: string;
}

export interface TeamEquipe {
  id: string;
  competition_id: string;
  numero: number;           // 1, 2, 3…
  division: TeamDivision;
  nb_journees_poule: number;
  qualifiee: boolean | null; // null = non encore déterminé
  stade_finale_depart: TeamStadeFinale | null;
  created_at: string;
}

export interface TeamEtape {
  id: string;
  equipe_id: string;
  phase: 'poule' | 'finale';
  numero_journee: number | null;      // renseigné si phase = 'poule'
  stade_finale: TeamStadeFinale | null; // renseigné si phase = 'finale'
  created_at: string;
}

export interface TeamJoueur {
  prenom: string;
  nom: string | null;
  classement: string; // ex. "30", "15/2"
}

export interface TeamMatchLine {
  id: string;
  rencontre_id: string;
  ordre: number;
  match_type: TeamMatchLineType;
  joueurs_club: TeamJoueur[];
  joueurs_adverse: TeamJoueur[];
  live_match_id: string | null;
  score: string | null;         // saisie libre si pas de live
  gagnant: TeamMatchGagnant | null;
  created_at: string;
}

export interface TeamRencontre {
  id: string;
  etape_id: string;
  club_adverse: string;
  date_heure: string;          // ISO 8601
  domicile: boolean;
  score_club: number | null;
  score_adverse: number | null;
  photo_urls: string[];
  created_at: string;
  updated_at: string;
}
```

### Libellés d'affichage

| Valeur | Libellé affiché |
|---|---|
| `adultes` | Adultes |
| `jeunes` | Jeunes |
| `hommes` | Hommes |
| `femmes` | Femmes |
| `mixte` | Mixte |
| `garcons` | Garçons |
| `filles` | Filles |
| `seniors` | Seniors |
| `35_ans` | +35 ans |
| `60_ans` | +60 ans |
| `17_18` | 17/18 ans |
| `15_16` | 15/16 ans |
| `13_14` | 13/14 ans |
| `11_12` | 11/12 ans |
| `2S1D` | 2 simples et 1 double |
| `2S1D2` | 2 simples et 1 double (double = 2 pts) |
| `3S1D` | 3 simples et 1 double |
| `3S1D2` | 3 simples et 1 double (double = 2 pts) |
| `4S1D2` | 4 simples et 1 double (double = 2 pts) |
| `4S2D` | 4 simples et 2 doubles |

### Contraintes métier genre/type

Les valeurs de `genre` valides dépendent du `type` :

| type | genres valides |
|---|---|
| `adultes` | `hommes`, `femmes`, `mixte` |
| `jeunes` | `garcons`, `filles` |

`categorie` est un **libellé libre** depuis la migration `2026100403_team_categorie_libre.sql`
(1–40 caractères, au moins un caractère non blanc), comme le nom et la division. Le BO propose
des suggestions selon le `type` (`CATEGORIES_BY_TYPE`) sans les imposer :

| type | suggestions |
|---|---|
| `adultes` | Seniors, +35 ans, +45 ans, +55 ans, +60 ans, +65 ans, +70 ans, +75 ans |
| `jeunes` | 17/18 ans, 15/16 ans, 13/14 ans, 11/12 ans |

Les codes historiques (`seniors`, `35_ans`, `60_ans`, `17_18`…) restent en base et sont traduits
à l'affichage par `formatCategorie()` (BO `teamMatchLabels.ts`, PWA `matchesEquipes/labels.ts`) ;
toute autre valeur est affichée telle quelle. Une compétition historique réenregistrée depuis
l'admin stocke le libellé (`+35 ans`) à la place du code.

Au préremplissage Ten'Up, la fiche du championnat n'expose pas la catégorie : elle est déduite
du **nom** par `inferCategorie()` (ex. « GAN 70 MESSIEURS » → `+70 ans`, « … 13/14 ans » →
`13/14 ans`, « … Seniors » → `Seniors`), sinon laissée vide. L'admin la vérifie avant de créer.

---

## Infrastructure Supabase

### Migrations SQL

**Fichier** : `supabase/migrations/20260606_team_matches.sql`

```sql
-- ============================================================
-- SAISONS
-- ============================================================
CREATE TABLE IF NOT EXISTS team_saisons (
  id         UUID        DEFAULT gen_random_uuid() PRIMARY KEY,
  label      TEXT        NOT NULL,
  actif      BOOLEAN     NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

ALTER TABLE team_saisons ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team_saisons_all" ON team_saisons FOR ALL TO authenticated USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.team_saisons TO authenticated;

-- ============================================================
-- COMPÉTITIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS team_competitions (
  id         UUID        DEFAULT gen_random_uuid() PRIMARY KEY,
  saison_id  UUID        NOT NULL REFERENCES team_saisons(id) ON DELETE CASCADE,
  nom        TEXT        NOT NULL CHECK (nom IN (
                           'Pyrénées Interclubs', 'CODEP', 'GAN 35', 'Thénégal', 'Interclubs'
                         )),
  type       TEXT        NOT NULL CHECK (type IN ('adultes', 'jeunes')),
  genre      TEXT        NOT NULL CHECK (genre IN ('hommes', 'femmes', 'mixte', 'garcons', 'filles')),
  categorie  TEXT        NOT NULL CHECK (categorie IN (
                           'seniors', '35_ans', '60_ans', '17_18', '15_16', '13_14', '11_12'
                         )),
  format     TEXT        NOT NULL CHECK (format IN ('2S1D', '2S1D2', '3S1D', '3S1D2', '4S1D2', '4S2D')),
  terminee   BOOLEAN     NOT NULL DEFAULT false,  -- 20260820 : championnat clos
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

ALTER TABLE team_competitions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team_competitions_all" ON team_competitions FOR ALL TO authenticated USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.team_competitions TO authenticated;

-- ============================================================
-- ÉQUIPES
-- ============================================================
CREATE TABLE IF NOT EXISTS team_equipes (
  id                   UUID        DEFAULT gen_random_uuid() PRIMARY KEY,
  competition_id       UUID        NOT NULL REFERENCES team_competitions(id) ON DELETE CASCADE,
  numero               INTEGER     NOT NULL DEFAULT 1 CHECK (numero >= 1),
  division             TEXT        NOT NULL CHECK (division IN ('R1A', 'R1B', 'R2', 'R3', 'R4', 'R5', 'R6')),
  nb_journees_poule    INTEGER     NOT NULL CHECK (nb_journees_poule >= 1),
  qualifiee            BOOLEAN,    -- null = non déterminé, true/false après la phase de poule
  stade_finale_depart  TEXT        CHECK (stade_finale_depart IN ('1/16', '1/8', '1/4', '1/2', 'finale')),
  created_at           TIMESTAMPTZ DEFAULT now() NOT NULL
);

ALTER TABLE team_equipes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team_equipes_all" ON team_equipes FOR ALL TO authenticated USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.team_equipes TO authenticated;

-- ============================================================
-- ÉTAPES (journées de poule + phases finales)
-- ============================================================
CREATE TABLE IF NOT EXISTS team_etapes (
  id              UUID        DEFAULT gen_random_uuid() PRIMARY KEY,
  equipe_id       UUID        NOT NULL REFERENCES team_equipes(id) ON DELETE CASCADE,
  phase           TEXT        NOT NULL CHECK (phase IN ('poule', 'finale')),
  numero_journee  INTEGER,    -- renseigné si phase = 'poule'
  stade_finale    TEXT        CHECK (stade_finale IN ('1/16', '1/8', '1/4', '1/2', 'finale')),
  created_at      TIMESTAMPTZ DEFAULT now() NOT NULL,
  CONSTRAINT check_etape_phase CHECK (
    (phase = 'poule' AND numero_journee IS NOT NULL AND stade_finale IS NULL) OR
    (phase = 'finale' AND stade_finale IS NOT NULL AND numero_journee IS NULL)
  )
);

ALTER TABLE team_etapes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team_etapes_all" ON team_etapes FOR ALL TO authenticated USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.team_etapes TO authenticated;

-- ============================================================
-- RENCONTRES (une par étape)
-- ============================================================
CREATE OR REPLACE FUNCTION set_updated_at_team_rencontres()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE IF NOT EXISTS team_rencontres (
  id             UUID        DEFAULT gen_random_uuid() PRIMARY KEY,
  etape_id       UUID        NOT NULL UNIQUE REFERENCES team_etapes(id) ON DELETE CASCADE,
  club_adverse   TEXT        NOT NULL,
  date_heure     TIMESTAMPTZ NOT NULL,
  domicile       BOOLEAN     NOT NULL,
  score_club     INTEGER,
  score_adverse  INTEGER,
  photo_urls     TEXT[]      NOT NULL DEFAULT '{}',
  created_at     TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at     TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE TRIGGER team_rencontres_updated_at
  BEFORE UPDATE ON team_rencontres
  FOR EACH ROW EXECUTE FUNCTION set_updated_at_team_rencontres();

ALTER TABLE team_rencontres ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team_rencontres_all" ON team_rencontres FOR ALL TO authenticated USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.team_rencontres TO authenticated;

-- ============================================================
-- MATCHES INDIVIDUELS D'UNE RENCONTRE (optionnel)
-- ============================================================
CREATE TABLE IF NOT EXISTS team_match_lines (
  id              UUID        DEFAULT gen_random_uuid() PRIMARY KEY,
  rencontre_id    UUID        NOT NULL REFERENCES team_rencontres(id) ON DELETE CASCADE,
  ordre           INTEGER     NOT NULL DEFAULT 0,
  match_type      TEXT        NOT NULL CHECK (match_type IN ('simple', 'double')),
  joueurs_club    JSONB       NOT NULL DEFAULT '[]',    -- [{prenom, nom, classement}]
  joueurs_adverse JSONB       NOT NULL DEFAULT '[]',    -- [{prenom, nom, classement}]
  live_match_id   UUID        REFERENCES live_matches(id) ON DELETE SET NULL,
  score           TEXT,       -- saisie libre si pas de live, ex. "6-4 6-2"
  gagnant         TEXT        CHECK (gagnant IN ('club', 'adverse')),
  created_at      TIMESTAMPTZ DEFAULT now() NOT NULL
);

ALTER TABLE team_match_lines ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team_match_lines_all" ON team_match_lines FOR ALL TO authenticated USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.team_match_lines TO authenticated;
```

### Bucket Storage — `team-match-photos`

- **Visibilité** : publique
- **Formats acceptés** : `image/jpeg`, `image/png`
- **Taille max** : 10 Mo
- **Nommage** : `{rencontre_id}/{timestamp}-{nom-fichier-sanitizé}.{ext}`

```sql
INSERT INTO storage.buckets (id, name, public)
VALUES ('team-match-photos', 'team-match-photos', true);

CREATE POLICY "team_match_photos_read" ON storage.objects
  FOR SELECT USING (bucket_id = 'team-match-photos');

CREATE POLICY "team_match_photos_write" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'team-match-photos');

CREATE POLICY "team_match_photos_delete" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'team-match-photos');
```

---

## Section Admin — `/team-matches/admin`

Page `src/pages/TeamMatchesAdminPage.tsx`. Accessible depuis un bouton "Admin" dans le header de `TeamMatchesPage`.

### Gestion des saisons

Tableau ou liste des saisons existantes.

| Champ | Composant | Contrainte |
|---|---|---|
| Label | `<input type="text">` | Non vide, ex. "2025/2026" |
| Active | Toggle | Une seule saison active à la fois |

Actions : Créer, Modifier (inline), Supprimer (si aucune compétition liée).

**Règle** : activer une saison désactive automatiquement la précédente active.

### Gestion des compétitions

Par saison (filtrée sur la saison active par défaut, sélecteur pour les autres).

Tableau listant les compétitions avec colonnes : Nom, Type, Genre, Catégorie, Format,
**Terminé**.

**Terminé** est une case à cocher seule, sans libellé par ligne (`UPDATE
team_competitions.terminee`) : c'est le seul endroit d'où le flag se pilote. Une compétition
terminée sort de la grille active de `/team-matches` et bascule dans sa section repliée, sans
rechargement de page — rien n'est supprimé. L'effet se produisant sur un **autre** écran, il
reste écrit une fois sous le titre de section, doublé d'une infobulle sur la case ; la case
porte un `aria-label` nommant la compétition, puisqu'elle n'a pas de libellé visible.

Tant que `20260820_team_competitions_terminee.sql` n'est pas appliquée, PostgREST répond
`Could not find the 'terminee' column … in the schema cache`. Ce cas est intercepté et
remplacé par un message nommant la migration à appliquer, plutôt que de laisser remonter
l'erreur brute.

Actions : Modifier, Supprimer (si aucune équipe liée). Création par « Synchroniser Ten'Up » seulement
(« + Compétition » retiré le 25/11/2026).

**Formulaire de compétition** (modale, modification seulement) :

| Champ | Composant | Notes |
|---|---|---|
| Nom | `<input>` | Nom libre obligatoire, 1 à 160 caractères |
| Lien Ten’Up | `<input type="url">` + bouton | Facultatif ; préremplit le nom et les règles publiques du championnat |
| Type | Segmented `Adultes / Jeunes` | Conditionne genre et catégorie |
| Genre | `<select>` | Options filtrées selon le type |
| Catégorie | `<select>` | Options filtrées selon le type |
| Format | `<select>` | 5 options avec libellé complet |
| Troisième set des simples | `<select>` | Set classique ou super tie-break, choix obligatoire |

Le préremplissage Ten’Up ne crée aucune donnée : l’administrateur complète le genre et
la catégorie, vérifie les règles puis enregistre. Le nom et les règles sont
lus sur `/championnat/{id}`, indépendamment des filtres `division`, `phase`, `poule`
présents dans le lien fourni. Ces filtres sont conservés dans le lien enregistré.
Les formats non reconnus restent à renseigner.
Un championnat Ten’Up ne peut être associé qu’une fois par club et par saison.

Mise en service : migration `2026100101_admin_competitions.sql`, puis redéploiement
du worker, de la fonction `tenup-sync` et du back-office. Les noms existants sont conservés.

### Synchroniser Ten'Up (nouvelles équipes, 25/11/2026)

Bouton principal de l'en-tête, seul moyen d'ajouter compétitions et équipes au référentiel
(remplace « + Compétition » et « + Équipe »), pour la **saison sélectionnée** (grisé sans saison). `TenupTeamsSync.tsx`, même
logique que l'import des premiers pas (`clubImport.ts`, `SAAS_ONBOARDING.md` §10.6).

1. Lecture de la page des rencontres du club. `clubs.tenup_club_id` connu → dès le clic ; sinon le
   lien est demandé une fois, puis retenu par `tenup-sync` (clubs `internal` compris). « Changer de
   club » le remplace.
2. Seules les équipes absentes de la saison sont listées, par championnat (« Nouveau championnat »
   s'il n'existe pas). Aucune → « Aucune nouvelle équipe à ajouter », sur fond vert. Avertissement
   seulement si une **autre** saison est active (aucune saison active : rien).
3. **Peut-être déjà ajoutée** (décochée, `newClubTeams`) : le championnat compte déjà une équipe du
   même nom dans une autre poule, ou une équipe sans lien Ten'Up (créée à la main).
4. À la validation : fiche lue pour chaque championnat nouveau (champs non déduits demandés), puis
   poule par poule, lecture et `team_equipe_create`. Échecs réessayables. Rien n'est écrit avant. Fond animé par équipe
   (`tenup-row-*` de `index.css`, celui de la synchro des résultats).

Ni résultats ni mise à jour des équipes existantes. Les messages d'erreur partagés avec l'onboarding
perdent leur renvoi vers l'ajout par lien de poule ou à la main, absent ici (`advice`). Limites : Ten'Up ne liste que les équipes ayant
des rencontres à venir ; 5 lectures de la page par jour et par compte ; un championnat créé à la main
sans lien Ten'Up n'est pas reconnu et sera proposé comme nouveau.

### Gestion des équipes

Tableau des équipes de la saison sélectionnée : Équipe n°, Compétition, Division, Journées,
actions **Voir** (→ page équipe) et **Supprimer** (avec confirmation ; supprime les rencontres
en cascade).

Pas de création ici : « Synchroniser Ten'Up » (ci-dessus) ; « + Équipe » retiré le 25/11/2026.

---

## Module principal — `/team-matches`

### Vue Grille de saison — `TeamMatchesPage.tsx`

Trois vues (**Grille** par défaut, **Agenda**, **Liste**) partageant un même chargement,
doublées d'un **panneau latéral persistant** (372 px, `border-l`). Objectif : saisir un score
en **2 clics** (cellule → CTA du panneau) au lieu des 3 navigations de l'ancienne page liste.

`view` et `saisonId` sont persistés via `useLocalStorage` sous une clé préfixée club
(`tmc:${clubId}:team-matches:view`) : le retour depuis une page rencontre retrouve le contexte.
La grille se recharge au `focus` de la fenêtre, pour que le score qui vient d'être saisi
apparaisse immédiatement.

Le header ne porte plus les boutons « Admin », « Créer une équipe » ni « Créer une
compétition » : la création d'équipe et de compétition vit désormais dans
`TeamMatchesAdminPage`.

**Points d'entrée du référentiel** (il n'y en avait plus aucun après le retrait du bouton
« Admin » — l'accueil du BO ne pointait que vers `/team-matches`) :

- la carte **« Saisons & équipes »** de l'accueil du BO (`roles: ['admin', 'manager']`) ;
- les états vides de la grille, dont la formulation renvoyait au référentiel sans y mener :
  « Aucune saison », « Aucune compétition dans cette saison », « Aucune équipe dans cette
  compétition » portent chacun un lien vers `/team-matches/admin`.

#### Chargement — `useTeamSeasonGrid(saisonId)`

Un **seul** `select` imbriqué depuis la table racine, en remplacement de la cascade
séquentielle équipes → étapes → rencontres :

```ts
supabase.from('team_competitions')
  .select('*, team_equipes(*, team_etapes(*, team_rencontres(*)))')
  .eq('club_id', clubId)        // club_id dénormalisé (D11) : un seul filtre suffit
  .eq('saison_id', saisonId)
```

`team_match_lines` n'est **pas** chargée à ce niveau : elle l'est à la demande, quand une
cellule est sélectionnée. `team_rencontres.etape_id` étant `UNIQUE`, la relation imbriquée est
normalisée en objet unique **une fois** au sortir du hook.

Le hook expose des cellules déjà typées (`Cell`, `Colonne`, `CellState`) : les composants de
vue ne recalculent rien.

#### Colonnes d'un bloc compétition

| Phase | Règle |
|---|---|
| Poule | `max(nb_journees_poule, plus grand numero_journee)` sur **toutes les équipes du groupe** |
| Finale | une colonne par `stade_finale` **réellement présent** dans le groupe, ordonnée selon `STADES_FINALE` |

`nb_journees_poule` est une colonne de `team_equipes`, mutable (`handleDeleteJournee` la
réécrit) : deux équipes d'une même compétition divergent **par conception**. Le maximum est
donc pris sur le groupe, et jamais sur la seule valeur déclarée — une étape `J6` sur une
équipe à `nb_journees_poule = 5` doit s'afficher plutôt que disparaître en silence.

Côté finale, `stadesFromDepart()` crée **toutes** les étapes d'un coup : une équipe qualifiée
en 1/16 en porte 5 (`1/16`, `1/8`, `1/4`, `1/2`, `finale`). Une colonne « Finales » unique
masquerait les scores des tours déjà joués. `handleDeleteStade` ne renumérote pas : les trous
dans la série des stades sont légitimes et ne sont pas comblés.

Pire cas de largeur : `1 + 11 + 5` colonnes ≈ 2090 px. La largeur minimale est **calculée**
(`gridMinWidth`), la zone scrolle horizontalement plutôt que de compresser, et la colonne
équipe est `position: sticky; left: 0`.

#### Cascade d'état d'une cellule

Une cellule = une `team_etape` (poule `numero_journee` ou finale `stade_finale`) d'une équipe.
**L'ordre compte** — `wo` passe avant les scores, puisqu'un WO renseigne le score
automatiquement (`totalPointsFormat(format)` à 0) : testé après, tous les WO gagnés
s'afficheraient en `win`.

| Ordre | État | Condition | Rendu |
|---|---|---|---|
| 1 | `na` | l'étape n'existe pas pour cette équipe | hachuré, bordure pointillée, non focusable, `<div>` inerte |
| 2 | `none` | étape sans rencontre | fond blanc, `–`, « à programmer », cliquable pour créer |
| 3 | `wo` | `rencontre.wo` | fond neutre, libellé `WO`, sous-titre = le score |
| 4 | `todo` | date passée, `score_club` **ou** `score_adverse` null | rouge plein, `· ·`, « à saisir » |
| 5 | `win` | scores saisis, `score_club > score_adverse` | vert, `4–1` |
| 6 | `loss` | scores saisis, `score_club < score_adverse` | rouge clair |
| 7 | `draw` | scores saisis, égalité | jaune, sous-titre `Nul` |
| 8 | `next` | rencontre existe, date future | rose clair, `–`, sous-titre = club adverse |

Une rencontre sans score n'est jamais vide : `–` = « rien à saisir », `· ·` = « score
manquant ». `na` et `none` sont **visuellement distincts sans survol** : `na` = « cette équipe
n'a pas cette journée » (mort), `none` = « l'étape existe, la rencontre reste à programmer ».

Le **match nul existe** : les formats `3S1D` (4 points), `4S1D2` et `4S2D` (6 points)
permettent un score à égalité, et
`TeamScoreSection` expose deux inputs libres quel que soit le format. Le bilan d'équipe compte
les nuls séparément (`R3 · 2V · 1N · 0D`) ; le segment `N` n'apparaît que si le compte est > 0.

**Limite assumée : pas d'état « en cours ».** Le savoir supposerait de lire
`team_match_lines.live_match_id`, or les lines ne sont volontairement pas chargées à ce
niveau. Une rencontre en cours apparaît en `todo` dès que sa date est passée.

#### Compteurs et définition du week-end

- `scores à saisir` = cellules `todo`, sections terminées exclues ;
- `équipes en cours` = équipes des compétitions non terminées ;
- `rencontres ce week-end` = rencontres `next` dans le week-end courant.

Le week-end a **une seule définition**, dans `components/teamMatches/weekend.ts` :
**vendredi 18:00 → dimanche 23:59:59.999**, en heure locale (`date_heure` est un `TIMESTAMPTZ`
que `new Date(iso)` ramène en local). `currentWeekendRange` / `nextWeekendRange` /
`lastWeekendRange` servent le compteur, la vue Agenda **et** la présélection de l'affiche —
trois définitions divergentes feraient trois bugs. Le décalage ±1 semaine se fait en jours
calendaires : en millisecondes, le vendredi dérive d'une heure au passage à l'heure d'été.

L'annonce du week-end (`PosterPanel`) groupe **par semaine** (lundi → dimanche, `weekRange`) les
seules rencontres **annonçables** (`isAnnounceable`, 12/12/2026) : ni jouées (score saisi ou WO),
ni **passées** — une rencontre est passée à **J+1**, à 0 h le lendemain de sa date. Groupes :
la **semaine à annoncer** (`announceWeek` : celle de la première rencontre annonçable, ou de la
rencontre d'où l'on vient), libellée « Week-end du 12 – 13 décembre » ou « Semaine du … » si une
rencontre tombe hors du week-end, présélectionnée · **Semaine suivante** · **Plus tard** (« Autres
rencontres » s'il contient des rencontres antérieures). Le dimanche soir, le week-end en cours
reste présélectionné tant qu'une rencontre du dimanche n'a pas de score ; le lundi, on passe au
suivant. Avant le 12/12/2026, la présélection prenait la semaine courante, week-end joué compris.

#### Championnats terminés

`team_competitions.terminee` (migration `20260820_team_competitions_terminee.sql`) sort une
compétition de la grille active et la place dans une section repliée « Championnats terminés
(n) », à `opacity .75` avec un badge « Terminé ». Le flag est **explicite**, piloté par une
case à cocher dans `/team-matches/admin` — jamais dérivé d'un calcul sur les étapes : une
compétition peut être finie pour le club alors qu'une phase finale reste programmée.

#### Vue Agenda

Sections, bornes issues du helper partagé, section vide masquée :
**À saisir** (rencontres jouées sans score) · **Cette semaine** (rencontres à venir de la
semaine en cours, avant le vendredi soir) · **Ce week-end** · **À venir · 2 – 8 novembre**
(une section par semaine lundi → dimanche, pour **toutes** les rencontres à venir) ·
**Déjà jouées** (dernier week-end écoulé, avec le score).

Avant le 26/10/2026, la vue s'arrêtait au week-end suivant et ne retenait que les créneaux
vendredi 18h → dimanche : les rencontres plus lointaines, ou jouées en semaine (11 novembre),
n'apparaissaient nulle part. Une ligne = pastille date/heure ·
chaîne `Compétition · Catégorie · Éq. n · Jn` + club adverse · `Au club` / `Déplacement` ·
tag d'état à droite. Le clic sélectionne la rencontre dans le panneau sans changer de vue.

#### Export du calendrier

Entrée « Exporter le calendrier » du menu « ⋮ » de l'en-tête (et bouton calendrier du header de la PWA, à
gauche du profil, pour tout membre connecté) : PNG d'une grille **date × équipe** des rencontres
du jour et à venir, hors WO (compétitions non terminées côté BO ; toutes les équipes de la
saison affichée côté PWA, quel que soit le filtre). Colonnes = équipes (compétition, genre,
catégorie, numéro), lignes = jours portant au moins une rencontre, groupés par mois. Une
cellule = club adverse + heure ; à domicile en aplat de la couleur du club, à l'extérieur en
contour. Logique et rendu dans `shared/teamCalendar.ts` / `shared/TeamCalendarImage.tsx`.

#### Vue Liste

Une ligne par équipe : `Équipe` (+ compétition) · `Div.` · `Avancement` (pastilles J1…Jn
colorées par état, `na` inclus) · `Bilan` · `État` (phase en cours ou issue finale) · `Ouvrir`,
qui bascule en vue Grille sur l'équipe (et déplie la section terminée si besoin). Les équipes
de compétitions terminées sont à `opacity .6`.

#### Panneau latéral — mode « rencontre » (`RencontrePanel`)

Chaîne de contexte · titre `etapeLabel()` + club adverse · état/date/lieu · bloc score 32px ·
liste des `team_match_lines` (chargée à la sélection, requête annulable, `.eq('club_id', …)`,
sans cache — le retour depuis la page rencontre doit voir les lines à jour) · CTA principal
`Voir la rencontre` (`Créer la rencontre` si l'étape n'en a pas) · bouton `Déclarer un WO` /
`Annuler le WO`.

Les deux boutons **ouvrent la page rencontre**, seule surface d'édition (score, compo, photos,
WO, actu, live).

Au chargement, la **première rencontre `todo`** est présélectionnée, sinon la prochaine à
venir. La sélection porte sa saison : changer de saison l'invalide.

#### Annonce du week-end (`PosterPanel`, `/medias?type=equipes`)

Écran unique depuis le 12/12/2026 (brief « visuels d'annonce », PR BO) : il remplace le panneau
latéral de `/team-matches` et l'ancienne `GeneratePosterModal`. Trois colonnes : **sélection** à
gauche, **aperçu A4** au milieu (échelle 0,22, 311 × 440 px), **export** à droite — visibles sans
défiler à 1440 px. Rien n'est téléchargé localement sans clic, **pas d'upload Supabase**.

- **Une seule porte** : « Générer une affiche » (menu « ⋮ » de `/team-matches` et panneau vide)
  ouvre `/medias?type=equipes&rencontre=<id>` avec la rencontre sélectionnée ; sa semaine est
  présélectionnée (`focusId`). « Annonce du week-end » est la 1ʳᵉ carte de `/medias` et la carte
  par défaut.
- **Export** : « Télécharger l'affiche JPEG » (calculé au clic, plus de bouton « Générer ») ·
  « Image story 1080 × 1920 » (la vignette du modèle au `posterTime`, `stillPng`, sans affiche
  préalable) · « Préparer la vidéo (MP4) » (monte `RencontresAnimationSection` : lecteur, MP4,
  publication en story Facebook). La case « Générer aussi la vidéo dans la foulée » n'existe plus
  ici. Modèle (`useTemplateChoice`) et case « Avec la compo » sont dans la colonne d'export et
  valent pour l'image comme pour la vidéo ; le moteur `useRencontresVideo` est tenu par
  `PosterPanel`. Depuis S7b, l'étape « Vos affiches » des premiers pas réutilise ce hook.

- **Source** : les rencontres à venir déjà chargées par le hook de grille (plus de requête
  dédiée), annonçables seulement, groupées par semaine (cf. plus haut) avec un bouton « Tout
  prendre » par groupe.
- **Présélection** : les rencontres annonçables de la semaine à annoncer, triées par
  `date_heure`, tronquées à `MAX_POSTER_MATCHES = 8`.
  Regroupement, présélection, coches et export vivent dans `poster/posterSelection.ts` depuis
  S7 : l'étape « Vos affiches » des premiers pas les réutilise. Au-delà de 8, le clic est ignoré et un message
  le dit ; le compteur affiche `n sur 8 max.`
- **Conversion** : `rencontreToTeamMatch()` (dans `components/teamMatches/poster/posterHelpers.ts`)
  mappe chaque rencontre en `TeamMatch` — genre déduit de `competition.genre`, type de
  `competition.categorie` (affichée via `formatCategorie`), `teamNumber = numero` (sans plafond),
  `location` selon `domicile`, date/heure locales, et `stage` (stade de phase finale, `null` en
  poule) via `finalStageLabel(etape)` (5ᵉ argument `etape`, après `publicUrl`).
- **Phase finale sur les visuels** (02/12/2026) : depuis la synchro Ten'Up de la phase finale
  (#296), ses rencontres arrivent sur l'affiche, la story et les visuels de résultat. Une
  qualification en phase finale reste exceptionnelle : elle s'y distingue par une **pastille dorée
  du stade** (« 1/4 de finale », « Demi-finale », « Finale » ; « Phase finale » si le stade manque),
  or `FINALE_GOLD` et texte encre, **quel que soit le stade**. `finalStageLabel` et `FINALE_GOLD`
  vivent dans `shared/resultPoster.ts` (partagé BO / PWA). Les rencontres de poule ne changent pas.
  - *Affiche* : carte cerclée d'or et pastille 🏆 du stade sur la ligne « Équipe n ».
  - *Story*, tous les modèles (`TplRencontre.stage` pour les trois modèles en aperçu, helper
    `stagePill` de `_kit/fx.ts`) : **Classique** — liseré doré autour de la carte, pastille après
    l'horaire, au récap et sur l'écran compo ; **Affiche matchday** — pastille à droite de
    « ÉQUIPE n », ligne cerclée d'or au programme ; **Court** — carte cerclée d'or et pastille à
    droite de « ÉQUIPE n », ligne cerclée d'or au tableau ; **Broadcast** — pastille après la
    catégorie dans l'en-tête, panneau du club cerclé d'or, pastille et filet doré au programme.
  - *Visuel de résultat* (page rencontre, `/medias`, images de l'actu générée, PWA) : le stade
    quitte la 2ᵉ ligne d'en-tête (« Équipe n » seul) pour une pastille dorée au-dessus du score ;
    une **victoire** dit la qualification (« QUALIFIÉS POUR LA DEMI-FINALE », « … POUR LES 1/4 DE
    FINALE ») ou le titre (« CHAMPIONS »), au féminin pour les compétitions `femmes` / `filles`
    (« QUALIFIÉES », « CHAMPIONNES »), dans un bandeau doré élargi au texte. Défaite, nul et WO
    gardent leur verdict. `resultPosterTitles` rend `phase` et `winVerdict` en plus de `heading`
    et `stage` : les appelants qui l'étalent dans l'entrée du rendu n'ont rien à changer.
  - *Actu générée* : inchangée, les faits envoyés à Claude portent déjà le stade (`journee`).
- **Libellé de compétition** (S7b, 14/11/2026) : `posterCompetitionLabel(nom, genre, categorie)`
  (`teamMatchLabels.ts`) écrit « nom - genre - catégorie » **sans répéter ce que le nom Ten'Up dit
  déjà** : casse, accents et pluriel ignorés, synonymes de `GENRE_WORDS` (Dames = Femmes, Messieurs =
  Hommes, Féminin…) ; une catégorie jeunes est reconnue par sa paire (`15/16`, `15-16`), une catégorie
  vétérans par son âge en nombre isolé (`GAN 45 DAMES`), les autres par leurs mots. « GAN 45 DAMES
  (MPY) » reste tel quel, « Pyrénées Interclubs » devient « Pyrénées Interclubs - Hommes - Seniors ».
  Catégorie vide : omise.
- **Hauteur des cartes** (S7b) : avec partenaires, les cartes s'arrêtent à y = 1720 ; **sans
  partenaires, à y = 1940** (60 px du bas), pour ne pas laisser 280 px vides. La colonne date des
  cartes compactes (≥ 5 rencontres) est resserrée (padding 6 px, écart 4 px, jour en 60 px) : à 8
  rencontres avec partenaires (cartes de 165 px), la pastille d'heure était coupée de 31 px.
- **Rendu** : `TeamMatchImagePreview` monté hors viewport (`position: fixed; left: -99999`)
  → `html-to-image#toJpeg` (q=0.92, pixelRatio 2, `exportPosterJpeg`), plus un aperçu A4 mis à l'échelle dans le
  panneau. L'aperçu suit chaque coche (c'est du DOM React), mais **`toJpeg` n'est déclenché
  que par le bouton** : à `pixelRatio: 2` sur une A4, l'appeler à chaque coche ferait ramer
  le panneau.
- **Fond de l'affiche** (multi-tenant, PR7) : **`config.posters.team_match_backgrounds`**, la
  **liste** des fonds uploadés par le club depuis *Admin › Configuration du site › Affiches* —
  plus de `/template_event.png` figé aux couleurs de CAC. Chaque fond porte un **nom** et une
  **image** ; un sélecteur de vignettes (`PosterBackgroundPicker`) s'affiche dans le panneau, le
  choix vaut pour la génération en cours et retombe sur le premier fond. Le JPEG est calculé au
  clic, donc toujours avec le fond affiché. ⚠️ **Sans aucun fond, « Télécharger l'affiche » est
  désactivé** (l'image story et la vidéo restent possibles) et un message renvoie vers `/admin/site`. C'est **`PosterPanel`** qui lit la
  config et passe l'URL en **prop** : `TeamMatchImagePreview` est monté **deux fois** sur cet
  écran (aperçu + nœud d'export), et il reste un composant de présentation. Gabarit contrôlé avant
  l'upload : **proportions A4 (ratio ≈ 0,707) à 2 % près** et **1414 × 2000 px au minimum** —
  pas une définition au pixel près, un 2480 × 3508 convient. Le contenu s'écrit de `y = 245` à
  `y = 1720` avec 60 px de marge, et l'`<img>` est en `width/height: 100%` **sans
  `object-fit`** : une image aux mauvaises proportions y serait **étirée en silence**. ⚠️ L'`<img>` porte **`crossOrigin="anonymous"`** :
  le fond vient du Storage, donc d'une autre origine, et sans cet attribut le **JPEG exporté**
  sortirait sans fond alors que l'aperçu resterait parfait.
  **Fond par défaut (SaaS S7)** : un club self-serve reçoit dans ses premiers pas un fond
  « Aux couleurs du club », dessiné dans le navigateur (`lib/clubPosterBackground.ts` : en-tête
  0 → 245 px avec logo ou initiales, titre et nom ; dégradé et lignes de court sans texte en
  dessous) et inscrit dans cette liste comme un fond normal, seulement si elle est vide et jamais
  pour un club `internal` (`SAAS_ONBOARDING.md` §11). Aucun cas particulier dans le rendu.
- **Couleur de l'affiche** : `config.brand.color`, lue par `PosterPanel` et passée en prop
  **`color`** pour la même raison que le fond. Elle peint le fond uni, le jour, l'heure (texte +
  bordure de la pastille), « Équipe n » et son tiret, et la case « Au club ». La case
  « Déplacement » prend la **secondaire** du club (prop `secondary` : `brand.color_secondary`, à
  défaut `brand.color_accent`), texte blanc ou encre selon le contraste, si `clubPalette` la juge
  lisible et distincte de la principale ; sinon elle reste noire (`#1a1416`) — 14/12/2026. Le fond de la colonne date et son séparateur pointillé sont
  dérivés par `clubTint` (`lib/theme.ts`), comme l'affiche de `/medias` :
  `clubTint(brand, 100, 98)` et `clubTint(brand, 69, 87)`. Repli **`#c8102e`** si la couleur est
  vide ou illisible ; ces nuances redonnent alors `#fef6f7` / `#f5c7ce` (au lieu de `#fff5f6` /
  `#f5c8cf`, écart d'un point). Les couleurs sont posées en **variables CSS** (`--poster-brand`,
  `--poster-soft`, `--poster-dash`) sur la racine `.tmc-poster` : `POSTER_STYLES` reste une
  feuille statique, et `html-to-image` les résout à l'export.
- **Partenaires** : les logos de `config.partners` sont posés sous les cartes par
  `PosterPartnersBand` (composant partagé avec `/medias`, cf. `GEN_PROG.md`
  § Bandeau partenaires) : **le fond ne doit plus dessiner les partenaires**, sinon ils sortent
  en double. Même règle que les deux autres affiches : **10 au plus** (`drawPosterPartners`),
  2 rangées de 5 (6 → 3 + 3), tirage au hasard au-delà avec « Autre tirage », case
  **« Afficher les partenaires en bas de l'affiche »** cochée par défaut et non enregistrée,
  absente si aucun partenaire n'a de logo. C'est `PosterPanel` qui tire et passe les logos en
  prop `partnerLogos`, pour que l'aperçu et le nœud d'export soient identiques ; un nouveau
  tirage ou la case **invalident le JPEG déjà généré**. Géométrie : rangées de 78 px, 18 px
  d'écart, 25 px du bas (l'affiche de programmation ×1,78), soit y ≈ 1800 → 1975, sous la
  limite de 1760 px laissée libre par les cartes (qui s'arrêtent à 1720).
- **Téléchargement** : `<a download="affiche-rencontres-YYYY-MM-DD.jpg">`, où la date est
  celle du **samedi** du week-end concerné.
- **Bouton** : « Télécharger l'affiche JPEG » → « Génération de l'affiche… » pendant `toJpeg`.

#### États de chargement et d'erreur

Squelette de grille (lignes grises) plutôt qu'un « Chargement… » centré ; bandeau rouge
nommant les migrations à appliquer en cas d'erreur ; états vides explicites par vue.

---

### Page équipe — `TeamMatcheEquipePage.tsx`

Route : `/team-matches/equipe/:id`

**En-tête** :
- Compétition : nom, catégorie, genre (ex. "Pyrénées Interclubs — Hommes Seniors")
- Saison
- "Équipe N — Division RX"
- Badge statut : En poule (Jx/N) | Qualifiée | Éliminée | Phase finale (stade)

**Section Phase de poule** :

Tableau des journées (J1 à JN). Chaque ligne affiche :
- Numéro de journée (ex. "J3")
- Si une rencontre est créée : club adverse, date, lieu (domicile/extérieur), score final (si saisi) ou badge "À jouer" + bouton **Supprimer** (supprime la rencontre et ses matches en cascade ; la ligne repasse à l'état vide)
- Si aucune rencontre : bouton "+ Créer la rencontre" + bouton **Supprimer** (supprime la journée). À la suppression : renumérotation des journées restantes (1..M) et mise à jour de `nb_journees_poule`. La dernière journée ne peut pas être supprimée (min. 1).

**Bouton "Qualifier pour les phases finales"** (visible dès que `qualifiee` est null — **aucun prérequis sur les rencontres de poule**, pour permettre de configurer directement la phase finale d'une équipe saisie a posteriori) :
- Ouvre une modale avec :
  - Toggle : "Qualifiée / Éliminée"
  - Si Qualifiée : `<select>` du stade de départ (1/16, 1/8, 1/4, 1/2, Finale)
- À la validation : UPDATE `team_equipes` (qualifiee + stade_finale_depart) + génération des étapes de la phase finale selon le stade de départ (voir ci-dessous)

**Section Phase finale** (visible uniquement si `qualifiee = true`) :

Même tableau que la poule, mais avec les stades comme intitulés de ligne. Les stades sont générés séquentiellement à partir du stade de départ (ex. si départ = "1/4" → [1/4, 1/2, Finale]). Si l'équipe est éliminée à un stade (première rencontre de phase finale où `score_club < score_adverse` — couvre aussi le WO défaite, dont le score auto est `0` < `totalPointsFormat`), **les stades suivants sont masqués** : seuls les stades jusqu'au stade perdu (inclus) sont affichés (`finaleEtapesVisibles`). Contrairement à la poule, où toutes les journées s'affichent quel que soit le résultat des rencontres précédentes.

Affichage du résultat d'une ligne avec rencontre : badge **WO** (orange) si `rencontre.wo`, sinon le score `score_club – score_adverse` s'il est saisi, sinon le badge « À jouer ».

Comme en poule, chaque ligne de stade affiche un bouton **Supprimer** : sur une ligne avec rencontre il supprime la rencontre (cascade), sur une ligne vide il supprime le stade (`team_etapes`). La suppression d'un stade est unitaire (pas de renumérotation, pas de garde « min. 1 ») — utile pour retirer un stade de départ saisi trop tôt.

L'en-tête de la section porte un bouton **Annuler la qualification** : il supprime tous les stades de phase finale de l'équipe (et leurs rencontres, en cascade) puis remet `qualifiee = null` et `stade_finale_depart = null`. L'équipe repasse à l'état non tranché → le bouton « Qualifier pour les phases finales » réapparaît, permettant de reconfigurer avec le bon stade de départ. C'est la porte de sortie si tous les stades ont été supprimés (sinon l'équipe resterait bloquée : `qualifiee = true` sans aucun stade ni moyen d'en regénérer).

**Génération des étapes de phase finale** : au moment de la qualification, insérer dans `team_etapes` une ligne par stade depuis `stade_finale_depart` jusqu'à `finale`.

Ordre des stades : `['1/16', '1/8', '1/4', '1/2', 'finale']`. Si le stade de départ est `1/4`, insérer 3 étapes (`1/4`, `1/2`, `finale`).

**Bouton « Synchroniser la phase finale »** (30/11/2026, équipe importée de Ten'Up : `tenup_team_id` et `tenup_source_url` renseignés) : dans l'en-tête de la phase de poule tant que l'équipe n'est pas qualifiée, puis dans celui de la phase finale. Ten'Up publie la phase finale comme une phase sans poule de la même division (« Tableau Final D1 ») ; ses rencontres n'ont pas de segment `/poule/` dans leur lien. Le worker (`kind: 'final'`) lit, depuis le lien de la poule, les phases suivantes de la division et garde les tableaux. `team_tenup_final_apply` cherche l'équipe par son identifiant Ten'Up (le même dans la poule et le tableau) :
- absente de tout tableau : rien ne change (« ne figure pas (encore) dans un tableau ») ;
- présente : `qualifiee = true`, `stade_finale_depart` = stade de son premier tour (tour n sur N : la finale est le tour N, les 1/2 le tour N-1…), étapes manquantes créées, étapes vides antérieures au départ supprimées (refus si l'une a une rencontre) ;
- une rencontre n'est créée que lorsque Ten'Up affiche **les deux équipes** : le tour suivant n'est connu qu'après la victoire au tour précédent, il faut donc resynchroniser après chaque tour. Création à 09:00 (heure de Paris), domicile d'après Ten'Up, lien de la feuille gardé (`tenup_side` = 0 si l'équipe reçoit) pour la synchro des résultats ;
- rencontre déjà là : adversaire, domicile et jour mis à jour (heure conservée ; jour du club conservé si `date_manuelle`) ; une rencontre saisie à la main sur ce stade reçoit le lien ; une autre feuille déjà liée est refusée.
Même synchro pour toute la saison : menu « ⋮ » de l'onglet Rencontres › « Synchroniser les phases finales » (`TenupFinalBatchSync`). Équipes retenues (`tenupFinalCandidates`) : importées de Ten'Up, pas éliminées (`qualifiee = false` ou stade de finale perdu), déjà qualifiées ou dont toutes les rencontres de poule sont passées. Une équipe après l'autre (le worker ne lit qu'une page à la fois) ; quota par minute → pause de 30 s, worker occupé → 15 s, deux reprises au plus ; « Arrêter après l'équipe en cours ».
Une défaite sur Ten'Up est signalée (« Équipe éliminée ») ; l'équipe reste qualifiée (`qualifiee = true`), le stade perdu masque les suivants comme ci-dessus.

---

### Formulaire de rencontre — `TeamRencontreForm.tsx`

Routes : `/team-matches/rencontre/new?etapeId=…`, `/team-matches/rencontre/:id/edit`

**Champs** :

| Champ | Composant | Contrainte |
|---|---|---|
| Club adverse | `<input type="text">` | Obligatoire, non vide |
| Date et heure | `<input type="datetime-local">` | Obligatoire |
| Lieu | Segmented `Au club / Déplacement` | Obligatoire |

Contexte affiché en lecture seule en haut du formulaire : compétition, étape (ex. "J3" ou "1/4 de finale"), équipe.

---

### Page de suivi d'une rencontre — `TeamRencontrePage.tsx`

Route : `/team-matches/rencontre/:id`

**En-tête** : contexte complet (compétition, étape, équipe, club adverse, date, lieu).

#### Section "Matches de la rencontre" (optionnel)

Affiche les matches individuels déjà créés (liste de `TeamMatchLine`).

Bouton "+ Ajouter un match" → ouvre une modale de saisie :

| Champ | Composant | Notes |
|---|---|---|
| Type | Segmented `Simple / Double` | |
| Joueurs du club | N champs (N=1 si simple, N=2 si double) | Prénom (obligatoire), Nom (optionnel), Classement (obligatoire) |
| Joueurs adverses | N champs | Prénom (obligatoire), Nom (optionnel), Classement (obligatoire). Club = club adverse de la rencontre (hérité, affiché en lecture seule) |

Validation : prénom et classement obligatoires pour chaque joueur.

Trois états d'une ligne de match :

1. **Sans résultat, pas de live** (`gagnant` null, `live_match_id` null) — rangée d'actions :
   - **Saisir le score** → modale dédiée (`TeamMatchScoreModal`) : vainqueur (segmented `Notre club / Adverse`) + score libre optionnel (ex. "6-4 6-2"). Met à jour `team_match_lines.gagnant` et `.score`. Permet de renseigner un résultat **sans passer par le Live Score**.
   - **Modifier** → réouvre la modale joueurs pré-remplie
   - **Basculer vers le Live Score** — voir section dédiée ci-dessous
   - **Supprimer**
2. **Terminé manuel** (`gagnant` renseigné, `live_match_id` null) — la rangée d'actions est **repliée** en un simple badge **« Terminé »** (vert), cliquable pour rouvrir la modale de score. La modale propose alors **« Retirer le résultat »** (remet `gagnant`/`score` à null → retour à l'état 1 avec ses actions).
3. **Relié au live** (`live_match_id` renseigné) — badge "En live" / "Terminé · voir le live" + lien vers le live (pas d'édition directe — le résultat vient du live).

Le vainqueur/score saisi (`gagnant`, `score`) s'affiche sous les joueurs de la ligne.

**Nombre attendu de matches** : affiché selon le format de la compétition (ex. "3/4 matches saisis" pour `3S1D2` → 3 simples + 1 double = 4 attendus). Pas de blocage si **incomplet** (on peut saisir moins).

**Contrainte de composition (sécurité)** : on ne peut pas dépasser le nombre de simples/doubles du format. Concrètement (`FORMAT_SPECS`) :
- Dans `TeamMatchLineModal`, un type dont toutes les places sont prises est **désactivé** ; le type par défaut est le premier type encore disponible ; un indicateur « Restant — simples : X, doubles : Y » est affiché. La sauvegarde refuse un type complet (filet de sécurité).
- Le bouton **« + Ajouter un match »** est désactivé quand le total attendu du format est atteint.
- Les places restantes excluent le match en cours d'édition (on peut toujours rééditer un match existant).

#### Section "Score final"

Saisie du score global de la rencontre.

| Cas | Comportement |
|---|---|
| Aucun match n'a de vainqueur | Deux `<input type="number">` : "Notre score" / "Score adverse" (saisie manuelle) |
| Au moins un match a un `gagnant` (saisi manuellement **ou** via le live) | Score calculé automatiquement à partir des `gagnant` des `TeamMatchLine`. Affichage en lecture seule. Bouton "Recalculer" pour forcer le recalcul. |

Calcul du score auto : somme des points gagnés selon le format. Exemple pour `3S1D2` :
- Chaque simple gagné = 1 pt
- Double gagné = 2 pts
- Score affiché : points pour le club / points pour l'adverse

Le score est sauvegardé dans `team_rencontres.score_club` et `score_adverse` à chaque modification.

#### Section "Photos"

Upload multiple de photos (JPEG/PNG, max 10 Mo chacune).

- Aperçu en grille (miniatures, supprimables)
- À la sauvegarde : upload vers le bucket `team-match-photos`, URLs ajoutées à `photo_urls`
- Suppression d'une photo : retire du bucket et du tableau

Bouton **"Créer une actu"** (visible si au moins une photo) : redirige vers `/actus/new` avec un état pré-rempli transmis via `sessionStorage` ou `location.state` :
```ts
{
  titre: `Match par équipe — ${club_adverse} (${date courte})`,
  // Pas de corps pré-rempli — l'utilisateur rédige le texte
  image_urls: photo_urls  // les photos de la rencontre
}
```
L'`ActuForm` existant doit lire cet état et pré-remplir les champs si présent.

---

## Intégration Live Score

### Basculement d'un match vers le Live Score

Depuis `TeamRencontrePage`, bouton **"→ Live Score"** sur chaque `TeamMatchLine` sans `live_match_id`.

**Payload inséré dans `live_matches`** (colonnes réelles : `j1_*`…`j4_*`, cf. migration
`20260423_live_matches.sql`). Convention d'équipe de `live_matches` : **équipe 1 = `j1` (+ `j3`
en double)**, **équipe 2 = `j2` (+ `j4` en double)**. Notre club est donc l'équipe 1, l'adverse
l'équipe 2 :

```ts
{
  match_date: 'YYYY-MM-DD',   // partie date de rencontre.date_heure (NOT NULL)
  start_time: 'HH:MM',        // partie heure de rencontre.date_heure
  match_type: line.match_type,
  type_tournoi: `${competition.nom} — ${etape_label_court}`, // ex. "Pyrénées Interclubs — J3"

  // Équipe 1 = notre club (j1, + j3 en double). j1_nom NOT NULL → '' si nul.
  j1_prenom: line.joueurs_club[0].prenom,
  j1_nom:    line.joueurs_club[0].nom ?? '',
  j1_classement: line.joueurs_club[0].classement,
  j1_club:   '',
  j3_prenom: isDouble ? line.joueurs_club[1].prenom : null,
  j3_nom:    isDouble ? (line.joueurs_club[1].nom ?? '') : null,
  j3_classement: isDouble ? line.joueurs_club[1].classement : null,
  j3_club:   isDouble ? '' : null,

  // Équipe 2 = club adverse (j2, + j4 en double). j2_nom NOT NULL → '' si nul.
  j2_prenom: line.joueurs_adverse[0].prenom,
  j2_nom:    line.joueurs_adverse[0].nom ?? '',
  j2_classement: line.joueurs_adverse[0].classement,
  j2_club:   rencontre.club_adverse,
  j4_prenom: isDouble ? line.joueurs_adverse[1].prenom : null,
  j4_nom:    isDouble ? (line.joueurs_adverse[1].nom ?? '') : null,
  j4_classement: isDouble ? line.joueurs_adverse[1].classement : null,
  j4_club:   isDouble ? rencontre.club_adverse : null,

  status: 'pending',
}
```

Après l'INSERT réussi : UPDATE `team_match_lines.live_match_id` avec l'UUID du live créé.

> **Note d'implémentation** — la version initiale de cette spec décrivait des colonnes
> `player1_*`…`player4_*` et un mapping club=`player1/2` / adverse=`player3/4` qui n'existent
> pas dans `live_matches`. Le payload ci-dessus a été corrigé pour coller au schéma réel
> (`j1`…`j4`, équipe 1 = `j1`+`j3`).

### Mise à jour du score depuis le Live Score

Quand un `TeamMatchLine` a un `live_match_id`, écouter (ou requêter à l'ouverture de `TeamRencontrePage`) le statut du live correspondant. Si `status = 'finished'` et `winner` est renseigné :
- Mettre à jour `team_match_lines.gagnant` en conséquence (`winner = 'j1'` → `club`, `winner = 'j2'` → `adverse`, puisque l'équipe 1 = notre club)
- Recalculer le score global de la rencontre

> Implémentation simplifiée acceptable : requête unique au chargement de la page, sans abonnement Realtime (le suivi live se fait depuis `LiveScorePage`).

---

## Validation côté client

| Champ | Règle |
|---|---|
| Label saison | Non vide |
| Nom compétition | Parmi les 5 valeurs autorisées |
| Genre | Compatible avec le type sélectionné |
| Catégorie | Compatible avec le type sélectionné |
| nb_journees_poule | Entier ≥ 1 |
| club_adverse | Non vide |
| date_heure | Obligatoire |
| domicile | Obligatoire (toujours l'un ou l'autre dans le segmented) |
| Prénoms joueurs | Non vide |
| Classements joueurs | Non vide |

---

## Arborescence de fichiers à créer

```
src/
  pages/
    TeamMatchesPage.tsx          # Vue Grille de saison (Grille / Agenda / Liste + panneau)
    TeamMatchesAdminPage.tsx     # Référentiel : saisons, compétitions, équipes
    TeamEquipePage.tsx           # Détail d'une équipe (phases + rencontres)
    TeamRencontrePage.tsx        # Suivi d'une rencontre
  components/
    teamMatches/
      TenupTeamsSync.tsx         # Synchroniser Ten'Up : nouvelles équipes / championnats (admin)
      useTeamSaisons.ts          # Saisons du club + saison retenue (partagé avec /medias)
      useTeamSeasonGrid.ts       # Chargement agrégé de la saison + dérivation des cellules
      gridTypes.ts               # CellState, Colonne, Cell, Bilan, largeurs de grille
      weekend.ts                 # Définition unique du week-end (compteur, Agenda, affiche)
      teamMatchLabels.ts         # Libellés, FORMAT_SPECS, computeScore, stadesFromDepart
      SeasonGridView.tsx         # Vue Grille
      AgendaView.tsx             # Vue Agenda
      ListeView.tsx              # Vue Liste
      RencontrePanel.tsx         # Panneau latéral — mode « rencontre »
      TeamMatchesHeader.tsx      # Header partagé du module
      TeamRencontreForm.tsx      # Formulaire création/édition rencontre
      TeamMatchLineModal.tsx     # Modale saisie d'un match individuel
      TeamMatchScoreModal.tsx    # Modale résultat d'un match sans live
      TeamScoreSection.tsx       # Section score final (manuel ou calculé)
      TeamPhotosSection.tsx      # Section upload de photos
      poster/
        posterHelpers.ts         # rencontreToTeamMatch, MAX_POSTER_MATCHES, formatage date
        PosterPanel.tsx          # Annonce du week-end (/medias) : sélection, aperçu A4, export
        TeamPosterGenerator.tsx  # /medias?type=equipes : choix de la saison + PosterPanel
```

## Routes à ajouter dans `App.tsx`

```tsx
<Route path="/team-matches"              element={auth(<TeamMatchesPage />)} />
<Route path="/team-matches/admin"        element={auth(<TeamMatchesAdminPage />)} />
<Route path="/team-matches/equipe/:id"   element={auth(<TeamEquipePage />)} />
<Route path="/team-matches/rencontre/new"      element={auth(<TeamRencontrePage />)} />
<Route path="/team-matches/rencontre/:id"      element={auth(<TeamRencontrePage />)} />
<Route path="/team-matches/rencontre/:id/edit" element={auth(<TeamRencontreForm />)} />
```

---

## Notes d'implémentation

- Utiliser le client Supabase existant (`src/lib/supabase.ts`)
- Pas de state management global — state local React dans chaque page
- Les étapes de poule sont générées automatiquement à la création de l'équipe (INSERT en batch dans `team_etapes`)
- Les étapes de phase finale sont générées lors de la qualification (INSERT en batch)
- Le lien "Créer une actu" passe les données via `location.state` (React Router) — `ActuForm` doit lire `location.state` à l'initialisation et pré-remplir si présent. Pas de modification de la DB dans ce flux.
- Avant de commencer : appliquer la migration SQL et créer le bucket `team-match-photos` dans le dashboard Supabase

---

## Ordre d'implémentation suggéré

1. **Migration SQL** + types TypeScript
2. **Admin** (saisons + compétitions) — `TeamMatchesAdminPage`
3. **Liste équipes + création** — `TeamMatchesPage`
4. **Page équipe** (phases + rencontres vides) — `TeamEquipePage`
5. **Formulaire rencontre** — `TeamRencontreForm`
6. **Page suivi** (matches individuels + score) — `TeamRencontrePage`
7. **Intégration Live Score** (basculement + mise à jour score)
8. **Photos + lien Actu**

### Synchronisation Ten’Up groupée (`/team-matches`)

L’entrée **« Synchroniser Ten’Up »** du menu d’actions « ⋮ » de l’en-tête (avec « Exporter le calendrier » et « Générer une affiche », qui ouvre l'annonce de `/medias`) (`components/teamMatches/TenupBatchSync.tsx`) importe en une fois les résultats des rencontres récentes de la saison affichée. Sont retenues (`tenupBatchCandidates`, `tenupBatch.ts`) les rencontres **créées depuis une poule Ten’Up** (`tenup_url` et `tenup_side` renseignés), hors WO, **jamais synchronisées** (`tenup_synced_at` nul) et dont la date tombe dans les **N derniers jours** (7 par défaut, réglable de 1 à 60 ; mémorisé dans le navigateur par club). Les rencontres sans lien ou sans côté (créées à la main) ne peuvent pas passer dans le lot : celles qui remplissent les autres critères sont listées à part (`tenupBatchWithoutSource`), avec un lien vers leur page où coller le lien Ten’Up. Cette liste est masquée pendant le lot, car quitter la page l’interromprait.

À la fin du lot (s’il n’a pas été annulé), le BO rafraîchit aussi, en arrière-plan, les **logos des clubs adverses** de toutes les équipes Ten’Up de la saison affichée, pour les modèles vidéo « Prochaines rencontres » (cf. `GEN_PROG.md`) ; le serveur ne relit Ten’Up que s’il manque un club adverse ou qu’un logo a plus de 30 jours.

Le lot réutilise le même chemin que la synchro unitaire (`tenup-sync` puis `team_tenup_apply`), sans relecture rencontre par rencontre : le côté du club est connu et Ten’Up fait foi ; l’avertissement est donné une fois dans la fenêtre avant le lancement. Les rencontres passent **une à la fois**, un aperçu toutes les 21 s au plus, ce qui reste sous le quota de `team_tenup_begin` (3 aperçus/minute/utilisateur) ; si le quota est déjà entamé, la rencontre est relancée une fois après 61 s. Une feuille pas encore publiée ou illisible est marquée « Non importée » avec le message du serveur, sans interrompre le lot. « Arrêter » prend effet avant la rencontre suivante. Chaque ligne a un fond animé selon son statut (classes `tenup-row-*` de `src/index.css`) : neutre en attente, balayage aux couleurs du club pendant l’import, remplissage vert une fois importée, rouge avec un léger tremblement en cas d’échec ; animations coupées si `prefers-reduced-motion`. Aucune migration.

### Date modifiée par le club (18/11/2026)

La synchronisation Ten’Up (unitaire ou groupée) remplace le jour de la rencontre par celui de la feuille, heure de Paris conservée, **sauf si le club a changé ce jour** : les capitaines s’accordent souvent sur une autre date sans mettre Ten’Up à jour.

- `team_rencontres.date_manuelle` passe à vrai, par trigger, dès qu’une écriture autre que la synchro change le **jour** de `date_heure` (« Changer la date » en PWA, formulaire du BO, tout autre chemin). Changer seulement l’heure ne compte pas, si bien qu’un report officiel publié sur Ten’Up reste rattrapé par la synchro.
- La rencontre créée (depuis une poule Ten’Up ou à la main) part à faux. Le marqueur ne redescend jamais tout seul.
- Quand il est vrai, la synchro garde la date, met quand même à jour le nom de l’adversaire, et reporte la date de la rencontre sur les lives liés.
- L’aperçu de la synchro unitaire le signale : « la date a été modifiée par le club, elle sera conservée ».

### Création d’une équipe depuis Ten’Up

Les divisions acceptent un libellé libre (1–160 caractères), par exemple « Groupe A ». L’administrateur peut lire le lien complet de la poule depuis le formulaire de création d’équipe. La liste conserve chaque identifiant Ten’Up, même si plusieurs équipes du même club participent au championnat ou à la même division. Le nom du club suggère les équipes plausibles ; le choix et la confirmation du calendrier restent explicites. Le numéro d’équipe local est modifiable.

L’aperçu présente chaque journée, adversaire, date et domicile/déplacement. Les heures doivent être précisées ensuite. L’équipe, les étapes et les rencontres sont créées dans une seule transaction, depuis un aperçu sauvegardé côté serveur, sans résultats. Le même aperçu rejoué retourne l’équipe déjà créée. Une équipe externe déjà ajoutée est refusée ; une seconde équipe de la même division est acceptée. Une journée exempte conserve son étape sans créer de rencontre.

Migration : `2026100102_tenup_team_calendar.sql`. Le worker et `tenup-sync` doivent également être redéployés.

Le numéro d’équipe n’est pas unique dans une compétition : plusieurs équipes distinctes peuvent avoir le même numéro et la même division. Seul l’identifiant Ten’Up empêche l’import en double d’une même équipe. Migration corrective : `2026100103_team_numbers_not_unique.sql`.

La présélection d’équipe utilise le nom configuré (`club_settings.config.brand.name`), puis le nom du club, puis sa ville configurée si aucun nom ne correspond. Une seule équipe correspondante non encore importée est proposée par défaut ; plusieurs correspondances exigent un choix. La confirmation du calendrier reste obligatoire.

Le contrôle du championnat compare son identifiant Ten’Up au lien enregistré sur la compétition. Une compétition sans lien ne bénéficie pas de cette vérification : après une lecture Ten’Up réussie, le formulaire affiche un avertissement invitant à enregistrer son lien. Aucun avertissement n’apparaît à l’ouverture ou pendant une saisie manuelle. Les noms, genres et catégories ne sont pas comparés approximativement.

### Sets courts des championnats jeunes (02/12/2026)

Certains championnats jeunes se jouent en sets courts (formats FFT n°5 et n°6). Par exemple,
le 8/10 ans Orange se joue en simple à 4 jeux (jeu décisif à 3/3) et en double à 3 jeux
(jeu décisif à 2/2), avec un 3e set en super jeu décisif. Migration : `2026120240_sets_courts.sql`.

- `team_competitions.singles_set_games` / `doubles_set_games` : 3, 4 ou 6 jeux par set, 6 par défaut.
  Ces champs ne sont plus modifiables dès qu'un match de la compétition existe
  (trigger `guard_team_competition_set_games`).
- `team_match_lines.set_games` et `live_matches.set_games` : valeur figée à la création du match
  ou du live, comme `set3_format`. Un live hors rencontre (tournoi TMC) est toujours à 6 jeux.
- Règle de set (`team_set_winner(a, b, super_tb, games)`) :
  - à 6 jeux, rien ne change (6-x avec x ≤ 4, 7-5, 7-6) ;
  - à N < 6 jeux, le set se gagne N-x (x ≤ N-2) ou N-(N-1) au jeu décisif, joué en 7 points.
    Ten'Up affiche ce dernier set `4-3` sans les points du jeu décisif : ils restent facultatifs.
- La saisie des résultats (`team_match_command`) adapte la limite de jeux, la règle d'abandon et
  le contrôle du jeu décisif à la longueur du match. L'import Ten'Up (`team_tenup_apply`) refuse un
  match dont la longueur figée diffère de celle de la compétition.
- Création (PR B) : le worker (`parse-competition.mjs`) lit `N - 2 sets à K jeux ; pt décisif ; JD à
  (K-1)/(K-1) ; 3ème set = SJD à 10 pts` (K = 3 ou 4) pour le simple et le double et renvoie
  `singles_set_games` / `doubles_set_games` (null = règle non reconnue). `tenup-sync` les valide et
  les transmet, ou envoie 6 quand le worker est antérieur. Le formulaire de compétition propose
  « Jeux par set » des simples et des doubles. Les imports (poule, club, Synchroniser Ten'Up) les
  demandent seulement quand Ten'Up ne permet pas de les déduire.
- Reste à faire (PR C) : la saisie point par point du Live (`liveScoreRules`) et les affichages.

### Double non joué, rencontre déjà acquise (07/12/2026)

Quand les simples ont déjà décidé la rencontre (ex. 3-0 en 3S1D), le double n'a plus d'enjeu et
n'est souvent pas joué. Ten'Up ne le publie pas : la feuille ne contient que les simples.

- Le double non joué **n'existe pas** dans l'app (aucune ligne) ; le score reste celui des simples.
- Règle unique `team_rencontre_complete(rencontre, spec)` (migration `2026120810_double_non_joue`),
  utilisée par la confirmation (`team_match_command('confirm')`) et la synchro Ten'Up :
  chaque match présent a un résultat validé, **tous les simples** sont là, et l'écart acquis est
  **strictement supérieur** aux points des doubles absents. Ex. 3-0 en 3S1D ou 3S1D2 : confirmable ;
  2-1 : le double reste à jouer. Un simple ne peut jamais manquer.
- Synchro : la feuille doit avoir tous les simples et au plus le nombre de doubles du format. Une
  ligne de double saisie dans l'app pour une place absente de la feuille est supprimée ; si elle
  porte un live, la synchro est refusée (« Vérifiez-le manuellement »).
- PWA : le bouton « Vérifier et confirmer la rencontre » suit la même règle (`rencontreComplete`).
- Visuels de fin de rencontre (BO et PWA) : une rencontre confirmée compte comme terminée, même si
  tous les points du format ne sont pas attribués. Le score du visuel (`finalResult`,
  `shared/resultPoster.ts`) applique la même règle que `team_rencontre_complete` : sans elle, un
  3-0 sans double restait bloqué (correctif du 09/12/2026).
