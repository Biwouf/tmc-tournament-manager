# Live PWA : score et animation du club

## Périmètre livré

`/matches/:id` est public ; `/matches/:id/score` reste un alias compatible.
Le score demeure visible pendant la lecture et la saisie. Les boutons ajoutent
un jeu, ou un point pendant les tie-breaks. Les corrections, l’abandon et la
réouverture utilisent l’éditeur existant. Annulation des 20 dernières saisies
locales confirmées tant qu’aucun autre membre n’a modifié le score.

Dans la liste, toute la carte ouvre le live. Un bandeau distinct en bas ouvre
la rencontre d’équipes liée et affiche son score provisoire ou validé. Les matchs
terminés comptent avant leur confirmation, sans doublon après validation ;
les doubles respectent leur pondération. Sans résultat connu, aucun score n’est
inventé. Une erreur de lecture est signalée plutôt que de présenter un score périmé.

Tous les membres du club et le super administrateur peuvent animer : score,
texte, sondage, clôture et suppression des publications. `scored_by` attribue
la dernière saisie et ne confère aucune exclusivité. Ce changement vaut aussi
pour la confirmation d’un résultat d’équipe depuis la PWA.

Le fil s’ouvre sur la dernière publication et la suit tant qu’on est en bas. Une
photo, dont la taille n’est connue qu’une fois chargée, garde ce bas en grandissant ;
chargée au-dessus de ce qu’on lit, elle ne décale pas la lecture (14/12/2026). La vue
ne dépasse jamais la hauteur de l’écran, pour que la barre de saisie reste visible
et que le fil défile.

Récap du match (22-23/10/2026) : un live terminé se clôt sur une accroche
« Revivre le match » qui ouvre une story plein écran publique : intro, match en
accéléré avec breaks et publications les plus réagies à leur heure, moment fort,
diaporama photos, tribune (spectateurs uniques au-delà de 10), vainqueur. Détail des règles dans
`docs/specs/LIVE_SCORE.md`, section « Récap du live terminé ».

Réactions sur les publications (15/10/2026) : sous chaque commentaire et chaque
photo (pas les sondages), des puces emoji avec leur compteur et un bouton neutre
(smiley au trait avec « + », façon WhatsApp) qui ouvre la palette : six raccourcis
👏 🔥 💪 ❤️ 😮 🎉 et un « + » qui ouvre le sélecteur d’emojis intégré (20/10/2026,
`EmojiPicker`, façon clavier WhatsApp) en feuille du bas : tous les emojis par
catégorie, barre d’onglets pour sauter à une catégorie, recherche en français
insensible à la casse, aux accents et aux ligatures (« coeur » trouve ❤️) — chaque
mot saisi doit commencer un mot du libellé ou des mots-clés. Ni « Récents » ni choix
du ton de peau (tons jaunes par défaut). La liste (`pwa/src/lib/emojiData.json`,
~1 870 emojis jusqu’à Emoji 15.0 pour rester affichable sur iOS 16.4+ / Android 14+)
est générée depuis emojibase-data par `pwa/scripts/build-emoji-data.mjs`, embarquée
dans un chunk à part (~48 Ko gzip) chargé à la première ouverture et mis en cache par
le service worker : aucun CDN, fonctionne hors ligne. À l’ouverture, seule la première
catégorie est affichée, les autres suivent juste après la première image (minuteur de
secours à 250 ms) ; les grilles sont mémoïsées, si bien que changer d’onglet actif en
défilant ne recalcule pas les ~1 900 boutons. Le clavier natif du téléphone
n’est plus utilisé. Tout compte connecté, membre ou non, peut réagir :
une réaction par compte et par publication. Toucher sa propre puce la retire, choisir
un autre emoji la remplace. Les réactions restent ouvertes après la fin du match.
Un visiteur voit les compteurs ; toucher une puce ou le bouton l’invite à se connecter.
Toucher la puce d’un emoji qu’on n’a pas choisi (ou un appui long / clic droit sur
n’importe quelle puce) ouvre la liste des noms par emoji, visible des seuls comptes
connectés ; pour réagir avec ce même emoji, on passe par la palette.
Le bouton flottant et les réactions éphémères (bulles, combos ×4, plafond de
6 réactions en 2 s) ont été retirés.
Réponses (14/12/2026) : un membre qui peut écrire répond à un commentaire ou une photo
(pas à un sondage) en le glissant vers la droite au doigt — la publication suit le doigt,
une flèche ↩ se remplit et se colore à 56 px, le téléphone vibre brièvement, relâcher
ouvre la réponse ; un geste vertical ou plus court ne fait rien — ou avec le bouton ↩ de
l’en-tête (souris, clavier, lecteur d’écran). Le champ affiche un bandeau « Réponse à
… » avec l’extrait et une croix pour annuler ; il disparaît de lui-même si l’origine est
retirée. Publiée (commentaire ou photo), la réponse reste à sa place dans le fil et porte
au-dessus de son contenu une citation : auteur et extrait de l’origine (« 📷 Photo » sans
légende, « Message supprimé » une fois retirée). Toucher la citation fait défiler jusqu’à
l’origine et la surligne brièvement, si elle est chargée ; sinon la citation n’est pas
interactive. Les spectateurs voient les citations.
GIF (14/12/2026) : « Ajouter un GIF » dans le menu « + » ouvre une feuille de recherche
(API KLIPY via l’Edge Function `gif-search`) : GIF tendance tant que le champ est vide,
résultats 350 ms après la frappe, « Plus de GIF » pour la page suivante. Le champ affiche
« Search KLIPY » (texte imposé par KLIPY) et la feuille « Propulsé par KLIPY ». Le GIF choisi
s’affiche au-dessus du champ comme une photo, avec une légende facultative ; choisir une photo
le retire, et inversement. Mêmes droits et mêmes statuts que les photos (aussi après la fin du
match), réactions et réponses comme pour un commentaire. Filtre de contenu au plus strict, pas
de publicité. Le récap du match ne compte pas les GIF.
Les spectateurs n’ont pas de champ de texte. Les membres disposent du champ
d’animation. Le texte et les photos des spectateurs restent différés.

