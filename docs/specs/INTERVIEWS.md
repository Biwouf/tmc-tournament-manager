# Spec — Interview d'après-match

> Statut : implémenté (MVP), migration `2026112010_live_interviews.sql` ; fil des actus, page
> publique, mineurs, correctifs du club et correction orthographique : migrations `2026120820` à
> `2026120823` (§5, §6)
> Dernière mise à jour : 2026-12-08
> Briefs : `docs/briefs/interview-apres-match.md`, `docs/briefs/BRIEF-INTERVIEWS.md` (v4)

---

## Objectif

À la fin d'un live, chaque joueur **membre du club du match** — vainqueur comme perdant — reçoit une
demande d'interview « comme un pro ». Claude rédige les questions à partir du déroulé du match et
de l'historique du joueur, dont ses réponses aux interviews précédentes, pour faire le lien d'un
match à l'autre. Les réponses sont publiées dans le fil des actus (une carte « Zone mixte » par
rencontre), sous le récap du live et sur une page de lecture partageable.

## Scope

**MVP** : rattachement automatique joueur ↔ membre, demande d'interview, génération des questions,
écran de réponse PWA, publication dans le récap, suppression.

**Depuis le 08/12/2026** : fil des actus, page publique `/interviews/:id`, interviews des mineurs
réservées aux membres du club, correction orthographique proposée au joueur, correctifs du club
dans le BO, filtre du fil.

**Hors MVP** : cartes citations et stories, reprise des réponses dans l'actu générée
(`generate-post`), incitation à créer un compte pour les joueurs non reconnus, saisie vocale,
interview de paire en double.

---

## 1. Rattacher les joueurs d'un live aux membres

### Règle

Un joueur d'un live est rattaché à un membre quand **exactement un** membre de `club_members` du
`club_id` du match a le même nom normalisé :

- normalisation : minuscules, sans accents, tout caractère hors `[a-z0-9]` retiré (« Jean-Marc
  Dupré » = « jeanmarcdupre ») ;
- les deux ordres sont acceptés : `prenom‖nom` du live comparé à `prenom‖nom` **ou** `nom‖prenom`
  du profil ;
- les profils sans prénom ni nom sont ignorés ;
- **aucun ou plusieurs** membres → pas de rattachement, sans erreur ni alerte.

Pas de rapprochement approximatif : l'interview est publiée sous le nom du joueur, une erreur
d'attribution est pire qu'une interview manquée (cas réel en prod : même nom de famille, autre
prénom).

**Live lié à une rencontre par équipes** (`team_match_line_id` non nul) : le `member_id` présent
dans `team_match_lines.joueurs_club` fait foi, avant toute comparaison de nom.

Mesure du 19/11/2026 sur la prod (259 lives terminés) : 23 des 46 joueurs du club reconnus, aucun
homonyme, aucun faux positif sur 304 adversaires ; 20 joueurs n'ont pas de compte.

### Modèle

Table **`live_match_members`** (`live_match_id`, `side` `j1…j4`, `club_id`, `member_id`, PK
`(live_match_id, side)`), lue et écrite par les seules fonctions SQL (aucun `GRANT` client). Une
table plutôt que des colonnes de `live_matches` : écrire `live_matches` aurait relancé ses
triggers (révision, Broadcast) pour le rattrapage, et un client authentifié aurait pu modifier ces
colonnes. Clé de nom : `live_name_key(prenom, nom)`, et `nameKey` côté TypeScript
(`shared/interviewFacts.ts`), identiques.

### Quand

- `live_match_resolve_members(match)` recalcule les rattachements d'un live, appelée par le
  trigger `live_interviews_on_finish` (`AFTER UPDATE OF status`) au passage à `finished`.
- Une correction de nom après la fin (« Rouvrir pour corriger » puis nouvelle fin) recalcule ; une
  interview déjà créée n'est pas réattribuée.
- **Rattrapage** dans la migration : tous les lives déjà `finished` sont rattachés, pour que
  l'historique et la continuité fonctionnent dès la première interview. Aucune demande d'interview
  n'est créée pour ces anciens matchs.

## 2. Demande d'interview

### Déclenchement

Trigger `AFTER UPDATE` au passage à `finished`, si le match **a été joué en live**
(`started_at` non nul : pas d'import Ten'Up ni de score saisi hors live). Une ligne
`live_interviews` par joueur rattaché, `ON CONFLICT DO NOTHING` (une seule interview par
joueur et par match, même après réouverture).

