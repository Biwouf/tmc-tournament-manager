# SAAS_ONBOARDING.md — Découvrir, essayer, s'installer, payer seul

> Spec vivante du parcours self-serve de feelike.pro. Créée par S2 à partir de
> `docs/briefs/SAAS_00_ROADMAP.md` (décisions) et du cadrage du 05/10/2026 (partiellement
> obsolète : la roadmap prime). Chaque PR S3 → S10 complète la section qui la concerne.
> Socle multi-tenant : `MULTI_TENANT.md`.

## 1. Objectif et décisions

Un club découvre feelike (landing `www.feelike.pro`), crée son club en **essai de 30 jours sans
carte bancaire**, s'installe avec des premiers pas guidés, puis paie seul (**Saison : 250 €/an**,
annuel, Stripe). L'humain n'intervient que pour le call de réassurance.

| Sujet | Décision |
|---|---|
| Essai | 30 jours, sans carte, démarré au premier clic sur le lien magique |
| Création du club | Quand le prospect valide son e-mail dans le tunnel, en `pending`, avec tout ce qu'il a saisi |
| Club jamais confirmé | Purgé après 7 jours : club, fichiers, et compte s'il n'a été créé que pour lui |
| E-mail déjà connu | Le club est rattaché au compte existant, aucun nouveau compte ; réponse identique |
| Fin d'essai sans paiement | Rien n'est supprimé : BO en lecture seule, réactivation possible (S9) |
| Site vitrine | Hors premiers pas ; `noindex` tant que le club n'a pas cliqué « Publier » (S8) |

## 2. Découpage

| PR | Contenu | État |
|---|---|---|
| S0 | Vitrine : texte lisible sur la couleur du club | livrée |
| S1 | Landing `www.feelike.pro` (`landing/`) | en place |
| **S2** | Socle self-serve (ce document §3–§6) : modèle, `slug_available`, `club-signup`, activation, purge | livrée |
| **S3** | Tunnel `admin.feelike.pro/inscription` avec aperçu en direct (§7) | livrée, fermée tant que CGU / confidentialité manquent |
| **S4** | Activation par lien magique simplifiée, routage vers les premiers pas (§8) | livrée |
| **S5** | Premiers pas : cadre, fil d'Ariane, première actu, écran final (§9) | livrée |
| **S6** | Premiers pas : vos équipes depuis un lien de poule Ten'Up, plafond Ten'Up d'essai (§10) | livrée (#207) |
| **S6b** | Vos équipes : toutes les équipes du club depuis la page de ses rencontres (§10.6) | en revue (migration, Edge et worker à déployer avant merge) |
| **S7** | Premiers pas : vos affiches, fond « Aux couleurs du club » (§11) | en revue |
| **S8** | Tableau de bord : bandeau d'essai, checklist, ouverture du site à Google (§12) | en revue (migration avant merge) |
| S9 | Abonnement Stripe, lecture seule en fin d'essai | à faire |
| S10 | E-mails de cycle de vie, funnel super-admin | à faire |

## 3. Modèle de données (migration `2026102601_club_self_serve.sql`)

Sur `clubs` :

| Colonne | Valeurs | Rôle |
|---|---|---|
| `status` | `active`, `suspended`, **`pending`** | `pending` : inscription non confirmée. Jamais résolu (vitrine 404, PWA écran neutre, BO absent du sélecteur) et **invisible** : `clubs` et `club_settings` ne le montrent ni à `anon`, ni à un compte qui n'en est pas membre (super-admin excepté) |
| `plan` | `internal` (défaut), `trial`, `saison` | Clubs historiques et créés par la console : `internal`, hors facturation. Self-serve : `trial` |
| `trial_ends_at` | `timestamptz` | Posé à l'activation : maintenant + 30 jours |
| `created_via` | `console` (défaut), `self_serve` | Traçabilité |
| `site_published` | `boolean`, défaut `true` | `false` en self-serve : la vitrine est servie en `noindex` (en-tête, balise, sitemap vide, robots sans sitemap) |

Contrainte `clubs_self_serve_lifecycle` : un club `pending` est forcément `self_serve` + `trial`
sans fin d'essai ; un essai qui n'est plus `pending` a forcément une fin d'essai. Elle empêche
la console de réactiver un `pending` et de remettre un club existant (le CAC) en `pending`, que la
purge supprimerait.

**Écritures** : `REVOKE INSERT, UPDATE` table entière pour `authenticated`, puis grants par
colonne — la console n'insère que `name, slug, sport` et ne met à jour que `status` (même leçon
que PR5 §0 : la RLS ne sait pas restreindre une colonne). `plan`, `trial_ends_at`, `created_via`
et `site_published` ne s'écrivent que par le service role et les fonctions `SECURITY DEFINER`.

Table `club_self_serve_attempts` (limite de débit) : `bucket` = `ip:<sha256>` ou
`email:<sha256>`, aucune donnée en clair, aucun droit pour `anon` / `authenticated`, purgée
après 2 jours.

## 4. Règles du slug

Une seule liste : **`shared/clubSlug.mjs`** (`RESERVED_SLUGS`, `isReservedSlug`,
`signupSlugProblem`), importée par le BO et la PWA (`clubHost.ts`), la console
(`SuperAdminPage`), la vitrine (`web/src/server/tenant.ts`), les e-mails d'auth
(`email-template.ts`) et `club-signup`. Ses deux copies SQL — le CHECK `clubs_slug_format`
(PR5) et `club_slug_problem()` (S2) — sont comparées à elle par `tests/club-signup-sql.test.mjs`.

- Réservés : `admin, app, www, api, mail, static, assets, feelike` et tout `app-*`
  (`app-<slug>.feelike.pro` est la PWA du club `<slug>`).
- Self-serve : `^[a-z0-9]([a-z0-9-]{1,30}[a-z0-9])$` (3 à 32 caractères). La console garde la
  règle PR5 (2 à 32).
- `slug_available(slug)` — RPC publique, lecture seule : `{ available, reason }` avec
  `reason` ∈ `format`, `reserved`, `taken` (un club `pending` tient son slug).

## 5. Cycle de vie d'un club self-serve

```
tunnel (S3) ──POST club-signup──▶ pending ──lien magique──▶ active (trial, J+30) ──▶ S9
                                    │
                                    └── 7 jours sans clic ──▶ purgé
```

### 5.1 Création — Edge Function `club-signup` (publique, `verify_jwt = false`)

`POST multipart/form-data` : `name`, `city`, `sport` (`tennis`), `slug`, `color` (`#rrggbb`),
`email`, `turnstile_token`, `logo` et `photo` facultatifs (PNG, JPEG ou WebP reconnus à leur
signature, 5 Mo chacun, pas de SVG).

1. **Turnstile** vérifié côté serveur (`TURNSTILE_SECRET_KEY`) avant toute écriture → `403`.
2. **Limite de débit** `club_self_serve_throttle` : 5 tentatives par heure et par IP, 3 par
   24 h et par adresse ; une tentative refusée n'est pas comptée → `429`.
3. **Validation** (la base revalide tout) → `400` (`reason` pour le slug), `413` pour un fichier.
4. **Compte** : `auth.admin.createUser({ email_confirm: true, app_metadata: { created_via:
   'club_signup' } })`, ou réutilisation si l'adresse existe. Le marqueur permet à la purge de ne
   supprimer qu'un compte né de l'inscription.
5. **Fichiers** dans `content-images/<club_id>/config/<ts>-logo.<ext>` et `…-hero-image.<ext>`
   (même bucket et même convention que la configuration du site ; `club_id` tiré par l'Edge).
6. **`club_self_serve_create`** (une transaction) : club `pending` / `trial` / `self_serve` /
   `site_published = false`, `club_settings` par le trigger PR5 `create_club_settings()`,
   `brand` (nom, ville, sport, couleur, logo) et `home.hero_image`, appartenance **admin**. Les
   URL d'images doivent pointer le dossier `config/` de ce club. Rejouer avec la même adresse et
   le même slug sur un club encore `pending` ne recrée rien (`created: false`) et renvoie le lien.
   Échec → l'Edge supprime les fichiers envoyés et le compte qu'elle vient de créer ; slug pris →
   `409`.
7. **Lien magique** : `signInWithOtp({ shouldCreateUser: false, emailRedirectTo:
   CLUB_SIGNUP_REDIRECT_URL + '?inscription=<slug>' })`. Le hook `send-auth-email` choisit le
   gabarit **« Gardez votre club »** quand ce paramètre désigne un club `pending` dont le
   destinataire est admin (sinon : gabarit « magiclink » ordinaire).

Depuis P2 (§14.9), l'e-mail porte aussi un code à 6 chiffres, et la création renvoie un `resume_token`.

Réponse : `200 { ok: true }`, identique que l'adresse ait déjà un compte ou non. Rien n'est
journalisé de l'adresse, de l'IP, du jeton ni des fichiers.

### 5.2 Activation — RPC `club_self_serve_activate()`, appelée par le BO central

Choix : **RPC appelée au chargement du BO** (`AdminEntry`, avant de lister les clubs du compte),
plutôt qu'un trigger ou un hook d'auth :

- un **trigger** sur `auth.users` (`last_sign_in_at`) vivrait dans le schéma de GoTrue, se
  déclencherait aussi quand un antivirus de messagerie « clique » le lien, et lierait notre
  logique à des détails internes d'Auth ;
- un **hook d'auth** (*Custom Access Token*) s'exécute à chaque émission et rafraîchissement de
  jeton : un effet de bord y est mal placé, et c'est un réglage de plus à poser au dashboard ;
- la **RPC** n'agit que quand le BO s'ouvre vraiment avec une session, est idempotente, et se
  teste en SQL.

Elle passe en `active` (fin d'essai = maintenant + 30 jours) les clubs `pending` dont l'appelant
est admin, **seulement si la session vient d'un lien magique cliqué après la création du club**
(claim `amr` du JWT : méthode `otp` ou `magiclink`, horodatage ≥ `created_at`). Un tiers qui
rattache un club à l'adresse d'un compte existant ne l'active donc pas quand ce compte se
connecte par mot de passe. Un échec de la RPC n'empêche pas d'ouvrir les clubs déjà actifs.
Ce qui suit l'activation (choix du club, premiers pas, lien expiré) : §8.

### 5.3 Purge — Edge Function `club-signup-purge`, cron quotidien

`supabase/scripts/club-signup-purge-cron.sql` (03:17, appel seulement s'il y a un club à purger)
→ en-tête `x-club-signup-purge-secret` = `CLUB_SIGNUP_PURGE_SECRET` (≥ 32 caractères).

1. `club_self_serve_purge_begin(50)` : nettoie les tentatives de plus de 2 jours, renvoie les
   clubs `pending` de plus de 7 jours.
2. Fichiers `content-images/<club_id>/config/*` supprimés par l'API Storage (la base refuse un
   `DELETE` direct sur `storage.objects`).
3. `club_self_serve_purge(club)` revérifie l'état, supprime le club (cascade : réglages,
   appartenances) et renvoie les comptes à supprimer : marqués `created_via = club_signup`, sans
   autre appartenance ni demande d'adhésion, pas super-admin. Un compte qui existait avant
   l'inscription n'est jamais supprimé.
4. Comptes supprimés par l'API Auth.

Un échec laisse le club `pending` : le passage suivant reprend. Un club `active`, `suspended`,
`internal` ou `console` n'est jamais candidat.

## 6. Mise en service (opérations hors code)

1. Appliquer `2026102601_club_self_serve.sql` **avant** de déployer le BO et la vitrine de S2
   (ils lisent `site_published` et appellent `club_self_serve_activate`).
2. Cloudflare Turnstile : créer le widget (domaine `admin.feelike.pro`), secret
   `TURNSTILE_SECRET_KEY` côté Edge ; la clé de site servira au tunnel (S3).
3. Déployer `club-signup` (`verify_jwt = false`, déjà dans `config.toml`), `club-signup-purge` et
   `send-auth-email` (gabarit « Gardez votre club »). Variables : `TURNSTILE_SECRET_KEY`,
   `CLUB_SIGNUP_REDIRECT_URL` (défaut `https://admin.feelike.pro/`), `CLUB_SIGNUP_PURGE_SECRET`.
4. Auth : `https://admin.feelike.pro/**` dans les Redirect URLs (PR13) ; inscriptions publiques
   GoTrue toujours désactivées (le compte est créé par le service role).
5. Vault + `supabase/scripts/club-signup-purge-cron.sql`.
6. Recette : inscription, e-mail reçu, clic → club actif et fin d'essai à J+30 (vérifie le claim
   `amr`), vitrine `noindex`.
7. Tunnel S3 : `VITE_TURNSTILE_SITE_KEY`, `VITE_SIGNUP_TERMS_URL`, `VITE_SIGNUP_PRIVACY_URL` sur le
   projet Vercel du BO (§7.5), puis `PUBLIC_SIGNUP_URL=https://admin.feelike.pro/inscription` sur
   la landing.

## 7. Tunnel d'inscription (S3) — `admin.feelike.pro/inscription`

### 7.1 Entrée

`src/components/AdminEntry.tsx` sert `/inscription` **avant** toute résolution du BO central :
aucune lecture de session, aucune activation, aucune liste de clubs, aucun bandeau de compte. Le
chemin est traité quel que soit l'hôte (serveur de dev compris) ; il n'a aucune entrée dans les
routes du BO de club. La page (`src/pages/SignupTunnelPage.tsx`) est un chunk à part : ses
polices et sa feuille ne pèsent pas sur le reste du BO.

### 7.2 Parcours

| Étape | Contenu | Pour continuer |
|---|---|---|
| 1 · Club | Nom (2 à 80), ville (obligatoire : `club-signup` la refuse vide), sport (Tennis seul) | nom + ville |
| 2 · Logo | Logo (PNG, JPEG, WebP — pas de SVG) → palette de 4 teintes au plus, la première choisie ; sans logo : Rouge, Vert, Bleu marine ou « Autre » ; photo facultative | rien (« Passer cette étape ») |
| 3 · Adresse | Slug proposé depuis le nom tant qu'il n'a pas été modifié ; `signupSlugProblem` instantané puis `slug_available` (300 ms) ; si pris : `slug-ville` proposé | adresse disponible, ou vérification impossible (la création revérifie) |
| 4 · Compte | E-mail, case CGU + confidentialité, Turnstile | les trois |
| Confirmation | Adresse rappelée, spams, effacement à 7 jours ; **Renvoyer le lien** (nouveau jeton Turnstile, même e-mail et même slug, sans les images : S2 rejoue sans rien recréer), **Changer d'adresse** (retour à l'étape 4) | — |

Images : réduites à 2400 px de côté et recompressées dans le navigateur (WebP ; repli PNG pour
un logo, JPEG pour une photo si le navigateur n'encode pas le WebP), orientation EXIF appliquée,
refusées au-delà de 5 Mo (`src/lib/signupImage.ts`).

Saisie conservée au rechargement dans `sessionStorage` (`feelike_signup_draft`), images
comprises si chacune tient sous 1,5 Mo encodée ; sinon la saisie est écrite sans elles. La case de
consentement n'est jamais conservée.

### 7.3 Erreurs de `club-signup`

Aucune saisie n'est perdue. Un jeton Turnstile ne sert qu'une fois : il est relancé après toute
réponse du serveur (pas après une coupure réseau, le jeton n'est alors jamais arrivé).

| Code | Message (résumé) | Étape |
|---|---|---|
| `409`, `400` + `reason` | Adresse prise ou refusée, choisir une autre | 3 |
| `413`, `400` image | Image trop lourde ou non reconnue | 2 |
| `403` | Vérification anti-robot relancée | 4 |
| `429` | Trop de tentatives, réessayer dans une heure | 4 |
| `502` | Club enregistré, e-mail non parti, réessayer | 4 |
| autre, `5xx` | Inscription momentanément indisponible | 4 |
| réseau | Vérifier la connexion | 4 |

Limite connue de S2 : « Changer d'adresse » puis renvoi avec le **même slug** donne `409` — le
club `pending` du premier envoi tient le slug pendant 7 jours. Le tunnel le dit explicitement et
propose de revenir à l'e-mail précédent ou de choisir une autre adresse. Le libérer côté serveur
permettrait à un tiers de voler un slug en attente : non fait.

### 7.4 Aperçu en direct

Deux directions, jamais mélangées : le tunnel suit l'identité feelike.pro (nuit / argile / craie,
polices auto-hébergées comme `landing/`), l'aperçu suit le **style réel du produit** (Manrope,
couleur du club). Desktop : site et téléphone superposés ; mobile (< 720 px) : formulaire d'abord,
aperçu replié derrière « Voir l'aperçu », onglets Site / App. Pas d'onglet Affiche avant S7.

**Composants reproduits dans le BO** (`src/components/signup/SignupPreview.tsx`) plutôt
qu'importés de `web/` et `pwa/` : les vrais composants dépendent de leurs contextes
(`SiteContext`, `ContactDrawerContext`, `useClub`, `useAuth`, React Query) et de leur routeur, et
les feuilles Tailwind de la vitrine et du BO donnent des sens différents aux mêmes classes
(`bg-muted`, `bg-card`). Chaque rendu est fait à sa largeur réelle (vitrine 1200 px ou 390 px,
PWA 390 px) puis réduit : tailles et proportions du produit.