Photos (11/10/2026) : « Ajouter une photo », dans le menu « + » du champ
d’animation, ouvre le menu système du téléphone (photothèque ou prise de vue).
Ce menu ne contient que le sondage et la photo ; les réponses rapides prérédigées
ont été retirées. L’image est réduite à
1600 px de côté et convertie en JPEG avant l’envoi. On peut ajouter une légende
facultative de 280 caractères maximum. L’aperçu se retire avant publication.
Si la publication échoue après l’envoi, un nouvel essai réutilise le fichier
déjà reçu. Retirer l’aperçu ou supprimer la publication supprime aussi le fichier.
Un appui sur la photo l’ouvre en grand.

Texte : 280 caractères. Sondage : question de 140 caractères, 2 à 4 réponses
distinctes de 60 caractères. Plusieurs sondages restent ouverts simultanément.
Un compte peut changer son vote jusqu’à la clôture, sans augmenter le nombre
de participants. Les résultats détaillés se dévoilent après le vote ou la fin
du sondage/match. Les identités des votants ne sont jamais publiques.

## Données et fiabilité

- `live_posts` : messages et sondages dans un fil ordonné par séquence ; auteur
  et score au moment de la publication calculés côté serveur ; suppression logique.
- `live_posts.image_path` (`2026101102_live_photos.sql`) : type `photo` avec une
  image obligatoire et une légende de 0 à 280 caractères. Le chemin
  `<club_id>/<match_id>/<post_id>.jpg` du bucket public `live-images` est
  recalculé côté serveur, et la commande refuse une photo dont l’objet est absent.
  Policies Storage : envoi réservé aux membres du club sur un live en cours ;
  lecture et suppression réservées aux membres, suppression possible seulement
  quand plus aucune publication visible ne référence l’image.
- `live_votes` : clé primaire `(post_id, user_id)`, aucune lecture/écriture directe
  autorisée aux clients ; seules les commandes et agrégats sont exposés.
- `live_post_reactions` (`2026101501_live_post_reactions.sql`, qui supprime
  l’ancienne table `live_reactions`) : clé primaire `(post_id, user_id)`, aucun
  accès direct. `live_is_emoji` (contrainte et commande) accepte un seul emoji :
  1 à 16 points de code, tous dans les blocs symboles/emoji, dont un pictogramme.
  Commande `react` `{id, emoji}` (emoji `null` = retrait), rejouable,
  sans verrou sur la ligne du match et permise quel que soit le statut du match ;
  refusée sur un sondage ou une publication supprimée. Elle met à jour
  `live_posts.updated_at` pour prévenir les autres lecteurs via le temps réel.
  `live_activity_page` renvoie `my_reaction` et `reactions`
  (`{emoji, count, names}`, `names` à `null` pour un visiteur).