Simples et doubles : en double, chaque partenaire membre du club reçoit sa propre interview.
Match terminé sur abandon : l'interview est créée, les questions en tiennent compte (cf. §3).
Tout le trigger est dans un bloc `EXCEPTION` : une erreur (push compris) est journalisée en
`WARNING` et n'empêche jamais la fin du match.

### Table `live_interviews`

| Colonne | Type | Rôle |
|---|---|---|
| `id` | uuid PK | |
| `club_id` | uuid | Club du match (RLS) |
| `live_match_id` | uuid → `live_matches` ON DELETE CASCADE | |
| `member_id` | uuid → `auth.users` ON DELETE CASCADE | Joueur interviewé |
| `side` | `'j1'…'j4'` | Place du joueur dans le match |
| `status` | `pending` → `ready` → `submitted` (envoyée au club) → `published` (publiée par le club, D6) ; ou `declined` ; puis `removed` (retirée) | « expirée » est calculé à la lecture (`expires_at` passé), pas stocké |
| `questions` | jsonb `[{ id, texte }]` | Rempli à la génération |
| `answers` | jsonb `[{ question_id, texte }]` | Texte saisi par le joueur (vides = question passée). Jamais modifié par le club |
| `answers_corrected` | jsonb, même forme | Correction orthographique proposée (§4.1), `NULL` si aucune |
| `published_version` | `'original'` / `'corrected'`, défaut `'original'` | Version choisie par le joueur à la publication |
| `answers_published` | jsonb, même forme | **Texte publié**, seul lu par les lectures publiques et le BO : copie de la version choisie, puis correctifs du club (§6) |
| `correct_attempts` | integer, défaut 0 | Relectures orthographiques demandées (3 au plus) |
| `answers_edited_at`, `answers_edited_by` | timestamptz, uuid → `profiles` ON DELETE SET NULL | Dernier correctif du club (trace interne, §6) |
| `gen_attempts` | integer, défaut 0 | Tentatives de génération (3 au plus) |
| `generated_at`, `published_at` | timestamptz | `published_at` : publication par le club |
| `submitted_at` | timestamptz | Envoi des réponses par le joueur (D6) |
| `expires_at` | timestamptz | `finished_at` + 48 h |
| `created_at` | timestamptz | |

`UNIQUE (live_match_id, member_id)`.

**Accès** : RLS activée, **aucun `GRANT`** client. Tout passe par des RPC `SECURITY DEFINER` :

