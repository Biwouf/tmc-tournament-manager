# TOURNOIS — Section Tournois du back-office

> Livrée par la PR1 du 08/12/2026. Pages : `src/pages/TournoisPage.tsx`, `TournoiFormPage.tsx`,
> `TournoiPage.tsx` ; calculs : `src/lib/tournois.ts` ; migration `2026120840_tournois.sql`.

## Objectif

Le tournoi homologué est l'événement le plus important de l'année pour un club. La section
**Sportif › Tournois** regroupe ce qui le sert : le programme importé chaque jour (feuille de
pointage exportée de Moja), l'affiche du programme et des résultats, la vidéo, et la bascule
des matchs vers le Live Score.

À ne pas confondre avec le **Planning TMC** (`/tmc-planning`, table `tournaments`), le
planificateur des tournois multi-chances, renommé ce jour-là pour éviter la confusion.

## Hors périmètre

- **Pas de synchronisation FFT.** Les données sont dans Moja (`moja.fft.fr`), derrière la
  connexion FFT protégée par DataDome (anti-robot : 403 depuis un navigateur piloté, constaté le
  08/12/2026). Aucun identifiant FFT n'est stocké. La feuille exportée de Moja reste la source.
- **Pas de page tournoi sur le site vitrine** : le site s'adresse aux futurs adhérents.
- Une page temporaire du tournoi dans la PWA est envisagée pour plus tard.

## Données

| Table / colonne | Contenu |
|---|---|
| `tournois` | `club_id`, `nom` (1 à 120 car.), `date_debut`, `date_fin` (jours, fin ≥ début), `homologation` et `tenup_url` (informatifs, `https://` exigé), `event_id` (FK `events`, `SET NULL`) : l'événement du tournoi, géré par le formulaire (nullable en base : un tournoi dont l'événement a été supprimé depuis Événements en reçoit un nouveau au prochain enregistrement). `UNIQUE (id, club_id)` sert de cible aux clés composées. |
| `tournoi_jours` | Un programme par `(tournoi_id, jour)` : `matches` (tableau JSON des matchs tels que la page de programmation les manipule, type `FeuilleMatch`), `source` (`pdf` / `csv`). FK composée `(tournoi_id, club_id)` → `tournois`, `CASCADE`. Le PDF d'origine n'est pas conservé. |
| `live_matches.tournoi_id` | Tournoi d'un match basculé depuis son programme. FK composée `(tournoi_id, club_id)` → `tournois`, `ON DELETE SET NULL (tournoi_id)` : un live ne peut viser que le tournoi de son club, et supprimer le tournoi garde le live. |

**Droits** : `can_manage_club_content(club_id)` (admin ou gestionnaire d'un club actif,
super-admin) en lecture comme en écriture sur les deux tables ; `anon` n'a rien. L'`event_id`
d'un tournoi doit appartenir au même club (contrôle de la policy).

## Écrans

### Liste `/tournois`

En cours, puis à venir (le plus proche d'abord), puis terminés (le plus récent d'abord) —
`sortTournois`. Chaque carte : statut, nom, dates, homologation, nombre de jours de programme et de
matchs en live. Bouton « Créer un tournoi ». État vide expliquant la section.

### Formulaire `/tournois/new`, `/tournois/:id/edit`

Nom, premier et dernier jour (le dernier suit le premier s'il le précède), homologation, lien
Ten'Up. **Le tournoi et son événement sont une seule chose** (14/12/2026) : plus de champ
« Événement lié ». À chaque enregistrement, l'événement du tournoi (type `Tournoi`) prend le nom
comme titre et va de 9 h le premier jour à 20 h le dernier (heure locale) : créé s'il n'existe pas,
mis à jour sinon. Une modification du titre ou des dates faite dans Événements est donc écrasée au
prochain enregistrement du tournoi ; description, image, prix et inscriptions restent gérés dans
Événements. Si le tournoi n'est pas enregistré après la création de l'événement, l'événement est
supprimé (pas d'orphelin). « Supprimer le tournoi » efface ses programmes **et son événement**
(image comprise) ; les lives sont gardés (`event_id` et `tournoi_id` remis à `NULL`).

### Page d'un tournoi `/tournois/:id` (Programme) et `/tournois/:id/live` (Live)

En-tête : nom, dates, homologation, lien vers la fiche Ten'Up, lien vers l'événement, bouton
Modifier.

**Programme.** Un bouton par jour du tournoi (plus un jour importé hors dates), avec le nombre de
matchs enregistrés. Jour présélectionné : aujourd'hui pendant le tournoi, sinon le dernier jour
importé, sinon le premier jour. Sous les boutons, `ProgrammationImagePage` est monté avec la prop
`tournoi` (et `key` = jour). Ce bloc est le composant `components/tournois/TournoiProgramme.tsx`,
partagé avec Visuels :

- il part du programme enregistré du jour ;
- chaque import (PDF, CSV, données de test) est enregistré par un `upsert` dans `tournoi_jours` et
  remplace le précédent ;
- le jour d'enregistrement est la **date lue dans la feuille**, sinon le jour affiché
  (`jourDuProgramme`). Une feuille datée d'un autre jour y est rangée et la page bascule sur ce
  jour ; hors des dates du tournoi, elle est enregistrée avec un avertissement ;
- l'« Événement lié » de la bascule vers le Live est masqué : les matchs prennent l'événement du
  tournoi et `tournoi_id` ; le titre par défaut de la vidéo est le nom du tournoi.

Les réglages de l'affiche (club mis en valeur, fond, partenaires, mode Résultats) ne sont pas
enregistrés, comme dans `/medias`.

**Live.** Les matchs du tournoi (`tournoi_id`), En live / En attente / Terminés, avec jour,
heure, épreuve, court et score ; chaque ligne ouvre la saisie du score (`/live-score/:id`).

## Visuels (`/medias`) — PR2

Le type Tournoi commence par un sélecteur **Tournoi** (`MediaTournoiSection`) : les tournois du
club dans l'ordre de la liste, plus « Sans tournoi : import ponctuel, non enregistré ». Le
tournoi en cours, sinon le prochain, est présélectionné ; un tournoi terminé ne l'est jamais. Un
tournoi choisi monte `TournoiProgramme`, le même composant que l'onglet Programme : mêmes jours,
même programme enregistré, même bascule rattachée au tournoi. « Sans tournoi » garde l'outil
d'avant (rien d'enregistré, `tournoi_id` jamais écrit). Sans aucun tournoi, un lien propose d'en
créer un. Le bloc reste masqué sans être démonté quand on change de type de média.

## Vocabulaire

On parle de **feuille de pointage** (le PDF exporté de Moja), plus de « feuille de
programmation ».

## Tests

`npm run test:tournois` : statut, jours, tri et jour d'un programme (`src/lib/tournois.ts`).
