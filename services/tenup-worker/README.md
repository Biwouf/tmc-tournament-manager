# Synchronisation Ten’Up

Le BO et la PWA appellent la fonction Supabase `tenup-sync` pour préparer un aperçu.
Cette fonction vérifie la session, puis appelle `team_tenup_begin` avec le JWT du
membre (club actif, appartenance, quota, révision et lien). Le worker ouvre seulement
la feuille publique demandée et retourne sa lecture du DOM. La fonction conserve
ce résultat côté serveur, valable 15 minutes. Le navigateur utilisateur ne reçoit
aucun secret et ne peut pas modifier le contenu qui sera importé.

`team_tenup_apply(preview_id, side)` consomme cet aperçu avec la session utilisateur.
L’équipe 0 est la première de la feuille, l’équipe 1 la seconde. L’utilisateur doit
explicitement choisir son équipe et vérifier les deux clubs et la date dans l’aperçu.
L’association est ensuite fixe et unique par club. Le serveur compare la date locale
Le serveur vérifie le format, les places, les scores et le barème. Tout le lot est atomique.
**Ten’Up fait foi** (depuis le 11/10/2026, `2026101106_tenup_overwrite.sql`) : la feuille
officielle écrase composition, classements et score de chaque match — y compris un résultat
déjà saisi ou un match lié au Live, qui reçoit les mêmes noms et le score officiel —, la date
de la rencontre (heure de Paris conservée) et le nom de l’adversaire. Le lien d’un joueur à
un membre du club est gardé quand c’est le même joueur. Une modification concurrente
invalide l’aperçu. La réponse perdue peut être redemandée avec le même identifiant sans
double import. L’import confirme toujours la rencontre.

## Lancer en local

Node 22 ou ultérieur ; `npm ci` dans ce dossier puis `npx playwright install chromium`.
Définir `TENUP_WORKER_TOKEN` avec un secret aléatoire d’au moins 32 caractères dans
l’environnement du processus, puis `npm start`. Le serveur écoute sur 127.0.0.1:8788.
Le jeton est exigé dans `Authorization: Bearer …`, y compris pour les tests HTTP.
Le serveur accepte uniquement `POST /extract` avec `{"url":"https://tenup.fft.fr/…"}`.
Le préremplissage des compétitions utilise le même endpoint avec
`{"kind":"competition","url":"https://tenup.fft.fr/championnat/82678463"}`.
L’import de toutes les équipes d’un club (S6b) utilise
`{"kind":"club","url":"https://tenup.fft.fr/club/60820056/competitions/rencontres"}`.
La phase finale d’une équipe (30/11/2026) utilise
`{"kind":"final","url":"https://tenup.fft.fr/championnat/82660735?division=143971&phase=233441&poule=509462"}`
(lien de sa poule) : le worker lit les phases de la division, ouvre les suivantes (trois au plus)
et rend les tableaux à élimination directe (`{ phases: [{ id, nom, tours, rencontres }] }`,
équipes `null` tant que le tour n’est pas tiré). Les feuilles de ces rencontres n’ont pas de
segment `/poule/` et sont acceptées par `kind: 'rencontre'`.
Le worker lit la fiche publique du championnat (nom, composition, points par match,
règles des sets, jeux par set : 6, ou 4 / 3 pour les sets courts des jeunes depuis le 02/12/2026),
sans importer les équipes, le calendrier ou les résultats.
La fonction Supabase conserve le lien original avec ses filtres de poule, mais
transmet au worker le lien du championnat sans filtres. Les paramètres non reconnus
restent à choisir manuellement dans le formulaire avant enregistrement.

Il n’a aucun accès Supabase et n’utilise ni login ni mot de passe FFT.

## Mise en service

1. Appliquer `supabase/migrations/2026092901_tenup_sync.sql`, puis
   `supabase/migrations/2026100101_admin_competitions.sql` après les migrations existantes.
   Cette dernière ouvre les noms libres et réserve le préremplissage aux administrateurs
   et managers du club, avec un maximum de trois demandes par minute et par utilisateur.