| RPC | Qui | Rôle |
|---|---|---|
| `interview_my_pending(club)` | joueur connecté | Interviews `pending`/`ready` non expirées, avec résumé du match |
| `interview_my_list(club)` | joueur connecté | Mes interviews : en attente (non expirées) puis les 5 dernières publiées |
| `interview_get(id)` | le joueur seul | Interview, questions, réponses, statut (`expired` calculé), proposition de correction en attente (`answers_corrected`, tant que `ready`) |
| `interview_gen_begin(id, limite)` | le joueur seul | Contrôles et plafonds, compte la tentative, renvoie les faits bruts (§3) |
| `interview_gen_save(id, member, questions)` | `service_role` seul | Enregistre les questions (`q1`, `q2`…), passe en `ready` |
| `interview_correct_begin(id, answers)` | le joueur seul | Enregistre les réponses sans publier ; `correct` (appeler l'IA), `proposed` (proposition déjà enregistrée pour ces réponses) ou `none` (§4.1) |
| `interview_correct_save(id, member, corrected)` | `service_role` seul | Enregistre la proposition acceptée par les garde-fous |
| `interview_answer(id, answers, version = 'original')` | le joueur seul | Au moins une réponse non vide, 1 000 caractères au plus ; copie la version choisie dans `answers_published`, passe en `submitted` (envoyée au club, rien de public). `'corrected'` exige une proposition faite sur ces mêmes réponses |
| `interview_admin_pending(club)` | admin du club, super-admin | Interviews envoyées, une entrée par rencontre (ou par live) : `key`, contexte, `published_count`, interviews (D6) |
| `interview_admin_publish(club, group, notify)` | admin du club, super-admin | Publie les interviews envoyées du groupe ; notifie chaque joueur, et les membres si `notify` (D6) |
| `interview_decline(id)` | le joueur seul | « Pas de commentaire » → `declined` |
| `interview_delete(id)` | joueur, admin du club, super-admin | Interview envoyée ou publiée → `removed` |
| `live_match_interviews(match, club)` | public (`anon` compris) | Zone mixte du live : lignes joueur (comme le fil), texte publié, filtre mineurs, `can_delete` |
| `club_feed(club, type, before, before_key, limit)` | public | Fil des actus : actus publiées et groupes d'interviews (§5) |
| `interview_public_get(id)` | public | Page de lecture d'une interview publiée, ou `{ restricted: true }` (§5) |
| `interview_admin_list(club, before, before_id, limit)` | admin du club, super-admin | Interviews publiées pour le BO, 20 par page (§6) |
| `interview_admin_update_answer(id, question_id, texte)` | admin du club, super-admin | Correctif d'une réponse publiée (§6) |

Pas de cron d'expiration : une interview dont `expires_at` est passé est refusée par les RPC et
affichée « expirée ».

### Prévenir le joueur

- **Canal « Interviews »** (migration `2026112101_interview_push_channel.sql`, 21/11/2026) :
  préférence d'appareil `notify_interviews`, **vraie par défaut, appareils déjà abonnés compris**.
  Un appareil n'est abonné que si les notifications sont autorisées au niveau du système : le
  canal est donc actif partout où le push l'est. Si l'autorisation est retirée ensuite, le
  service push refuse l'envoi et `course-push-dispatch` supprime l'abonnement (404/410).
  `push_subscribe` reçoit un 8ᵉ paramètre `p_interviews` (`NULL` conserve la préférence) ;
  l'ancienne signature à 7 paramètres reste pour les clients en cache. Ligne « Interviews » dans
  Mon profil → Notifications (`InterviewPushSettings`).
- **Push** : une livraison par appareil du joueur dans le club dont `notify_interviews` est
  active. Texte : « 🎙️ Interview d'après-match — Le club
  veut ta réaction après ta victoire contre Sam Martin » (« … ton match contre … » en cas de
  défaite). **Ouvre le live** (`/matches/<id>`) : c'est une URL que tous les service workers déjà
  installés acceptent, alors qu'une URL `/interviews/<id>` serait renvoyée vers `/cours` par une
  PWA pas encore mise à jour. Passe par la file des actus : `content_push_deliveries` avec
  `kind = 'interview'` (contrainte élargie), donc même réclamation `content_push_claim`, même
  `course-push-dispatch` (inchangée), réveil `live_push_kick`.
- **Dans l'app** : carte « Une interview t'attend » (`InterviewInvite`) en haut de l'accueil des
  live et, pour le joueur concerné, sur la page du live terminé, au-dessus du récap (là où mène la
  notification), tant que l'interview est `pending` ou `ready`. Les joueurs sans push n'ont que
  ces signaux.
- **Pastille** sur le rond de compte de l'en-tête (`AppHeader`) tant qu'une interview attend une
  réponse ; nom accessible « Mon compte, une interview en attente ». Même requête en cache que les
  cartes (`usePendingInterviews`).
- **Mon compte → « Mes interviews »** (`InterviewsSection` de `ProfilePage`, lignes `Row` comme le
  reste de la page, pastille devant chaque demande en attente ; 01/12/2026, migration
  `2026120101_interview_my_list.sql`) : section affichée aux membres qui ont au moins une
  interview, sous « Profil joueur ». Les demandes en attente d'abord (« À répondre · encore 31 h »,
  « Répondre » → `/interviews/<id>`), puis les 5 dernières publiées (« Publiée le 18 nov. »,
  « Voir » → le live et sa zone mixte). Refusées, expirées et retirées n'y figurent pas.

## 3. Génération des questions — `generate-interview`

Edge Function sur le modèle de `generate-post` : appelée par la PWA **à l'ouverture** de
l'interview, avec le jeton du joueur. Génération paresseuse : on ne paie que les interviews
ouvertes, et le push n'attend pas Claude.

- Vérifie que l'appelant est le `member_id` de l'interview, que le statut est `pending` et que
  l'interview n'a pas expiré ; si `ready`, renvoie les questions déjà générées (pas de second
  appel).