**Les couleurs ne sont pas reproduites** : la vitrine reçoit `brandTokens()` de
`shared/brandTokens.mjs` (extrait de `web/src/lib/tokens.ts` sans changer une valeur, vérifié sur
4 096 couleurs), l'app `clubThemeTokens()` de `src/lib/theme.ts` (copie synchronisée de la PWA).

L'aperçu ne montre que ce que le produit rend pour un club qui vient d'être créé : sur le site,
ni menu (aucune page n'a encore de contenu), ni sur-titre, ni « Découvrir le club », ni initiales
sans logo ; dans l'app, l'initiale du club dans l'en-tête et des **rencontres d'exemple**
(libellées comme telles). Il montre aussi les limites actuelles de la PWA : sur une couleur
claire, le texte blanc de la colonne « Au club » et les libellés écrits dans la couleur du club
sont peu lisibles — c'est le rendu réel, à corriger dans la PWA, pas dans l'aperçu.

### 7.5 Configuration

| Variable (BO) | Rôle | Dev |
|---|---|---|
| `VITE_TURNSTILE_SITE_KEY` | Clé de site du widget (`admin.feelike.pro`) | clé de test Cloudflare `1x00000000000000000000AA` |
| `VITE_SIGNUP_TERMS_URL` | CGU (`www.feelike.pro`) | `https://www.feelike.pro/cgu` |
| `VITE_SIGNUP_PRIVACY_URL` | Politique de confidentialité | `https://www.feelike.pro/confidentialite` |

Hors serveur de dev, **le tunnel est fermé** (« Les inscriptions ouvrent bientôt ») tant que l'une
des trois manque : décision du 29/10/2026, pas d'ouverture publique sans pages juridiques.

### 7.6 Tests

`tests/club-signup-tunnel.test.mjs` (dans `npm run test:club-signup`) : `slugify`, saisie et
suggestion d'adresse, palette, codes → messages, formulaire envoyé, persistance, configuration,
tokens de marque partagés (`#e8c547`, `#3a9a5c`), absence de copie de la règle du slug.
`tests/domains.test.mjs` : `/inscription` sans session, sans club, sans bandeau, sur tout hôte.

## 8. Activation et connexion par lien magique (S4)

Décisions du 31/10/2026 : connexion par lien magique **pour tous les comptes** ; **aucun mot de
passe** demandé dans le parcours (« Choisir un mot de passe » ira dans la checklist de S8) ;
club **sélectionné d'office** quand le compte n'en a qu'un actif, pour tous les comptes.

### 8.1 Arrivée sur `admin.feelike.pro` (`src/components/AdminEntry.tsx`)

Après `club_self_serve_activate` (§5.2), le BO central lit les clubs `active` et `pending` du
compte (un club `pending` n'est visible que de ses membres), puis, dans cet ordre :

| Situation | Résultat |
|---|---|
| Super-admin en mode support | Le club de support, inchangé (prime sur tout) |
| `?inscription=<slug>` désigne un club **actif** du compte | Club sélectionné (clé `sessionStorage` `feelike_admin_club:<user>`), `navigate('/premiers-pas', { replace: true })` : le paramètre quitte l'URL |
| `?inscription=<slug>` désigne un club encore **`pending`** (claim `amr` refusé : connexion par mot de passe) | « Ouvrez le lien reçu par e-mail pour activer votre club », bouton **Recevoir un nouveau lien** (vers `?inscription=<slug>`, gabarit « Gardez votre club ») ; les autres clubs actifs restent proposés |
| Choix déjà fait dans la session | Ce club |
| Un seul club actif | Ce club, sans sélecteur (CAC compris) |
| Aucun club actif mais un club `pending` | Le message d'activation ci-dessus, pas un sélecteur vide |
| Sinon | Sélecteur « Choisir un club », inchangé |

`/premiers-pas` : les premiers pas de S5 (§9). Rouvrir le lien d'un club déjà actif y ramène
aussi, puis au tableau de bord s'ils sont terminés ou reportés.

### 8.2 Lien expiré ou déjà utilisé

GoTrue redirige vers `redirect_to#error=access_denied&error_code=otp_expired&…` (la requête,
donc `?inscription`, est conservée) ; supabase-js laisse l'erreur dans l'URL et garde une session
existante. `src/lib/magicLink.ts` lit `error_code` (fragment, ou requête en PKCE) **au chargement
du module**, avant qu'une redirection du routeur vers `/login` ne perde le fragment. Sans session,
`LoginPage` s'ouvre alors en « Ce lien a expiré » : champ e-mail, **Recevoir un nouveau lien**
(retour `https://admin.feelike.pro/?inscription=<slug>` si le slug est connu, sinon la racine),
erreur retirée du fragment. Le hook `send-auth-email` choisit le gabarit « Gardez votre club » si
le club est encore `pending`.

### 8.3 Revenir sans mot de passe

`LoginPage` propose **Recevoir un lien de connexion** (et « Se connecter avec un mot de passe »
pour revenir) ; le mot de passe et « Mot de passe oublié » sont inchangés. Retour du lien :
l'origine courante.

Tous les envois passent par `requestMagicLink` : `signInWithOtp({ shouldCreateUser: false })`,
le BO reste sur invitation et aucun compte n'est créé. GoTrue refuse une adresse inconnue en
`422` : toute réponse `4xx` (hors `429`) donne le même message neutre que l'envoi réussi
(« Si un compte correspond à cette adresse… »). `429` → « Trop de demandes » ; `5xx` ou réseau
→ réessayer. Aucune adresse n'est journalisée.

Type `Club` du BO : `plan`, `trial_ends_at` (S4) et `created_via` (S5) ajoutés (lecture seule) à
`CLUB_FIELDS`, lu par `ClubContext` et `AdminEntry`, pour S5 et S8.

### 8.4 Tests et recette

`tests/magic-link.test.mjs` : lecture de `error_code`, slug d'inscription, choix du club,
réponse neutre et `shouldCreateUser: false` (y compris un balayage de tous les appels
`signInWithOtp` du dépôt), `LoginPage` en mot de passe, en lien et en lien expiré.
`tests/domains.test.mjs` : routage `?inscription` vers `/premiers-pas`, club unique, message
d'activation, support et multi-club inchangés.

Recette locale : le lien envoyé depuis `localhost` revient sur `localhost`, qui sert le BO du
club de dev, pas le BO central. Pour le parcours complet, faire pointer `admin.feelike.pro` sur
`127.0.0.1` dans `/etc/hosts` et lancer Vite avec
`__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=admin.feelike.pro`.

Aucune opération hors code : pas de migration, pas d'Edge Function. La Redirect URL
`https://admin.feelike.pro/**` (PR13) couvre `?inscription`.

## 9. Premiers pas (S5) — `/premiers-pas`

### 9.1 Qui les voit

`eligibleForFirstSteps` : `plan = trial`, `created_via = self_serve`, rôle `admin`, hors mode
support. `firstStepsPending` : ni terminés ni reportés. `FirstStepsGate`, autour du tableau de bord
seulement, y renvoie tant que les deux sont vrais ; les autres pages restent accessibles (les liens
« à découvrir » y mènent). Un club `internal` ne fait aucune lecture de plus. Hors de ces conditions,
`/premiers-pas` renvoie au tableau de bord : le parcours ne revient pas de lui-même une fois reporté,
la checklist de S8 prend le relais.

### 9.2 Avancement — clé `onboarding` de `club_settings.config`

```json
{ "completed_steps": ["actu"], "skipped_steps": ["equipes"], "postponed_at": "…", "finished_at": "…" }
```

`skipped_steps` (S6) : étapes écartées par « Passer cette étape ». Reportées, pas terminées : la
reprise les saute, le récapitulatif final ne les compte pas, S8 pourra les reproposer. Terminer
une étape la retire de cette liste.

État explicite, jamais déduit des données : une actu supprimée ne rouvre rien. Choisi plutôt
qu'une table dédiée parce que la ligne existe pour chaque club, que la RLS réserve déjà l'écriture
aux admins du club et au super-admin, et qu'il n'y a ainsi ni migration ni droit à poser. Le groupe
est additif (`CLUB_CONFIG_VERSION` inchangée, copie `web/src/lib/clubConfig.ts` synchronisée).

Limites : `config` étant lisible par `anon`, ces dates et identifiants d'étapes le sont aussi (rien
de sensible) ; l'écriture relit puis réécrit la ligne (`updateClubConfigKey`, extrait de
`saveClubConfigGroup`), comme les panneaux de `/admin/site` : deux écritures simultanées peuvent en
perdre une. Une table sera préférable si l'avancement doit un jour être requêté entre clubs (S10).