2. Héberger le worker sur un serveur capable de lancer Chromium, derrière HTTPS.
   Le Dockerfile est fourni ; utiliser un utilisateur non root et le profil seccomp
   recommandé par [Playwright](https://playwright.dev/docs/docker#crawling-and-scraping)
   pour conserver le sandbox Chromium. Restreindre le réseau sortant aux destinations
   Ten’Up et Queue-it, sans accès au réseau privé ni aux métadonnées de l’hébergeur.
3. Configurer `TENUP_WORKER_URL` (URL HTTPS du worker) et `TENUP_WORKER_TOKEN`
   dans les secrets de la fonction Supabase. Le jeton doit correspondre à celui du worker.
4. Déployer la fonction `tenup-sync`, puis le BO et la PWA. Les interfaces fonctionnent
   sans variables VITE supplémentaires. Sans worker configuré, le message indique que
   la synchronisation n’est pas disponible et la saisie manuelle reste utilisable.
5. Vérifier une feuille réelle depuis le réseau d’hébergement : Queue-it peut avoir
   un comportement différent selon l’adresse IP. Aucun déploiement distant n’est
   effectué par la simple création de ce code.

## Connexion Supabase à Vercel

Pour Vercel, configurer dans les secrets Supabase l’endpoint direct stable :

```text
TENUP_WORKER_URL=https://tmc-tenup-worker-check.vercel.app/api/extract
```

La fonction respecte maintenant le chemin explicite de `TENUP_WORKER_URL`.
Une origine seule conserve le chemin `/extract` pour le worker autonome.
Le raccourci `/extract` du déploiement Vercel du 30 septembre renvoie 405 ;
`/api/extract` appelle correctement la fonction. L’endpoint direct évite cette
réécriture sans nécessiter un nouveau déploiement du worker.

Pour un projet protégé par Vercel Authentication :

1. Dans Vercel → projet worker → Settings → Deployment Protection →
   Protection Bypass for Automation, créer un secret dédié à Supabase.
2. Dans Supabase → Edge Functions → Secrets, enregistrer sa valeur sous
   `TENUP_WORKER_BYPASS_TOKEN`. Ne pas modifier `TENUP_WORKER_TOKEN` : ce dernier
   reste le secret d’authentification du worker lui-même.
3. Redéployer `tenup-sync` depuis la racine du worktree :
   `supabase functions deploy tenup-sync --project-ref REF_DU_PROJET`.

La fonction transmet le bypass dans l’en-tête `x-vercel-protection-bypass`,
uniquement au worker configuré, après contrôle de la session et des droits.
Aucun de ces secrets n’est renvoyé au navigateur. Le bypass est facultatif pour
un hébergement sans protection Vercel. Les secrets fournis par le client sont ignorés.

Documentation : [Protection Bypass for Automation](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation).

## Limites explicites de cette première version

- Feuilles complètes de matchs terminés, dans les formats existants du club.
  Les feuilles partielles, marqueurs inconnus et formats inconnus sont refusés ; aucune
  interprétation approximative ni contournement de CAPTCHA/file d’attente.
- Abandons (depuis le 26/10/2026) : Ten’Up remplace la case de set suivante du joueur
  qui abandonne par un badge « A » ; le vainqueur n’affiche que les sets communs. La
  ligne est renvoyée avec `retired: 'a' | 'b'` et importée comme abandon (« AB. »).
  Seule cette forme, constatée en octobre 2026, est acceptée.
- Forfaits d’un match (depuis le 13/11/2026) : le côté forfait n’affiche qu’un badge « F »,
  le vainqueur aucune case. La ligne est renvoyée avec `forfeited: 'a' | 'b'` et `sets: []`,
  et importée comme WO (« WO »). Seule cette forme, constatée en novembre 2026, est acceptée.
- La règle du troisième set des simples doit être configurée dans la compétition.
- En double, Ten’Up affiche des poids : le classement individuel est repris des simples
  pour la même personne, sinon déduit du poids (1 = 1/6 … 18 = 40, un échelon par
  point, constaté en octobre 2026), sinon « Non renseigné » (NC et classements
  au-dessus de 1/6 sans poids confirmé). Le visuel de résultat omet un classement
  inconnu. Les joueurs masqués par Ten’Up (« Joueur ANONYME ») ne sont pas
  récupérables sans compte FFT. Aucun membre interne n’est
  automatiquement associé sur la seule base de son nom.
- Cache serveur de 60 secondes, une extraction à la fois par worker, trois demandes
  par minute et par utilisateur. La lecture expire en moins de 50 secondes.
- Les aperçus de plus d’un jour sont purgés lors de la prochaine demande du même
  utilisateur. Le quota compte aussi les échecs, pour éviter les rafales de requêtes.
- Le résultat importé ne fabrique pas de suivi point par point. Une resynchronisation
  écrase les corrections manuelles faites depuis : Ten’Up reste la référence.

## Vérifications

Depuis la racine : `npm run test:competitions`, `npm run test:tenup`, `npm run test:team-matches`, `npm run build`,
puis `npm --prefix pwa run build`. Installer aussi les dépendances du worker avant
`test:tenup`. Les tests ne contactent ni Ten’Up ni Supabase distant. L’extraction
réelle peut être testée séparément avec `node smoke.mjs URL_DE_LA_RENCONTRE` depuis
ce dossier ; ce script ne conserve que date, nombre de matchs et score dans sa sortie.

Validation de développement : extraction réelle réussie le 29/09/2026 sur la rencontre
9832770 (27/09/2026, quatre matchs, 3–1), sans authentification FFT. Tests SQL
dans PGlite, tests du composant partagé et de la fonction Edge, rendu mobile 390 px,
builds BO/PWA et build PWA isolé de la racine vérifiés. L’environnement d’hébergement
du worker devra également être validé lors de sa mise en service.

## Option Vercel (test de lecture validé)

Le même dossier contient une fonction Node dans `api/extract.mjs`.
Utiliser son endpoint direct `/api/extract` pour la connexion Supabase. Chromium 153 est embarqué
avec `@sparticuz/chromium`, correspondant à la version majeure de Playwright 1.63.
Aucun téléchargement de navigateur depuis une URL fournie par l’utilisateur.

1. Créer un projet Vercel séparé pointant vers ce dépôt et la branche de travail.
   Root Directory : `services/tenup-worker`. Framework Preset : Other. Node.js : 22.x.
   Conserver les réglages de build du `vercel.json` de ce dossier.
2. Dans Settings → Environment Variables, ajouter `TENUP_WORKER_TOKEN`, un secret
   aléatoire d’au moins 32 caractères. Ne pas ajouter les secrets Supabase ou FFT.
3. Déployer le projet de test, puis appeler `POST https://ADRESSE-VERCEL/api/extract`
   avec le Bearer token et le corps JSON `{ "url": "URL_COMPLETE_RENCONTRE" }`.
   Si la protection Vercel du déploiement bloque cet appel, configurer son accès
   serveur-à-serveur avant de relier Supabase. Le token du worker reste obligatoire.
4. Vérifier la réponse réelle : rencontre 9832770, date 2026-09-27, quatre matchs,
   score `[3,1]`. Vérifier aussi un démarrage à froid, la durée totale (<50 secondes,
   délai actuel de Supabase), le refus sans jeton et le refus d’une autre URL.
5. Une fois ce test réussi, utiliser l’URL HTTPS complète terminée par `/api/extract` comme `TENUP_WORKER_URL`.
   OVH n’intervient pas : l’adresse technique Vercel suffit.

Cette option utilise l’isolation des fonctions Vercel : le Chromium serverless
fonctionne sans son sandbox propre. L’entrée Docker conserve son sandbox activé.
La liste des destinations réseau autorisées et le jeton sont communs aux deux modes.
Ne pas héberger d’autres secrets dans ce projet dédié. Le verrou et le cache sont
locaux à chaque instance Vercel, pas globaux ; le quota utilisateur reste dans Supabase.

La préparation locale ne constitue pas une validation depuis Vercel. Le navigateur
Linux serverless ne peut pas être exécuté directement sur macOS ; le test distant
reste nécessaire, notamment pour Queue-it et le temps de démarrage à froid.

### Redéploiement direct depuis le CLI

Le projet de test existant utilise `Root Directory = .`. Pour ce mode, envoyer
uniquement le dossier du worker, et non la racine de l’application :

```sh
vercel deploy --prod --cwd services/tenup-worker --project tmc-tenup-worker-check --scope biwoufs-projects
```

Exécuter cette commande depuis la racine du worktree contenant les modifications.
Le `vercel.json` du worker impose le preset Other (`framework: null`), la fonction
`api/extract.mjs` et la réécriture `/extract`. L’option `--project` sélectionne
explicitement le projet du worker sans dépendre du lien `.vercel` du dépôt parent.
Ne pas mélanger cette méthode avec un projet Git configuré avec
`Root Directory = services/tenup-worker` : ce dernier reçoit le dépôt complet.
Pour vérifier les fichiers sans publier, remplacer `--prod` par `--dry --json`.

### Test distant du 29 septembre 2026

Projet isolé `biwoufs-projects/tmc-tenup-worker-check`, Node 22, région `iad1`.
Déploiement de test :
https://vercel.com/biwoufs-projects/tmc-tenup-worker-check/FrNDBkjBzXmm6phUFkcJzo2vGeHf

- Premier appel authentifié après déploiement : HTTP 200, 7,95 s, date 2026-09-27,
  quatre matchs et score `[3,1]` pour la rencontre 9832770.
- Appel suivant : HTTP 200, 0,62 s (cache).
- URL hors Ten’Up : HTTP 400. Sans secret : HTTP 401 (vérifié sur le déploiement
  précédent du même adaptateur).
- Build Vercel réussi avec Chromium embarqué ; aucune donnée FFT d’authentification.
- Projet déconnecté de Git pour éviter les déploiements automatiques des applications.
- Protection Vercel maintenue : les essais utilisent `vercel curl` avec la session
  autorisée. Cette URL de preview n’est pas encore directement appelable par Supabase.

Le test valide la lecture depuis Vercel, pas l’import de bout en bout en production.
Aucune migration ou fonction Supabase distante ni application BO/PWA n’a été déployée.
Pour la mise en service, configurer un point d’entrée accessible à Supabase, conserver
le secret obligatoire, puis tester le parcours complet avec aperçu et confirmation.

## Ajouter une équipe et son calendrier

Le mode `pool` lit le lien complet de la poule (championnat + division + phase + poule), les identifiants des équipes et toutes les journées du sélecteur public Ten’Up. Il refuse les calendriers incomplets. Le nom du club aide à suggérer des équipes, mais l’administrateur choisit toujours l’équipe exacte et confirme l’aperçu.

Pour déployer cette évolution, depuis le worktree :

```sh
supabase db push --dry-run
supabase db push
vercel deploy --prod --cwd services/tenup-worker --project tmc-tenup-worker-check --scope biwoufs-projects
supabase functions deploy tenup-sync
```

La nouvelle migration est `2026100102_tenup_team_calendar.sql`. Déployer également le backoffice ; la PWA doit être reconstruite lorsqu’elle est publiée avec ces types. Les secrets existants restent valables.

La création atomique passe par `team_equipe_create`. Pour Ten’Up, le navigateur transmet l’identifiant d’un aperçu et d’une équipe ; le serveur utilise le calendrier sauvegardé depuis le worker. Les aperçus expirent après 15 minutes. Chaque équipe Ten’Up ne peut être ajoutée qu’une fois dans une compétition. Deux équipes du club peuvent partager une division, une poule, et même une rencontre : leur côté domicile/extérieur distingue leurs sources. Aucun résultat n’est importé à la création.

Le calendrier public donne des dates sans heures : la date est stockée à minuit Europe/Paris pour conserver le jour exact. L’aperçu indique que les heures doivent être précisées dans les rencontres. Une journée exempte crée une étape sans rencontre. La saisie manuelle des divisions et journées reste disponible.

Validation : `npm run test:team-calendar`, puis les suites compétitions/Ten’Up existantes.

Le mode `club` (S6b, 09/11/2026) lit la page publique « Matchs par équipe » d’un club, `https://tenup.fft.fr/club/<id>/competitions/rencontres` (seule forme acceptée), une fois les cartes rendues. La page est d’abord servie avec l’état vide « Aucun résultat », puis charge ses rencontres côté client (≈ 0,5 s) : le worker attend les cartes et n’accepte l’état vide qu’après 12 s (`waitForClubCards`, `tests/tenup-club-loading.test.mjs`, correctif du 11/11/2026). `parse-club.mjs` rend `{ club, teams, skipped }` : une entrée par équipe du club et par poule (lien de poule, championnat, nom Ten’Up, badges niveau / catégorie / genre, dates). L’équipe du club est reconnue par son nom (`<nom du h1> <n>`). Aucune écriture : l’Edge `tenup-sync` valide la réponse (`shared/tenupClub.mjs`) et la renvoie au BO, qui lit ensuite chaque poule en mode `pool`.

Verrou et instances (11/11/2026) : le worker ne lit qu’une page à la fois (`busy`, sinon 429). Chaque lecture a un délai maximal de 45 s qui libère toujours ce verrou, et la fermeture de Chromium est bornée à 5 s : auparavant, une lecture bloquée gardait le verrou, Vercel coupait la requête à 60 s mais conservait l’instance, qui refusait ensuite tous les appels. Après un délai dépassé ou une saturation (`ERR_INSUFFICIENT_RESOURCES`, navigateur fermé), l’entrée Vercel (`api/extract.mjs`) arrête le processus une fois la réponse envoyée, pour que l’appel suivant parte d’une instance neuve. L’entrée Docker ne le fait pas. Cet arrêt passe par `waitUntil` (contexte de requête Vercel) : Vercel gèle l’instance dès la réponse envoyée, et un simple minuteur ne se déclenchait qu’au début de l’appel suivant, qu’il tuait en 0,1 s ; lors d’un import en cascade, une lecture sur deux échouait ainsi (13/11/2026). Côté onboarding, une poule « indisponible » est relancée après 15 s (au lieu de 5 s), le temps qu’une instance neuve soit servie.

Restes de Chromium (14/11/2026) : chaque lecture lance Chromium via `launchServer` et se termine par `kill()`, qui tue le groupe de processus et supprime le profil même si `close()` bloque. Les restes des lectures précédentes saturaient l’instance après quelques poules (`ERR_INSUFFICIENT_RESOURCES` dès le premier `goto`). La promesse passée à `waitUntil` se résout désormais au moment du `process.exit` : en Fluid compute, une invocation jamais terminée gardait l’instance saturée en vie jusqu’au timeout de 60 s, et les lectures suivantes y étaient servies. Les échecs journalisent l’URL Ten’Up (publique) lue.

Le lecteur de poule attend l’ouverture effective du menu après hydratation de la page, puis chaque journée complète (toutes ses cartes de rencontres). Le test `tests/tenup-pool-loading.test.mjs` simule ces délais dans Chromium. Depuis la refonte Ten’Up d’octobre 2026, une carte de rencontre jouée par forfait n’a plus de lien « Voir la rencontre » : son identifiant est relu dans le payload Next.js de la page (`self.__next_f`) à partir des deux équipes, du côté domicile et de la date ; sans correspondance unique, la poule est refusée (`tests/tenup-pool-worker.test.mjs`, fixture `tenup-pool-forfait.html`). Une rencontre dont le juge-arbitre est désigné porte un objet imbriqué (`jugeArbitre`) : le relevé accepte un niveau d’imbrication (31/10/2026). Le bandeau cookies TrustCommander bloque le défilement de la page et rend le sélecteur de journée inatteignable : le worker le refuse dès qu’il gêne une action (`#popin_tc_privacy_button`). Les erreurs techniques d’extraction sont journalisées côté worker sans corps de requête ni variables d’environnement ; la réponse publique reste générique.

Journée vide (27/11/2026) : Ten’Up peut afficher une journée sans aucune rencontre (Challenge de la Garonne, journée 6). Une journée n’est tenue pour vide que si elle l’est encore 2 s plus tard ; les journées vides **en fin** de calendrier sont retirées, une journée vide au milieu reste et le calendrier est refusé.

La migration `2026100103_team_numbers_not_unique.sql` autorise plusieurs équipes au même numéro dans une compétition, sans supprimer le contrôle de doublon sur l’identifiant Ten’Up. Ce correctif SQL ne nécessite pas de redéploiement du worker ou de `tenup-sync`.

Dans le backoffice, une seule équipe probable peut être présélectionnée depuis le nom ou la ville configurés du club ; l’administrateur confirme toujours le calendrier. La correspondance entre compétition et championnat est contrôlée par l’identifiant de son lien Ten’Up lorsqu’il est enregistré. Sans ce lien, le formulaire avertit que la correspondance n’est pas vérifiable. Ces ajustements de suggestion nécessitent seulement le déploiement du backoffice.

## Profil du club (S8b, 14/11/2026)

`{"kind":"club-profile","url":"https://tenup.fft.fr/club/<id>"}` (racine du club seulement) lit dans **une** session Chromium (`read-club-profile.mjs`) : « Le club » (obligatoire : JSON-LD `SportsActivityLocation` pour l'adresse, le téléphone, l'e-mail, le logo et le bandeau ; liens Facebook / Instagram de l'en-tête, jamais ceux de la FFT en pied de page), puis `/equipe` (équipe dirigeante seule : nom et fonctions), `/offres` (type, titre, année, description, prix « Tarif unique à » / « À partir de ») et la première installation (terrains par sport et surface, couverts, et sa photo). S8b-bis : puis la page de chaque offre « À partir de » (adhésion, enseignement, carnet ; 12 au plus, dans le budget) pour sa grille de tarifs (`tariffs`). Une sous-page en échec (HTTP ≥ 400, délai) est marquée `failed` sans annuler les autres ; au-delà de 32 s les pages restantes ne sont pas lues (délai du gestionnaire : 45 s). Réponse : `{ url, pages, club, board, offers, courts }`, validée par `shared/tenupSite.mjs` dans l'Edge `tenup-site`. Les images ne sont pas téléchargées par le worker (le routage les bloque) : l'Edge copie le logo, le bandeau et la photo de l'installation depuis `cmsclub.fft.fr`. Mesuré le 14/11/2026 en local : 2,4 à 3,2 s pour Moissac (60820110), Ermont (57950125) et Blagnac (60310304).

Tests : `tests/tenup-site-worker.test.mjs` (fixtures réelles `tests/fixtures/tenup-profile/`, scripts retirés sauf JSON-LD, noms des personnes remplacés), `tests/tenup-site-edge.test.mjs`. Mise en service : redéployer le worker **avant** l'Edge `tenup-site` (sans lui, la lecture échoue et `/admin/site` propose de remplir à la main).


## Identité du club, avant l'inscription (onboarding Ten'Up d'abord, P1-back, 15/11/2026)

`{"kind":"club-identity","url":"https://tenup.fft.fr/club/<id>"}` (racine du club seulement) lit la **seule** page « Le club » : `readTenupClubProfile(page, url, { pages: ['club'] })`, budget de **8 s** (navigation et attente du titre bornées par ce budget, puis 3 s au plus pour les cartes « Installations »). Réponse au format de `club-profile`, validée par le même `validateTenupClubProfile` : `pages.equipe`, `pages.offres` et `pages.installation` valent `skipped`, `board`, `offers` et `courts` sont vides, `club.installation_image` est vide et `club.courts_count` porte le total des terrains annoncés par les cartes (« 11 terrains » + « 6 terrains » à Ermont ; `null` sans carte, `extractTenupClubIdentity`). Une page Ten'Up en 404 ou sans JSON-LD `SportsActivityLocation` répond **404** `{ reason: 'not_found' }` (au lieu de 502) : l'Edge publique `tenup-lookup` l'affiche comme « club introuvable ». Les autres échecs restent en 502.

**File d'attente** : le worker ne lit qu'une page à la fois (`busy`). Une lecture d'identité qui arrive pendant une autre lecture (poule d'un import d'équipes, profil du site) reçoit tout de suite **429** ; le worker ne la met pas en file. L'Edge `tenup-lookup` la relance chaque seconde dans son délai de 10 s (retours PR #277) ; au-delà, elle répond 504 `tenup_unavailable`, le tunnel propose « Réessayer » ou de continuer à la main. Dans l'autre sens, une lecture d'identité (≈ 1 à 4 s, 8 s au plus) occupe le worker : une poule lancée au même moment reçoit 429 et l'import la relance (15 s plus tard, §10.6 de la spec). Sur Vercel, chaque instance a son propre verrou : deux appels simultanés peuvent être servis par deux instances. Le cache de 60 s du worker et celui de 24 h de `tenup-lookup` (Supabase) évitent de relire le même club.

Tests : `tests/tenup-lookup-worker.test.mjs` (page réelle de Moissac servie à Chromium, aucune autre page du club demandée, 404 et page sans JSON-LD refusées, gestionnaire HTTP). Mise en service : redéployer le worker **avant** l'Edge `tenup-lookup` (un worker antérieur refuse ce `kind` en 400, que l'Edge rend en 504 `tenup_unavailable` : le tunnel propose la saisie à la main).


## Logo « retouché » (W3, 19/11/2026)

`{"kind":"logo","url":"https://cmsclub.fft.fr/…"}` télécharge le logo Ten'Up (HTTPS, `cmsclub.fft.fr` seulement, sans redirection, 5 Mo au plus) et le nettoie avec **sharp** (`pimp-logo.mjs`), sans Chromium : ni verrou `busy`, ni cache, délai de 8 s. Aucune IA, aucun redessin : fond uni relié au bord retiré (coins uniformes, remplissage 4-connexe, tolérance 60, bord adouci), rognage au contenu, mise au carré, Lanczos ×4 sous 512 px. Réponse : `{ verdict, source, changes, diagnostic, round, palette, variants, ms }` ; `verdict` `cleaned` (7 PNG en base64 : `clean-1024`, `avatar-256`, `maskable-512`, `maskable-192`, `any-512`, `apple-180`, `email-128`), `unchanged` (logo déjà propre, photo ou dégradé) ou `monogram` (source < 96 px, contenu < 5 %, illisible). Échec : 502 générique. Mesuré en local (Mac Apple Silicon) : Moissac 60820110 ≈ 0,2 s, Blagnac 60310304 ≈ 0,1 s ; réponse ≈ 0,5 à 0,7 Mo.

## Logos des clubs adverses (02/12/2026)

`{"kind":"opponent-logos","url":"<lien de poule>"}` (même validation que `pool`) : la page de la poule est ouverte une fois ; le payload Next.js donne toutes ses rencontres (`id`, `idEquipe1`, `idEquipe2`). Pour chaque équipe, la page lit par `fetch` de même origine `/championnat/<c>/equipe/<id>` (`codeClub`, id du club) puis `/club/<codeClub>` (JSON-LD `SportsActivityLocation.logo`, absent pour un club sans logo). Réponse : `{ rencontres: [{ id, home_id, away_id }], teams: [{ id, club_id, logo }] }` ; une équipe illisible donne `club_id: null`, sans échec global. Aucune image n'est téléchargée par le worker : l'Edge `tenup-sync` copie les logos (`cmsclub.fft.fr`). Mesuré dans un navigateur le 02/12/2026 : poule 513510 (5 équipes) en 0,6 s après chargement. Extracteur : `read-opponent-logos.mjs` ; tests : `tests/tenup-opponent-logos.test.mjs`. Mise en service : redéployer le worker ; sans lui, `opponent-logos` répond 400 et les modèles restent en typographie.

`{"kind":"club-search","url":"https://tenup.fft.fr/recherche/clubs/resultats?lat=44.048086&lng=1.13193&distance=15&pratique=TENNIS"}` (07/12/2026, onboarding : retrouver son club sans coller de lien). Seule cette forme d'URL est acceptée (rayon 15 km, tennis, coordonnées à 6 décimales au plus ; même règle que `shared/tenupClubSearch.mjs`). La page 1 est ouverte par Chromium (rendue serveur, cartes `#card-recherche-clubs-<id>` présentes au `domcontentloaded`), les pages 2 à 4 sont lues par `fetch` de même origine dans la page. Réponse : `{ clubs: [{ tenup_club_id, name, city, distance_km }], truncated }` ; comités et ligues (identifiant alphanumérique) ignorés ; une page suivante en échec est sautée. Mesuré en local le 07/12/2026 : Toulouse, 80 clubs en 2,7 s. Extracteur : `read-club-search.mjs` ; tests : `tests/tenup-club-search.test.mjs`. Mise en service : redéployer le worker ; sans lui, `club-search` répond 400 et l'Edge `tenup-lookup` rend `504 tenup_unavailable` (le visiteur garde le lien et la saisie à la main).

L'entrée Docker doit autoriser `cmsclub.fft.fr` en sortie (en plus de Ten'Up et Queue-it). Tests : `tests/logo-pimp.test.mjs` (fixtures `tests/fixtures/logos/`). Mise en service : redéployer le worker **avant** l'Edge `tenup-lookup` (sans lui, `kind: 'logo'` répond 400 et la carte garde l'original, sans erreur).