- Plafonds, vérifiés **avant** l'appel payant (dans `interview_gen_begin`, sur le modèle de
  `post_gen_check`) :
  - **par interview** : une seule génération réussie (les questions sont gardées, `ready`), et
    3 tentatives au plus (`gen_attempts`) pour qu'un échec répété ne boucle pas ;
  - **global** : 200 générations par 24 h glissantes, tous clubs confondus (variable
    `INTERVIEW_GEN_GLOBAL_DAILY_LIMIT`), garde-fou contre un emballement ;
  - **pas de quota mensuel par club** : le volume est borné par le nombre de matchs (4
    interviews au plus par live, ~260 lives en 6 mois chez CAC), pour un coût Haiku de l'ordre
    du centime par interview. À revoir si un club dépasse quelques centaines de lives par mois.
- Modèle : `claude-haiku-5-5`, réflexion désactivée, sortie en `json_schema`
  `{ questions: string[] }`. Nettoyage en code (`cleanQuestions` : numérotation, Markdown, 300
  caractères, 4 questions au plus) ; moins de 2 questions utilisables → 502, rien n'est enregistré.
- Les faits sont **relus en base** (`interview_gen_begin`, jeton du joueur), jamais reçus du
  client. Les questions sont enregistrées par `interview_gen_save` avec la clé `service_role` de
  la function. Les logs ne contiennent ni question ni prénom.
- Erreurs : 401 sans session, 403 interview d'un autre, 404 indisponible ou expirée, 429
  plafond, 503 sans `ANTHROPIC_API_KEY` ou API saturée, 504 délai, 502 sortie inutilisable.

### Faits transmis à Claude