- Réponses (`2026121410_live_replies.sql`) : `live_posts.reply_to` (publication citée,
  jamais un sondage ni elle-même). Les commandes `message` et `photo` acceptent
  `reply_to` facultatif : origine du même match, visible, commentaire ou photo, sinon
  « Ce commentaire n’est plus disponible. » ; vérifié après le contrôle de rejeu, dont
  l’empreinte inclut `reply_to`. `live_activity_page` renvoie `reply_to`
  (`{id, sequence, kind, author_name, deleted, body}`, extrait de 140 caractères, `body`
  à `null` si l’origine est retirée), même si l’origine n’est pas dans la page.
- Notification de réponse (`2026121430_live_reply_push.sql`) : `live_push_on_post`
  prévient l’auteur de la publication citée (« Paul Martin vous a répondu : … »),
  sans qu’il suive le match, sur ses appareils du club où `notify_live` est vrai ;
  ni réponse à soi-même, ni origine retirée, ni ancien membre. Clé `reply:<id>`, jamais
  regroupée avec `post:%` ; l’appareil prévenu ne reçoit pas en plus l’alerte de fil
  pour cette réponse. Détail : `docs/LIVE_PUSH.md`.
- GIF (`2026121420_live_gifs.sql`) : `kind='gif'`, colonnes `gif_url`, `gif_width`,
  `gif_height` (aucune copie du média) ; `live_is_gif_url` n’accepte que
  `https://static[12]?.klipy.com/…` (500 caractères au plus, sans espace ni guillemet),
  dimensions de 1 à 2 000 px, en contrainte et dans la commande `gif`
  `{id, body, gif: {url, width, height}, reply_to?}`. `live_activity_page` renvoie `gif`
  (`{url, width, height}` ou `null`). `live_push_on_post` annonce « X a publié un GIF ».
- Edge Function `gif-search` (`{club_id, q, page}`, JWT requis) : réservée aux membres
  (`live_can_animate`), appelle KLIPY `gifs/search` ou `gifs/trending` (24 par page,
  `content_filter=high`, `locale=fr`, `customer_id` = empreinte SHA-256 du compte), écarte
  les publicités (éléments sans `file`) et les médias d’un autre hôte, renvoie
  `{gifs: [{slug, title, preview, url, width, height}], has_next}` (aperçu `sm`, publication
  `md`, WebP de préférence). Secret `KLIPY_API_KEY` ; sans lui, 503 « Les GIF ne sont pas
  encore disponibles. » Clé de test KLIPY limitée à 100 appels par heure : demander la clé
  de production dans le Partner Panel et y désactiver les publicités.
- `live_activity_page` : 50 éléments par page, agrégats et capacités de l’utilisateur,
  validation du couple match/club et du statut actif du club.
- `live_activity_command` : validation serveur, verrou transactionnel du match,
  contrôle des droits et du statut, votes par upsert, commandes rejouables.
- Publications rejouées avec la même clé après un timeout : aucun doublon.
  Les scores utilisent toujours la révision confirmée, sans mise à jour optimiste.
  Un conflit recharge le score et demande de le vérifier avant de poursuivre.
- Temps réel (18/10/2026) : Broadcast publié en base sur `live:match:<id>` —
  `score` (ligne complète) et `post` (`{ id, sequence, op }`, qui ne relit que la
  tête du fil). Révalidation au retour réseau/focus et à chaque (ré)abonnement ;
  polling (fil 15 s, score 30 s) seulement si le canal n’est pas abonné, filet de
  2 min sinon. Détail : `docs/specs/LIVE_SCORE.md`, « Temps réel par Broadcast ».
- Les suppressions logiques sont diffusées comme toute mise à jour (plus de RLS
  par abonné qui les masquerait) ; la relecture de tête les retire du fil.
