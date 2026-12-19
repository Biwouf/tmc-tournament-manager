# Gestionnaire de Tournois TMC

Application web pour organiser des tournois de tennis multi-chances (TMCs) et générer des affiches de programmation.

## Fonctionnalités

### Navigation du back office
- Barre latérale sur ordinateur (dès 1024 px), menu en tiroir sur téléphone et tablette : Accueil, Adhérents, Cours, Rencontres, Tournois, Live score, Planning TMC, Actus, Événements, Visuels, Messages, Accueil du site, Tarifs, Partenaires, Site et identité (groupe « Site vitrine »), Réseaux sociaux, Audience de l'app (selon le rôle ; un membre ne voit qu'Accueil et Live score)
- Sur ordinateur, « Replier le menu » masque la barre pour gagner de la place ; le bouton ☰ la fait revenir (choix gardé par le navigateur)
- En bas de la barre, le menu du compte (prénom et rôle) : « Mon mot de passe » et « Se déconnecter »
- Chaque page a le même en-tête : titre, fil d'Ariane sur les sous-pages (ex. « Événements › Soirée › Inscrits »), onglets Cours / Types de cours et Calendrier / Saisons et équipes
- **Accueil « À traiter »** (administrateurs) : demandes d'adhésion, scores de rencontre à saisir, inscriptions aux cours à valider, lives oubliés depuis plus de 6 jours, du plus ancien au plus récent, chacun avec son bouton. À côté, « Cette semaine au club » (événements, rencontres et cours des 7 prochains jours) et des raccourcis
- Les mêmes comptes s'affichent dans la barre latérale (plus les lives en cours) ; ils se mettent à jour après chaque action et au retour sur la fenêtre

### Tournois
- Entrée **Tournois** de la barre latérale (administrateurs et gestionnaires) : le tournoi homologué du club, avec ses dates, son numéro d'homologation et son lien Ten'Up
- Le tournoi a automatiquement son événement dans l'app du club : il est créé à l'enregistrement, son titre et ses dates suivent le tournoi, et il est supprimé avec lui (description et image se complètent dans Événements)
- Onglet **Programme** : un bouton par jour du tournoi ; on importe la feuille de pointage exportée de Moja (PDF ou CSV), le programme est enregistré pour ce jour et on retrouve l'affiche du programme et des résultats, la vidéo et l'envoi des matchs vers le Live Score
- Onglet **Live** : les matchs du tournoi en live, en attente et terminés, avec leur score
- Pas de synchronisation automatique avec la FFT : Moja n'est accessible qu'avec un compte et bloque les robots

### Planification TMC
- Configuration de tournois multi-chances avec différents nombres de joueurs (4, 8, 12 ou 16)
- Gestion des créneaux horaires par jour
- Planification automatique des matches sur plusieurs courts
- Support de tournois simultanés (hommes et femmes)
- Filtrage par classement de tennis (NC à 15)
- Vue calendrier et vue tableau pour le planning
- Déplacement des matches par glisser-déposer
- Export du planning au format CSV (compatible Excel)

### Génération de médias
- Module unique (entrée **Visuels** de la barre latérale, `/medias`) : on choisit **Tournoi** (programme à venir ou résultats, sur le tournoi choisi — en cours présélectionné — dont le programme du jour est enregistré, ou « Sans tournoi » pour un import ponctuel), **Matches par équipe** (affiche des rencontres à venir, après choix de la saison) ou **Résultat de rencontre** (visuels de fin de rencontre en lot, après choix de la saison puis d'une ou plusieurs rencontres terminées (tous les points du format attribués ; celles des 7 derniers jours d'abord, les plus anciennes dans un dépliant), chacune avec ses propres réglages et « Tout télécharger » pour récupérer les PNG d'un coup : modèle « Esprit d'équipe » avec une photo de la rencontre ou importée, présélectionné dès qu'une photo a été envoyée — le cadrage d'une photo de la rencontre est enregistré et repris à chaque réutilisation, actus comprises, où il se règle aussi —, ou « Résultats détaillés »). Le visuel de résultat reste aussi disponible sur la page de la rencontre. Les rencontres de **phase finale** se repèrent sur l'affiche, la story et le visuel de résultat grâce à une pastille dorée du stade (« 1/4 de finale », « Demi-finale », « Finale ») et, sur l'affiche et la story, un liseré doré autour de la carte ; sur le visuel de résultat, une victoire annonce la qualification (« Qualifiés pour la demi-finale ») ou le titre (« Champions », « Championnes »). L'affiche des rencontres reste aussi accessible depuis `/team-matches`
- **Récap du week-end** (`/medias`, en aperçu pour le super-admin) : toutes les rencontres terminées d'un week-end (ou d'une période choisie) avec leur score, le bilan « 3 victoires · 1 nul · 2 défaites » et les dates, en image pour le fil (4:5) ou en story, et en vidéo. Quatre styles au choix (Affiche, Court, Broadcast TV, Tableau d'affichage) ; au-delà de 6 rencontres (8 en story), l'image devient un carrousel. Les rencontres sans résultat définitif sont écartées et signalées.
- Import PDF depuis les feuilles de pointage FFT/TEN'UP
- Saisie manuelle via CSV
- Export en image JPEG (haute qualité, ratio 2×)
- Mise en page A4 avec 8 matches par page (2 colonnes × 4 lignes)
- **Affiche des résultats** : depuis un PDF Ten'Up, bascule Programmation / Résultats — les matchs terminés (score + vainqueur lus dans la feuille) forment une affiche « Résultats du … », vainqueur à gauche, score au centre ; WO exclus
- Charte graphique CAC Tennis intégrée
- **Couleurs du club sur l'affiche des rencontres** : la principale pour le fond et la case « Au club », la secondaire (si le club en a une, lisible et distincte) pour la case « Déplacement », noire sinon
- **Partenaires en bas de l'affiche** : les logos configurés dans *Admin › Configuration du site › Partenaires* sont ajoutés automatiquement (10 max, 2 rangées de 5 ; au-delà de 10, tirage au hasard avec un bouton « Autre tirage », règle identique sur l'affiche des rencontres à venir et le visuel du résultat par équipe) ; case à cocher pour les retirer, cochée par défaut
- **Couleurs du club** : l'affiche reprend la couleur principale du club (*Admin › Configuration du site › Identité du club › Couleur principale*), avec des nuances dérivées pour le cartouche et le fond des joueurs du club ; rouge `#c8102e` par défaut. Texte posé sur la couleur du club en blanc ou en foncé selon le contraste, couleur du club assombrie là où elle sert de texte sur blanc (une couleur claire, citron ou jaune, reste lisible)
- **Tous les visuels aux couleurs du club** (08/12/2026) : vidéos (Classique, Affiche, Court, Broadcast, avec ou sans compo), affiches et visuels de résultat suivent la couleur principale **et la couleur secondaire** du back-office (*Identité du club*), sans plus aucune teinte fixe (Broadcast reste sombre mais teinté du club, accents dans la secondaire) ; texte toujours lisible, même sur une couleur très claire ou très sombre
- **Jusqu'à 10 partenaires partout** : chaque vidéo se termine sur tous les partenaires (une rangée jusqu'à 5, deux au-delà), logos entiers sur des plaques claires de même taille, dans la zone visible des stories ; même présentation sur l'affiche des rencontres à venir et l'affiche du programme
- **Basculement vers Live Score** : depuis l'aperçu, un bouton crée tous les matchs détectés dans Live Score (statut « En attente », événement lié optionnel) — plus de double saisie
- **Animation vidéo du programme** : une fois l'affiche téléchargée, une animation (story 1080×1920 ou carré 1080×1080) reprend ses matchs, son club mis en valeur et ses partenaires, aux couleurs et au logo du club ; lecteur intégré et **export MP4 généré dans le navigateur** (quelques secondes, continue onglet caché)
- **Story animée des rencontres par équipes** : dans *Visuels › Annonce du week-end* (l'écran par défaut de *Visuels*, ouvert aussi par « Générer une affiche » des Rencontres), à côté de l'affiche A4 et sans la générer d'abord, une **image story** 1080×1920 immédiate et, sur demande (« Préparer la vidéo »), une story vidéo 1080×1920 « Prochaines rencontres » (une grosse date par jour, cartes club VS adversaire avec domicile/déplacement, récap si plusieurs écrans, partenaires dès le récap et en clôture) ; deux versions à générer séparément : **sans la compo** et **avec la compo** (un écran par rencontre avec ses joueurs triés par classement, « Compo à venir » si elle n'est pas saisie, visages dans le récap ; la photo de profil du joueur quand il en a une et qu'elle est visible — majeur, membre d'un club actif —, sinon une silhouette ; sur la carte du joueur de Classique, sa photo avance en travelling lent) ; lecteur intégré et export MP4 dans le navigateur, jamais lancé sans clic. Pour les **équipes jeunes**, la compo (noms et photos) n'apparaît pas, rencontre par rencontre, sauf si l'on coche l'accord des personnes concernées et de leurs représentants légaux (à redonner à chaque fois). L'écran présélectionne le prochain week-end qui a encore une rencontre ni jouée ni passée (une rencontre est passée le lendemain de sa date). **Publier en story Facebook** (admin et manager) la publie directement sur la page du club, découpée en plusieurs stories de 30 s au plus si besoin (« 1/2 » après le nom du club). **Plusieurs modèles de vidéo** au choix, avec une vignette de chacun : Classique, Affiche matchday, Court en caméra et Broadcast TV (tous les quatre avec ou sans la compo : dans les trois derniers, un écran de compo juste après le face-à-face de chaque rencontre, les initiales du joueur quand il n'a pas de photo) (ces trois-là affichent le logo du club adverse quand il est connu, sinon son nom en grand ; les logos se récupèrent à l'import d'une équipe et à chaque « Synchroniser Ten'Up » des résultats) ; le modèle choisi par un admin devient celui du club pour les fois suivantes. Les quatre modèles sont proposés à tous les clubs depuis le 02/12/2026