Construits par `buildInterviewFacts` (`shared/interviewFacts.ts`, même principe que
`shared/teamPostFacts.mjs`). Le déroulé (`recapSets`, `replayFrames`, `matchHighlight`) a été
déplacé de `pwa/src/lib/liveRecap.ts` vers `shared/liveRecapCore.ts` (réexporté par la PWA) :
la PWA et la function lisent le match de la même façon. **Minimisation** : prénoms seuls (joueur,
partenaire, adversaires ; un prénom Ten'Up « Jean DUPONT » perd son nom), classements, aucun
identifiant.

1. **Le match** : vainqueur ou perdant, score par set du point de vue du joueur, abandon (de qui),
   durée de jeu et des sets, tie-breaks, moment fort (remontée, premier set perdu puis gagné,
   série d'au moins 4 jeux), breaks si le premier serveur est connu. Le tie-break est écrit en
   toutes lettres avec son gagnant (« 6-7 (tie-break perdu 3-7) », « super tie-break gagné
   10-8 »), y compris dans le moment fort : la notation « 6-7 (3) » a été lue « mené 7-3 » par le
   modèle (06/12/2026).
2. **Le contexte** : simple ou double (partenaire), tournoi (`event_id`) ou rencontre par équipes
   (équipe, compétition, adversaire), classements des deux côtés (une victoire contre mieux classé
   est une « perf »). Rencontre par équipes (`au_moment_du_match`, migration
   `2026120701_interview_team_context.sql`) : score de la rencontre **avant et après ce match**,
   calculé sur les lignes confirmées avant la sienne (`confirmed_at`, points du double pondérés
   comme `refresh_team_result`), premier match terminé ou non, et **enjeu** : point de la
   victoire, défaite scellée, nul, rencontre déjà jouée, ou « ce point ne la décide pas ». Jamais
   le score final de la rencontre, lu à l'ouverture de l'interview : il a fait parler de « point
   décisif » au premier match terminé d'une rencontre gagnée 5-0 (06/12/2026).
3. **L'ambiance** : spectateurs (au-delà de 10), nombre de publications et de photos.
4. **L'historique** (par `member_id`) : 5 derniers résultats (lives et lignes de rencontres par
   équipes), série en cours, matchs précédents contre le même adversaire (même clé de nom).
5. **La continuité** : questions et réponses de ses **2 dernières interviews publiées**.

### Consignes au modèle

- Ton de journaliste sportif en conférence de presse, mais **tutoiement**, comme le ton
  décontracté des actus du club.
- Au moins une question ancrée dans un fait précis du match (« À 2–5 dans le premier set, qu'est-ce
  qui a changé ? »).
- Si une interview précédente existe, une question y fait référence (« La semaine dernière, tu voulais
  travailler ta deuxième balle… »).
- Défaite : questions bienveillantes, sur ce qui a manqué et la suite, jamais humiliantes.
- Abandon : une question sur l'état physique au plus, sans insister ; sur abandon de l'adversaire,
  pas de question sur sa blessure.
- Ne jamais inventer un fait absent des données ; ne pas citer de nom d'adversaire absent des
  faits.
- Ne lire le gagnant d'un tie-break que là où il est écrit ; ne parler de point décisif ou du
  résultat de la rencontre que si `enjeu` le dit.

### Mode `correct` : relecture avant publication (D1)

Même function, appelée par la PWA quand le joueur appuie sur « Publier mes réponses », avec
`{ interview_id, mode: 'correct', answers }`.

- `interview_correct_begin` (jeton du joueur) contrôle les droits, nettoie et enregistre les
  réponses **sans rien publier**, et dit s'il faut appeler l'IA : pas de nouvel appel si une
  proposition existe déjà pour ces mêmes réponses, ni au-delà de 3 relectures par interview.
- Modèle `claude-haiku-5-5`, consigne `CORRECT_PROMPT` (`prompt.ts`) : orthographe, accents,
  accords, espaces, ponctuation seulement ; ni reformulation, ni changement de ton, de nom ou de
  score. Sortie `json_schema` `{ corrections: [{ question_id, texte_corrige }] }`. Délai de **4 s**,
  sans nouvel essai.
- Garde-fous en code (`acceptCorrection`, `shared/interviewCorrection.ts`), réponse par réponse :
  rejet si plus de 15 % des mots changent (1 mot toujours permis), si la longueur varie de plus de
  20 %, ou si un nom propre (mot capitalisé hors début de phrase, accents ignorés) ou un nombre de
  l'original disparaît.
- Proposition retenue : enregistrée par `interview_correct_save` (`service_role`) et renvoyée.
  Rien à proposer, délai dépassé, erreur de l'IA ou de l'enregistrement : `corrections: null`, et
  la PWA publie le texte du joueur. **La relecture ne bloque jamais une publication.**
- Les logs ne contiennent aucune réponse.

## 4. Écran de réponse — PWA `/interviews/:id`

- En-tête façon zone mixte : couleur du club, « Interview d'après-match », score du match.
- Une carte par question, réponse en texte libre (1 000 caractères au plus), possibilité de passer
  une question.
- Actions : **Publier** (au moins une réponse non vide), **Pas de commentaire** (`declined`, rien
  n'est publié).
- Brouillon gardé en `localStorage` tant que l'interview n'est pas publiée.
- Interview expirée ou refusée : écran d'état. Publiée : la même URL affiche la page de lecture
  (§5).
- Accès réservé au joueur concerné ; un autre compte voit « Cette interview ne t'est pas
  destinée ».

### 4.1 Correction orthographique (D1) — `InterviewReview.tsx`

- « Envoyer mes réponses » affiche « Relecture… » le temps du mode `correct` (6 s au plus côté
  PWA). Sans proposition : envoi direct du texte du joueur au club.
- Avec une proposition : l'écran devient sur place **« Relis avant d'envoyer »** (titre focalisé,
  région `status` « Version corrigée proposée »). Pour chaque question répondue, la version
  corrigée, mots modifiés dans des `<ins>` soulignés en vert (`--win-fg`), « VERSION CORRIGÉE ·
  n corrections », résumé `sr-only`, et « Voir mon texte d'origine » dépliable. Diff calculé par
  `correctionDiff` (`shared/interviewCorrection.ts`).
- Deux actions, un seul choix pour toute l'interview, envoyé aussitôt au club : **« Envoyer la
  version corrigée »** et **« Envoyer mon texte d'origine »**. Pas d'édition dans cette étape.
- Le joueur quitte sans choisir : rien n'est envoyé ; la proposition, gardée en base, revient à
  la réouverture (`interview_get`). À l'expiration, rien n'est publié.

## 5. Publication

**Le club publie, pas le joueur (D6, 08/12/2026).** Les interviews animent la semaine qui suit une
rencontre : un admin choisit le moment et décide de la notification.

- `interview_answer(id, answers, version)` : vérifie le joueur, le statut `ready` et
  l'expiration, enregistre les réponses, copie la version choisie dans `answers_published`, passe
  en **`submitted`** (envoyée au club). Rien n'est public. Écran du joueur : « C'est envoyé » ;
  Mon compte : « Envoyée au club · en attente de publication ». Le joueur ne modifie plus son
  texte (seul le club le peut, §6) mais peut la retirer. Le délai de 48 h ne vaut que pour
  répondre : une interview envoyée n'expire pas.
- **Publication par le club** (`interview_admin_publish`, BO §6) : toutes les interviews envoyées
  d'une rencontre (ou d'un live hors rencontre) passent en `published`, `published_at = now()` ;
  la carte du fil est datée de ce moment. Une interview arrivée après se publie ensuite seule.
- **Notifications** (`content_push_deliveries`) :
  - chaque joueur publié, toujours : `interview_online`, « 🎙️ Ton interview est en ligne », vers
    sa page (préférence « Interviews ») ;
  - les membres du club, si l'admin coche la case : `interview_group`, « 🎙️ Zone mixte » /
    « Lucas et David racontent la rencontre de l'équipe 1 contre TC Montauban », vers la première
    interview (préférence « Actus et événements »), une seule par publication, ni à l'admin ni
    aux joueurs publiés. Les destinataires sont des membres : un mineur peut y être nommé (D2).
- **Toutes les lectures publiques lisent `answers_published`** (`live_interview_items`).

### Joueurs mineurs (D2)

`is_minor(member)` : 18 ans ou moins dans l'année, ou année de naissance inconnue. Une interview
de mineur n'est lisible que par un membre connecté du club (club actif), le joueur lui-même ou un
super-admin (`interview_visible_to_caller`) : dans le fil, sur la page et dans la zone mixte du
live. Les lignes portent `members_only` pour la mention « Visible par les membres du club ».

### Fil des actus — `club_feed`

- Actus publiées et **groupes d'interviews** : une carte « Zone mixte » par rencontre par équipes
  (`team_rencontre_id`), sinon par live, de 1 à N lignes joueur, datée de sa **dernière**
  publication (elle remonte quand un coéquipier répond).
- Pagination par curseur `(at, key)`, 10 éléments par page côté PWA. `p_type` : `all`, `actus`
  ou `interviews` ; `has_actus` et `has_interviews` pilotent l'affichage du filtre.
- Ligne joueur (`interview_line`) : nom, résultat et score de son point de vue, adversaire,
  citation (`interview_title_quote` : réponse de 40 à 160 caractères la plus proche de 110), photo
  seulement si lisible (`avatar_readable`), `member_id` seulement pour un utilisateur connecté.
- PWA : `ActusFeed.tsx`, `InterviewGroupCard.tsx`, `InterviewPlayerRow.tsx` ; filtre
  `FeedTypeChips.tsx` (« Tout · Articles · Interviews », `?type=`, masqué si le club n'a pas les
  deux types).

### Page de lecture — `/interviews/:id`

- Publique quand l'interview est publiée (`interview_public_get`) ; interview de mineur pour un
  lecteur non autorisé : `{ restricted: true }`, écran « Interview réservée aux membres du club »
  sans aucune donnée. Sinon, l'écran de réponse du joueur (connexion exigée).
- `InterviewReadView.tsx` : en-tête noir et score, titre-citation, questions en gras et réponses,
  signature avec la photo du joueur (72 px, seulement si disponible), « Aussi dans cette
  rencontre », bouton de partage (Web Share, sinon copie du lien) masqué si `members_only`.
- Mon compte (« Voir ») et la carte du fil ouvrent cette page.

### Zone mixte du live et suppression

- **Récap du live** (`LiveInterviews.tsx`) : la même carte compacte que le fil, qui renvoie à la
  page de lecture.
- **Suppression** : `interview_delete(id)` par le joueur, un admin du club ou le super-admin →
  statut `removed`, l'interview disparaît du fil, de la page et du récap (la ligne reste : une
  seule interview par joueur et par match).