- `live_encounter_scores` : résumés publics limités au club actif, aux rencontres
  demandées et à 100 identifiants par appel. Lecture groupée pour toutes les cartes,
  rafraîchie sur les changements du score live (Broadcast `live:club:<id>`) et toutes
  les 15 secondes en secours si le canal tombe.
- Les résultats d’équipe restent soumis à leurs révisions, règles de format,
  confirmations et invalidation lors d’une correction. Les liens sont conservés.

## Livraison en production

Livrer la base avant la PWA. Le projet Supabase de production doit disposer de :

1. `2026093001_live_activity.sql` : publications, sondages, votes et réactions,
   RPC et droits des membres ; ajout de `live_posts` et `live_reactions` à
   `supabase_realtime` si cette publication existe.
2. `2026093002_team_live_shared_scoring.sql` : droits partagés sur les lives
   d’équipes, confirmations et invalidation lors des corrections.
3. `2026100104_live_encounter_scores.sql` : score provisoire des rencontres
   affiché dans les cartes. Cette migration est la seule nouvelle migration
   du diff de la PR ; les deux premières sont déjà versionnées sur `main`.

Vérifier l’historique du projet de production et appliquer seulement les migrations
manquantes, dans leur ordre chronologique. Le CLI du worktree est actuellement
lié au projet de la PWA locale ; ce lien ne désigne pas automatiquement la production.
Les commandes suivantes doivent cibler explicitement le projet de production :

```bash
supabase link --project-ref <reference-production>
supabase migration list
supabase db push --dry-run
# Après vérification des migrations proposées :
supabase db push
```

Vérifier que `live_matches` et `live_posts` sont dans la
publication `supabase_realtime` et que le service Realtime est activé.
*(Historique : depuis `2026101820_live_broadcast.sql`, ces deux tables quittent la
publication — le temps réel passe par Broadcast, cf. `docs/specs/LIVE_SCORE.md`.)*
Une fois la base prête, fusionner la PR puis vérifier le déploiement Vercel de
`pwa-cac-tennis`. Conserver les variables Supabase de production existantes.
Aucune nouvelle variable, Edge Function, configuration de bucket ou tâche cron
n’est nécessaire pour ce lot.

Après déploiement, faire la recette mobile décrite ci-dessous sur un live de
production : un membre publie et saisit le score, un second compte reçoit les
changements, vote et envoie des réactions ; vérifier aussi le score de rencontre.
Les PWA déjà installées doivent accepter le bandeau « Actualiser » pour charger
l’interface livrée. Voir `PWA_UPDATES.md` pour les versions antérieures au bandeau.
Après une utilisation ponctuelle du CLI sur la production, rétablir le lien vers
le projet de développement pour poursuivre le travail local.

L’agent n’a appliqué aucune migration ni modifié de service distant. L’état des
migrations en production reste à vérifier. L’ancien client BO peut encore
présenter sa reprise explicite ; cette interface BO n’est pas refondue ici,
et la base autorise désormais les membres du club.

### Lot photos (11/10/2026)

Appliquer `2026101102_live_photos.sql` en production avant de fusionner la PR.
La migration crée le bucket `live-images` (public, JPEG, 5 Mo) et ses policies :
aucune configuration manuelle au dashboard. Elle redéfinit entièrement
`live_activity_command` et `live_activity_page` : toute autre branche qui les
modifie doit repartir de cette version.
Dette : les images d’un live supprimé (cascade sur `live_posts`) restent dans le
bucket. Recette : photo depuis la pellicule et prise de vue en direct sur iOS
et Android, photo HEIC d’iPhone, réseau lent, suppression.

### Lot réactions sur les publications (15/10/2026)

Appliquer `2026101501_live_post_reactions.sql` en production **avant** de fusionner
la PR : elle supprime `live_reactions` (donc l’ancien client ne peut plus envoyer
de réaction éphémère, et son abonnement temps réel à `live_reactions` peut faire
échouer son canal : le fil se rafraîchit alors toutes les 15 secondes jusqu’à la
mise à jour via le bandeau « Actualiser ») et redéfinit
entièrement `live_activity_command` et `live_activity_page` : toute autre branche
qui les modifie doit repartir de cette version. Aucune configuration Realtime :
la table supprimée quitte d’elle-même la publication `supabase_realtime`.
Recette : réagir, changer, retirer depuis deux comptes ; appui long sur iOS
et Android ; visiteur non connecté ; réaction après la fin du match.