### Événements
- Gestion des événements du club (Animations, Tournois, Sorties, Soirées)
- Liste paginée avec toggle « à venir / passés »
- Formulaire de création/édition avec description en Markdown (aperçu intégré)
- Upload d'image (JPEG/PNG, max 5 Mo) stockée sur Supabase Storage
- Actions : modifier, dupliquer, supprimer, **inscrits**
- **Inscriptions** (07/11/2026) : par événement, inscription en ligne activable, nombre de places max par réservation (le membre compris), jauge totale et date limite optionnelles. Dans la PWA, un membre connecté s'inscrit depuis la fiche de l'événement, seul ou avec d'autres membres (inscrits d'office) et des invités non membres (prénom + nom), modifie sa réservation ou se désinscrit jusqu'à la clôture ; il voit les places restantes. Un membre inscrit par un autre peut se retirer seul. Un admin du club voit aussi, sur la fiche PWA, la liste des inscrits, peut en ajouter et en retirer, une personne ou tout un groupe à la fois. Un admin peut aussi inscrire un **groupe de personnes sans compte** sur l'application (prénom + nom) ; ces personnes ne peuvent pas s'inscrire elles-mêmes. Dans le BO, la page **Inscrits** liste les réservations, permet de retirer une personne ou une réservation entière, et d'en ajouter (même inscription fermée, sans limite par réservation, jauge respectée). Paiement hors périmètre.
- **Sections d'événement** (10/11/2026) : un événement peut être découpé en plusieurs parties (ex. animation pickleball avec jauge, puis repas sans jauge), chacune avec son heure, son prix et sa jauge optionnels (un prix laissé vide n'est pas affiché ; 0 affiche « Gratuit »). Chaque personne inscrite choisit tout l'événement ou certaines parties ; le prix affiché dans la liste reste celui de l'événement complet. La fiche PWA montre les places restantes de chaque partie, et la page **Inscrits** du BO filtre et compte les inscrits par partie (par exemple le nombre de repas).
- Exposition d'un flux JSON authentifié (via client Supabase) pour une future webapp publique