- Pas de push aux suiveurs à la publication.

## 6. BO, onglet « Interviews » d'Actus : publication (D6) et correctifs du club (D5)

Réservé aux admins du club et au super-admin (`interview_club_admin`) ; l'onglet n'apparaît pas pour
un éditeur. `src/components/actus/InterviewAdminList.tsx`, deux sections.

**À publier** (`interview_admin_pending`) : une carte par rencontre (ou par live), avec ses
interviews envoyées (relisibles et corrigeables comme ci-dessous), « n déjà publiées » le cas
échéant, la case **« Envoyer une notification aux membres du club »** (cochée par défaut, décochée
si la rencontre a déjà des interviews publiées) et le bouton **« Publier les n interviews »**.
Toast : nombre publié et appareils prévenus. Pas de programmation : publication immédiate.

**Publiées** : correctifs du club.

- Pour corriger 2 ou 3 réponses (faute non vue, nom mal écrit), avant ou après publication ; ce
  n'est pas un outil de réécriture.
- Onglets « Articles · Interviews » de
  `src/pages/ActusPage.tsx` (`?tab=interviews`) : liste paginée (20, « Voir plus »), badges
  « Membres seulement », « Version corrigée » (D1) et « Corrigée par le club », réponses dépliables,
  édition d'une réponse à la fois (1 000 caractères, Échap = Annuler).