`site_reviewed` (brief fin d'onboarding, commit 2) : cartes confirmées sur « Votre site en 3
vérifications » (`contact`, `home`, `pricing`), ajoutées par `markSiteReviewed`, jamais retirées ni
présumées : seul « C'est bon » coche une carte (§12.6).

### 9.3 Le cadre et la liste d'étapes

`FIRST_STEPS` (`src/components/firstSteps/steps.ts`) : `id`, `label`, `duration`, `isDone(state)`,
`Component`, `Preview`, `Side`, `recap`, `final`. **Ajouter une étape = une entrée** : le fil
d'Ariane, « Étape X sur N » (l'écran `final` n'est pas compté), la barre, la reprise (première étape
ni terminée ni passée) et le récapitulatif de l'écran final en découlent. `FirstStepsFlow` ne nomme aucune
étape. Depuis S7, `StepProps.goTo(id)` ouvre une autre étape de la liste (lien « Ajouter une
équipe » de l'étape affiches).

Style réel du produit : Manrope, `brandTokens()` de `shared/`. L'aperçu reprend le téléphone du
tunnel (`PhoneFrame` de `SignupPreview`) et lit les actus publiées du club avec la requête de la
PWA : il montre ce que verront les adhérents, y compris « Aucune actualité ». Mobile (< 720 px) :
l'étape d'abord, aperçu derrière « Voir l'aperçu ». « Passer à la saison » : absent jusqu'à S9.

### 9.4 Étape « Première actu »

Titre et texte préremplis, publiés par `saveActu` (`src/lib/actuWrites.ts`), le chemin d'`ActuForm` :
notification comprise, sans Facebook. Une relance après un échec reprend l'actu déjà créée.

Sans photo choisie, `clubPhotoForActu` **copie** `home.hero_image` dans `actu-images` : `SiteConfigPanel`
supprime l'ancienne photo quand on la remplace, et une référence laisserait l'actu avec une image
cassée. La copie part avec l'actu si on la supprime. Copie impossible : l'URL d'origine. Sans photo du
club : actu sans image.

### 9.5 Écran final

`app-<slug>.feelike.pro`, « Copier le lien », QR code réel en SVG (`uqr` : aucune dépendance, 27 Ko
non compressés, chunk de la page uniquement ; écrire l'encodage et sa correction d'erreurs ici
aurait fait plus de code à maintenir pour le même résultat). « Finir l'installation » (« Aller au tableau de bord » jusqu'au 14/11/2026, jugé peu clair) pose
`finished_at` et ouvre le tableau de bord. **Brief fin d'onboarding (01/12/2026, décision 1)** :
l'écran final tient sur **une seule colonne** (`fs-layout-single`, ni téléphone ni grille), avec
**un seul** bouton « Finir l'installation », pleine largeur, sous « **Votre site est déjà en ligne.**
Relisez-le depuis le tableau de bord. » (« en 2 minutes » attend l'écran de vérification, commit 3) ;
le fil d'étapes est centré au-dessus de la carte (`fs-main-final`). Les cartes « à découvrir » (`Discover`, jusque-là à la
place du téléphone, avec un second « Finir l'installation ») ne sont plus rendues : elles
descendront en bas du tableau de bord, une fois la checklist terminée (commit 4 du brief).

### 9.6 Tests et recette

`tests/first-steps.test.mjs` (dans `npm run test:club-signup`) : condition d'affichage, garde,
reprise, étape ajoutée par une entrée, publication par le chemin partagé, image par défaut, relance,
QR code, report et fin. Aucune opération hors code : pas de migration, pas d'Edge Function.

## 10. Vos équipes (S6)

Entrée `equipes` de `FIRST_STEPS`, entre `actu` et `fin` (« Étape 2 sur 2 · 1 minute par équipe »).
Le cadre n'est pas retouché : la reprise qui saute les étapes passées est dans `currentStepIndex`
(`lib/firstSteps.ts`), et l'aperçu se relit à chaque équipe ajoutée par un signal propre à l'étape
(`teamsSignal.ts`), le cadre ne le relançant qu'à la complétion.

### 10.1 Parcours

1. **Lien de la poule** : validé à la frappe par `normalizeTenupPoolUrl` (le lien d'un championnat
   sans poule est refusé avec son message). Aide « Où trouver ce lien ? ». Pas de lien d'exemple.
2. **Lecture**, trois lignes branchées sur les vraies étapes (`role="status"`, `aria-live`) :
   - **saison** (`ensureSeason`) : l'active ; sinon celle de l'année sportive en cours
     (septembre → août, « 2026/2027 » au 07/11/2026), activée si elle existe, créée active sinon ;
   - **compétition** (`prepareCompetition`) : retrouvée **sans lecture** si le club a déjà ce
     championnat dans la saison (même clé que l'index unique : lien sans `?division…`) ; sinon fiche
     lue par `previewTenupCompetition` (1 lecture) puis créée avec les déductions du §10.2. Une
     création qui heurte l'index unique (autre onglet, essai précédent) reprend la ligne existante ;
   - **poule** (`readPool` : `previewTenupPool`, 1 lecture) puis `clubTeamCandidates`.
3. **Confirmation légère** : équipe reconnue, compétition, division, nombre de rencontres
   (journées exemptes exclues). Rien de reconnu, ou plusieurs équipes du club : la liste de la poule
   (boutons radio, équipes déjà importées désactivées), la troisième ligne dit « à choisir ».
4. **« Ajouter l'équipe »** → `team_equipe_create` (numéro = `nextTeamNumber`). L'équipe rejoint la
   liste « nom · genre catégorie · division · N rencontres », le téléphone montre ses rencontres.
5. « Suivant : vos affiches → » termine l'étape ; il est actif dès une équipe dans la saison, y compris
   après rechargement. Au-dessus, « Vos N équipes sont prêtes. » (« Votre équipe est prête. ») depuis
   S7b : « C'est bon pour l'instant », affiché à partir de deux équipes, sonnait comme un pis-aller. **« Passer cette étape »**,
   proposé tant qu'aucune équipe n'existe, écrit `skipped_steps` (§9.2) et passe à la suite.

Échecs, toujours avec le lien conservé : message du serveur tel quel (quota par minute, plafond
d'essai, worker indisponible, calendrier incomplet refusé par `validateTenupPool`). Aperçu expiré
(15 min) à la création : « Relire la poule » relit la seule poule. Équipe déjà importée (même poule
collée deux fois, ou erreur « déjà ajoutée » de la RPC) : « « X » est déjà dans vos équipes ».
Une compétition créée puis une poule en échec n'est pas une erreur visible : elle est reprise au
prochain essai, sans nouvelle lecture du championnat.

Coût : 2 lectures pour une équipe d'un championnat nouveau, 1 pour une autre poule du même.

### 10.2 Déductions (`deduceCompetition`, `teamMatchLabels.ts`)

| Champ | Source | Si échec |
|---|---|---|
| `nom`, `tenup_url` | fiche Ten'Up, lien de la poule normalisé | — |
| `categorie` | `inferCategorie(nom)` | `Seniors` (modifiable dans l'admin) |
| `type` | `inferType` : `jeunes` pour une tranche d'âge jeunes, sinon `adultes` | — |
| `genre` | `inferGenre(nom, type)` : Messieurs/Hommes/Masculin, Dames/Femmes/Féminin, Mixte, Garçons, Filles | demandé en ligne (2 ou 3 boutons selon le type) |
| `format`, `singles_set3_format` | fiche Ten'Up | demandés en ligne (liste des formats ; set classique / super tie-break) |

Le genre ne se déduit **que du nom du championnat** (décision du 07/11/2026) : la poule ne peut se
lire qu'une fois la compétition créée, et le genre est obligatoire pour la créer. Les champs
manquants sont donc demandés **avant** la création de la compétition et la lecture de la poule :
rien n'est créé sans eux. `inferGenre` rend null s'il ne trouve aucun mot, s'il en trouve de deux
genres, ou si le genre ne convient pas au type (« Messieurs » en 17/18 ans).

### 10.3 Plafond d'essai (migration `2026110820_tenup_trial_cap.sql`)

`team_tenup_competition_begin` (appelée aussi par `team_tenup_pool_begin`) compte désormais les
lectures par club (`team_tenup_competition_requests.club_id`) : un club `plan = 'trial'` est limité
à **20 lectures par 24 heures glissantes** (**40** depuis S6b, §10.6), tous comptes confondus, après le quota existant de 3 par
minute et par compte. Message : « Limite de l'essai atteinte : 20 lectures Ten'Up par 24 heures… ».
Une lecture refusée ne compte pas. `internal` (le CAC) et `saison` : aucun changement, pas même un
verrou de plus. Pas de SQLSTATE 40001 (exception par défaut, HTTP 400 par `tenup-sync`).

**Lectures en échec** (migration `2026111320_tenup_failed_reads.sql`, incident du 13/11/2026 : worker
verrouillé, chaque lecture en 502, plafond d'un club neuf épuisé par les relances sans rien lire).
Quand le worker ou l'Edge échoue après le contrôle SQL (réponse en erreur, délai dépassé, réponse
trop volumineuse ou illisible, aperçu de poule impossible à enregistrer), `tenup-sync` marque la
lecture `failed` via `team_tenup_read_failed(actor, club, club_import)`, réservée à `service_role`
(la dernière lecture comptée de ce compte pour ce club, des 2 dernières minutes). Une lecture marquée
sort du quota par minute et du plafond d'essai ; une lecture non marquée (Edge interrompue) reste
comptée. Garde-fou contre les échecs en boucle : compteur à part, aux mêmes valeurs — par compte et
par minute autant d'échecs que de lectures permises (« Ten'Up ne répond pas : trop de lectures en
échec. Réessayez dans une minute. »), et pour un club `trial` 40 échecs par 24 h (« Limite de
l'essai atteinte : 40 lectures Ten'Up en échec par 24 heures… »). Au pire, deux fois le plafond.
Les feuilles de rencontre (`team_tenup_begin`) ont leur propre compteur : non concernées.
Tests : `tests/tenup-failed-reads-sql.test.mjs`, et les tests Edge `tenup-club-edge`, `tenup-pool-edge`,
`competition-tenup-edge`. Mise en service : appliquer la migration, puis redéployer `tenup-sync`.

### 10.4 Aperçu

`EquipesPreview` : `MatchesScreen` (extrait de l'aperçu du tunnel, mêmes classes que
`MatchEquipeCell`) avec les rencontres à venir de la saison active, lues comme la PWA (« à venir » :
ni WO ni confirmée, jusqu'à la fin de son jour). Avant la première équipe : « Vos rencontres
arrivent ici », et la saison qui sera créée.

### 10.5 Tests et recette

`tests/team-onboarding-client.test.mjs` (déductions sur des noms Ten'Up réels, choix de la saison,
enchaînement saison → compétition → poule → équipe, compétition réutilisée, doublon, quota,
plafond, poule invalide, aperçu expiré), `tests/first-steps.test.mjs` (l'étape dans le vrai cadre :
parcours complet, équipe non reconnue, champ manquant, erreurs, report persisté et reprise),
`tests/team-onboarding-sql.test.mjs` (plafond, PGlite : essai partagé entre admins, fenêtre
glissante, refus non compté, `internal` et `saison` non plafonnés). Tous dans `npm run test:club-signup`.

Opération hors code : appliquer `2026110820_tenup_trial_cap.sql` en prod **avant** le merge. Le
worker Ten'Up n'est ni modifié ni redéployé.

### 10.6 Toutes les équipes du club (S6b, brief `SAAS_07b_import_club.md`)

Entrée principale de l'étape depuis le 09/11/2026 : le lien des **rencontres du club** sur Ten'Up
(`/club/<id>/competitions/rencontres` ; `/club/<id>` et `/club/<id>/competitions` sont ramenés à
cette forme). Aide affichée : « Espace club › Les équipes de mon club ». Le lien d'une poule reste en repli, replié sous « Une équipe manque ? ».

Parcours (`ClubImport`, logique `clubImport.ts`) :
1. **Lecture de la page** (1 lecture, `team_tenup_club_begin`) après `ensureSeason`. Le worker
   (`parse-club.mjs`) rend une entrée par équipe du club et par poule : lien de poule, nom du
   championnat, nom Ten'Up exact (`<nom du club> <n>`, à domicile comme à l'extérieur), badges
   niveau / catégorie / genre, dates à venir. Les cartes sans équipe du club ou sans lien de poule
   sont comptées (`skipped`), pas importées.
2. **Choix** : équipes par championnat, toutes cochées, décochables ; celles déjà importées (même
   poule, même nom dans la compétition existante) désactivées. Rien n'est lu avant « Importer ».
   Estimation affichée : une lecture par équipe et par championnat nouveau.
3. **Compétitions** : existante → sans lecture ; sinon fiche lue et déduite (`deduceCompetition`
   avec les badges : **genre du badge** « Femme / Homme / Mixte » d'abord, puis le nom ; catégorie
   du nom, puis du badge « Senior »). Champs encore manquants (format, 3e set, genre) demandés par
   championnat avant toute création. Un championnat illisible n'échoue que pour ses équipes.
4. **Import** : compétitions créées, puis une poule à la fois (le worker n'extrait qu'une page à la fois : en parallèle, 6 lectures sur 7 revenaient en 502 le 11/11/2026) : lecture, équipe de la poule au
   **nom exact** (`poolTeamId`), `team_equipe_create` avec le numéro du nom Ten'Up (« … 2 » → 2,
   aussi pour le lien de poule depuis S6b). Progression par équipe (`aria-live`). « Trop de
   demandes » : réessayé deux fois après 30 s ; worker occupé (« indisponible ») : deux fois après 5 s. Équipe absente de la poule, ou autre échec : listée
   avec son message, « Réessayer les équipes en échec » (les réussies passent « déjà ajoutées »).

Résultats : l'import crée le calendrier, pas les résultats (une feuille de rencontre = une lecture).
Après un import réussi, une note renvoie à `/team-matches` › « Autres actions » › « Synchroniser Ten’Up »
(`TenupBatchSync`, une feuille toutes les 21 s) — décision du 11/11/2026.

Quotas (migration `2026110920_tenup_club_import.sql`, décisions du 09/11/2026) : la lecture de la
page ouvre pour ce compte et ce club une fenêtre de 10 minutes à **15 lectures / minute** (3 sinon) ;
plafond d'essai **40 / 24 h** ; 5 imports de club par compte et par jour. Comptage commun dans
`team_tenup_read_begin`, interne. Depuis le 13/11/2026 (§10.3), seules les lectures réussies comptent :
les relances « indisponible » ne consomment plus le plafond, et une page club en échec rend aussi son
import de club (`p_club_import`). `internal` et `saison` : pas de plafond journalier (inchangé).
Coût du CAC au 09/11/2026 : 1 + 3 championnats + 8 poules = 12 lectures.

Limites connues : la page ne montre que les **rencontres à venir** (une équipe dont la phase est
finie n'apparaît pas) et 30 cartes ont été vues sans pagination visible (une limite côté Ten'Up
n'est pas exclue) : le lien de poule couvre ces cas.

Tests : `tests/tenup-club-worker.test.mjs` (fixture réelle `tests/fixtures/tenup-club.html`,
extrait de 7 cartes), `tests/tenup-club-edge.test.mjs`, `tests/tenup-club-import-sql.test.mjs`,
`tests/team-onboarding-client.test.mjs` et `tests/first-steps.test.mjs` (parcours dans le cadre).

Opérations avant le merge : appliquer la migration, déployer l'Edge `tenup-sync`, redéployer le
worker Ten'Up (`kind: 'club'`). Sans le worker à jour, la lecture de la page échoue avec un message
renvoyant au lien de poule, qui reste fonctionnel.

## 11. Vos affiches (S7, brief `SAAS_08_S7_affiches.md`)

Entrée `affiches` de `FIRST_STEPS`, entre `equipes` et `fin` (« Étape 3 sur 3 · 1 minute »). Le
fondateur génère la vraie affiche des rencontres (`TeamMatchImagePreview`, rendu inchangé) sans
avoir fourni de fond, puis la télécharge.

### 11.1 Fond « Aux couleurs du club » (décision 1 du 13/11/2026)

Un club neuf n'a aucun fond, et la génération est refusée sans fond (règle PR7, `postersSchema`).
Plutôt qu'un rendu spécial sans fond, l'étape **crée un vrai fond** et l'enregistre comme les
autres :

- **Dessin** (`lib/clubPosterBackground.ts`, canvas 1414 × 2000, PNG) : en-tête de 0 à 245 px
  sur `--brand-fill` (pastille blanche avec le logo, sinon initiales cerclées ; « Les rencontres
  du week-end » ; nom du club, réduit puis coupé s'il est long ; filet), texte en
  `--brand-foreground` (≥ 4,5:1, tokens `brandTokens` de `shared/`). En dessous, aucun texte :
  dégradé de `--brand-fill` vers la même teinte à 78 % de luminosité, lignes d'un court de double
  à 9 % d'opacité, pour que le fond ne soit pas un aplat. Zones libres : cartes de 245 à 1720 px
  (marges de 60 px), partenaires à partir de 1760 px. Logo chargé en CORS ; illisible → initiales.
- **Enregistrement** (`lib/defaultPosterBackground.ts`) : téléversé par `uploadConfigImage` (même
  bucket et même dossier `content-images/<club_id>/config/` que « Configuration du site ›
  Affiches »), inscrit dans `posters.team_match_backgrounds` sous le nom « Aux couleurs du club ».
  Le club le garde, le supprime ou en ajoute d'autres depuis cet écran.
- **Quand** : à chaque entrée dans l'étape, mais **seulement si la liste est vide** (relue en
  base, puis relue dans l'écriture : un fond ajouté entre-temps l'emporte et l'image en trop est
  supprimée), **jamais pour un club `internal`**. Recharger ou revenir à l'étape ne crée donc pas
  de second fond ; un club qui l'a supprimé et revient à l'étape en reçoit un nouveau, la liste
  étant de nouveau vide. Appels simultanés dans un onglet : une seule promesse par club.
- Clubs existants sans fond : rien d'automatique (décision 3) ; S8 pourra proposer le générateur.

### 11.2 Parcours

> Depuis W1 (§11.4), la story vidéo est en vedette et l'affiche passe en action secondaire : les
> points 1 à 4 ci-dessous décrivent le parcours S7/S7b d'origine ; sélection et fond restent les
> mêmes, repliés sous « Modifier ».

1. **Rencontres à annoncer** : la sélection de `PosterPanel`, extraite dans
   `teamMatches/poster/posterSelection.ts` (semaine courante présélectionnée, 8 au plus, semaine
   suivante puis « Plus tard », « Tout prendre »), saison retenue par `useTeamSaisons`, rencontres
   lues par `useTeamSeasonGrid`. Carte : « Hommes Seniors 1 · vs adversaire / date · au club ».
2. **Fond de l'affiche** : « Couleurs du club » sélectionné ; les autres fonds du club, s'il en a,
   par leur nom. Pas de « Votre propre fond » (décision 2). Échec de préparation : message et
   « Réessayer » ; sans fond, « Générer l'affiche » reste désactivé.
3. **« Générer l'affiche »** : `exportPosterJpeg` (export de `PosterPanel`) sur le nœud hors
   viewport, partenaires tirés comme dans le panneau. L'étape est **terminée** dès l'affiche
   générée (décision 4). Toute nouvelle coche ou un autre fond invalide l'affiche.
4. **Après génération** : « Télécharger » (`affiche-rencontres-<samedi>.jpg`), « Télécharger la vidéo
   (story) » (`story-rencontres-<samedi>.mp4`, 1080 × 1920, progression et « Annuler » ; moteur
   `useRencontresVideo` partagé avec `/medias`, pas de publication Facebook) et « Terminer → ». Depuis
   S7b, les boutons de génération et de téléchargement sont dans une **barre collée en bas de l'écran**
   (`.fs-sticky`) : avec 7 rencontres cochées, « Télécharger » tombait hors écran.
   Pas de « Publier en actu » : retiré à la recette du 13/11/2026, jugé peu utile dans les
   premiers pas (le brief et la maquette le proposaient).
5. Sans équipe : « Ajoutez d'abord une équipe », bouton vers l'étape équipes, « Passer cette
   étape ». Équipes sans rencontre à venir : message, « Passer cette étape ». Le report passe par
   `skipFirstStep` (§9.2). Récapitulatif final : « Affiche du week-end prête / à générer ».

Aperçu (`AffichesPreview`) : l'affiche réelle, mise à l'échelle de sa boîte (440 px,
pleine largeur sur mobile), à la place du téléphone ; sans rencontre cochée, l'onglet Actu. Étape
et aperçu partagent leur état par
`posterSignal.ts`, comme `teamsSignal.ts` en S6.

Correctifs du rendu en S7b (libellé sans répétition, pastille d'heure entière, cartes jusqu'en bas sans
partenaires) : `TEAM_MATCHES.md` § PosterPanel. Restent à décider (brief S7b §4) : regrouper les
rencontres par jour, et l'heure par défaut 9 h que Ten'Up ne fournit pas.

Limite connue (rendu `TeamMatchImagePreview`) : sur une couleur claire (`#e8c547`), le
jour, l'heure et « Au club » des cartes sont écrits dans la couleur du club et peu lisibles.

### 11.3 Tests et recette

`tests/first-steps.test.mjs` (`npm run test:club-signup`) : dessin du fond (dimensions, couleur,
contraste du titre ≥ 4,5:1 pour `#e8c547`, `#3a9a5c`, `#1d3f8f`, texte limité à l'en-tête, logo ou
initiales, pas un aplat), idempotence de la création (appels simultanés, liste non vide, `internal`,
fond ajouté entre-temps, échec), sélection partagée avec `PosterPanel`, parcours complet dans le
cadre (création, aperçu, génération = complétion, téléchargement, affiche invalidée par une nouvelle coche, rechargement sans
second fond), états sans équipe et sans rencontre, report persisté, échec du fond et relance.
Contrôle visuel fait sur 1, 4 et 8 rencontres, avec et sans partenaires, avec et sans logo, pour
les trois couleurs, en desktop et à 390 px.

Aucune opération hors code : pas de migration, pas d'Edge Function. Le bucket `content-images` et
ses policies (`20260822_config_storage_tenant.sql`) servent déjà aux fonds.

### 11.4 La story vidéo en vedette (W1, brief `SAAS_11_onboarding_tenup` §13.2)

Recette du 19/11/2026 : la vidéo d'abord, l'affiche ensuite. Maquettes `wow/05a` à `05d` (sans la
carte QR de `05d` : W1b abandonné).

- **Aperçu animé** (`StoryPlayer`) : `template.render` (modèle des rencontres) en temps réel dans un canvas, la
  fonction de l'export (ce qu'on voit est ce qu'on publie), **sans aucun encodage**. Démarre seul,
  muet, en boucle, avec la sélection de `posterSelection.ts` déjà faite (semaine courante). Bouton
  Pause/Lire (vrai bouton, clavier, WCAG 2.2.2), pastille « Aperçu », barre de lecture. Aucun
  contrôle de son (il n'y a pas de piste audio). `prefers-reduced-motion` : image fixe de l'écran
  final (`tl.end + 2,5 s` : logo, « Venez nous encourager ! ») et bouton Lire.
- **Style de la vidéo** (02/12/2026) : sous le lecteur, les 4 modèles de rencontres de la bibliothèque
  (`VideoTemplatePicker`, vignettes dessinées sur les rencontres cochées), présélection sur le défaut
  du club ; le modèle retenu à la création de la vidéo devient le défaut du club (`useTemplateChoice`,
  cf. `VIDEO_TEMPLATES.md` §4 et §6). Un changement de modèle relance l'aperçu ; `video_previewed`
  n'est compté qu'une fois.
- **Place** : dans l'étape jusqu'à 860 px (`05a`) ; au-delà, dans le panneau de droite (`05d`) par
  un portail vers l'emplacement que pose `AffichesPreview` (`setStorySlot` / `useStorySlot`,
  `posterSignal.ts`). Sur petit écran, « Voir l'aperçu » montre l'affiche.
- **Étape terminée après 3 s d'aperçu** affiché onglet visible (pause comprise), sans attendre
  l'encodage (décision 1 du §13.5) ; l'affiche téléchargée la termine aussi.
- **Encodage au clic seulement**, à **4 Mb/s** (`SHARE_BITRATE` ; `/medias` reste à 8 Mb/s) :
  aperçu figé, anneau en %, « On prépare votre vidéo… Encore N secondes environ. Restez sur cette
  page. » (estimation d'après le rythme mesuré, ~1 s par seconde de vidéo avant), « Annuler » à la
  place de « Modifier ». Le worker continue onglet caché.
- **Partage** (`storyShare.ts`) : écran tactile (`pointer: coarse`) dont `navigator.canShare({ files })`
  accepte un MP4 → « Partager la vidéo » → `navigator.share({ files })`. Si l'encodage a fait
  perdre le geste (`NotAllowedError`), l'écran « Votre vidéo est prête. » garde « Partager la
  vidéo » : un toucher suffit, sans réencoder. Feuille fermée (`AbortError`) : rien. Ailleurs
  (ordinateur) : « Télécharger la vidéo · MP4 », téléchargement seul, pas de QR ni de dépôt du MP4
  (décision 2). Prête : « Télécharger · MP4, N Mo ». Une nouvelle coche invalide la vidéo.
- **Plus de 30 s** (`shareableStory`) : seulement la 1ʳᵉ partie de `buildRencontresStoryParts`,
  avec « · 1/2 » au surtitre comme dans `/medias`, et la note « Vos rencontres font N s de vidéo :
  on partage la 1ʳᵉ partie (M s). La suite est dans Médias. » L'aperçu montre cette partie.
- **Sans encodeur** (`encoderOk === false`) : l'aperçu reste, le bouton devient « Télécharger
  l'affiche », note « Ce navigateur ne sait pas créer la vidéo ».
- **Affiche** : « Télécharger l'affiche (image) », un clic (`exportPosterJpeg` puis
  téléchargement direct), `poster_generated`. Le fond « Aux couleurs du club » est toujours créé à
  l'entrée ; la vidéo n'en dépend pas (échec du fond : l'affiche est désactivée, la vidéo non).
- **Musique** : aucune en V1. `encodeAnimation` garde le conteneur MP4 / `mp4-muxer`, qui accepte
  une piste `audio` à côté de la vidéo : rien ne ferme la porte (décision 6).
- Barre d'actions collée en bas (`.fs-sticky`) seulement liste ouverte : fermée, elle masquait le
  bas de l'aperçu à 390 px.

Mesures (banc local, Chrome du Mac de dev, worker, 4 Mb/s) : 3 rencontres → 14 s de vidéo,
**7,3 Mo**, encodée en 4,7 / 3,5 / 3,5 s (**médiane 3,5 s**) ; 8 rencontres → 1ʳᵉ partie de 25 s,
12,5 Mo, 6,3 s. Android réel non mesuré.

Tests : `first-steps` (aperçu sans encodage, 3 s = étape faite, débit 4 Mb/s, téléchargement,
partage simulé avec geste perdu / annulation / échec, `prefers-reduced-motion`, sans encodeur,
échec d'encodage, sans rencontre), `rencontres-animation` (`shareableStory`, débit transmis à
l'encodeur, 8 Mb/s par défaut), `onboarding-events-sql` (événements `video_*`).

## 12. Tableau de bord (S8, brief `SAAS_09_S8_tableau_de_bord.md`)

En tête du tableau de bord (`AppHomePage`), `components/dashboard/ClubSetup.tsx` : le bandeau
d'essai puis la carte « Pour finir d'installer le club ». Les sections de cartes ne changent pas.
Règles pures dans `lib/dashboardChecklist.ts`.

### 12.1 Qui le voit

`eligibleForChecklist` : `created_via = self_serve`, `plan` ≠ `internal` (essai et abonnés), rôle
`admin`, hors mode support. Sinon rien, et **aucune lecture de plus** (le CAC, un membre, le
support). Rien ne s'affiche avant la première lecture de la config (sinon le site paraîtrait vide).
Les premiers pas en cours gardent la priorité : `FirstStepsGate` y renvoie toujours (S5).

### 12.2 Bandeau d'essai

`plan = trial` seulement. Jours restants en **jours calendaires de Paris** (`trialDaysLeft`,
`lib/firstSteps.ts`, partagé avec la pastille des premiers pas) : « Essai · N jours restants »,
accent (ambre) à J-7 et au-delà, « Votre essai se termine aujourd'hui » à J0, « Essai terminé »
ensuite. Pas de bouton tant que S9 n'existe pas (décision 5). La pastille des premiers pas dit
« Essai · dernier jour » à J0.

### 12.3 La checklist

| Élément | Fait quand… | Action |
|---|---|---|
| Compléter votre site, puis l'ouvrir à Google | `clubs.site_published` (un site complet mais fermé n'est **pas** fait) ; détail « N éléments à ajouter » (`siteCompletion` : manques de `siteGaps` + éléments attractifs absents) ou « Prêt à ouvrir à Google », précédé de « Prérempli depuis Ten’Up · » quand le club est relié à Ten'Up ou que la proposition a été appliquée d'office (`onboarding.tenup_applied_at`) | « Compléter » → `/admin/site/verification` (§12.6). Le tableau de bord n'ouvre rien à Google lui-même. |
| Inviter votre bureau | un **autre admin**, ou une invitation pas encore acceptée (`club-members`, statut `pending`) | → `/admin/members` |
| Partager l'app aux adhérents | `onboarding.app_shared_at` | Fenêtre (chunk à part) : QR code et copie de l'écran final (`QrCode`, `useCopy`), message prêt à coller ; l'ouvrir pose la date |
| Votre première actu / Vos équipes / Votre affiche | étape dans `completed_steps` | « Reprendre » → `/premiers-pas?etape=<id>` |
| Choisir un mot de passe (facultatif) | `user_metadata.password_set` | Fenêtre : nouveau + confirmation, ≥ 6 caractères ; `updateUser({ password, data: { password_set: true } })` |

- **Bureau** : le brief disait « un autre membre ». Un adhérent inscrit depuis l'app est un membre
  actif : il aurait coché l'élément sans que le bureau soit invité. D'où « autre admin ou
  invitation en cours ».
- **Étapes des premiers pas** : affichées si le parcours a été quitté (`postponed_at` ou
  `finished_at`) sans les terminer — passées (`skipped_steps`) ou jamais atteintes. Terminée
  depuis la checklist, une étape est notée dans **`onboarding.resumed_steps`** par
  `completeFirstStep` (parcours déjà quitté) : elle reste dans la liste, cochée. `FirstStepsPage`
  accepte `?etape=<id>` pour une étape reportée non terminée, même parcours quitté, et
  `FirstStepsFlow` y démarre (`initialStepId`) ; sinon, retour au tableau de bord.
- **Mot de passe** : seulement pour un compte né du tunnel (`app_metadata.created_via =
  club_signup`, S2) ; un compte invité a choisi le sien à l'activation. Hors compteur, il ne
  retient pas la carte. GoTrue peut exiger une connexion récente (`reauthentication_needed`) :
  message « reconnectez-vous avec un nouveau lien ».
- **Compteur** « N / M » (`aria-live`), barre, premier élément à faire mis en avant. Carte
  repliable (préférence `localStorage` `feelike_checklist_collapsed:<club>`), **retirée quand tout
  est fait hors facultatif** ; le bandeau d'essai reste.
- **Brief fin d'onboarding, commit 3 (D2)** : 4 lignes dans le cas nominal (partager, relire puis
  ouvrir, inviter le bureau, mot de passe facultatif), compteur « x / 3 ». Les lignes « Compléter
  votre site » et « Ouvrir votre site à Google » sont fusionnées ; les rappels facultatifs du mot du
  président·e, des partenaires et des chiffres clés et le lien « Ajouter votre propre fond
  d'affiche » sont retirés (les extras ne vivent plus que dans « Pour aller plus loin » de §12.6).
  `checklistComplete` est inchangé : la carte disparaît quand les lignes comptées sont faites, mot
  de passe fait ou non ; une étape de premiers pas reportée revient toujours en ligne de plus.

Groupe `onboarding` (additif, `.catch`, copie de la vitrine synchronisée) : `resumed_steps`,
`app_shared_at` en plus de §9.2.

### 12.4 Ouvrir / refermer à Google

Le site d'un club self-serve est **en ligne dès l'inscription**, en `noindex` : « publier » n'ouvre
que l'indexation. Depuis le brief fin d'onboarding (01/12/2026), l'écran le dit : « Ouvrir à
Google » / « Refermer à Google », statuts « Visible par lien · pas encore sur Google » / « Visible
sur Google ». Aucune `window.confirm` ni fenêtre : l'action est réversible, la phrase « Votre site
apparaîtra dans les résultats de recherche. Vous pourrez le refermer à tout moment. » suffit.

- **RPC** `club_set_site_published(p_club, p_published)` (migration
  `2026111401_club_site_publish.sql`), `SECURITY DEFINER` : admin d'un club `active` ou
  super-admin, `42501` sinon, `P0002` si le club n'existe pas ; `EXECUTE` à `authenticated`
  seulement ; ne touche ni `plan` ni `status` ; pas de SQLSTATE 40001. `authenticated` ne peut
  toujours pas écrire la colonne directement.
- **`/admin/site`** (`SitePublication`, clubs self-serve seulement) : le statut, ce qui manque
  (en liens, `SiteGapLinks`), « Voir mon site ↗ » (`<slug>.feelike.pro`, `clubSiteHost`), et
  **Refermer à Google** ou **Ouvrir à Google** (absent tant que le site est incomplet). Les deux
  écrans relisent `clubs.site_published` à leur montage (`useSitePublication`).
- **Trois états** (`lib/siteIndexing.ts`, partagé avec la checklist) : « Visible par lien · pas encore
  sur Google » (non ouvert), « Visible sur Google » (ouvert, complet, référencement actif), « Ouvert à
  Google · pas encore visible » (ouvert, mais manques ou `search_indexing` faux). Référencement
  coupé : même avertissement (`indexingWarning`) au hub et dans la checklist, sans la promesse
  « apparaîtra dans les résultats ». Le bouton n'est jamais désactivé (`aria-busy` + garde du double
  clic) : il garde le focus ; dans la checklist, le focus passe à l'action suivante. Les manques sont
  une phrase dès `sm`, une liste de liens de 44 px en dessous (`SiteGapLinks`). Le bandeau de fin
  d'import Ten'Up n'a plus de bouton relais : le seul « Ouvrir à Google » est dans ce bloc.
- **⬤** : dans les panneaux, il ne marque plus que ce qu'exige `siteGaps` (adresse, téléphone,
  e-mail ; la saison sur l'écran Tarifs : `isIndexingField`). Téléphone OU e-mail : dès que l'un est
  rempli, aucun des deux n'est marqué. Le ⬤ est masqué aux lecteurs d'écran, remplacé par « (attendu
  pour ouvrir le site à Google) ». L'écran Accueil, sans ⬤ possible (« au moins un »), dit « Un titre
  ou un paragraphe suffit pour ouvrir l'accueil. » tant que ce manque existe. Légende « attendu pour ouvrir le site
  à Google ». Dans une entrée de liste, où il bloque, il reste affiché.
- **Règle partagée** : `shared/siteReadiness.mjs` (`hasContent`, `siteGaps`,
  `isReadyForIndexing`), extrait de `web/src/lib/site.ts` sans changer la règle ; la vitrine la
  réexporte. Publier un site incomplet reste sans effet (double condition de `render.tsx`), et
  `settings.search_indexing = false` le garde hors index : la checklist le signale sous « Ouvrir à Google ».
- **Vitrine** : rien à changer. En-tête `X-Robots-Tag`, balise `robots`, `sitemap.xml` et
  `robots.txt` suivent `ready = isReadyForIndexing && site_published` (réponses `no-store` :
  effet immédiat). Couvert par `web/tests/seo.test.mjs` (publié / non publié).

### 12.5 Tests et recette

`tests/dashboard-checklist.test.mjs` : règle partagée et ce qui manque, visibilité (CAC sans
lecture de plus, membre), bandeau (jours de Paris, J-7, J0, terminé), états et compteur, étapes
reportées et reprises, parcours réel du tableau de bord (liens, repli, partage, publication et
erreur, mot de passe), reprise par `?etape`. `tests/club-site-publish-sql.test.mjs` (PGlite) :
admin, super-admin, refus d'un membre, d'un autre club, d'un club suspendu et d'`anon`, écriture
directe toujours refusée. Les deux dans `npm run test:club-signup`.

Recette locale : `/etc/hosts` (`admin.feelike.pro` → `127.0.0.1`) et
`__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=admin.feelike.pro` (§8.4). Rendu contrôlé en desktop et à
390 px.

Mise en service : appliquer `2026111401_club_site_publish.sql` en prod **avant** le merge (sans
elle, « Publier » échoue avec un message ; le reste de la carte fonctionne). Pas d'Edge Function,
pas de variable.

### 12.6 Compléter votre site — `/admin/site/verification`

Brief `SITE_AUTO_TENUP.md`, PR B (02/12/2026), à la place de « Votre site en 3 vérifications » (fin
d'onboarding, commit 2). Ten'Up étant appliqué d'office (§13.6), plus rien n'est à confirmer. Route
`adminOnly`, sans entrée dans la barre latérale ; un club non self-serve est renvoyé vers
`/admin/site`. Accès : lien de `SitePublication` tant que le site est fermé, ligne « Compléter votre
site » de l'écran « Votre app est prête », ligne de la checklist (« Compléter »).

- **Contenu** : titre « Compléter votre site », bandeau `<slug>.feelike.pro · pas encore sur Google`
  + « Voir mon site ↗ » ; « Prérempli depuis Ten’Up… » si `onboarding.tenup_applied_at` ; « Ten’Up a
  des informations pour votre site. Les relire » (→ `/admin/site`) si une proposition attend encore
  (club d'avant la PR A).
- **Indispensable avant Google** (encadré ambre, seulement s'il manque quelque chose) : les manques de
  `siteGaps` en liens (`SiteGapLinks withReturn`).
- **Pour un site attractif** (`attractiveItems`, `lib/siteCompletion.ts`), « n sur 5 », dans l'ordre :
  photo d'accueil (`home.hero_image`), mot du président·e, chiffres clés, partenaires, réseaux
  sociaux (Facebook ou Instagram). Ligne à faire : détail + « Ajouter » (bouton principal) ; faite :
  ✓ + « Modifier ».
- **Retour** : chaque lien porte `?retour=site` (`withReturn`). `SiteGroupPage` et `SiteConfigPage`
  affichent alors, collé en haut, « ← Revenir à « Compléter votre site » » (`SiteReturnLink`). Pas de
  redirection automatique après l'enregistrement : la page Partenaires s'enregistre plusieurs fois.
- **Ouvrir mon site à Google** : `aria-disabled` tant que `siteGaps` n'est pas vide (plus de condition
  de cartes confirmées). Au clic seulement : `club_set_site_published(true)`, puis « Votre site est
  ouvert à Google » (focus sur ce titre), « Voir mon site ↗ », « Copier le lien », « Retour au
  tableau de bord ». Un site déjà ouvert affiche directement cet état.
- **Aucune écriture de config** sur cet écran. `onboarding.site_reviewed` n'est plus écrit (gardé
  dans le schéma pour les données existantes) ; `markSiteReviewed`, `SITE_REVIEW_CARDS`, `reviewPart`
  et `lib/siteExtras.ts` sont retirés.
- **Tests** : `tests/site-verification.test.mjs` (ordre et liens de retour, ouverture en un clic dès
  l'indispensable, manques en liens, éléments faits, Ten'Up, lien de retour), `tests/dashboard-checklist.test.mjs`,
  `tests/tenup-site-import.test.mjs` (`attractiveItems`).

## 13. Remplir le site depuis Ten'Up (S8b, brief `SAAS_10_S8b_site_depuis_tenup.md`)

« Compléter votre site » (§12.3) devient une relecture : `/admin/site` propose, en tête, le site
prérempli depuis la page publique du club sur Ten'Up. Décisions du 14/11/2026 : entrée unique
`/admin/site` ; tout coché par défaut sauf anomalies ; lecture hors plafond d'essai, une par club et
par 24 h ; identifiant Ten'Up gardé dès l'import des équipes ; titre d'accueil par défaut ; rien
pour un club `internal`. Deux arbitrages complémentaires du même jour : la lecture en tâche de fond
part **à la fin de l'import des équipes**, pas dès la lecture de la page du club (le worker ne lit
qu'une page à la fois : elle aurait fait échouer les poules) ; une lecture **en échec ne compte
pas** dans la limite de 24 h, mais 3 échecs par club et par 24 h bloquent.

### 13.1 Lecture (worker, Edge `tenup-site`)

- **Worker** `kind: 'club-profile'`, URL `https://tenup.fft.fr/club/<id>` seulement. Une session
  Chromium, quatre pages : « Le club » (obligatoire), `/equipe`, `/offres`, la première
  installation. Une sous-page en échec est marquée `failed`, les autres restent lues.
  Détails et relevé : `services/tenup-worker/README.md` › Profil du club.
- **Ce qui est lu** : JSON-LD `SportsActivityLocation` (adresse, téléphone, e-mail, logo, bandeau,
  sports) — plus fiable que le texte de l'en-tête, où rue, code postal et ville sont collés —,
  liens Facebook / Instagram de l'en-tête, **équipe dirigeante** (ni enseignants ni bénévoles),
  offres (type, titre, année « (2027) », description, prix « Tarif unique à » / « À partir de » ;
  la condition « À partir de 18 ans » n'est pas un prix), terrains par sport et surface.
- **Edge `tenup-site`** : `{ club_id, url }` (lien collé, tout onglet ramené à la racine, autre
  hôte refusé) ou `{ club_id, background: true }` (identifiant enregistré, réponse 202, lecture
  dans `EdgeRuntime.waitUntil`). Contrôle SQL `club_tenup_site_begin` avec le JWT de l'admin, puis
  worker, `validateTenupClubProfile`, copie du logo et du bandeau dans
  `content-images/<club>/config/` (hôte `cmsclub.fft.fr` seulement, signature PNG / JPEG / WebP,
  ≤ 5 Mo ; non recompressées : Ten'Up les sert déjà en WebP de 8 à 75 Ko), proposition écrite par
  la clé service. Les images de la proposition précédente non enregistrée sont supprimées. Une
  image illisible est signalée (`image_errors`), le reste de la lecture est gardé. Aucune écriture
  dans `club_settings`, aucun journal du contenu lu.
- **Déclencheurs** : `tenup-sync` enregistre `clubs.tenup_club_id` à la réussite de la page club
  (S6b ; tous les clubs depuis le 25/11/2026, le profil restant jamais lu pour un club `internal`) ; `ClubImport` appelle `startTenupSiteBackground` une fois la dernière poule importée
  (réussie ou non), sans attendre ni afficher d'erreur. La lecture au premier plan enregistre aussi
  l'identifiant à sa réussite.

### 13.2 Données (migration `2026111402_tenup_site_profile.sql`)

| Objet | Rôle |
|---|---|
| `clubs.tenup_club_id` | Identifiant Ten'Up (`^[0-9]{1,12}$`), écrit par le service role seulement (`authenticated` n'a que `UPDATE (status)` sur `clubs`). Lisible comme le reste de `clubs` : donnée publique de Ten'Up. |
| `club_tenup_site_reads` | Compteur à part (hors `team_tenup_competition_requests`, donc hors plafond d'essai) : `running` / `done` / `failed`, `background`. Aucun accès navigateur. Purge à 2 jours. |
| `club_tenup_site_proposals` | Une proposition par club (`payload`, `images`, `status` `ready` / `consumed`, `read_at`). `SELECT` aux admins du club (et au super-admin) ; écriture service role. Gardée jusqu'à l'enregistrement ou la lecture suivante. |
| `club_tenup_site_begin(club, tenup_id, background)` | Admin d'un club actif ou super-admin (`42501`) ; refus pour `internal`. Une lecture réussie — ou en cours depuis moins de 2 min — par 24 h (« Nouvelle lecture possible le JJ/MM à HHhMM ») ; 3 échecs par 24 h (une lecture restée `running` plus de 2 min compte comme échec). En tâche de fond, ces refus rendent `{started: false, reason}` (`no_id`, `recent`, `failures`) au lieu d'une erreur. Verrou consultatif par club. |
| `club_tenup_site_state(club)` | `{available, tenup_club_id, running, next_read_at, failures}` ; `{available: false}` pour `internal`. |
| `club_tenup_site_consume(club)` | Proposition `ready` → `consumed`. |

Jamais de SQLSTATE 40001 (exceptions par défaut, `42501` pour les droits).

### 13.3 Relecture (`TenupSiteImport`, règles `lib/tenupSiteImport.ts`)

- **Entrée** : bandeau « Votre site a été prérempli depuis Ten'Up — relisez et enregistrez » quand
  une proposition attend ; « Lecture de votre club sur Ten'Up en cours… » (état relu toutes les
  8 s) ; sinon « Remplir depuis Ten'Up », lien à coller, aide « Où trouver ce lien ? ». « Relire
  depuis Ten'Up » reste proposé, ou la date de la prochaine lecture possible. Le CAC ne voit rien
  et ne fait aucun appel.
- **Cartes** Identité, Contact, Réseaux, Accueil, Le club, Infrastructures, Tarifs ; une case par
  valeur (libellée, `aria-describedby` vers l'avertissement), compteur « Enregistrer (N) ».
  Une valeur identique à l'actuelle n'est pas proposée (casse et format du téléphone ignorés).
- **Décoché et « à vérifier »** : valeur déjà saisie et différente (« actuel : … → Ten'Up : … »),
  prix manquant, prix ≤ 1 € ou ligne « Réduction », type `Produit`, image illisible (ligne non
  cochable).
- **Mise en forme** : ville et noms en capitales → « Moissac », « Zoé Michel » ; téléphone
  « 06 29 33 46 04 » ; titre d'accueil « Bienvenue au <nom du tunnel> », modifiable, proposé
  seulement si le titre est vide ; le nom du club n'est jamais touché.
- **Bureau** : la personne dont une fonction est exactement « Président(e) » → `club.president`
  (nom, fonction) ; les autres → `club.board` (fonctions jointes par « · »). Note : « Ces noms
  seront publiés sur votre site. »
- **Terrains** : une entrée par sport et surface — `count` « 5 », `label` « Tennis », `detail`
  « Résine · dont 2 couverts ».
- **Tarifs** : `Adhésion` → `membership`, sauf libellé de cours (`cours`, `mini-tennis`, `école`,
  `stage`) → `lessons` ; `Enseignement (cours)` → `lessons` ; `Carnet de tickets` → `other_fees`
  (« 60 € ») ; `Produit` → `other_fees`, décoché ; autres types (animations) ignorés. « À partir
  de X » → `price = X`, `subtitle = « à partir de »` (autres frais : « à partir de X € »). Le prix
  Ten'Up est importé tel quel (Moissac : part club sans licence), la description reste visible ;
  nom et prix se corrigent sur place (« 150,50 » accepté). Saison : année la plus récente entre
  parenthèses (« (2027) » → « 2026/2027 »), à défaut la saison sportive en cours.
- **Listes jamais remplacées** : les lignes cochées s'ajoutent aux listes existantes ; une ligne
  dont le nom existe déjà (bureau, tarifs) ou le détail (terrains) n'est pas proposée.
- **Enregistrer** : `applyReview` → `saveClubConfigGroup` par groupe touché (validation du schéma,
  `UPDATE` d'une clé racine), puis suppression des images remplacées et des images de la
  proposition non retenues, `club_tenup_site_consume`, relecture de la config et remontage des
  panneaux. Message « N champs remplis depuis Ten'Up », et si `siteGaps` est vide, renvoi vers
  « Ouvrir à Google ». Un groupe refusé est listé, les autres restent écrits. « Plus tard » garde
  la proposition.

### 13.4 Tests et recette

`tests/tenup-site-worker.test.mjs` (parseur sur les pages réelles des clubs 60820110, 57950125 et
60310304 relevées le 14/11/2026 — scripts retirés sauf JSON-LD, noms des personnes remplacés —,
lecture des quatre pages dans Chromium avec une page en échec, URL, validation),
`tests/tenup-site-edge.test.mjs` (contrôle SQL avant lecture, images copiées et contrôlées,
aucune URL Ten'Up dans la proposition, échec marqué, tâche de fond), `tests/tenup-site-sql.test.mjs`
(PGlite : 24 h, lecture en cours, échecs, tâche de fond silencieuse, `internal`, droits, RLS de la
proposition), `tests/tenup-site-import.test.mjs` (mapping Moissac, pas d'écrasement, écriture
validée et site complet, parcours réel de `/admin/site`), `tests/first-steps.test.mjs` (lecture en
tâche de fond après la dernière poule), `tests/tenup-club-edge.test.mjs` (identifiant enregistré).
Lecture réelle vérifiée en local sur les trois clubs (2,4 à 3,2 s). Rendu contrôlé en desktop et à
390 px (aucun défilement horizontal ; une URL longue se coupe), navigation au clavier.

Mise en service, **avant le merge**, dans cet ordre : appliquer `2026111402_tenup_site_profile.sql` ;
redéployer le worker Ten'Up (`kind: 'club-profile'`) ; déployer l'Edge `tenup-site` (nouvelle,
mêmes secrets que `tenup-sync`) puis redéployer `tenup-sync`. Recette prod : un club d'essai importe
ses équipes depuis sa page Ten'Up → proposition prête sur `/admin/site` sans action ; relecture,
enregistrement, checklist « Compléter votre site » cochée ; seconde lecture refusée dans les 24 h ;
lien collé sur un autre club de test ; rien pour le CAC.

Limites connues : une seule installation lue (Ermont en a deux) ; la présentation du club publiée
par certains clubs (Ermont), l'équipe pédagogique, les horaires et la galerie ne sont pas repris ;
« Loisir enfant » ou « Perf enfant » (type Adhésion, cours dans la seule description) restent en
adhésion seule.

### 13.5 S8b-bis — retours de recette (14/11/2026, brief `SAAS_10c_S8b_ameliorations.md`)

- **Terrains regroupés** (`courtGroups`) : le tennis en « Courts extérieurs » et « Courts couverts »
  (nombre total, surfaces en détail), chaque autre sport en une carte (« Terrains de padel »). Les
  entrées existantes sont reconnues à leur libellé. Corrige le padel écarté : l'ancienne clé de
  dédoublonnage était le détail, et « Gazon synthétique » existait déjà côté tennis.
- **Photo de l'installation** : le worker lit la photo de la page installation
  (`club.installation_image`) ; l'Edge la copie **deux fois** (`tenup-installation` pour la page
  Infrastructures, `tenup-installation-accueil` pour l'accueil), car un panneau supprime les images
  qu'il n'utilise plus et un fichier partagé serait effacé par l'autre. Posée sur la première carte.
- **Accueil** : `home.infra_teaser` reprend les mêmes groupes (trois cartes au plus, existantes
  comprises) ; bandeau d'appel final proposé s'il est entièrement vide, texte du site du CAC
  (`DEFAULT_HOME_CTA` : « Rejoignez notre club » / « Une question, une envie d'essayer, nouer un
  partenariat ? Écrivez-nous, on vous répond vite. » / « Nous contacter »).
- **Tarifs** : pour les offres « À partir de » (adhésion, enseignement, carnet), le worker ouvre la
  page de l'offre (`/offres/<id>`, « Tarifs disponibles ») : 12 pages au plus, 6 s de marge sur le
  budget de 32 s. Une ligne par tarif (nom du tarif, l'offre en sous-titre, conditions en note) ;
  une offre dont la page n'est pas lue garde son prix le plus bas. Mesuré en local : CAC 4,9 s,
  Moissac 4,4 s, Blagnac 8,8 s (35 offres « à partir de », 12 lues).
- **À compléter ensuite** (`lib/siteExtras.ts`, `missingSiteExtras`) : le mot du président·e, les
  partenaires, les chiffres clés. Liste avec liens vers le panneau après l'enregistrement de
  l'import, et rappels facultatifs (hors compteur, bouton « Ajouter ») dans la checklist du tableau
  de bord. Un lien `#panneau-<groupe>` ouvre le panneau même déjà monté (`SiteConfigPanel.focused`).
- **Vitrine** : président·e sans portrait → ses initiales dans le médaillon (`web/src/lib/initials.ts`,
  partagé avec le bureau).
- **Compatibilité** : champs nouveaux facultatifs dans la validation et la relecture (proposition lue
  avant, worker antérieur) ; worker et Edge déployables dans n'importe quel ordre. Pas de migration.

### 13.6 Ten'Up appliqué d'office (brief `SITE_AUTO_TENUP.md`, PR A, 02/12/2026)

Pour un **nouveau** club self-serve, la proposition Ten'Up n'est plus relue : elle est appliquée
dès qu'elle est prête, sans rien afficher. Décisions de Maxime du 02/12/2026 :

| # | Règle |
|---|---|
| D1 | Toute ligne « à vérifier » est **ignorée** sans être signalée : prix manquant ou ≤ 1 €, « Réduction », type `Produit`, image illisible. |
| D2 | Le bureau et le président·e sont **publiés** (plus décochés par défaut). |
| D3 | L'ouverture à Google reste un clic du club. |
| D4 | **Nouveaux clubs seulement** : `clubs.created_at ≥ TENUP_AUTO_SINCE` (`2026-12-02T00:00:00Z`). Un club plus ancien garde la relecture de `/admin/site`. |
| D5 | Une valeur déjà saisie par le club n'est **jamais** remplacée (sa ligne porte « remplace la valeur actuelle », donc écartée par D1) ; les listes ne font que grandir. |

- **Règles** (`lib/tenupSiteAuto.ts`) : `autoReview` = `buildReview` sans les lignes signalées ou
  inutilisables, toutes cochées ; `applyTenupSiteAuto(clubId)` relit la proposition et la config
  brute, écrit chaque groupe par `saveClubConfigGroup`, supprime les images non retenues, consomme la
  proposition puis pose **`onboarding.tenup_applied_at`**. Un groupe refusé : rien n'est consommé ni
  marqué, la relecture de `/admin/site` reste le repli. `tenup_applied_at` déjà posé (autre onglet) :
  rien n'est écrit.
- **Éligibilité** (`eligibleForTenupAuto`) : admin (pas `manager`), hors support, club `self_serve`
  non `internal`, créé après la mise en service, `tenup_applied_at` absent. `created_at` rejoint
  `CLUB_FIELDS`.
- **Déclenchement** (`TenupSiteAutoApply`, monté une fois dans `GuardedRoutes`, premiers pas compris) :
  au montage, l'état est lu ; proposition prête → application ; lecture en cours → relecture toutes les
  8 s. `startTenupSiteBackground` (fin de l'import des équipes) émet `tenup-site:started`, qui relance
  cette veille. Une seule tentative par onglet.
- **Inchangé** : la relecture manuelle (« Relire depuis Ten'Up », lien collé) garde ses cases ; la
  lecture elle-même (worker, Edge). L'écran de fin est « Compléter votre site » (§12.6, PR B).
- **Tests** : `tests/tenup-site-auto.test.mjs` (D1, D2, D5, application unique, éligibilité,
  composant : application au montage, club ancien ou `manager` sans aucun appel, lecture lancée depuis
  les premiers pas attendue puis appliquée). Aucune migration, aucune Edge Function.

### 13.7 Chiffres clés préremplis (brief `CHIFFRES_CLES_TENUP.md`, 08/12/2026)

`buildReview` propose aussi la bande « chiffres clés » de l'accueil (`home.stats`), donc appliquée
d'office (§13.6) et proposée cochée dans la relecture manuelle (lignes « Chiffre clé », carte Accueil).

- **Calcul** (`tenupStats(courts, teams)`, `lib/tenupSiteImport.ts`), dans cet ordre : courts de
  tennis (total), courts couverts, équipes en championnat, puis un chiffre par autre sport
  (« 2 terrains de padel ») ; chacun seulement s'il est > 0, **4 au plus**, et **rien sous 2** (une
  bande à un seul chiffre fait vide). Singulier / pluriel gérés. Moissac : 5 courts de tennis ·
  2 courts couverts · 2 équipes en championnat · 2 terrains de padel.
- **Équipes** : `countSeasonTeams` (`lib/tenupSiteClient.ts`) compte les `team_equipes` des
  compétitions de la saison active (sinon la plus récente) ; erreur ou aucune saison → 0, pas de
  chiffre d'équipes. Lu par `applyTenupSiteAuto` et à l'ouverture de la relecture (`TenupSiteImport`).
- **Jamais mêlés** : rien n'est proposé si le club a déjà un chiffre clé.
- **Limites** : un import d'équipes fait **après** l'application d'office ne met pas le chiffre à
  jour ; le nombre de licenciés n'est pas lu (Ten'Up le publie-t-il ? à vérifier).
- **Tests** : `tests/tenup-site-auto.test.mjs` (ordre, plafond, seuil, saison active, bande déjà
  remplie). Aucune migration, aucune Edge Function.

## 14. Onboarding « Ten'Up d'abord » (brief `SAAS_11_onboarding_tenup`)

Livré par PR, dans l'ordre P0 → P1-back / P1-front → P2 (P3 reporté). Les décisions de Maxime
du 14/11/2026 (`DECISIONS.md` du brief) priment sur le brief. Cette section remplace, là où
elles diffèrent, les règles des §7, §9 et §12.

### 14.1 P0 — retouches et mesure (`feat/onboarding-p0`)

**Tunnel** (`SignupTunnelPage`, §7) :
- Plus de champ Sport : `signupForm` envoie toujours `sport=tennis` à `club-signup`.
- Aucun placeholder d'exemple (nom, ville, e-mail) ; le nom se saisit en casse réelle (champ
  `fl-input` ordinaire, plus de Big Shoulders en capitales).
- Étape 2 : « Continuer » est toujours le bouton principal ; « Passer cette étape » est un
  bouton-lien (`fl-link`), affiché seulement tant que rien n'est choisi (logo, photo, couleur).
- Boutons des étapes 1, 3 et 4 **jamais grisés**. À l'envoi, le premier manque dans l'ordre de
  l'écran s'affiche **sous son champ** (`#fl-<champ>-error`, `aria-invalid` + `aria-describedby`)
  et le champ reçoit le focus :
  - étape 1, `clubProblem` : « Indiquez le nom du club. » (2 caractères au moins), « Indiquez la
    ville du club. » ;
  - étape 3 : adresse refusée → focus sur le champ, dont le message est déjà dessous ; adresse en
    cours de vérification → bouton « Vérification… », l'étape avance dès la réponse ;
  - étape 4, `accountProblem` : « Indiquez votre e-mail. », adresse incomplète, « Cochez
    l’acceptation des CGU. » (sous la case), jeton anti-robot pas encore reçu (sous le cadre
    Turnstile). **Aucune requête** tant qu'il manque quelque chose.
- Turnstile rendu avec `appearance: 'interaction-only'` : invisible sauf défi. Le widget doit
  être en mode **Managé** dans le dashboard Cloudflare (réglage hors code).
- Mobile (< 720 px) : vignette de l'app (120 px de haut, rencontres d'exemple, adresse
  `app-<slug>.feelike.pro`, coupée seulement après un tiret ou avant un point) **sous le titre**
  de chaque étape ; un tap ouvre l'aperçu complet sur
  l'onglet App. « Voir l'aperçu » garde la version complète. Rien de plus sur ordinateur.
- « Déjà un compte ? Connexion » reste dans l'en-tête sous 720 px.
- La case CGU reste telle quelle (POC, juridique ignoré).

**Connexion** :
- `/premier-pas` → `/premiers-pas` (requête conservée), dans `AdminEntry`, **avant** toute garde
  ou lecture : connecté ou non, sur tout hôte.
- `LoginPage` s'ouvre en mode « Recevoir un lien de connexion » quand `?inscription` est présent
  (le mot de passe reste à un clic). La garde d'auth d'`App.tsx` garde la requête jusqu'à `/login`
  et rouvre le chemin demandé après la connexion (`loginReturnPath`, chemins internes seulement) :
  le mode lien s'active aussi sur un hôte de club et en local. Le cas « dernier compte connu né du tunnel » n'est pas traité.

**Premiers pas** (§9) : ordre `equipes` → `affiches` → `actu` → `fin`, pour ne pas annoncer une
app vide. Un club existant dont `completed_steps = ['actu']` reprend sur `equipes` (la reprise
prend la première étape ni faite ni passée). L'étape Affiches propose « Suivant : première
actu → », l'actu « Terminer → » ; sans rencontre cochée, l'aperçu des affiches montre l'onglet
« Matchs équipes ».

**Checklist** (§12.3), même fond, nouvel ordre : Partager l'app · Vos équipes · Votre affiche ·
Compléter votre site · Ouvrir votre site à Google · Inviter votre bureau · Votre première actu · (rappels
facultatifs du site) · Choisir un mot de passe. Les étapes des premiers pas n'y figurent que
reportées, comme avant.

**Mesure** : pas de Plausible dans le tunnel (décision n° 1). Seulement des événements internes
après activation, dans la table **`onboarding_events`** (migration
`2026111502_onboarding_events.sql`) plutôt que dans la clé `onboarding` : le funnel S10 se
requête en SQL, `club_settings.config` est lu par la PWA et la vitrine, et un journal n'y a pas sa
place (chaque écriture de clé y est une lecture-modification-écriture).

| Événement | Écrit par | Quand |
|---|---|---|
| `club_activated` | déclencheur `clubs_onboarding_events` | `pending` → `active` (lien magique), une fois |
| `site_published` | même déclencheur | première ouverture du site (republier ne recompte pas) |
| `teams_import_started` | `ClubImport`, `PoolImport` | début d'import |
| `teams_imported` `{ count }` | `ClubImport`, `PoolImport` | fin d'import, équipes créées |
| `poster_generated` | `AffichesStep` | affiche générée |
| `video_previewed` | `AffichesStep` (W1) | aperçu animé vu 3 s |
| `video_exported` `{ seconds, ms, bytes }` | `AffichesStep` (W1) | MP4 encodé : durée, temps d'encodage, poids |
| `video_shared` `{ method: share\|download }` | `AffichesStep` (W1) | feuille de partage menée au bout, ou téléchargement |
| `video_export_failed` `{ reason: encode\|share }` | `AffichesStep` (W1) | encodage ou partage en échec (code court, jamais le message) |
| `app_shared` | `markAppShared` | premier partage depuis la checklist |
| `first_steps_finished` | `finishFirstSteps` | « Finir l'installation » |

- RPC `onboarding_event_log(p_club, p_name, p_props)` `SECURITY DEFINER` : admin **membre** du
  club actif seulement (le support super-admin est refusé, il ne fausse pas le funnel) ; noms du
  navigateur seulement ; propriétés `{}` sauf `teams_imported` (`{ count }` entier, rien d'autre) et
  les `video_*` de W1 (migration `2026111903_onboarding_video_events.sql`, clés exactes ci-dessus,
  entiers ≥ 0 ou valeurs énumérées) :
  jamais d'e-mail, de nom de club ni d'identifiant Ten'Up. Club non self-serve : renvoie `false`
  sans rien écrire. Erreurs 42501 / 22023, jamais 40001.
- Table sans lecture ni écriture pour `anon` / `authenticated` (la console S10 ajoutera sa
  lecture). Client : `logOnboardingEvent` (`lib/onboardingEvents.ts`), sans attente ni échec
  visible.
- Le CAC (`internal`, `console`) : ni appel (écrans réservés aux clubs self-serve), ni ligne.

**Tests** : `club-signup-tunnel` (rendu jsdom : Sport absent, placeholders, étape 2, envoi
incomplet sans requête, vignette mobile), `first-steps` (ordre, reprise `['actu']` → équipes,
événements), `dashboard-checklist` (ordre, `app_shared`), `domains` (`/premier-pas`),
`magic-link` (`?inscription` → mode lien), `onboarding-events-sql` (PGlite).

**Recette** : à 390 et 1280 px sur `localhost` (tunnel, `/premier-pas?inscription=…` → connexion
en mode lien). Le parcours `admin.feelike.pro` via `/etc/hosts` reste à passer.

### 14.2 P1-back — lecture anonyme (Edge `tenup-lookup`, `verify_jwt = false`)

`POST { url, turnstile_token }`, dans cet ordre :

| Étape | Refus |
|---|---|
| Lien ramené à `https://tenup.fft.fr/club/<id>` (`normalizeTenupClubProfileUrl`, tout onglet) | `400 bad_link` (message `BAD_LINK`), aucun appel |
| Turnstile (`TURNSTILE_SECRET_KEY`, même widget que `club-signup`) | `403 turnstile` |
| Club déjà rattaché (`clubs.tenup_club_id`, club `pending` compris) | `200 { ok, tenup_club_id, already_on_feelike: true, name? }` immédiat, sans lecture ; `name` = nom Ten'Up du cache s'il existe, **rien** du club existant |
| Cache `tenup_lookup_cache` de moins de 24 h | `200`, `cached: true`, `read_at` = date de la lecture d'origine ; ni lecture ni décompte |
| `tenup_lookup_throttle` : 20 lectures / h / IP (empreinte SHA-256 de `cf-connecting-ip`, réécrit par Cloudflare ; `x-forwarded-for` seulement à défaut — `_shared/client-ip.ts`, aussi utilisé par `club-signup`) | `429 throttled` |
| Worker `kind: 'club-identity'` (page « Le club » seule, budget 8 s), délai client 18 s (démarrage à froid du worker compris) | `404 not_found` (404 Ten'Up, page sans JSON-LD) ; `504 tenup_unavailable` (délai, Queue-it, worker occupé ou en erreur, réponse hors schéma, worker non configuré) |
| Logo et bandeau copiés de `cmsclub.fft.fr` dans `content-images/_lookup/<id>/<ts>-logo.<ext>` et `-banner` (signature PNG / JPEG / WebP, ≤ 5 Mo). Sans image dans le JSON-LD, le bandeau est la photo de la première carte « Installations » de la même page (`installation_image`, image `cmsclub` seulement ; Balma, 28/11/2026) | image illisible : champ absent, pas d'erreur |

Réponse (`LookupResult` du brief §4.3) : `ok`, `tenup_club_id`, `name` (tel quel Ten'Up),
`street?`, `postal_code?`, `city?`, `sports`, `courts?` (total des cartes « Installations »),
`logo_url?`, `banner_url?` (notre stockage, jamais `cmsclub`), `already_on_feelike: false`,
`cached`, `read_at`, `lookup_token`. Ni téléphone, ni e-mail, ni réseaux, ni bureau (ils restent
pour `/admin/site`). Autres codes : `503` (configuration ou Turnstile injoignable), `500`. Rien
n'est journalisé de l'IP, du lien ni du contenu. Le worker ne lit qu'une page à la fois : une
lecture qui tombe pendant un import d'équipes reçoit `504 tenup_unavailable` (README du worker).

**`lookup_token`** (`supabase/functions/_shared/lookup-token.ts`) : `base64url({id, read_at, exp})`
`.` `base64url(HMAC-SHA256)`, secret `LOOKUP_HMAC_SECRET` (≥ 32 caractères, commun à
`tenup-lookup` et `club-signup`), valable 2 h.

### 14.3 P1-back — données (migration `2026111520_tenup_club_unique.sql`)

| Objet | Rôle |
|---|---|
| `clubs_tenup_club_id_key` | Contrainte `UNIQUE (tenup_club_id)` (NULL autorisé plusieurs fois) : une écriture concurrente (`tenup-sync` pendant une inscription) remonte bien `PT410`, pas `PT409`. Les doublons existants font échouer la migration : les lister avant (requête en tête du fichier). Un club `pending` tient l'identifiant 7 jours, comme son slug ; un squat se libère à la main (`UPDATE clubs SET tenup_club_id = NULL WHERE id = … AND status = 'pending'`, super-admin). |
| `club_self_serve_create(…, p_tenup_club_id DEFAULT NULL, p_short_name DEFAULT NULL)` | Écrit `clubs.tenup_club_id` et `brand.short_name` (1 à 12 caractères). Identifiant pris → **`PT410`** (verrou consultatif par identifiant après celui du slug, l'index reste le filet). Le rejeu (même adresse, même slug, club `pending`) reste prioritaire. Ancienne signature supprimée ; service role seulement. |
| `tenup_lookup_cache(tenup_club_id PK, payload, images, read_at)` | `payload` = nom, rue, CP, ville, sports, terrains et chemins des images `_lookup/`. Aucune policy, service role seulement. Servi 24 h, purgé après 48 h. |
| `can_write_club_object` (Storage) | La tolérance « legacy » des admins / managers du CAC (1er segment non UUID, 20260905) exclut `_lookup/` : seuls le service role et le super-admin y écrivent. |
| `tenup_lookup_throttle(p_ip)` | Buckets `lookup-ip:<sha256>` dans `club_self_serve_attempts` (CHECK élargi), 20 / h ; une demande refusée n'est pas comptée ; purgés avec les autres après 2 jours. |

### 14.4 P1-back — `club-signup`, `tenup-sync`, purge, nommage

- **`club-signup`** (§5.1) : champs facultatifs `short_name` (≤ 12, sinon 400) et `lookup_token`.
  Jeton invalide ou expiré → `400 lookup_expired` avant toute création de compte. Jeton valide →
  `p_tenup_club_id`, et logo / bandeau **copiés** (API Storage `copy`) de `_lookup/<id>/` vers
  `<club>/config/<ts>-logo|hero-image.<ext>`, sauf fichier envoyé par le formulaire ; copie
  impossible ou cache purgé → inscription sans image. Nom, ville, couleur, slug et nom court
  restent ceux du formulaire. `PT410` → `409 { reason: 'already_on_feelike' }`, compte neuf et
  fichiers retirés. Sans ces champs, l'appel SQL est exactement celui de S2 (les clés absentes ne
  sont pas envoyées).
- **`tenup-sync`** (`kind: 'club'`, §10.6) : un identifiant déjà rattaché à un autre club (`23505`
  sur l'index) n'est pas écrit ; l'import continue et la réponse porte `tenup_id_conflict: true`.
  Rien n'est affiché (décision 8). Depuis le 25/11/2026, l'identifiant est aussi écrit pour un club
  `internal` (« Synchroniser Ten'Up », `TEAM_MATCHES.md`).
- **`club-signup-purge`** (§5.3) : après les clubs, lignes du cache de plus de 48 h → fichiers
  `_lookup/<id>/` antérieurs à cette limite (images d'une lecture remplacée comprises), puis la
  ligne. Réponse `{ purged, accounts, lookups, failed }`. Le cron n'appelle la fonction que s'il y
  a un club ou une lecture à purger (`club-signup-purge-cron.sql`, à rejouer).
- **`shared/clubName.mjs`** : réexporte `formatClubName` (`shared/formatClubName.ts`, PR4 du brief
  UX PWA : une seule règle de casse, « MOISSAC TENNIS CLUB » → « Moissac Tennis Club »), puis `shortNameFor` (nom
  formaté s'il tient en 12 ; sinon `<Ville> <sigle>` — Tennis Club → TC, Tennis Club Municipal →
  TCM, Association Sportive → AS, Union Sportive → US, Stade, sigle déjà présent sans ses points —,
  dans l'ordre du nom : « TC du Lac » ; « Saint » abrégé en « St » ; sinon le premier mot
  significatif, tronqué à 12) et `shortSlugCandidates` (décision 5 : `moissac-tc`, puis
  `-<ville>` si la ville n'y est pas, puis `-2`, `-3`, format self-serve seulement ; disponibilité
  par `slug_available`).

### 14.5 P1-back — tests et mise en service

Tests : `tests/tenup-lookup-edge.test.mjs`, `tests/tenup-lookup-worker.test.mjs`,
`tests/tenup-lookup-sql.test.mjs` (PGlite), `tests/club-name.test.mjs` (20 noms Ten'Up réels),
`tests/club-signup-edge.test.mjs` (jeton, copie, 409, purge du cache),
`tests/tenup-club-edge.test.mjs` (conflit toléré). Aucun écran : le tunnel actuel est inchangé.

Avant le merge, dans l'ordre : lister et résoudre les doublons de `tenup_club_id` en prod ;
appliquer `2026111520_tenup_club_unique.sql` ; redéployer le worker (`kind: 'club-identity'`) ;
déployer `tenup-lookup` (secrets `TURNSTILE_SECRET_KEY`, `TENUP_WORKER_URL`, `TENUP_WORKER_TOKEN`,
`TENUP_WORKER_BYPASS_TOKEN` s'il existe, `LOOKUP_HMAC_SECRET`) ; redéployer `club-signup`,
`tenup-sync`, `club-signup-purge` et `contact-form` (IP lue dans `cf-connecting-ip`) ; rejouer `club-signup-purge-cron.sql`.

### 14.6 P1-front — écrans (`feat/onboarding-tenup-link`)

`SignupTunnelPage` (`step`) et `components/signup/TenupSteps` ; logique dans `lib/clubSignup.ts`.

| Écran | `step` | En-tête | Contenu |
|---|---|---|---|
| 01 Retrouvons votre club | `find` (défaut) | Étape 1 sur 3 (sur 5 en branche manuelle) | Lien seul (P3 reporté) : `type="url"`, `inputmode="url"`, `autocomplete="off"`, `autocapitalize="none"`, `spellcheck=false`, sans placeholder ; aide sous le champ ; « Où trouver ce lien ? » (tenup.fft.fr seulement, décision 3) ; « Trouver mon club » jamais grisé ; pied « Club non affilié à la FFT ? Saisir à la main ». **Arrivée depuis la landing** (PR-L1) : `/inscription?tenup=<lien>` préremplit le champ (`https://` ajouté s'il manque ; saisie en cours remplacée, sauf si ce club est déjà lu) et lance la recherche seule, une seule fois, si le lien est valide ; les `utm_*` restent dans l'adresse, non enregistrés |
| 01b déjà sur feelike | `already` | — | « <Nom formaté> a déjà son espace feelike », « Se connecter » (`/login`), « Ce n’est pas mon club » (01, champ vidé). Pas de support (décision 2) |
| 02 C'est bien votre club ? | `confirm` | Étape 2 sur 3 | Carte (`section aria-labelledby`, bandeau ou aplat, logo ou initiales, squelette pendant le chargement, image illisible → initiales), source « lues à l'instant / le JJ/MM » ; Couleur, Nom court, Adresse web ; « Modifier le nom » ; « Oui, c'est mon club » ; « Ce n'est pas le bon club » (01, champ vidé) |
| M1-M3 | `1`, `2`, `3` | Étape 2 à 4 sur 5 | Étapes manuelles de P0 ; M1 commence par « ← Retrouver mon club sur Ten’Up » |
| 03 Accès | `account`, puis `sent` | Étape 3 sur 3 (5 sur 5) | « Gardez <nom court> » (nom en branche manuelle) ; lien magique et case CGU inchangés (code à 6 chiffres : P2) |

**Écran 01.** Le lien est validé (`normalizeTenupClubProfileUrl`) au collage, à la sortie du champ et à
l'envoi ; vide → « Collez le lien de votre club. », autre site → `BAD_LINK`, sans requête. Coller ne
lance pas la lecture. Turnstile invisible (`interaction-only`) : envoyé avant le jeton, la lecture part
à son arrivée ; relancé après chaque réponse. États (`lookupOutcome`) :

| Réponse | Rendu |
|---|---|
| en cours | « Recherche de votre club… » + spinner, `aria-busy`, champ en lecture seule ; ligne `role="status"` qui avance (1,5 s « Nous ouvrons la page de votre club sur Ten’Up… », 5 s logo et photo, 9 s retouche du logo, 14 s « Presque prêt… » ; retours du 28/11/2026, plus de « ça traîne ») |
| `200` libre | 02 |
| `200` `already_on_feelike` | 01b |
| `404` | message + « Saisir à la main » |
| `504`, coupure réseau, délai navigateur (30 s) | message ; « Réessayer » principal, « Continuer à la main » secondaire ; lien gardé (`tenupUrl`) |
| `429` | message + « Saisir à la main » |
| `403` | « La vérification anti-robot a échoué. Rechargez la page… » |
| hors ligne (`navigator.onLine`) | « Pas de connexion internet… », aucune requête, « Réessayer » |
| autre | « momentanément indisponible » + « Saisir à la main » |

Messages sous le champ (`role="alert"`, `aria-describedby`), focus sur le champ.

**Écran 02.** Nom = `formatClubName`, ville = `tidyCase`. Couleur : 3 teintes du logo copié
(`paletteFromUrl`, la première choisie) ; sans logo ou logo illisible, les échantillons Rouge, Vert,
Bleu marine (Rouge choisi) ; `radiogroup`, un seul arrêt de tabulation, flèches. Nom court =
`shortNameFor` (recalculé quand le nom change, tant qu'il n'a pas été modifié), 12 caractères, compteur.
Adresse web = première libre parmi les 3 premières `shortSlugCandidates(nom court, ville)` (`slug_available`,
300 ms après la dernière frappe) ; aucune libre → la ligne s'ouvre en erreur ; vérification impossible →
la première (la création revérifie) ; modifiée → vérification de M3, `app-<slug>.feelike.pro` en aide.
Le bouton reste actif : manque → la ligne s'ouvre, message, focus (nom, ville si Ten'Up n'en donne pas,
nom court, adresse) ; vérification en cours → « Vérification… », on avance à la réponse.

**Envoi** (`club-signup`) : branche Ten'Up → `lookup_token` et `short_name`, ni logo ni photo (copiés
côté serveur). `409 already_on_feelike` → 01b ; `400 lookup_expired` → 01 avec le lien et un message, et
une nouvelle lecture du **même** club garde nom, ville, nom court, adresse et couleur retouchés. Les autres
erreurs de §7.3 restent, ramenées sur 02 (adresse) en branche Ten'Up.

**Brouillon** (`SignupDraft`, `sessionStorage`) : `mode`, `tenupUrl`, `tenup` (le `LookupResult`, relu par
`parseLookupResult`), `alreadyName`, `shortName`, `shortNameEdited` ; un brouillon d'avant P1 (sans `mode`)
reprend en branche manuelle, l'étape 4 devenant `account`.

**Lien Ten'Up de la branche manuelle.** Jamais envoyé à `club-signup` (P1-back ne le traite pas). Le
brouillon est propre à l'onglet et le lien magique en ouvre un autre : après une inscription manuelle
réussie, le lien est aussi écrit dans `localStorage` (`feelike_signup_tenup_link`, `{ slug, url }`) ;
`ClubImport` préremplit son champ avec la page des rencontres de ce club, seulement si le slug
correspond. Sur un autre appareil, rien n'est prérempli.

**Étape Équipes** (§10, `EquipesStep`) : `clubs.tenup_club_id` connu → pas de champ, la page des
rencontres (`/club/<id>/competitions/rencontres`) est lue dès l'arrivée tant qu'aucune équipe n'existe
(1 lecture, comme le clic) ; « Trouver mes équipes » / « Réessayer » relance sans lien. Le CAC
(`internal`) ne voit pas les premiers pas.

**Mobile** : bouton principal collé en bas dans le flux (`position: sticky`), cibles ≥ 44 px ; pas de
vignette de l'app sur l'écran 01 ni sur la carte (ses rencontres d'exemple passeraient pour le vrai
calendrier du club) : elle apparaît à l'écran 03.

**Champ du lien** : `aria-invalid="true"` seulement quand le lien est en cause — lien mal formé ou
club introuvable (404) (WCAG 3.3.1) ; 429, 403, 500, 504 et hors ligne affichent leur message sous
le champ sans le marquer en erreur. **Écran 03** : chapô « Votre e-mail sert à vous reconnecter.
Pas de mot de passe, pas de carte bancaire. ». Le titre (`.fl-h1`, `clamp(48px, 5vw, 64px)`) coupe en
`overflow-wrap: break-word` : un mot n'est coupé que s'il dépasse seul (nom long), jamais « RETROUVON / S »
(76 px max coupait « Retrouvons » dans la colonne de 340 px à 1440 px).

**Tests** : `club-signup-tunnel` (logique : lien, codes, assainissement, carte, adresse courte, en-tête,
envoi, brouillon, lien gardé ; rendu jsdom avec Edge simulée : parcours Ten'Up complet, attributs ARIA,
lecture en cours et 3 s, 404 / 429 / 403 / 500, hors ligne, 504 + réessai + repli manuel jusqu'à l'envoi,
01b, adresse prise / 3 prises, nom court vide, brouillon au rechargement, 409 / 400 à la création,
mobile) ; `first-steps` (Équipes sans lien, lien prérempli pour ce club seulement).

**Recette** : à 390 et 1280 px sur `localhost`, avec un faux Supabase local (`tenup-lookup`,
`club-signup`, `slug_available`) ; clavier sur 01 et 02. Pas de recette contre la prod : la migration
`2026111520_tenup_club_unique.sql` n'y est pas appliquée (15/11), alors que les Edge sont déployées.

### 14.7 W3 — le logo « pimpé », dit et réversible (`feat/wow-logo`, brief §13.4)

Décisions de Maxime (§13.5) : retouché **par défaut**, bascule visible, original restaurable ;
traitement technique seulement (ni IA, ni vectorisation) ; phrase CGU mise de côté (POC).

**Worker** (`kind: 'logo'`, `services/tenup-worker/pimp-logo.mjs`, sharp) : diagnostic (taille,
alpha, format, 4 coins uniformes à 30 près), fond relié au bord retiré si les coins sont uniformes
et opaques (remplissage 4-connexe, tolérance 60, alpha adouci), rognage au contenu, carré, Lanczos
×4 + accentuation légère sous 512 px. Verdict `cleaned` (fond retiré ou rognage) avec 7 PNG —
`clean-1024` (transparent, 1024 px au plus), `avatar-256` (4 % de marge), `maskable-512` / `-192`
(fond **blanc**, logo à 0,78 s'il est rond, 0,8 / rayon sinon — 0,56 pour un carré), `any-512`,
`apple-180` (blanc opaque), `email-128` (disque blanc, pour W2) — ; `unchanged` (déjà propre, photo
ou dégradé : ni détourage ni ligne) ; `monogram` (source < 64 px, contenu < 5 %, illisible). Palette
recalculée sur le logo détouré (même règle que `extractPalette`). Fond blanc des maskable plutôt
que la couleur du club : la couleur peut changer après l'inscription, une icône déjà dessinée ne
suivrait pas (maquette `logo-avant-apres.png`, même fond que `appIcons.ts`).

**`tenup-lookup`** : après la lecture d'identité, en même temps que la copie des images, appel
`kind: 'logo'` sur l'URL `cmsclub.fft.fr` déjà validée, **4 s** ; réponse validée par
`shared/tenupLogo.mjs` (`validateLogoResult`), variantes déposées dans
`_lookup/<id>/<ts>-logo-<variante>.png` (purgées avec le reste). Délai, erreur, réponse hors
contrat, dépôt incomplet ou original non copié → **l'original seul, jamais d'erreur**. Cache et
réponse gagnent `logo_verdict`, `logo_clean_url` / `logo_clean_path`, `logo_variants`,
`logo_changes` (`{ background: 'black' | 'white' | 'color' | null, trimmed, upscaled }`),
`logo_palette`, `logo_source`. Une lecture d'avant W3 (cache) n'a rien de tout ça : carte
inchangée.

**Écran 02** : la pastille montre `avatar-256` (retouché) ou l'original selon `draft.logoChoice`
(`clean` par défaut, gardé au rechargement) ; couleurs tirées de `logo_palette`. Mobile et ordinateur :
sous la carte, vignettes avant → après, « Logo retouché pour l’app » + ce qui a été fait
(`logoChangesText` : « Fond noir retiré, recadré et net. »), bascule `Retouché | Original`
(`role="radiogroup"`, un arrêt de tabulation, flèches). Depuis le 28/11/2026, plus de panneau
« Nous avons retouché votre logo » à la place de l'aperçu sur ordinateur : l'aperçu du site reste
visible et suit la couleur choisie. Rien quand le logo n'a pas été modifié ; monogramme → initiales, rien
non plus. Le choix suit dans l'aperçu (03) et part dans `club-signup` (`logo_variant`), seulement
quand le logo a été retouché.

**`club-signup`** : `logo_variant` (`clean` | `original`, autre valeur → 400). Club Ten'Up dont le
cache porte `cleaned` : l'original est copié comme avant, les 7 variantes dans
`<club>/config/logo/<ts>-<variante>.png` ; `brand.logo` = le choix, `brand.logo_original`,
`brand.logo_variants` (URL publiques). Une copie en échec → variantes retirées, l'original comme
avant. `monogram` : pas de `brand.logo` (initiales), `brand.logo_original` gardé. Logo envoyé par le
formulaire : rien de W3.

**Migration `2026112001_logo_variants.sql`** : `club_self_serve_create` gagne `p_logo_original`,
`p_logo_variants` (les 7 noms exactement, URL sous `<club>/config/logo/`) et `p_logo_choice`
(`{ verdict, choice }`, choice `clean` | `original` | `monogram`) → PT400 sinon ; l'appel à 11
arguments est inchangé. `onboarding_events` accepte **`logo_choice`**, écrit par la fonction
(club `pending`, une fois, le rejeu n'écrit rien) : la contrainte existante est **étendue** (elle
garde les `video_*` de W1, `2026111903`, quel que soit l'ordre d'application — si W1 est appliquée
après, sa liste doit contenir `logo_choice`). `club_public_brand` renvoie `logo_variants`.

**PWA** : `useClubConfig` lit `logo_variants` (`readLogoVariants`) ; `appIcons.ts` sert
`any-512`, `maskable-192`, `maskable-512`, `apple-180` tels quels quand `brand.logo` est la
variante `clean-1024`, sinon le dessin canvas d'avant (CAC, original choisi, logo changé).

**Configuration › Identité** : sous le logo principal, `LogoVariantSwitch` (« Revenir au logo
d’origine » / « Utiliser le logo retouché ») change la valeur du champ, enregistrée par le panneau ;
l'original et les variantes ne sont jamais supprimés à l'enregistrement. Pas d'événement ici.

**Tests** : `logo-pimp` (fixtures Moissac et Blagnac, diagnostic, rien de redessiné, durée,
gestionnaire), `tenup-lookup-edge` (W3 : variantes, cache, échecs), `club-signup-edge` (W3),
`logo-variants-sql` (PGlite), `club-signup-tunnel` (bascule, brouillon, envoi, panneau),
`logo-identity` (bascule Identité, config, `appIcons`), `pwa-branding`.

**Mise en service**, dans l'ordre : appliquer `2026112001_logo_variants.sql` ; redéployer le
worker (`kind: 'logo'`, dépendance sharp) ; redéployer `tenup-lookup` puis `club-signup` ; BO et
PWA. Sans le worker à jour, `tenup-lookup` garde l'original (400 sur `kind: 'logo'`).

### 14.8 W2 — l'e-mail aux couleurs du club (`feat/wow-email`, brief §13.3)

**Règle de marque** (`send-auth-email`, lien magique `?inscription=<slug>`, club `pending`,
destinataire admin) :
- club **avec `tenup_club_id`** (lu sur Ten'Up, jeton vérifié par `club-signup`) → marque du club :
  nom court `brand.short_name` (repli : nom du club), `brand.color`, logo `email-128` de W3 si le
  logo retouché est choisi (sinon `brand.logo`, écarté s'il est en WebP → initiales), surtitre
  « Votre app de club ». Expéditeur **« <nom court> via Feelike »**, adresse `AUTH_FROM_EMAIL`
  inchangée. Objet **« Gardez <nom court> sur Feelike »** ; la forme P2
  `482 913 : votre code pour garder <nom court>` est branchée depuis P2 (§14.9). Pied : 7 jours, signature Feelike, « Le nom, le logo et la couleur viennent de la
  fiche publique Ten’Up du club. »
- club **saisi à la main** → marque Feelike, expéditeur « Feelike », objet « Feelike — Gardez votre
  club » : le nom du club n'est que dans le corps et le pied, échappé.
- autre destinataire : lien magique ordinaire. Clubs actifs (CAC…) : expéditeur et objet inchangés,
  ils ne gagnent que le nouveau gabarit.

**Gabarit** (`_shared/email-template.ts`, voir `docs/CLUB_EMAILS.md`) : `color-scheme` clair et
sombre, pré-en-tête caché, bandeau couleur avec texte HTML (encre noire ou blanche, ≥ 4,58:1),
logo dans un disque blanc avec `alt` stylé ou initiales, bouton blanc sur la couleur assombrie
jusqu'à 4,5:1 (`buttonColor` ; Moissac `#f26524` → `#c6531e`) + VML Outlook, code 34 px à chasse
fixe (pour P2), texte brut avec les mêmes lignes. Pré-en-tête actuel : « Votre app <slug>.feelike.pro
est prête. » (« Valable 10 minutes » viendra avec le code de P2).

**Tests** : `tests/email-template.test.mjs` (W2 : `color-scheme`, VML, contraste sur toute la grille
de couleurs, alt stylé, WebP, nom hostile `"><script>`, contenus Ten'Up / manuel, objet et
expéditeur), `tests/edge-security.test.mjs` (hook : Ten'Up, manuel, non-admin, CAC).

**Mise en service** : aucune migration ni secret. Redéployer `send-auth-email`, `contact-form`,
`course-email-dispatch` et `signup-email-dispatch` (elles importent le gabarit). À vérifier à la
main : rendus réels (Gmail web et mobile sombre, Apple Mail, Outlook Windows, Outlook.com, images
bloquées) et en-têtes SPF / DKIM aligné / DMARC d'un e-mail reçu (pas de « via brevo »).

### 14.9 P2 — code à 6 chiffres et « Votre app est prête » (`feat/onboarding-otp`)

**Écran 03** (`step` : `account` → `code`). « Recevoir mon code » appelle `club-signup`, puis l'onglet
attend le code. L'écran du code n'a ni chapô ni vignette (mobile) : titre, e-mail en lecture avec
« Modifier », un **seul champ** à 6 cases (`OtpCodeInput` : `one-time-code`, collage « 481 902 »), envoi
au 6ᵉ chiffre, « Renvoyer le code » (48 px, bloqué 60 s, décompte visible `aria-hidden`, annoncé aux
secondes 60, 45, 30, 15 puis à la fin), « Créer mon club · 30 jours offerts » en repli, « Je n'ai reçu
qu'un lien » → écran `sent`. Sur mobile, le champ est ramené au centre à l'arrivée et à chaque erreur :
à 390 × 470 (clavier ouvert), cases, message et renvoi tiennent sans défiler. Le champ n'est **jamais
désactivé** pendant la vérification (frappe ignorée, `aria-busy`) : sinon il perdrait le focus et le
clavier se fermerait. « Code envoyé… » passe par une région `role="status"` toujours dans le DOM.

**Vérification** (`lib/emailCode.ts`) : `verifyOtp({ email, token, type: 'email' })`, brouillon effacé,
`/?inscription=<slug>` → `AdminEntry` (§8.1), claim `amr = otp` accepté tel quel (§5.2).

| Réponse | Rendu (champ vidé sauf réseau, focus dessus) |
|---|---|
| 4xx, envoi de moins de 10 min | « Ce code ne correspond pas… » |
| 4xx, envoi de plus de 10 min | « Ce code a expiré. Nous vous en envoyons un nouveau. » + renvoi |
| 5ᵉ refus sur le même code | « Trop d'essais avec ce code… » : nouveau code imposé (renvoi d'office si 60 s sont passées) |
| 429 | « Trop d'essais. Réessayez dans quelques minutes. » |
| réseau, 5xx | « Connexion impossible… », code gardé |

GoTrue répond la même erreur (`otp_expired`) pour un code faux et un code expiré : on les sépare par
l'heure du dernier envoi (`sent.at`). Il ne limite les vérifications que par IP (30 / 5 min, réglage
« Rate limits » laissé par défaut), d'où la limite par code côté écran (`sent.tries`). Le renvoi
(`requestMagicLink`) part du navigateur en flux **implicite** : aucun challenge PKCE, son lien s'ouvre
aussi sur un autre appareil. Si un autre compte est déjà connecté dans ce navigateur, `verifyOtp` le
remplace, dans tous les onglets.

**Corriger son e-mail** (retours PR #277, B1). Le club existe dès le premier envoi : `club-signup`
renvoie un **`resume_token`** (HMAC-SHA256, `LOOKUP_HMAC_SECRET`, 2 h, lié au club et au slug,
`_shared/resume-token.ts`) **à la création seulement**, jamais à un rejeu — sinon quiconque connaît
l'adresse et le slug détournerait le club. Gardé dans `draft.sent.resume`. « Modifier » et « Changer
d'adresse » renvoient alors `{ resume_token, email, turnstile_token }` (Turnstile et limite de débit
d'abord) : `club_self_serve_change_email` (migration `2026112520_club_signup_change_email.sql`, service
role) remplace l'admin du club `pending`, l'ancien compte est supprimé aux conditions de la purge, le
code part à la nouvelle adresse. `clubs.created_at` repart de maintenant : une session OTP antérieure
au rattachement n'active pas le club, et les 7 jours de la purge repartent. Club activé → `409
not_pending` ; jeton invalide ou passé → `400 resume_expired` et retour possible au code envoyé. Club
créé mais e-mail non parti (`502`) : le jeton est remis aussi. Une fois le club créé, seule l'adresse
se corrige (plus de « Retour » vers la carte). Adresse inchangée à moins de 60 s : retour au code sans
requête.

**E-mail** : code en premier (affiché « 481 902 » par espacement, « 481902 » à la copie ; « 481 902 » en
texte brut), lien en secours, « Valable 10 minutes ». Objets : `481 902 : votre code pour garder <nom
court>` (Ten'Up), `481 902 : votre code Feelike` (club saisi à la main, connexion sous la marque
Feelike). Un club actif (CAC…) garde son objet ; le corps de ses liens de connexion porte aussi le code.

**Connexion** (§8.3) : « Recevoir un code », même e-mail, même champ, mêmes limites.

**Carte 02** : « N équipes en championnat » — `tenup-lookup` `{ lookup_token, teams: true }` (le jeton
remplace Turnstile ; cache 24 h dans `tenup_lookup_cache.payload`, limite par IP, 12 s). Worker occupé,
lent ou en erreur → `teams: null`, pas de ligne. Priorité à l'identité : elle attend son tour (une
tentative par seconde dans ses 18 s) quand le worker répond 429 ; la lecture « équipes » renonce.

**Écran 04** (`AppReadyStep`, étape `equipes` d'un club dont `tenup_club_id` est connu ; sinon l'étape
d'avant) : lecture d'office, « N équipes trouvées dans M championnats. Importer mes équipes · Choisir »,
`progressbar` « Import des équipes · N sur M » (dite toutes les 15 s au plus) et, dessous, « Voir le
détail » (`details`) qui liste chaque équipe et son état (28/11/2026), aperçu compact de 3
rencontres visible sans clic sous 720 px, « Quand vous voulez » (affiche, site — coché s'il est publié —,
bureau), « Partager l'app » (fenêtre de §12 ; **secondaire tant qu'aucune équipe n'est importée**),
« Aller au tableau de bord » (étape faite si des équipes existent, puis `finished_at`). Chapô :
« Importez vos équipes pour voir ce que verront vos adhérents. » tant que l'app est vide. Échec :
« Réessayer » / « Passer pour l'instant ».

**Mesure** : `signup_view` et `signup_code_result` ne sont pas enregistrés (décision 1, pas d'événement
avant l'activation) ; le temps médian `signup_view` → `teams_imported` n'est donc pas calculable.
Approximation disponible : `clubs.created_at` → `teams_imported` (`onboarding_events`).

**Tests** : `club-signup-tunnel`, `magic-link`, `first-steps`, `club-signup-sql`, `club-signup-edge`,
`tenup-lookup-edge`, `email-template`, `edge-security`. Recette en Chromium (Supabase simulé) à 390 × 844,
390 × 470 et 1280 px : focus après faux / expiré / 429, tunnel et `/login`, import de bout en bout.

**Mise en service**, dans l'ordre : appliquer `2026112520_club_signup_change_email.sql` ; réglages Auth
**OTP length = 6** et **OTP expiration = 600 s** (sinon l'e-mail et l'écran annoncent 10 minutes à tort, et
un code d'une autre longueur ne se saisit pas) ; redéployer `club-signup`, `send-auth-email`,
`tenup-lookup`, `contact-form`, `course-email-dispatch`, `signup-email-dispatch` ; BO. Contrôle : envoyer
un code, attendre 10 min 30, vérifier le refus. `LOOKUP_HMAC_SECRET` existe déjà ; sans lui, pas de
jeton de reprise.

### 14.10 Retours sur le tunnel (28/11/2026, `feat/onboarding-retours`)

- **Lecture Ten'Up** : la ligne `role="status"` avance (page du club, logo et photo, retouche du logo,
  « Presque prêt ») au lieu d'un « Ten’Up met un peu de temps à répondre » affiché à chaque lecture.
- **Écran 02** : `LogoChoiceRow` sous la carte sur tous les écrans, l'aperçu du site reste à droite
  (`LogoChoicePanel` retiré). Pastille « Ajouter une photo » / « Changer la photo » toujours présente
  sur le bandeau : le fichier (`prepareSignupImage`) part en `photo` et l'emporte sur le bandeau lu
  (règle déjà en place dans `club-signup`).
- **Photo** : repli sur la photo d'installation de la page « Le club » (worker `club-identity` →
  `installation_image`, `tenup-lookup` s'en sert quand `banner` est vide). Worker à redéployer.
- **Import des équipes** (écran 04) : « Voir le détail » sous la barre.
- **Vos affiches** : on coche au calme ; la story, l'affiche et le résumé ne suivent qu'à « Appliquer »
  (ou « Fermer »), une vidéo déjà encodée reste valable tant que rien n'est appliqué.
- **Dernière étape** : « Prochaine étape : l’aperçu de votre site, à relire avant de le publier, puis
  votre bureau. »

### 14.11 Logo déposé à l'écran 02 (30/11/2026, `feat/signup-logo-manuel`)

Fiche Ten'Up sans logo (ou logo trop petit, monogramme) : aucun moyen d'en poser un. Désormais, sous le
bandeau, à droite de la pastille : « Ajouter un logo » (pas de logo affiché) / « Changer le logo ».
Le fichier passe par `prepareSignupImage(file, 'logo')` comme dans la branche manuelle : `draft.logo`,
palette recalculée (la première teinte choisie). Un logo déposé l'emporte sur celui de Ten'Up sur la
carte, dans l'aperçu et à l'envoi ; la ligne `LogoChoiceRow` disparaît et `logo_variant` n'est plus
envoyé. Côté `club-signup`, rien ne change : un fichier `logo` envoyé n'est pas recopié depuis le cache
et les variantes retouchées sont ignorées (`ownLogo`). Pendant la préparation d'une image, les deux
pastilles (logo, photo) sont grisées et « Préparation… » s'affiche sur celle concernée. Une nouvelle
lecture Ten'Up remet `logo` et `photo` à zéro, comme avant.

### 14.12 Retrouver son club par ville (07/12/2026, `feat/club-search-ville`)

Des testeurs ne comprenaient pas qu'il fallait aller chercher le lien du club sur tenup.fft.fr.
L'écran 01 du tunnel et l'étape « Vos équipes » des premiers pas (club sans `tenup_club_id`)
s'ouvrent désormais sur une recherche par ville ; le lien collé reste derrière « J'ai le lien Ten'Up
de mon club » (et un lien venu de la landing, `?tenup=`, ouvre directement ce mode).

**Ce que Ten'Up expose** (relevé le 07/12/2026) : l'autocomplétion publique
`/api/back/public/v1/autocompletion/villes?recherche=<q>&onlyArrondissements=true` (JSON, sans
Queue-it) et la page de résultats `/recherche/clubs/resultats?lat&lng&distance=15&pratique=TENNIS`
(rendue serveur, 24 cartes `#card-recherche-clubs-<id>` par page, `&page=N`, derrière Queue-it).
Les comités et ligues ont un identifiant alphanumérique (`60L00310`) : ignorés.

**Edge `tenup-lookup`**, deux modes en plus (publics comme le reste) :

| Requête | Traitement | Réponse |
|---|---|---|
| `{ cities: "<texte>" }` | 2 à 60 caractères (`cityQuery`), appel direct à l'autocomplétion, délai 4 s ; ni Turnstile ni décompte (pas de Chromium) | `200 { ok, cities: [{ label, city, postal_code, lat, lng }] }` (8 au plus), `[]` au moindre doute |
| `{ search: { lat, lng }, turnstile_token }` | position → URL (`clubSearchUrl`, sinon `400 bad_city`), Turnstile (`403`), `tenup_lookup_throttle` (`429`), worker `kind: 'club-search'` avec attente de tour (18 s, comme l'identité) | `200 { ok, clubs: [{ tenup_club_id, name, city, distance_km }], truncated }` ; `504 tenup_unavailable` sinon |

Le club choisi est ensuite lu par la lecture ordinaire (`{ url: https://tenup.fft.fr/club/<id> }`)
avec un nouveau jeton Turnstile : une recherche et une lecture comptent pour deux dans les 20 / h / IP.

**Worker** : `club-search` (`read-club-search.mjs`), URL validée par la même règle que
`shared/tenupClubSearch.mjs` (rayon 15 km, tennis). La page 1 est ouverte par Chromium, les pages 2
à 4 lues par `fetch` de même origine dans la page : 96 clubs au plus (`truncated` au-delà).
Toulouse : 80 clubs en 2,7 s mesurés en local.

**Front** : `components/signup/TenupClubSearch.tsx` (combobox des villes, 250 ms après la frappe ;
liste des clubs triée par distance ; filtre par nom au-delà de 8 clubs), avec son propre Turnstile,
chargé à la première frappe. Tunnel : un clic lance `lookupTenupClub` (la suite ne change pas, y
compris « déjà sur feelike »). Premiers pas (`ClubImport`) : un clic lit
`/club/<id>/competitions/rencontres` ; sans clé Turnstile (`VITE_TURNSTILE_SITE_KEY`), le champ lien.
Client : `lib/tenupClubSearch.ts`.

Tests : `tests/tenup-club-search.test.mjs` (parseur sur une page réelle allégée, URL, validation),
`tests/tenup-lookup-edge.test.mjs` (modes `cities` / `search`), `tests/tenup-club-search-client.test.mjs`,
`tests/club-signup-tunnel.test.mjs` (parcours ville → club → carte, erreurs, bascule lien).

Mise en service : Edge `tenup-lookup` redéployée ; **worker Ten'Up à redéployer** (sans lui, la
recherche répond « Ten'Up ne répond pas » et le visiteur garde le lien et la saisie à la main).

**Suite du 08/12/2026 (`fix/club-search-landing-loading`)** — retours après la mise en service :

- **Landing** : le champ du hero, de l'échauffement et du bas de page devient « Ville ou code
  postal de votre club » (`TenupForm.astro`). Villes proposées pendant la frappe (même Edge publique,
  mode `cities`, variable de build `PUBLIC_TENUP_LOOKUP_URL` du projet Vercel de la landing),
  « Recherche des villes… » avec spinner, « Aucune ville trouvée » sinon. Choisir une ville (clic,
  tap ou Entrée) ouvre `/inscription?ville=<libellé>&commune=<ville>&lat=…&lng=…` ; le tunnel
  (`landingCity`) repart d'une saisie vide et l'écran 01 lance seul la recherche des clubs dès son
  jeton Turnstile. Saisie envoyée sans choisir (ou sans JavaScript, ou sans la variable) :
  `?ville=<texte>` seul, le tunnel propose les villes. Un lien Ten'Up tapé dans le champ part en
  `?tenup=` (et `?ville=<lien>` vaut `?tenup=`, `draftFromLanding`). Les paramètres lus sont retirés
  de l'adresse (`landingParams`), les `utm_*` restent.
- **États de chargement** : chaque attente a sa ligne `role="status"` avec spinner (`ui.status`,
  `ui.spin` de `TenupClubSearch` : `fl-wait` / `fl-spin` au tunnel, `fs-progress-line` / `fs-spin`
  aux premiers pas) — villes, recherche des clubs (« jusqu'à 10 secondes », vérification anti-robot
  comprise), lecture du club cliqué (spinner dans la ligne du club) ; premiers pas : « Chargement de
  vos équipes… » avant la première lecture (`EquipesStep`, `AppReadyStep`), « Import des équipes ·
  N sur M. Ne fermez pas la page. » pendant l'import en liste (`ClubImport`).

Tests : `club-signup-tunnel.test.mjs` (`landingCity`, `draftFromLanding` avec `?ville=`,
`landingParams`), `first-steps.test.mjs` (chaque attente de l'étape équipes), `landing/tests/build.test.mjs`
(champ ville, coordonnées désactivées tant qu'aucune ville n'est choisie, endpoint).

### 14.13 Photo et logo par défaut (07/12/2026, `feat/onboarding-images-defaut`)

Brief `ONBOARDING_IMAGES_DEFAUT`. Une fiche Ten'Up sans logo ni photo (ex. 62060421) donnait une carte
et un aperçu vides. Branche Ten'Up seulement ; la branche manuelle et les clubs existants ne changent pas.

- **Galerie** (`lib/defaultHeroPhotos.ts`, fichiers dans `public/default-photos/`, servis tels quels) :
  10 photos, 6 tennis et 4 padel, chacune avec sa vignette `-vignette` (480 px). Bandeau de l'écran 02 et
  de l'aperçu (`signupPhoto`) : photo déposée > bandeau Ten'Up > photo choisie dans la galerie
  (`draft.galleryPhoto`) > photo de la galerie choisie d'office (`defaultPhotoFor` : hachage de
  l'identifiant Ten'Up, dans le sport du club — premier sport Ten'Up reconnu, sinon tennis ; au hasard
  d'un club à l'autre mais stable au rechargement). Mention « Photo d'illustration » sur le bandeau.
  Déposer une photo efface le choix de galerie.
- **Galerie réservée aux clubs sans photo Ten'Up** (07/12/2026, `fix/galerie-ecran02`) : si `banner_url`
  existe (repli `installation_image` compris), ni message, ni bouton, ni grille — seul « Changer la
  photo » (fichier) reste ; un `galleryPhoto` resté dans un ancien brouillon est ignoré (carte, aperçu
  et envoi suivent le bandeau Ten'Up). Sans `banner_url`, sous la carte : « Ten’Up n’a pas de photo de
  votre club : nous en avons choisi une d’illustration. » (« … vous avez choisi une photo
  d’illustration. » après un choix) et « Choisir une autre photo dans la galerie » (`aria-expanded`,
  `aria-controls`, `aria-describedby` vers le message), qui ouvre la grille (boutons radio, flèches,
  sport du club d'abord). Après une photo déposée, le bouton redevient « Choisir une photo dans la
  galerie », sans message.
- **Logo dessiné** (`lib/generatedLogo.ts`) : sans logo déposé ni logo Ten'Up affichable (absent ou
  `monogram`), disque `--brand-fill` et initiales `--brand-foreground` (`brandTokens`, ≥ 4,5:1 même
  sur `#e8c547`), 512 px, initiales de `clubInitials` (celles de la carte). Il suit le nom et la couleur.
- **Envoi** : le navigateur relit la photo de la galerie et l'envoie en `photo_illustration`, le logo
  dessiné en `logo_generated` (PNG). `club-signup` ignore chacun si `photo` ou `logo` est là ; la photo
  de galerie compte comme une photo envoyée (côté serveur, elle l'emporterait sur le bandeau Ten'Up ;
  le tunnel n'en envoie plus quand ce bandeau existe) ; le
  logo dessiné n'est posé que si aucun autre logo n'en sort (copie Ten'Up, retouché, monogramme →
  dessiné et original gardé), sinon il est supprimé du stockage.
- **Reconnaissance par le nom de fichier** (`shared/defaultImages.mjs`) : `<ts>-hero-illustration.<ext>`
  (`isIllustrationPhoto`) et `<ts>-logo-generated.png` (`isGeneratedLogo`). Aucune migration, aucun
  indicateur : remplacer l'image dans le BO change l'URL. La vitrine affiche « Photo d'illustration »
  sur le bandeau (`HeroSection`) ; « Compléter votre site » garde « Une photo d'accueil » à faire
  (« Remplacez la photo d'illustration… ») et ajoute **« Votre logo »** (6 éléments au lieu de 5),
  fait dès qu'un logo autre que dessiné est posé.
- **Photos provisoires** : les fichiers livrés sont des courts dessinés (SVG rendus en JPEG), en
  attendant les photos générées. Les remplacer en gardant les noms (2400 × 1350 environ, < 5 Mo,
  vignette 480 px), ou changer l'extension dans `DEFAULT_PHOTOS`. Ni visage reconnaissable, ni logo, ni
  texte. Prompts de génération : brief `ONBOARDING_IMAGES_DEFAUT` §8.
- **Tests** : `tests/default-images.test.mjs` (fichiers, choix stable, contraste, dessin, noms),
  `club-signup-tunnel` (carte, galerie au clavier, envoi, monogramme), `club-signup-edge` (noms rangés,
  logo dessiné seulement à défaut, PNG seul), `site-verification`, `tenup-site-import`,
  `dashboard-checklist` (« Votre logo »).