### Lot réponses (14/12/2026)

Appliquer `2026121410_live_replies.sql` en production **avant** de fusionner la PR :
le client lit `reply_to` et l’envoie dans les commandes. Elle redéfinit entièrement
`live_activity_command` et `live_activity_page` : toute autre branche qui les modifie
doit repartir de cette version. Recette : glisser sur iOS et Android (défilement
vertical intact, photo non ouverte après un glissement), répondre à une photo, réponse
avec photo, origine supprimée pendant la saisie, citation hors de la page chargée.
`2026121430_live_reply_push.sql` (notification de réponse) redéfinit entièrement
`live_push_on_post`, cas `gif` compris ; `2026121420_live_gifs.sql` (PR #346, fusionnée) la
redéfinit aussi, sans la réponse : en production, appliquer 2026121420 **avant**
2026121430, sinon reprendre cette version dans une nouvelle migration. Recette :
répondre au commentaire d’un membre qui ne suit pas le match (alerte reçue), puis
d’un membre qui le suit (une seule alerte), Live désactivé (rien).

### Lot GIF (14/12/2026)

Dépend du lot réponses. Créer la clé KLIPY, poser le secret `KLIPY_API_KEY`, appliquer
`2026121420_live_gifs.sql` et déployer `gif-search` en production **avant** de fusionner la
PR. La migration redéfinit entièrement `live_activity_command`, `live_activity_page` et
`live_push_on_post`. Recette : recherche en français, tendances, GIF en réponse, légende,
notification, iOS 16.4+ (WebP animé).

### Lot récap du match (22/10/2026)

Appliquer `2026102203_live_recap.sql` puis `2026102301_live_recap_replay.sql` en
production **avant** de fusionner la PR : le client appelle `live_match_view` et
`live_match_recap` (sinon le compteur échoue en silence et le récap n'apparaît pas, et
sans la seconde la story n'a ni heures ni publications). La seconde redéfinit
entièrement `live_match_recap` : toute autre branche qui la modifie doit repartir de
cette version. Seuls les lives joués après son application ont un déroulé du score et des
spectateurs. Recette : live complet avec premier serveur, correction et tie-break,
ouverture depuis plusieurs appareils (masqué jusqu'à 10), photos réagies, story sur
téléphone 320/390 px (encoche, retour arrière Android), réglage « réduire les animations ».

## Validation

- `npm run test:live-activity` : composants réels avec backend simulé et migrations
  exécutées dans PostgreSQL local (PGlite). Accès public et entre clubs, membres,
  sondages simultanés, vote unique/modifiable et privé, idempotence, pagination,
  réactions sur les publications (une par compte, retrait, noms masqués aux
  visiteurs, après la fin du match, sélecteur complet et sa recherche, chaque
  emoji du sélecteur accepté par `live_is_emoji`), réponses (même match, ni sondage,
  rejeu, origine retirée, extrait, notification à l’auteur cité), GIF (hôtes KLIPY seuls, légende, rejeu, réaction,
  réponse, après la fin ; conversion des réponses KLIPY dans `gif-search`), score rapide, annulations et conflits,
  ainsi que l’intégration des lives d’équipes, les liens indépendants des cartes
  et les scores provisoires pondérés accessibles aux spectateurs.
- Régressions : `test:live-score`, `test:team-matches`, `test:pwa-network`,
  `test:pwa-updates`, `test:security` (87 tests au total).
- Compilation PWA et contrôle du service worker ; lint ciblé des nouveaux composants,
  hooks et règles de score. Avertissement de taille du bundle déjà présent.

Le navigateur de contrôle n’a pas démarré pendant cette passe. Les tests DOM
ne valident pas la disposition physique ou le clavier logiciel. Avant livraison,
recette sur téléphone (320/390 px), clavier ouvert, double avec noms longs,
soleil extérieur, deux appareils animateurs et deux spectateurs simultanés,
perte/reprise réseau, quatre réactions puis une cinquième, vote/clôture/modération
et point gagnant/annulation. Tester le temps réel avec les migrations en place.

Le prototype validé reste séparé dans `pwa/live-preview.html` ; il n’est pas inclus
dans le build de production. Voir `pwa-live-animation-preview.md` pour son historique.