- `interview_admin_update_answer` : texte non vide, 1 000 caractères au plus, interview envoyée ou publiée ;
  écrit `answers_published`, `answers_edited_at` et `answers_edited_by`. Ne touche ni `answers`
  ni `published_at` : la carte du fil ne remonte pas.
- **Trace interne seulement** : aucune mention dans l'app, aucune notification au joueur. Le BO
  montre « texte du joueur » = la version qu'il a publiée (`answers_corrected` si
  `published_version = 'corrected'`, sinon `answers`) ; une réponse est « corrigée par le club »
  si le texte publié en diffère.

---

## Décisions (19/11/2026)

- **Tutoiement** dans les questions et les textes adressés au joueur.
- **48 h** de validité après la fin du match.
- **Plafonds** : une génération par interview (3 tentatives), 200 par jour au global, pas de quota
  mensuel par club (cf. §3).
- **Profils sans nom** : pas de relance ; ces membres ne sont simplement pas rattachés.

## Décisions (07/12/2026, brief v4)

- **D1** : correction orthographique proposée avant publication, seule la version validée est
  publiée, jamais de publication automatique.
- **D2** : interviews des mineurs réservées aux membres du club.
- **D4** : photo du joueur sur la page seulement si elle existe, pas d'initiales.
- **D5** : correctif d'une réponse par les admins dans le BO, trace interne seule.
- **D6** (08/12) : le joueur envoie, un admin publie la rencontre quand il le décide et choisit de
  notifier les membres ; le joueur est toujours prévenu de la publication.

## Mise en service

1. Migrations `2026112010_live_interviews.sql` (qui rattache aussi les lives déjà terminés) et
   `2026112101_interview_push_channel.sql`, puis `2026120101_interview_my_list.sql`
   (`supabase db push --include-all` : les deux premières sont antérieures aux dernières de `main`).
2. Déployer `generate-interview` (`ANTHROPIC_API_KEY` déjà en place pour `generate-post` ;
   `INTERVIEW_GEN_GLOBAL_DAILY_LIMIT` facultatif, 200 par défaut). `course-push-dispatch` est
   inchangée.
3. PWA : déploiement Vercel au merge (`pwa/` et `shared/` sont dans son `ignoreCommand`).
4. Recette : deux comptes membres dont le profil porte le nom saisi au live ; terminer un live
   → push et carte « Une interview t'attend » pour chacun ; ouvrir, répondre, publier ; la zone
   mixte apparaît sous le récap ; « Pas de commentaire » et retrait par un admin.

5. Fil, page publique et correctifs (08/12/2026) : migrations `2026120820_interview_feed.sql`,
   `2026120821_interview_live_lines.sql`, `2026120822_interview_admin_edit.sql`,
   `2026120823_interview_spelling.sql`, `2026120824_interview_club_publish.sql` **avant** la PWA, puis redéployer `generate-interview`
   (mode `correct`, importe `shared/interviewCorrection.ts`). Recette : un club sans interview ne
   voit aucun changement ; interview de mineur invisible en navigation privée ; correction d'un
   admin visible sur la page et dans le live ; étape « Relis avant de publier » avec un compte
   joueur.

Tests : `npm run test:interviews` (SQL PGlite, faits, garde-fous, Edge Function simulée).