### Live Score
- Saisie en temps réel du score d'un match de tennis (simple ou double)
- Liste des matchs regroupés en 3 sections : en live / en attente / terminés
- Création d'un match (joueurs, classements, clubs, événement lié optionnel) ; dans l'app, le nom du joueur propose les membres du club et remplit leur classement et leur club, le classement se choisit dans une liste
- Interface +/- par joueur pour saisir les jeux et les tiebreaks
- Détection automatique du vainqueur (sets 1 et 2, avec set décisif normal ou super tiebreak)
- Possibilité d'annuler la fin de match pour corriger une erreur de saisie, puis de le terminer à nouveau (« Terminer le match ») si le score est déjà final
- Table `live_matches` diffusée en temps réel par Supabase Realtime Broadcast (publié en base par trigger, octobre 2026)
- Disponible aussi côté PWA : connexion avec un compte BO → création de match, démarrage/reprise/libération d'un live, suivi du score, suppression. Un live a un gestionnaire (champ `scored_by`) ; un autre utilisateur authentifié peut **prendre le contrôle** après confirmation (warning avec le nom du gestionnaire actuel) — le précédent gestionnaire, s'il est sur la page de saisie, voit un bandeau l'avertir et bascule en lecture seule via Realtime.
- **Indicateur de service** : on indique qui sert — au démarrage du live, ou à tout moment pendant le match une fois le score saisi (« Déjà commencé » pour qui arrive en cours de match) ; la balle s'affiche ensuite à côté du joueur — ou de l'équipe en double — au service, calculée à partir du score (tie-breaks compris).
- PWA — fil du live : les membres du club publient des messages, des sondages et des **photos** (pellicule ou prise de vue en direct, légende facultative) ; messages et photos restent possibles une fois le match terminé, les sondages non ; les spectateurs connectés votent et réagissent d'un emoji sous chaque commentaire ou photo — six raccourcis, ou n'importe quel emoji via un sélecteur intégré avec catégories et recherche en français — (une réaction par personne, modifiable, y compris après le match ; la liste de qui a réagi est visible des comptes connectés). Les membres publient aussi des **GIF** (recherche intégrée, propulsée par KLIPY). Un membre répond à un commentaire, une photo ou un GIF en le glissant vers la droite (ou avec la flèche ↩) : la réponse cite le message d'origine, qu'on retrouve d'un toucher. Chaque publication affiche la **photo de profil** de son auteur aux membres connectés du club (initiale sinon, et toujours pour un mineur).
- PWA — **revivre le match** : un live terminé se clôt sur un récap visible de tous, qui ouvre une story plein écran façon retransmission — le match rejoué en accéléré avec les breaks et les commentaires les plus réagis à leur heure, le moment fort, les meilleures photos, la tribune (réactions, emojis favoris, spectateurs uniques au-delà de 10) et le vainqueur, avec la progression des jeux de chaque joueur, set par set, qui se trace en mettant en scène les séries de plus de 3 jeux, les fins de set et la balle de match.
- PWA — **interview d'après-match** : à la fin d'un live, chaque joueur reconnu comme membre du club (même nom que son profil, ou joueur d'une rencontre par équipes), vainqueur comme perdant, reçoit une notification (canal « Interviews », activé par défaut et réglable dans Mon profil) qui ouvre le live, et une carte « Une interview t'attend » ; ses demandes en attente et ses interviews publiées sont aussi listées dans Mon compte, section « Mes interviews », et une pastille sur le rond de compte de l'en-tête signale une interview en attente. Le journaliste du club (Claude) lui pose 3 ou 4 questions en tutoyant, tirées du déroulé du match, de ses derniers résultats et de ses interviews précédentes. Il répond dans les 48 heures (ou « Pas de commentaire »). Avant l'envoi, une **correction orthographique** lui est proposée (orthographe, accents, ponctuation, sans reformulation) : il envoie la version corrigée ou son texte d'origine. Ses réponses partent au club, et **un admin les publie quand il le décide** depuis le BO, rencontre par rencontre, en choisissant de prévenir ou non les membres ; le joueur reçoit « Ton interview est en ligne ». Les interviews publiées apparaissent dans le **fil Actualités**, une carte « Zone mixte » par rencontre (filtre « Tout · Articles · Interviews » quand le club a les deux), sous le récap du match, et sur une **page de lecture** partageable. Les interviews d'un joueur mineur (ou dont l'année de naissance est inconnue) ne sont visibles que des membres connectés du club. Le joueur ou un admin peut les retirer.

### Actus
- Rédaction d'actualités du club avec contenu en Markdown (aperçu intégré)
- Upload **multi-images** facultatif (JPEG/PNG, max 5 Mo par image, bucket Supabase Storage)
- Statut **brouillon** ou **publié** ; deux boutons distincts dans le formulaire
- Date de première publication conservée (`published_at` jamais écrasée)
- Actions sur la liste : modifier, publier, dépublier, supprimer
- Onglet **Interviews** (admins du club) : interviews envoyées par les joueurs **à publier**, une carte par rencontre, avec la case « Envoyer une notification aux membres du club » ; interviews publiées ; correction d'une réponse (faute, nom mal écrit) ; la correction n'est signalée ni dans l'app ni au joueur, le texte d'origine reste consultable dans le BO
- **Publication simultanée sur la page Facebook du club**, en cochant l'option au moment de publier (avec un mode *debug* qui crée un post caché, visible des seuls administrateurs de la page). Nécessite qu'une page soit connectée — voir *Comptes sociaux*.
- Table `actus` exposée en lecture publique au rôle `anon` (préparation PWA, uniquement les actus publiées)
- **Générer une actu depuis des rencontres** (admins) : cocher des rencontres par équipe jouées, ajouter une note facultative, générer le texte par IA (Claude), l'ajuster (plus court, plus sérieux, consigne libre), puis créer un brouillon d'actu avec les photos des rencontres. Les avertissements signalent toute incohérence (ex. score global qui ne colle pas aux matchs) ; 30 générations par mois et par club. Seuls les prénoms des joueurs sont transmis.

### Matches par équipe
- Gestion des **rencontres interclubs** du club (back-office), indépendamment des événements
- **Vue « grille de saison »** : lignes = équipes groupées par compétition, colonnes = journées de poule puis tours de phase finale. Chaque cellule est une rencontre colorée par état (victoire, défaite, nul, score à saisir, à venir, WO, à programmer) et cliquable — **saisir un score prend 2 clics**
- Deux vues alternatives sur les mêmes données : **Agenda** (à saisir / ce week-end / toutes les rencontres à venir semaine par semaine / déjà jouées) et **Liste** (une ligne par équipe, avancement, bilan, état)
- **Export du calendrier** en image PNG : une grille date × équipe de toutes les rencontres à venir (à domicile / à l'extérieur), aussi disponible dans la PWA pour tout membre connecté
- **Panneau latéral** : détail de la rencontre sélectionnée (score, matches individuels, raccourcis Live Score / Photos / Actu / WO) ou générateur d'affiche
- Un compteur d'en-tête remonte les **scores à saisir** — les rencontres jouées sans score ne se découvrent plus par hasard
- **Référentiel** (onglet « Saisons et équipes » de Rencontres) : saisons (une seule active à la fois), compétitions (nom, type adultes/jeunes, genre, catégorie d'âge libre — ex. « +70 ans », suggestions proposées et déduite du nom au préremplissage Ten'Up —, format) et équipes (capitaines, suppression)
- **Sets courts des championnats jeunes** (formats FFT n°5 et n°6, ex. 8/10 ans Orange : simples à 4 jeux, double à 3 jeux) : le préremplissage Ten'Up les reconnaît, le formulaire de compétition propose « Jeux par set » des simples et des doubles (6 par défaut), non modifiable dès qu'un match de la compétition existe. Les scores (saisie, import Ten'Up) suivent cette règle : un set à 4 jeux se gagne 4-2 ou 4-3 au jeu décisif
- Une compétition peut être marquée **« terminée »** : elle quitte la grille active pour une section repliée, sans disparaître
- **Équipes** par compétition : division, nombre de journées de poule (les journées sont générées automatiquement)
- **Synchronisation Ten'Up** d'une rencontre : la feuille officielle fait foi et **écrase tout** — compositions, classements, scores (y compris saisis en live), date et nom de l'adversaire ; la rencontre est confirmée. Exception : une **date dont le jour a été changé par le club** (capitaine dans la PWA ou BO) est conservée, car les capitaines s'accordent souvent sur une autre date sans mettre Ten'Up à jour. Un match terminé sur **abandon** (badge « A » sur Ten'Up) est importé comme tel (score suivi de « AB. »), un match perdu par **forfait** (badge « F ») comme un WO (« WO ») Un **double non joué** parce que la rencontre était déjà acquise (ex. 3-0 après les simples) est absent de la feuille Ten'Up : la rencontre est importée et confirmée sans lui, et un double saisi dans l'app pour cette place est supprimé.
- **Synchronisation Ten'Up groupée** : sur la grille des matches par équipe, l'entrée « Synchroniser Ten'Up » du menu « ⋮ » (qui regroupe aussi l'export du calendrier et l'affiche) importe d'un coup les résultats des rencontres créées depuis Ten'Up et jouées sur les N derniers jours (7 par défaut, réglable), une rencontre après l'autre (environ 20 s chacune) ; une feuille pas encore publiée est simplement signalée. Les rencontres récentes sans lien Ten'Up sont listées à part, avec un accès à leur page pour les synchroniser une par une.
- **Phase finale depuis Ten'Up** : sur la page d'une équipe importée de Ten'Up, « Synchroniser la phase finale » lit le tableau final de sa division. Si l'équipe y figure, elle passe qualifiée avec le bon stade de départ, et chaque rencontre dont l'adversaire est connu est créée (date, domicile, lien de la feuille pour la synchro des résultats). Le tour suivant n'étant connu qu'après une victoire, on relance la synchro après chaque tour. Le menu « ⋮ » de l'onglet Rencontres propose aussi « Synchroniser les phases finales » pour toutes les équipes concernées de la saison (qualifiées, ou dont la poule est terminée), une équipe après l'autre.
- **Nouvelles équipes depuis Ten'Up** : dans « Saisons et équipes », « Synchroniser Ten'Up » lit la page du club et propose les équipes et championnats absents de la saison affichée (seul moyen d'en ajouter depuis le back-office) ; l'admin choisit, l'import crée championnats, équipes et calendriers. Une équipe peut-être déjà ajoutée est signalée et décochée. Le lien du club n'est demandé qu'une fois.
- **Logos des clubs adverses** : après chaque import d'équipes depuis Ten'Up (et à chaque « Synchroniser Ten'Up » des équipes), le logo de chaque club adverse de la poule est récupéré en arrière-plan, gardé 30 jours, puis rafraîchi ; les modèles vidéo des rencontres l'affichent, et passent en composition typographique pour un club sans logo. Rien n'est bloqué si Ten'Up ne répond pas.
- **Phase de poule** puis **phases finales** : qualification d'une équipe avec stade de départ (les stades 1/16 → finale sont générés automatiquement)
- **Rencontres** : club adverse, date/lieu, score final (saisie manuelle ou calculé depuis le Live Score selon le format)
- **Matches individuels** (simples/doubles) avec bascule en un clic vers le **Live Score** ; le résultat du live met à jour le gagnant et recalcule le score de la rencontre
- **Photos** de la rencontre (bucket dédié) et bouton **« Créer une actu »** qui préremplit le formulaire d'actu avec le titre et les photos
- **Génération d'affiche** des rencontres à venir, depuis le panneau latéral ou le module *Génération de médias* : les rencontres du week-end courant sont présélectionnées (max 8), l'aperçu suit la sélection → affiche JPEG téléchargée localement (`affiche-rencontres-AAAA-MM-JJ.jpg`). Le fond se choisit parmi les fonds du club, ajoutés dans *Admin › Configuration du site › Affiches* ; **sans aucun fond configuré, la génération est impossible**. Les **partenaires** sont ajoutés en bas de l'affiche (mêmes règles que l'affiche de programmation : 10 max, tirage au-delà, case pour les retirer) — le fond ne doit donc plus les contenir. L'affiche reprend la **couleur principale du club** (dates, pastille d'heure, case « Au club », fond), avec des nuances dérivées pour le fond et le séparateur de la date ; rouge `#c8102e` par défaut

### Cours

- Back-office `/courses` : types de cours, séances avec quotas femmes / hommes, responsable, validation des demandes et inscriptions manuelles. Les membres demandent une place depuis l'onglet Cours de la PWA. Un admin peut aussi **créer un cours directement depuis la PWA** (bouton « + » en bas à droite de l'onglet Cours). Quand les deux quotas sont pleins, le bouton affiche « Complet » et n'est plus cliquable.
- Une personne **sans compte** sur l'application (par exemple quelqu'un qui ne parvient pas à en créer un) peut être inscrite par un admin depuis la page d'inscriptions d'un cours : prénom, nom et sexe. Sa fiche est conservée pour les cours suivants ; l'inscription est confirmée directement, dans la limite du quota, sans notification.
- **Notifications push** (PWA) : la personne qui encadre un cours est prévenue de chaque nouvelle demande, le membre de l'acceptation ou du refus de la sienne. L'activation est proposée juste après une demande et dans l'onglet Encadrement ; on peut l'activer ou la couper à tout moment depuis **Mon profil**. Sur iPhone, l'application doit être ajoutée à l'écran d'accueil. Les emails continuent d'être envoyés en parallèle.
- **Alertes Live** (PWA) : quand on démarre un live (PWA ou BO), une case « Prévenir les abonnés du club » envoie une notification aux membres qui ont activé les alertes Live (bandeau de l'accueil des live ou Mon profil). Le bouton « Fins de set + fil » d’un match (sur sa carte ; « Suivre » en haut de son live) envoie à ceux qui le touchent les fins de set, la fin du match et les nouveaux messages du fil ; à l’ouverture d’un live qu’il ne suit pas, un membre se le voit proposer sous le score (« Suivre ce match jusqu’au bout ? »). Quand quelqu’un répond à un de ses commentaires ou photos, l’auteur reçoit « X vous a répondu : … » s’il a activé les alertes Live, même sans suivre le match. Réservé aux membres connectés.
- **Alertes actus et événements** (PWA) : à la publication d'une actu ou à la création d'un événement dans le BO, une case « Envoyer une notification aux membres du club » (cochée par défaut) prévient les appareils abonnés du club. La préférence « Actus et événements » de **Mon profil** est active par défaut et peut être coupée.

### PWA — navigation
- En haut à droite de chaque onglet : la **photo** (ou les initiales) de la personne connectée, qui ouvrent **Mon compte** (identité, club et équipes dont on est capitaine ; **photo de profil** ronde, prise avec l'appareil photo ou choisie dans la galerie, recadrée dans un cercle, visible uniquement des membres de ses clubs, avec « Annuler » après un changement ou un retrait (les joueurs mineurs gardent leurs initiales pour l'instant, l'année de naissance est demandée avant la première photo) ; nom, sexe et classement modifiables un par un ; notifications ; changement de mot de passe, avec déconnexion des autres appareils ; déconnexion), ou « Connexion » si l'on n'est pas connecté. Mon compte est ouvert à tout compte connecté : une personne en attente de validation peut déjà compléter son profil, et chacun peut toujours se déconnecter
- Trois onglets en bas : **Actu**, **Match équipes**, **Live**
- Sur **Match équipes**, les rencontres sont listées par jour puis par compétition (lieu indiqué par une icône maison / avion, score et issue dans l'onglet Passés), et un membre connecté dispose d'un bouton **Calendrier** dans le header (à gauche du profil) qui génère une image des rencontres à venir de la saison et de l'équipe filtrées, à partager ou enregistrer
- **Actu** : Actualités et Événements fusionnés, basculables via des sous-onglets soulignés (l'URL conserve `?tab=…`, pull-to-refresh sur les deux flux)
- **Match équipes** : rencontres interclubs d'une équipe du club en **lecture** — à venir / passées, filtrables par saison et par équipe (bottom sheet). Une rencontre commencée affiche son **score provisoire** (« En cours » pendant un live, sinon « Provisoire ») ; cellule en mode résultat (score + puce **V / D / N**) pour les rencontres passées ; la fiche d'une rencontre jouée reprend la puce (Victoire / Défaite / Nul) sous le score et sur chaque match. Une rencontre confirmée ne propose plus « Changer la date ». Les membres saisissent les matchs depuis la rencontre : un **live terminé valide automatiquement le résultat du match**, une saisie directe aussi, et le score de la rencontre suit ; la vérification se fait une fois, à la **confirmation de la rencontre**
  - Fiche d'une rencontre : section **Compo**, la liste des joueurs retenus pour la rencontre, tenue par le capitaine de l'équipe ou un admin (« Choisir les joueurs » dans tout le club, ou une personne sans compte), visible de toute personne connectée et jamais d'un visiteur. La liste des rencontres montre qui joue sur chaque carte à venir (« Vous jouez », prénoms, « Compo à venir ») ; la fiche annonce « Vous jouez cette rencontre » et la date de mise à jour ; un visiteur qui se connecte ou crée un compte revient sur la même rencontre. Dans le back-office, la fiche d'une rencontre a la même section Compo (membres à cocher, joueur sans compte, mêmes règles que l'app). Le classement d'un joueur sans compte est facultatif, se saisit à l'ajout et se modifie ensuite, dans l'app comme dans le back-office (28/11/2026). **Photos de profil** (28/11/2026) : la compo et les cartes de la liste montrent la photo ronde de chaque joueur, visible seulement des membres de ses clubs (initiales sinon, toujours pour un joueur mineur ; joueur sans compte en pointillé ; « Vous » entouré). Retenu sans photo, on voit sur la fiche « Ajoutez votre photo » : « Ajouter ma photo » ouvre la feuille photo de Mon compte, « Plus tard » masque le message pendant 30 jours, sur toutes les rencontres
  - Fiche d'une rencontre : un membre connecté peut **saisir la feuille de match** (ex-« prendre en photo la compo ») des deux équipes : les feuilles sont lues automatiquement (IA), vérifiées puis tous les simples sont créés en une fois (sinon « Ajouter match manuellement »), joueurs du club reconnus parmi les membres, classement de la feuille repris (et mis à jour sur la fiche du membre si on le souhaite)
  - Ajout manuel d'un double : les joueurs ayant déjà joué un simple dans la rencontre (club et adversaires) se cochent en tête d'écran, les deux en deux taps sans défiler ; un autre joueur se saisit à la main
  - Les **admins et gestionnaires** du club voient un bouton **« Changer la date »** sous la date de la rencontre (date et heure). La synchronisation Ten'Up se fait uniquement depuis le back-office
- **Retour** : en revenant d'une fiche, la liste (actus, événements, matchs équipes, live, cours) reprend là où on l'avait laissée
- **Réseau coupé ou serveur indisponible** : un message clair en français avec « Réessayer » (ou un bandeau discret si la liste est déjà affichée), jamais d'écran blanc ni de liste vide trompeuse
- **Live** : suivi du live score. Sans aucun match, l'écran explique où s'ouvriront les lives et montre les rencontres par équipes du week-end
- **Connexion / inscription** : on se connecte à l'app avec un **code à 6 chiffres reçu par e-mail**, sans mot de passe à retenir (collage « 481 902 » et remplissage automatique du téléphone acceptés, renvoi après 60 s, messages clairs pour un code faux ou expiré) ; « Utiliser mon mot de passe » reste possible. Logo et nom du club sur la connexion, messages d'erreur en français, bouton « Créer mon compte » toujours visible en bas de l'inscription (au-dessus du clavier sur iPhone), un seul champ mot de passe avec bouton pour l'afficher
- Les noms de clubs reçus tout en capitales (Ten'Up) s'affichent en casse normale (« Association Tennis Montauban A.T.M 2 »), sigles et numéros conservés
- Thème : fond légèrement chaud et textes secondaires plus contrastés (PWA)

### PWA — écran de démarrage
- À l'ouverture, un écran plein aux couleurs du club, logo centré, s'affiche le temps du chargement, comme sur une app native
- Au tout premier lancement, l'écran est blanc (les couleurs du club ne sont pas encore connues) ; elles sont mémorisées pour les lancements suivants
- Sur Android, l'écran de lancement natif de l'app installée prend lui aussi la couleur du club
- L'icône de l'app installée est tirée du logo du club, carrée et sans coin rogné (Android et iPhone) ; sous l'icône, le **Nom court** saisi dans *Configuration du site* (sinon le nom du club)
- Hors ligne, l'app installée s'ouvre quand même et un bandeau prévient que les informations peuvent ne pas être à jour

### PWA — bannière d'incitation à l'installation
- Carte compacte d'une ligne, fixée en bas (au-dessus de la barre de navigation), qui invite à installer l'app sur l'écran d'accueil sans masquer la liste
- Variante Android Chrome/Edge : bouton « Installer » qui déclenche le prompt natif (`beforeinstallprompt`)
- Variante iOS Safari : consigne « Touchez Partager (ou ⋯ puis Partager), puis « Sur l'écran d'accueil » » (iOS 26 range Partager sous « ⋯ »)
- Jamais à la première visite : elle apparaît à partir de la deuxième visite (après 30 minutes sans utiliser l'app), ou juste après l'activation des alertes
- **Une seule sollicitation à la fois** dans l'app : invitation d'interview, alertes, installation (et bientôt bienvenue, missions du club, profil) ne s'affichent jamais ensemble ; une seule par visite, la plus importante d'abord
- Textes au vouvoiement, aide Samsung Internet comprise
- Masquée si l'app est déjà installée (mode standalone)
- Fermeture (croix) : reproposée 7 jours plus tard

### Comptes, rôles et invitations
- Accès au back-office **sur invitation** : tout se passe sur l'écran *Admin › Membres* (`/admin/members`), réservé aux administrateurs du club. L'ancienne adresse `/admin/invite` y redirige.
- **Inviter** : par email, ou en générant un lien à copier (utile en cas de blocage SMTP). L'invitation porte un **rôle**, choisi à l'envoi (défaut : Membre, le moins privilégié) :
  - **Administrateur** — tous les modules + gestion des membres
  - **Membre** — Live Score uniquement (profil adhérent PWA)
  - Le rôle **Gestionnaire** n'est plus proposé depuis le 26/10/2026 (les gestionnaires existants passent Membre) ; il est remplacé par les **capitaines d'équipe**
- **Capitaines d'équipe** : depuis la liste des équipes (*Saisons & équipes*, colonne Capitaines) ou sur la fiche d'une équipe, un administrateur déclare un ou plusieurs capitaines parmi les membres du club. Un capitaine garde les droits d'un membre et peut en plus **changer la date et l'heure** des rencontres de son équipe depuis la PWA (la rencontre repasse alors à confirmer). Une équipe étant liée à une saison, les capitaines se redéclarent à chaque saison
- **Photos de rencontre dans la PWA** : sur la fiche d'une rencontre, tout le monde voit les photos ; les administrateurs et les capitaines de l'équipe en ajoutent (réduites automatiquement), et chacun ne peut retirer que les siennes. Elles alimentent ensuite, au BO, le visuel de résultat et les actus
- **Visuels de fin de rencontre dans la PWA** : sur la fiche d'une rencontre terminée, un administrateur du club voit directement le visuel du résultat, en Story (9:16) ou pour le fil (4:5), version photo ou détail des matchs, et le partage d'un geste. Dans l'onglet *Passés*, chaque journée propose « Partager les N résultats » pour toutes ses rencontres terminées. Les images partent dans la feuille de partage du téléphone (« Enregistrer N images », Instagram, WhatsApp…) ; sur ordinateur, elles sont téléchargées. Le titre de l'épreuve n'est plus coupé sur le visuel, et un joueur au nom masqué par Ten'Up n'apparaît plus en « Joueur ANONYME » (aussi dans le BO)
- Le rôle définit ce que la personne **voit** dans le back-office : le dashboard n'affiche que les modules autorisés
- **Gérer les membres** depuis le même écran : liste (nom, email, rôle, statut), changement de rôle, retrait du club, et relance de l'invitation pour quelqu'un qui n'a jamais activé son compte
- **Photos et année de naissance des membres** (28/11/2026) : chaque membre a son rond (photo ou initiales) et la mention « Photo », « Pas de photo » ou « Photo masquée (mineur ou année inconnue) ». Dans **Modifier le profil** (qui vient à l'écran à l'ouverture) : la photo du membre et **Retirer la photo**, qui demande de choisir un motif (« La photo ne vous montre pas », « Contenu inapproprié », « Retrait demandé » ; aucun n'est coché d'avance) : la photo disparaît de tous ses clubs, la personne reçoit un e-mail avec le motif (« Retrait demandé » n'est pas cité) et l'adresse de contact du club, le retrouve dans Mon compte et peut en ajouter une autre. Au même endroit, l'administrateur corrige l'**année de naissance** (la personne ne la saisit qu'une fois ; jusqu'à 18 ans dans l'année, pas de photo) ; un changement qui fait passer de majeur à mineur, ou l'inverse, est d'abord confirmé avec sa conséquence. Sa propre année se fait corriger par un autre administrateur
  - Une invitation non activée apparaît dans la liste avec le badge *Invitation en attente* — c'est l'email qui identifie la personne tant qu'elle n'a pas rempli son profil
  - **Retirer** quelqu'un coupe son accès immédiatement, mais ne supprime pas son compte : une nouvelle invitation le rattachera
  - Dans *Demandes d'inscription*, une demande **refusée** ou dont l'accès a été **retiré** peut être **supprimée** définitivement pour alléger la liste ; le compte n'est pas supprimé et la personne pourra redéposer une demande
  - Un club doit toujours garder **au moins un administrateur** : rétrograder ou retirer le dernier est refusé
- Un compte qui n'appartient pas au club du back-office ouvert se voit refuser l'accès avec un message explicite (et un bouton de déconnexion), au lieu d'un back-office aux listes vides
- Inviter un email qui a déjà un compte le **rattache** au club courant, sans nouvel email

### Configuration du site
Groupe **Site vitrine** du menu, réservé aux **administrateurs** du club — un gestionnaire n'y a pas accès : **Accueil du site** (`/admin/site/accueil`), **Tarifs** (`/admin/site/tarifs`), **Partenaires** (`/admin/site/partenaires`) et **Site et identité** (`/admin/site`, tous les autres panneaux).

- **Un écran par tâche pour l'accueil, les tarifs et les partenaires.** Chacun a son lien **Voir le site ↗** (pour tous les clubs ; en local, vers `VITE_SITE_URL` si elle est renseignée, sinon pas de lien plutôt que d'ouvrir la production) et une **barre fixe en bas** dès qu'une valeur change : « N modifications non publiées · Annuler · **Publier** ». Publier met le site à jour tout de suite ; la barre affiche ensuite « Publié à 14:32 · Voir le site ↗ ». Une saisie invalide est signalée **sous le champ**, la barre résume « 2 erreurs à corriger avant de publier » (Publier est désactivé tant qu'elles restent) et le curseur va au premier champ à corriger. Une coupure réseau affiche dans la barre « Rien n'a été publié : connexion perdue · Vos modifications sont conservées sur cet écran », avec **Annuler** et **Réessayer**. **Annuler** revient à ce qui est en ligne, avec « Rétablir » pendant 8 s. Remettre une valeur à l'identique (999 puis 150) n'est pas une modification : la barre disparaît. Après Publier ou Annuler, le focus clavier revient au titre de la page ; chaque écran a son titre d'onglet. Sur téléphone, les boutons des listes font 44 px. Quitter l'écran (menu, Retour, fermeture de l'onglet) avec des modifications non publiées demande confirmation.
- **Aperçu avant publication** : dans la barre, **Aperçu ↗** ouvre le **vrai site** du club dans un nouvel onglet, avec les valeurs non publiées et un bandeau « APERÇU — non publié » (Accueil du site et Partenaires ouvrent l'accueil, Tarifs la page Tarifs). Rien n'est publié : les visiteurs voient toujours la version en ligne, et le moteur de recherche n'indexe pas l'aperçu. Les images choisies sont envoyées à ce moment-là, puis reprises telles quelles à la publication. L'aperçu dure 30 minutes ; tant que rien n'est modifié, la barre indique « N modifications non publiées · visibles seulement dans l'aperçu » et **Rouvrir l'aperçu ↗** rouvre le même lien. « Fermer l'aperçu », dans le bandeau, revient au site publié. Le lien de l'aperçu disparaît de l'adresse dès l'ouverture.
- Sur **Accueil du site**, le cadrage des photos est replié : « Recadrer cette image » ouvre le choix du point d'intérêt. La publication de la page et le référencement sont repliés dans **Avancé**, en bas.
- Sur **Partenaires**, une ligne par partenaire : logo, nom, site web et un menu ⋯ pour **Retirer**. Il n'y a **aucun ordre à régler** : le site affiche les partenaires dans un ordre tiré au hasard à chaque visite (comme les affiches). **Ajouter un partenaire** place la ligne en haut, prête pour « Choisir un logo ». **Retirer** fait disparaître la ligne tout de suite ; « Annuler » la remet pendant 8 s, et le logo n'est supprimé qu'une fois la liste publiée. Les logos (PNG, JPEG, WebP ou SVG, 2 Mo au plus) sont réduits à 480 px de large à l'envoi, le SVG est gardé tel quel. Une adresse saisie sans `https://` (`exemple.fr`) est complétée.
- Sur **Tarifs**, la grille se saisit comme un **tableur** : un tableau par groupe (**Adhésion + cours** : nom, sous-titre, fréquence, prix, public concerné ; **Adhésion seule** : nom, sous-titre, prix ; **Autres frais** : libellé, tarif en texte libre), une ligne par formule, et un seul champ **Saison** en tête. Au clavier, **Tab** passe à la cellule suivante, **Entrée** ou **↓** descend dans la même colonne (un prix après l'autre), **Maj+Entrée** ou **↑** remonte ; le contenu est sélectionné à l'arrivée, on tape par-dessus, et Entrée sur la dernière ligne n'ajoute rien. Un prix accepte « 250 », « 250 € » ou « 250,00 » et devient « 250 » en quittant la cellule (« / an » est ajouté par le site, il ne se saisit pas). Une cellule modifiée est teintée ; une erreur s'affiche sous la cellule. Le menu ⋯ d'une ligne propose **Dupliquer**, **Monter d'une ligne**, **Descendre d'une ligne** (l'ordre est celui de la page Tarifs) et **Supprimer la formule**, que « Annuler » défait pendant 8 s. « Bandeau d'inscription » et « Avancé » sont repliés. Sur téléphone et tablette, une carte par formule (quatre champs par deux) et « … N autres formules » replie la suite.
- Les anciens liens vers les panneaux Accueil, Tarifs et Partenaires de `/admin/site` mènent aux nouveaux écrans, y compris après un passage par la connexion.

- Permet de renseigner les informations publiques du club **sans passer par la base** : identité (nom, sport, ville, logos, **couleurs**), page d'accueil (bandeau, chiffres clés, teasers école et infrastructures, appel à l'action), **Le Club** (président·e, encadrant, valeurs, méthodes et niveaux, programmes, bureau), **Infrastructures** (courts, club house, vestiaires), **Tarifs** (adhésion, cours, autres frais), coordonnées (adresse, téléphone, e-mail, lien Maps, horaires d'accueil), réseaux sociaux, partenaires, mentions légales et affichage des sections.
- Ces informations alimentent le **site vitrine** du club (voir *Site vitrine* ci-dessous). Elles ne changent **ni le back-office, ni l'application des adhérents**, à **deux exceptions près** : les **couleurs** (voir ci-dessous) et le panneau ***Affiches***, qui porte des réglages utilisés par le back-office lui-même.
- Sur *Site et identité*, **un bouton d'enregistrement par panneau** : corriger un numéro de téléphone ne réécrit pas l'identité du club, et deux personnes qui modifient deux panneaux différents ne s'écrasent pas.
- Les panneaux sont **repliés par défaut** — cliquer sur un titre le déplie. Chacun indique s'il est *Configuré* ou *À compléter*, ce qui donne une vue d'avancement de la saisie ; un panneau qui porte des **modifications non enregistrées** le signale plutôt que de les cacher, et replier ne perd jamais une saisie en cours.
- Pour les photos recadrées sur la vitrine, cliquez sur le sujet à garder visible dans l’aperçu de l’image entière pour définir son **point d’intérêt**, puis enregistrez (ou publiez). **Recentrer** rétablit le cadrage par défaut.
- Les champs marqués ⬤ sont ceux qu'il faut pour ouvrir le site à Google (adresse, téléphone ou e-mail, saison des tarifs), mais **un panneau incomplet s'enregistre** : on peut compléter plus tard.
- Les listes (chiffres clés, valeurs du club, programmes, membres du bureau, courts, formules de tarifs, horaires…) s'ajoutent, se retirent et se réordonnent. Une **entrée à demi remplie est refusée**, en la nommant (« 2ᵉ horaire — « Jour » est obligatoire. ») : la laisser passer ferait perdre toute la liste au rechargement suivant.
- **Remplir depuis Ten'Up** (clubs créés par inscription ou par la console, pas le CAC) : en tête de l'écran, le site est prérempli depuis la page publique du club sur Ten'Up — adresse, téléphone, e-mail, Facebook, Instagram, logo, photo de bandeau, président·e et bureau, terrains (regroupés en courts extérieurs, courts couverts, puis un bloc par autre sport, avec la photo du club, et repris en cartes sur l'accueil), tarifs (adhésions, cours, carnets ; la grille complète d'une offre « à partir de »), saison, un titre d'accueil « Bienvenue au … » et un bandeau « Rejoignez notre club » à modifier. Après l'enregistrement, des liens mènent aux écrans Accueil du site, Tarifs et Partenaires (l'import remplit les deux premiers), et ce que Ten'Up ne donne pas est listé avec un lien : le mot du président·e, les partenaires, les chiffres clés (rappelés aussi, sans obligation, sur le tableau de bord). Si les équipes ont été importées depuis la page du club, la lecture a déjà eu lieu : un bandeau l'annonce. Sinon, on colle le lien du club (n'importe quel onglet). Chaque valeur a sa case, cochée par défaut ; une valeur déjà saisie et différente, un prix manquant ou à 1 €, une réduction ou un produit sont décochés et marqués « à vérifier ». Les listes ne sont jamais remplacées : les lignes cochées s'ajoutent. Noms et prix des tarifs se corrigent sur place. Rien n'est écrit avant « Enregistrer » ; « Plus tard » garde la proposition. Une lecture par club et par 24 h.
- L'écran **Partenaires** tient la bande « Ils soutiennent le club » : un logo par partenaire (obligatoire), un nom et un lien facultatifs. Les partenaires se réordonnent, et retirer un partenaire supprime son logo.
- Le panneau **Affichage des sections** décide des blocs visibles sur le site vitrine (actualités, prochains rendez-vous, partenaires, chiffres clés). Les quatre sont **cochés par défaut** : un club qui n'a jamais ouvert cet écran affiche tout. Décocher masque le bloc **sur le site vitrine seulement** — les actus et les événements restent publiés dans l'application des adhérents.
- Sur l'écran **Tarifs**, les tarifs des formules d'adhésion et de cours se saisissent **en chiffres seuls** (« 210 ») — laissés vides, aucun tarif n'est affiché, et surtout pas « 0 € ». Les **autres frais** sont l'exception : leur tarif est du texte libre (« 15€ / h »), l'unité y étant variable.
- Le panneau **Affiches** — le dernier, et le seul qui ne concerne pas le site vitrine — porte les **fonds des affiches générées par le back-office** : celles de la programmation TMC et celles des rencontres par équipes.
  - **Plusieurs fonds par affiche.** Chacun porte un **nom** (« Tournoi de la Pentecôte », « Été 2026 ») et une **image** : au moment de générer, vous choisissez lequel appliquer parmi des vignettes. Les fonds s'ajoutent, se réordonnent et **se suppriment** ; retirer un fond efface aussi son image du stockage.
  - **Format attendu : A4 portrait** (ratio 0,71) — *794 × 1123 px minimum* pour la programmation TMC, *1414 × 2000 px minimum* pour les rencontres. **Plus grand est accepté** : un 2480 × 3508 (A4 à 300 dpi) convient pour les deux, et la même image peut servir aux deux affiches.
  - Le fond n'est pas un décor mais un cadre : les textes s'écrivent par-dessus, à des emplacements fixes que le champ indique (haut de l'affiche et grille des matchs d'un côté, bande centrale de l'autre), et les **logos des partenaires sont ajoutés en bas** des deux affiches — **laissez ces zones libres et ne dessinez pas les partenaires dans le fond**.
  - Une image aux mauvaises proportions est **refusée au choix du fichier**, en annonçant le ratio attendu et celui reçu ; rien n'est envoyé. Une image trop petite est refusée aussi : elle sortirait floue à l'export.
  - ⚠️ **Sans aucun fond configuré, l'affiche ne peut pas être générée** — le bouton est désactivé et un message renvoie vers cet écran. Un fond au minimum par affiche est donc à prévoir avant d'utiliser les deux modules.
- Les images sont envoyées **à l'enregistrement du panneau**, pas au choix du fichier ; remplacer ou retirer une image supprime l'ancienne.

#### Couleurs du club
Trois champs dans *Identité du club › Couleurs*, qui repeignent **le back-office et l'application des adhérents** :

| Champ | Effet |
|---|---|
| **Couleur principale** (obligatoire) | Boutons, liens, en-têtes, anneaux de focus. C'est elle qui **teinte tout le reste** : fonds, bordures, textes secondaires et dégradé de la page en sont dérivés. |
| **Couleur secondaire** | Boutons secondaires. Laissée vide : dérivée de la principale (même teinte, plus claire). |
| **Couleur d'accent** | Fonds doux, survols, badges. Laissée vide : dérivée de la principale. |

Le **logo principal** sert aussi d'**icône d'onglet** (favicon) au back-office et à l'application, et d'icône d'écran d'accueil sur iOS et Android. Une image **carrée** rend donc mieux qu'un logo large, que le navigateur déformera.

- La couleur du texte posé sur la principale et la secondaire (blanc ou foncé) est **choisie automatiquement** selon le contraste — une couleur claire ne donne pas du blanc sur blanc.
- Quand la principale sert de **couleur de texte** ou de trait sur fond blanc (liens, dates, onglet actif, bordures de sélection), elle est **assombrie automatiquement**, même teinte, jusqu'à être lisible (contraste 4,5:1). Les fonds gardent la vraie couleur. Un jaune pâle s'écrit ainsi en olive foncé ; le rouge du CAC, déjà lisible, ne change pas.
- Les couleurs de **sens** ne changent jamais : rouge d'erreur et bouton *Supprimer*, vert/rouge/jaune des résultats gagné / perdu / nul.
- L'effet est **immédiat** sur cet écran après enregistrement ; les autres écrans le prennent au prochain chargement.
- Les **affiches générées** (Programmation Image, rencontres à venir et résultats des Matches par équipe) suivent la **couleur principale** ; sans couleur principale lisible, elles retombent sur le rouge historique de l'affiche.

### Site vitrine

Sur mobile, le menu de navigation couvre entièrement la page et reste défilable sur les petits écrans.
Site **public** du club, servi sur `<slug>.feelike.pro` (application séparée, dossier `web/`).

- **Cinq pages** : Accueil, Le Club, Infrastructures, Tarifs, Contact — plus un panneau de contact accessible depuis n'importe quelle page.
- **Tout le contenu vient de l'écran *Configuration du site*** : textes, images, tarifs, horaires, partenaires, mentions légales, et la **couleur** du club, qui colore boutons, badges et liens du site.
- **Toute couleur reste lisible** : le texte des boutons et pastilles passe en blanc ou en foncé selon le contraste, et la couleur est automatiquement foncée là où elle sert de texte ou de fond trop moyen (contraste WCAG AA 4,5:1). Une couleur claire ne donne donc jamais du blanc sur jaune.
- **Ce qui n'est pas renseigné ne s'affiche pas.** Un club qui vient d'être créé a un site vide mais propre : pas de bloc à moitié rempli, pas de cadre d'image cassé, aucun texte d'exemple emprunté à un autre club. Remplir un panneau au back-office fait apparaître la section correspondante au rechargement.
- **Référencement automatique** : contenu et métadonnées sont présents dans le HTML initial. Les titres, descriptions, URL canoniques et données structurées viennent des informations publiées. Aucun champ SEO obligatoire.
- **Affichage initial** : les styles sont chargés avant l’affichage du contenu, y compris en développement, sans attendre le JavaScript.
- **Publication des pages** : une page intérieure vide est retirée du menu et retourne 404. La case *Rendre cette page accessible* permet aussi de la retirer explicitement. Deux surcharges facultatives (titre et description pour les moteurs) sont repliées dans chaque panneau.
- **Pendant la préparation**, le site reste exclu de l’indexation. L’ouverture automatique exige un domaine de production, une page Tarifs avec saison et prix renseignés, et un Contact avec adresse complète et téléphone ou email. Le panneau *Affichage des sections* permet de suspendre le référencement. Les previews restent toujours exclues ; les textes et coordonnées doivent être relus avant publication.
- Les mises à jour du BO sont reprises à chaque navigation ou rechargement, sans purge manuelle. Les photos originales sont conservées ; Vercel peut les servir à une taille adaptée à l’écran.
- Les sections *Actualités* et *Prochains rendez-vous* de l'accueil, ainsi que l'**envoi** du formulaire de contact, arrivent dans une prochaine livraison : en attendant, le formulaire est affiché mais son bouton est inactif, et les blocs d'actualités ne s'affichent pas du tout.

### Landing `www.feelike.pro`

Site marketing de la plateforme (application séparée, dossier `landing/`) : en tête de page, le champ « Ville ou code postal de votre club » (les villes sont proposées pendant la frappe ; en choisir une ouvre l'inscription avec les clubs des environs déjà recherchés ; un lien Ten'Up collé reste accepté), une vraie capture de l'app du CAC et un lien « Vous êtes joueur ? » vers l'app du club ; puis captures réelles du site, de l'app et du back-office, un dimanche d'interclubs en quatre cartes, l'inscription depuis Ten'Up en trois étapes, comparatif, tarifs (essai 30 jours sans carte, Saison 250 €/an, visio de 20 minutes), FAQ et champ ville de nouveau en bas de page.

- **Tant que l'inscription en ligne n'est pas ouverte**, les boutons d'essai affichent « Demander un accès » et mènent au call. Il suffit de renseigner `PUBLIC_SIGNUP_URL` dans Vercel pour les rebrancher.
- Lien de réservation, mention TVA, e-mail de contact et mesure d'audience (Plausible, sans cookie ni bandeau) se règlent par variables d'environnement : voir `landing/README.md`.
- Mentions légales et CGV : pages prêtes mais **contenu à fournir**, exclues de l'indexation d'ici là.

### Inscription d'un club `admin.feelike.pro/inscription`

Un club crée son espace seul, en trois écrans depuis Ten'Up, avec 30 jours d'essai sans carte bancaire.

- **Retrouvons votre club** : le club tape sa ville ou son code postal, choisit la ville proposée et voit la liste des clubs Ten'Up à 15 km (nom, ville, distance ; un filtre par nom quand la liste est longue). Un clic sur son club suffit : plus besoin d'aller chercher le lien sur tenup.fft.fr. « J'ai le lien Ten'Up de mon club » permet toujours de coller le lien de sa page (n'importe quel onglet). Depuis www.feelike.pro, la ville choisie arrive préremplie et la liste des clubs se lance seule (un lien collé là-bas aussi). Chaque attente (villes, recherche des clubs, lecture du club) est signalée par une ligne animée. Nom, adresse, sports, terrains, logo et bandeau sont lus sur Ten'Up. Si Ten'Up ne répond pas, on peut réessayer ou continuer à la main (le lien est gardé et prérempli plus tard à l'étape Équipes). Un club déjà inscrit sur feelike est signalé, sans rien révéler de son espace : « Se connecter » ou « Ce n'est pas mon club ».
- **C'est bien votre club ?** : la carte du club, la couleur tirée du logo (3 teintes, ou « Autre »), un nom court pour l'écran d'accueil (« Moissac TC », 12 caractères au plus) et une adresse web courte qui en découle (`moissac-tc.feelike.pro`, variante si elle est prise). Tout reste modifiable, le nom compris. Le logo et la photo du bandeau peuvent toujours être ajoutés ou remplacés depuis la carte (« Ajouter un logo » / « Changer le logo », « Ajouter une photo » / « Changer la photo ») : utile quand la fiche Ten'Up n'a pas de logo. Un logo déposé remplace celui de Ten'Up et la couleur du club en est tirée. Sans photo sur Ten'Up, une **photo d'illustration** (tennis ou padel) est posée d'office, marquée comme telle sur la carte et sur le site, et un message le dit sous la carte ; « Choisir une autre photo dans la galerie » en propose une dizaine. Quand Ten'Up a une photo, la galerie n'est pas proposée (seul « Changer la photo » reste). Sans logo, un **logo aux initiales** du club, sur sa couleur, en tient lieu jusqu'à ce que le club pose le sien.
- **Logo retouché** : quand le logo Ten'Up a un fond uni (souvent un carré noir ou blanc) ou de grandes marges, feelike le détoure, le recadre et l'agrandit, sans toucher au dessin. La carte montre le logo retouché par défaut, avec l'avant / après et une bascule « Retouché / Original » (sur ordinateur, un panneau à droite). Un logo trop petit est remplacé par les initiales. Les icônes de l'app installée en profitent (badge plus grand, sans carré noir). L'original reste disponible : Configuration du site › Identité, « Revenir au logo d'origine » / « Utiliser le logo retouché ».
- **Gardez <nom court>** : l'e-mail, comme ci-dessous.
- **Saisie à la main** (club non affilié, Ten'Up injoignable) : les écrans ci-dessous, en cinq étapes.
- **Club** (nom et ville, saisis tels quels ; le sport est le tennis), **Logo** (la couleur du club est tirée du logo ; sans logo, trois couleurs proposées ou une couleur libre ; photo du club facultative ; « Continuer » ou, sans rien choisir, le lien « Passer cette étape »), **Adresse** (`<slug>.feelike.pro`, proposée depuis le nom et vérifiée en direct ; si elle est prise, une variante avec la ville est proposée), **Compte** (e-mail, acceptation des CGU et de la politique de confidentialité, vérification anti-robot discrète, qui n'apparaît qu'en cas de doute). Les boutons restent toujours actifs : s'il manque quelque chose, un message le dit sous le champ concerné et le curseur s'y place.
- À droite, le **site et l'app du club se construisent pendant la saisie**, à ses couleurs et tels que le produit les affichera ; l'app montre des rencontres d'exemple. Sur téléphone, une vignette de l'app reste visible sous le titre ; la toucher, ou « Voir l'aperçu », ouvre l'aperçu complet.
- Logos et photos acceptés : PNG, JPEG ou WebP. Les photos de téléphone sont réduites automatiquement avant l'envoi.
- À la fin, un **code à 6 chiffres** part par e-mail et se saisit dans le même onglet : le club est confirmé, l'essai démarre, et « Votre app est prête » propose d'importer les équipes du club depuis Ten'Up en un tap. Le lien du même e-mail marche aussi, sur n'importe quel appareil. On peut **renvoyer le code** ou **corriger l'adresse e-mail**. Sans confirmation sous 7 jours, l'inscription est effacée. La page de connexion propose aussi « Recevoir un code ».
- Le clic sur le lien ouvre **directement le back-office du nouveau club**, sans mot de passe à choisir ni club à sélectionner, sur ses **premiers pas** (ci-dessous).
- Un lien **expiré ou déjà utilisé** affiche « Ce lien a expiré » avec un bouton pour en recevoir un nouveau. Si le compte s'est connecté par mot de passe sans cliquer le lien, le back-office rappelle qu'il faut ouvrir le lien reçu (et permet de le renvoyer) : seul ce clic active le club.
- La saisie survit à un rechargement de la page (dans le même onglet).
- **Pas encore ouvert au public** : la page affiche « Les inscriptions ouvrent bientôt » tant que la clé anti-robot et les adresses des CGU et de la politique de confidentialité ne sont pas configurées.

### Premiers pas d'un nouveau club `/premiers-pas`

Juste après le lien, le fondateur ajoute ses équipes depuis TEN'UP, découvre la story vidéo des rencontres du week-end, publie sa première actu et repart avec l'app de son club, prête à partager. L'adresse `/premier-pas` (sans s) y mène aussi.

- **Vos équipes** : un club inscrit depuis Ten'Up n'a rien à coller, ses équipes sont lues dès l'arrivée. Sinon, le fondateur cherche son club par ville ou code postal et clique dessus (ou, avec « J'ai le lien Ten'Up de mon club », colle le lien TEN'UP des **rencontres de son club** : Espace club › Les équipes de mon club). Toutes ses équipes ayant des rencontres à venir sont listées par championnat, cochées ; « Importer » crée la saison (septembre → août), les compétitions, les équipes, leurs journées et leurs rencontres, avec la progression équipe par équipe (une ligne « Import des équipes · N sur M » tant que ça travaille ; « Chargement de vos équipes… » à l'arrivée sur l'étape). Le genre vient de TEN'UP ; si le format ou le 3e set manquent, la question est posée sur place. Les équipes déjà présentes sont signalées, une équipe en échec peut être réessayée. Une équipe absente de la page (aucune rencontre à venir) s'ajoute avec le lien de sa poule. Les résultats déjà joués ne sont pas importés : un message renvoie vers Matches par équipe › « Synchroniser Ten'Up ». « Passer cette étape » la reporte (elle n'est pas comptée comme faite).
- **Vos affiches** : la **story vidéo** des prochaines rencontres (format 9:16, aux couleurs du club) tourne dès l'arrivée, en boucle et sans son, avec Pause/Lire ; les rencontres de la semaine sont déjà cochées (« Modifier » pour changer, 8 au plus). Sous l'aperçu, **« Style de la vidéo »** propose les 4 modèles (Classique, Affiche matchday, Court en caméra, Broadcast TV), chacun avec sa vignette dessinée sur les vraies rencontres du club ; le style retenu à la création de la vidéo devient celui du club dans Médias. L'étape est faite après 3 secondes d'aperçu. Sur téléphone, « Partager la vidéo » la prépare puis ouvre le menu de partage (Instagram, Facebook, WhatsApp…) ; sur ordinateur, « Télécharger la vidéo · MP4 ». La vidéo se prépare dans le navigateur (quelques secondes, avec un pourcentage et « Annuler ») ; au-delà de 30 secondes, seule la première partie est partagée, la suite est dans Médias. « Télécharger l'affiche (image) » reste disponible en un clic. À l'entrée dans l'étape, un fond **« Aux couleurs du club »** est créé pour l'affiche et ajouté aux fonds de *Configuration du site › Affiches*. Navigateur qui ne sait pas créer de vidéo : l'aperçu reste et le bouton propose l'affiche. Sans équipe ou sans rencontre à venir : un message et « Passer cette étape ». Le CAC n'est pas concerné.
- **Première actu** : un message préparé, modifiable, publié en un clic. Sans photo ajoutée, l'actu prend la photo du club. Le téléphone à côté montre l'onglet Actu de l'app, aux couleurs du club.
- Pendant l'essai, un club peut faire au plus **40 lectures TEN'UP par 24 heures** (l'import d'un club en coûte une par championnat et une par équipe, plus la page du club). Les clubs abonnés et le CAC ne sont pas limités.
- **C'est prêt** : l'adresse `app-<slug>.feelike.pro`, un bouton pour la copier, son QR code, et une phrase : le site est déjà en ligne, à relire depuis le tableau de bord.
- Ouvrir le back-office ramène à ces écrans, à la bonne étape, tant que le parcours n'est ni terminé (un seul bouton « Finir l'installation ») ni reporté (« Je finirai plus tard »). Ensuite, il ne revient plus.
- Réservé aux admins d'un club créé par inscription et en essai : les autres clubs ne voient rien.

### Tableau de bord d'un nouveau club

Après les premiers pas, le tableau de bord d'un club créé par inscription montre en tête ce qu'il reste à faire pour finir de l'installer.

- **Bandeau d'essai** : « Essai · N jours restants », mis en avant à 7 jours de la fin, puis « Votre essai se termine aujourd'hui ». Pas encore de bouton d'abonnement.
- **« Pour finir d'installer le club »**, avec un compteur sur 3 et une barre, dans cet ordre : **Partager l'app aux adhérents** (QR code, lien et message prêt à coller), **Relire votre site, puis l'ouvrir à Google** (« 3 vérifications · 2 minutes », le bouton **Relire** mène à *Votre site en 3 vérifications* ; cochée une fois le site ouvert à Google), **Inviter votre bureau** (un autre admin ou une invitation en cours). Une étape des premiers pas reportée y revient avec « Reprendre » (équipes et affiche après le partage, la première actu en dernier), et reste cochée une fois faite. **Choisir un mot de passe** est proposé à part, facultatif : le lien par e-mail suffit pour se connecter.
- **Compléter votre site** : la ligne de la checklist dit combien d'éléments restent à ajouter, et « Prérempli depuis Ten'Up » quand le site a été rempli depuis la page Ten'Up du club.
- **Site rempli d'office depuis Ten'Up** (clubs inscrits à partir du 02/12/2026) : dès que la page Ten'Up du club a été lue, coordonnées, réseaux, logo, bandeau, bureau, terrains, tarifs et textes d'accueil par défaut sont écrits sur le site, sans relecture. Ce que le club a déjà saisi n'est jamais remplacé ; les prix douteux (manquants, à 1 €, réductions) et les produits sont laissés de côté.
- **Chiffres clés préremplis** : la bande de chiffres de l'accueil du site est remplie depuis Ten'Up (courts de tennis, courts couverts, équipes en championnat de la saison, terrains des autres sports ; 4 chiffres au plus), d'office pour un nouveau club et proposée dans « Remplir depuis Ten'Up ». Rien n'est ajouté si le club a déjà saisi ses propres chiffres.
- Le site est **en ligne dès l'inscription**, visible par lien mais pas sur Google. **Ouvrir à Google** n'est proposé qu'une fois le site complet, d'un clic, sans fenêtre de confirmation (c'est réversible). *Site et identité* affiche en tête « Visible par lien · pas encore sur Google », « Visible sur Google », ou « Ouvert à Google · pas encore visible » quand il manque quelque chose ou que le référencement est coupé, avec « Voir mon site ↗ » et « Refermer à Google ». Sur téléphone, ce qui manque au site s'affiche en liste de liens de 44 px.
- **Compléter votre site** (`/admin/site/verification`, lien depuis *Site et identité*, l'écran « Votre app est prête » et la checklist) : d'abord ce qui manque pour ouvrir le site à Google (adresse, contact, accueil, tarifs), puis six ajouts pour un site attractif — photo d'accueil (la photo d'illustration posée à l'inscription reste à remplacer), logo (idem pour le logo aux initiales), mot du président·e, chiffres clés, partenaires, réseaux sociaux — chacun avec son bouton. L'écran ouvert depuis cette liste affiche en haut « ← Revenir à « Compléter votre site » ». **Ouvrir mon site à Google** est actif dès que l'indispensable est là ; rien ne s'ouvre sans ce clic.
- La carte se replie et disparaît quand tout est fait (le mot de passe n'est pas obligatoire). Le CAC et les clubs créés par la console ne voient rien.

### Comptes sociaux
Écran *Admin › Comptes sociaux* (`/admin/social`), réservé aux **administrateurs** du club.

- Connecte la **page Facebook** sur laquelle le club publie ses actualités. Chaque club a la sienne : rien n'est partagé entre clubs.
- Un seul champ à remplir, le **token d'accès de la Page**. Il n'y a **pas d'ID de page à saisir** : la page est reconnue à partir du token, et son vrai nom s'affiche une fois la connexion établie — c'est la confirmation qu'on a connecté la bonne.
- Le token est **vérifié auprès de Facebook avant d'être enregistré**. Un token invalide, expiré, ou qui est en réalité un token *utilisateur* et non un token de *Page*, est refusé en le disant — et ne remplace pas une connexion qui fonctionnait.
- Le token **n'est jamais réaffiché** ensuite, ni renvoyé au navigateur : l'écran montre la page connectée et l'échéance du token, pas le secret. Pour le renouveler, on en colle un nouveau.
- **Tant qu'aucune page n'est connectée**, l'option « Publier aussi sur Facebook » d'une actu échoue avec un message qui renvoie ici. L'option reste proposée aux gestionnaires : eux publient les actus, mais ne voient pas les identifiants.

### Audience de l'app
- Écran **Audience de l'app** (`/admin/audience`, administrateurs) : pour chacun des 30 derniers jours, le nombre de **membres connectés** (un membre sur deux appareils compte une fois) avec leur part parmi les membres inscrits et de **visiteurs non connectés** (un par appareil), plus le nombre de membres venus sur la période
- Contrairement à Vercel Web Analytics, un téléphone qui passe du Wi-Fi à la 4G ne compte pas deux fois. Seule l'application (PWA) est mesurée ici ; le site vitrine reste suivi par Vercel
- Aucun cookie ni consentement : un identifiant aléatoire par appareil, renouvelé après 13 mois, sert uniquement à ces statistiques

### Console plateforme (super-admin)
Réservée au **super-admin** de la plateforme, sur `/super-admin` (carte *Plateforme › Console plateforme* du dashboard). Invisible et inaccessible pour un administrateur de club.

- **Créer un club** : nom, slug et sport. Le slug est le sous-domaine du club (`<slug>.feelike.pro`) : minuscules, chiffres et tirets, 2 à 32 caractères, ni préfixe `app-` (réservé à la PWA) ni slug réservé par la plateforme. Sa ligne de configuration est créée automatiquement.
- **Lister** les clubs avec leur statut, leur date de création, leur nombre de membres et un marqueur **« aucun admin »** — l'état d'un club fraîchement créé, dont l'action suivante est l'invitation.
- Les clubs créés par l'**inscription en ligne** apparaissent **« En attente de confirmation »** tant que leur créateur n'a pas cliqué le lien reçu par email : ils ne sont ni suspendables ni réactivables, et sont supprimés automatiquement au bout de 7 jours sans confirmation. Une fois confirmés, ils affichent la date de **fin de leur essai** (30 jours).
- **Inviter le premier administrateur** d'un club, par email ou en générant un lien à copier.
- **Suspendre / réactiver** un club. Un club suspendu n'est plus accessible à ses membres (back-office et PWA). Suspendre le club dans lequel on se trouve est refusé.
- **Entrer dans un club en support** : le back-office bascule sur ce club (même suspendu, pour diagnostic), avec un bandeau permanent rappelant où l'on se trouve et un bouton *Quitter*. Ça ne donne aucun droit supplémentaire : le club affiché change, pas les permissions.

Le **tout premier super-admin** se pose à la main dans le SQL Editor Supabase — il n'existe volontairement aucune interface de promotion (personne ne peut se promouvoir soi-même) :

```sql
UPDATE public.profiles SET is_super_admin = true
WHERE id = (SELECT id FROM auth.users WHERE email = '<email>');
```

### Général
- Authentification via Supabase
- Sauvegarde automatique avec localStorage (TMC) et Supabase (Events)

## Installation

```bash
# Installer les dépendances
npm install

# Lancer en mode développement
npm run dev

# Compiler pour la production
npm run build
```

### Configuration de l'environnement (nouveau dev)

L'application pointe sur Supabase via des variables d'environnement. **En local, on travaille toujours sur le projet Supabase de développement** — jamais sur la production.

Pour le back-office (racine du projet) :

```bash
# Copier le modèle versionné
cp .env.example .env.local

# Puis éditer .env.local et renseigner les clés du projet Supabase de DEV :
#   VITE_SUPABASE_URL      → dashboard Supabase (dev) → Project Settings → API
#   VITE_SUPABASE_ANON_KEY → idem
#   VITE_ENV=development    (à garder tel quel en local)
```

Faire de même pour la PWA :

```bash
cp pwa/.env.example pwa/.env.local
# puis renseigner les mêmes clés du projet Supabase de DEV
```

Et pour le site vitrine :

```bash
cd web && npm install
cp .env.example .env.local
# puis renseigner les mêmes clés du projet Supabase de DEV
# VITE_DEV_CLUB_SLUG choisit le club affiché en local (en production, c'est le sous-domaine)
npm run dev -- --port 0
# Tests : npm test ; npm run build ; npm run check:build
```

Déploiement de la vitrine : preset Vercel **Other**, Root `web/`, Node 22,
build `npm run build`, sortie Build Output API (retirer l’ancien override `dist`).
Le domaine Vercel de production fourni par `VERCEL_PROJECT_PRODUCTION_URL` affiche
le club défini par `VITE_DEV_CLUB_SLUG`, en `noindex`. Les domaines des clubs gardent
leur résolution et leur référencement habituels.
Procédure : [WEB_SITE.md](docs/specs/WEB_SITE.md#9-développement-tests-et-déploiement).

Notes :
- `.env` et `.env.local` sont gitignorés : **aucune clé réelle n'est versionnée**.
- `VITE_ENV` vaut `development` en local et `production` sur les déploiements. Si un serveur de dev local démarre avec `VITE_ENV=production`, un avertissement est loggé dans la console pour éviter d'atteindre la prod par erreur.

### Whitelist des URLs de redirection (obligatoire pour les invitations)

Le flux d'invitation renvoie l'invité sur `<origin>/accept-invite`, où `<origin>` est
l'origine réelle de l'app (`window.location.origin` — aucun port n'est codé en dur). Supabase
n'autorise cette redirection que si elle figure dans **Authentication → URL Configuration →
Redirect URLs** du projet concerné ; sinon il retombe **silencieusement** sur le *Site URL* et
l'invité n'atteint jamais l'écran d'activation (il reçoit bien l'email, mais le lien le dépose
ailleurs).

À déclarer une fois par projet Supabase :

| Projet | Entrée |
|---|---|
| dev | `http://localhost:*/**` — glob de port : survit au décalage de Vite (5173 → 5174 → …) quand plusieurs serveurs de dev tournent |
| prod | l'origine de déploiement, ex. `https://<projet>.vercel.app/**` (puis `https://*.feelike.pro/**` au passage au wildcard) |

## Utilisation

### Planification TMC

#### 1. Configuration Générale

- **Date de début/fin** : Définissez la période du tournoi
- **Nombre de courts** : Nombre de courts disponibles
- **Durée d'un match** : Durée estimée en minutes (par défaut 90min)

#### 2. Créneaux Horaires

Pour chaque jour du tournoi, définissez :
- La date
- L'heure du premier match
- L'heure du dernier match (dernière heure de début autorisée)

#### 3. Tournois

Ajoutez autant de tournois que nécessaire :
- **Sexe** : Homme ou Femme
- **Nombre de joueurs** : 4, 8, 12 ou 16 (12 joueurs = tableau asymétrique, 4 joueurs exemptés du 1er tour)
- **Classement minimum et maximum** : De NC (le plus bas) à 15 (le plus haut)

#### 4. Génération du Planning

Une fois tous les paramètres renseignés, cliquez sur "Générer le Planning" pour obtenir :
- Une vue calendrier jour par jour avec déplacement des matches par glisser-déposer
- Une vue tableau complète
- L'identification de chaque match par tournoi et type (quart, demi, finale, etc.)

### Génération d'affiches de programmation

Accessible depuis le menu principal → **Génération de médias** → **Tournoi**.

#### 1. Import des données

Deux méthodes disponibles :
- **Import PDF** : Importer directement une feuille de pointage FFT/TEN'UP. L'application extrait automatiquement les joueurs, classements, clubs et horaires.
- **Saisie CSV** : Saisir manuellement les données des matches au format CSV (sans club). La section « Données CSV » est repliée par défaut : cliquer sur son titre pour l'ouvrir.

#### 2. Export en image

Une fois les matches chargés, cliquez sur "Télécharger", en tête de l'aperçu, pour générer une image JPEG par page.
- Chaque page contient jusqu'à 8 matches
- Le fond de l'affiche se choisit **parmi les fonds du club**, ajoutés dans *Admin › Configuration du site › Affiches* : une rangée de vignettes au-dessus de l'aperçu, le premier fond par défaut. **Sans aucun fond configuré, la génération est impossible.**

#### 3. Animation vidéo (story ou carré)

Sous l'aperçu, la section **« Animation vidéo »** s'ouvre une fois l'affiche téléchargée : la vidéo reprend exactement ses réglages (matchs, club mis en valeur, partenaires). Modifier l'un d'eux demande de régénérer l'affiche.
- La case **« Générer aussi la vidéo dans la foulée »**, sous le bouton de téléchargement de l'affiche et cochée par défaut, lance la vidéo (au format choisi, story par défaut) juste après l'image
- Choisir le format : **story** (1080 × 1920, pour les stories Facebook / Instagram) ou **carré** (1080 × 1080, pour une publication)
- Le titre est prérempli avec l'événement choisi dans « Envoyer vers Live Score », modifiable
- **Télécharger la vidéo (MP4)** la génère dans le navigateur (Chrome, Edge ou Safari récents) en quelques secondes ; on peut changer d'onglet pendant la génération, sans fermer la page
- En format story, **Publier en story Facebook** (admin et manager) la publie directement sur la page Facebook du club, visible 24 h. Une story est limitée à 30 s : au-delà, la vidéo est découpée entre deux écrans en plusieurs stories (« 1/2 », « 2/2 » après la date), chacune avec son récap

#### 4. Basculer les matches vers Live Score

Sous l'aperçu, la zone **« Envoyer vers Live Score »** permet de créer en un clic tous les matches détectés dans le module Live Score :
- Sélection optionnelle d'un événement à associer aux matches
- Tous les matches sont créés avec le statut « En attente » et devront être démarrés manuellement depuis `/live-score`
- Le bouton se réinitialise dès qu'un nouveau PDF/CSV est importé

## Technologies

- **React 19** : Framework UI
- **TypeScript** : Typage statique
- **Vite** : Build tool
- **Tailwind CSS** : Styling
- **Supabase** : Authentification et base de données
- **html-to-image** : Génération d'images depuis le DOM
- **pdfjs-dist** : Parsing des PDFs FFT/TEN'UP
- **localStorage** : Persistance locale des données

## Structure du Projet

```
src/
├── pages/
│   ├── AppHomePage.tsx             # Dashboard principal
│   ├── HomePage.tsx                # Liste des tournois
│   ├── TournamentPage.tsx          # Configuration et planning d'un tournoi
│   ├── ProgrammationImagePage.tsx  # Générateur d'affiches
│   ├── EventsPage.tsx              # Liste des événements du club
│   ├── LiveScorePage.tsx           # Liste des matchs en live score
│   ├── LiveMatchPage.tsx           # Saisie du score d'un match
│   ├── ActusPage.tsx               # Liste des actus du club (brouillons + publiées)
│   └── LoginPage.tsx               # Authentification
├── components/
│   ├── ConfigurationForm.tsx       # Formulaire de configuration TMC
│   ├── ScheduleView.tsx            # Vues calendrier et tableau avec drag-and-drop
│   ├── ConfigDropdown.tsx          # Sélecteur de configurations prédéfinies
│   ├── EventCard.tsx               # Carte d'un événement
│   ├── EventForm.tsx               # Formulaire création/édition d'événement
│   ├── LiveMatchCard.tsx           # Carte d'un match dans la liste Live Score
│   ├── LiveMatchForm.tsx           # Formulaire de création d'un match en live
│   ├── LiveScoreEntry.tsx          # Interface +/- de saisie de score
│   └── ActuForm.tsx                # Formulaire création/édition d'actu (Markdown + multi-images)
├── hooks/
│   └── useLocalStorage.ts          # Hook pour localStorage
├── lib/
│   └── supabase.ts                 # Client Supabase
├── types.ts                        # Définitions TypeScript
├── tmcLogic.ts                     # Logique de génération des matches TMC
├── scheduler.ts                    # Algorithme de planification
├── moveMatch.ts                    # Logique de déplacement des matches
├── exportScheduleCsv.ts            # Export du planning TMC en CSV
├── liveScoreRules.ts               # Règles de score tennis (sets, tiebreak, super TB)
├── App.tsx                         # Configuration du routeur
└── main.tsx                        # Point d'entrée
```

## Licence

MIT


## Corrections de sécurité de l'audit PWA (05/09/2026)

Le premier lot limite les écritures métier aux administrateurs/gestionnaires
(les membres conservent Live Score), bloque les clubs suspendus côté API et
assainit les contenus HTML affichés. Réinviter un membre ne change plus son rôle ;
un club ne peut plus perdre son dernier administrateur.

La publication Facebook vérifie le club, le rôle et la publication de l'actualité.
La variable serveur `FACEBOOK_CLUB_ID` devait identifier le club associé aux
credentials existants — **elle n'est plus lue depuis que chaque club a sa propre
page connectée** (voir *Comptes sociaux* plus haut) et peut être retirée.

Ces protections SQL nécessitent l'application de la nouvelle migration ; elles ne
s'activent pas par la seule mise à jour du frontend. Voir
[les consignes et limites](docs/SECURITY_AUDIT_FIXES.md).

Tests isolés, sans connexion à Supabase : `npm run test:security`.


### PWA : cache et appels réseau

Les contenus consultés sont réutilisés pendant 60 secondes lors des allers-retours entre pages.
Le tirer-pour-rafraîchir force toujours leur rechargement. L'identité visuelle du club est
chargée une seule fois pour les composants qui l'utilisent (cache 5 minutes).
Le Live conserve ses notifications temps réel et son contrôle de secours toutes les 30 secondes ;
les rafales de notifications sont regroupées et les profils ne sont plus rechargés à chaque score.
Le cache mémoire est renouvelé au changement de compte et à la déconnexion.

Vérification locale : `npm run test:pwa-network` à la racine, puis `npm --prefix pwa run build`.
Ce lot ne nécessite aucune migration Supabase ni déploiement d'Edge Function.


### Fiabilité du Live Score (BO et PWA)

La saisie affiche « Enregistrement… » pendant la confirmation du score et bloque brièvement
les commandes. Une reprise depuis un autre compte passe l'ancien gestionnaire en lecture seule.
En cas de conflit ou de coupure, un message propose de recharger le score sans répéter
l'écriture. Les notifications retardées ne remplacent plus un score plus récent.

Pré-requis : appliquer `supabase/migrations/20260907_live_match_consistency.sql` avant
les nouveaux clients, puis recharger les deux applications. Tests : `npm run test:live-score`.

La migration `20260908_live_matches_public_read.sql` permet aux visiteurs non connectés de suivre les matchs des clubs actifs ; la connexion reste nécessaire pour leur gestion.

Dans la PWA, la page live d'un match affiche la durée du match et celle de chaque set, mise à jour en direct pendant le match. La durée des sets nécessite `supabase/migrations/2026101301_live_set_times.sql` ; sans elle, seule la durée du match s'affiche.

Les listes Live du BO et de la PWA masquent les matchs terminés depuis plus de trois jours après `finished_at` et affichent les matchs terminés du plus récent au plus ancien. Les données restent conservées en base ; aucune migration n’est nécessaire pour ce filtre.

### Formulaire de contact (PR11)

Le formulaire de la vitrine envoie au destinataire configuré dans `/admin/site`.
Installation Supabase et vérifications : [docs/CONTACT_DELIVERY.md](docs/CONTACT_DELIVERY.md).

### Récupération de compte

Le back-office propose aussi **« Recevoir un lien de connexion »** sur l'écran de connexion,
pour tous les comptes : un e-mail permet d'entrer sans mot de passe (indispensable pour un
compte né de l'inscription en ligne, qui n'en a pas). Aucun compte n'est créé pour une adresse
inconnue, et la réponse est la même qu'il existe ou non.

Le back-office et la PWA proposent « Mot de passe oublié ». Les liens sont gérés par
Supabase Auth ; l’envoi via Brevo exige de configurer le SMTP personnalisé du projet
(et sa limite d’emails), indépendamment de la clé API du formulaire de contact.
Configuration et recette : [ACCOUNT_RECOVERY.md](docs/ACCOUNT_RECOVERY.md).

## Domaines de la plateforme (PR13)

Domaine racine confirmé : **feelike.pro**, enregistré chez OVHcloud.
Vitrine : `<club>.feelike.pro` ; PWA : `app-<club>.feelike.pro` ; BO central avec sélection
du club après connexion : `admin.feelike.pro` (sans sélecteur quand le compte n'a qu'un club actif). Landing marketing : `www.feelike.pro` (apex redirigé),
projet Vercel séparé, cf. `landing/README.md`.
Le code ne met pas les DNS en service : suivre [la procédure OVH/Vercel](docs/DOMAINS_DELIVERY.md)
avant de clôturer la PR13. Le domaine propre de CAC est prévu en PR14.
