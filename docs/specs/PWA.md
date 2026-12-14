# Spec — PWA CAC Tennis

> Statut : prêt pour développement
> Dernière mise à jour : 2026-04-26

---

## Vue d'ensemble

Application web progressive (PWA) publique à destination des membres du club CAC Tennis.
Elle se nourrit de données gérées dans le back-office existant (`tmc-tournament-manager`).

Trois onglets de navigation : **Actu** (Actualités + Événements fusionnés en sous-onglets), **Match équipes** (rencontres interclubs, lecture) et **Live** (live score).

---

## Architecture

### Monorepo

La PWA vit dans le dossier `/pwa` à la racine du repo existant. C'est un projet Vite autonome — son propre `package.json`, sa propre config — mais dans le même repo Git.

```
tmc-tournament-manager/         ← Back-office (inchangé)
  src/
  docs/
  pwa/                          ← PWA (nouveau projet Vite autonome)
    src/
    public/
    package.json
    vite.config.ts
    ...
```

### Stack technique

| Élément | Choix | Raison |
|---|---|---|
| Framework | React 19 + TypeScript | Cohérent avec le BO |
| Build | Vite | Cohérent avec le BO |
| Style | Tailwind CSS v4 + tokens CSS du BO | Cohérence visuelle |
| PWA | `vite-plugin-pwa` | Plugin officiel Vite, gère manifest + service worker |
| Données | Supabase JS v2 (même instance que le BO, clé `anon`) | Pas de nouveau back |
| Realtime | Supabase Realtime (canal `live_matches`) | Déjà anticipé dans la spec Live Score |
| Navigation | React Router v7 | Cohérent avec le BO |
| Fetching | TanStack Query v5 (`@tanstack/react-query`) | Cache, refetch auto, états loading/error |
| Markdown | `react-markdown` | Rendu des descriptions et contenus Actus/Events |

### Déploiement (Vercel — deux projets, un seul repo)

| Projet Vercel | Root Directory | Description |
|---|---|---|
| `tmc-bo` (existant) | `/` | Back-office admin |
| `tmc-pwa` (à créer) | `pwa/` | PWA publique |

Configuration dans le dashboard Vercel du projet PWA : **Settings → General → Root Directory → `pwa/`**

Variables d'environnement à configurer sur le projet Vercel PWA :
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

---

## Prérequis Supabase avant de démarrer le dev

### 1. Créer la table `actus`

Voir `docs/specs/ACTUS.md` pour le détail complet. Migration à exécuter dans le dashboard Supabase :

```sql
CREATE TABLE actus (
  id           UUID        DEFAULT gen_random_uuid() PRIMARY KEY,
  titre        TEXT        NOT NULL,
  contenu      TEXT        NOT NULL,
  image_urls   TEXT[]      NOT NULL DEFAULT '{}',
  published    BOOLEAN     NOT NULL DEFAULT false,
  published_at TIMESTAMPTZ,
  created_at   TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at   TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE TRIGGER actus_updated_at
  BEFORE UPDATE ON actus
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE actus ENABLE ROW LEVEL SECURITY;
```

### 2. Policies RLS — lecture publique (rôle `anon`)

```sql
-- Actus : publiques uniquement (brouillons invisibles depuis la PWA)
CREATE POLICY "actus_anon_select"
  ON actus FOR SELECT TO anon USING (published = true);

-- Actus : admins voient tout (brouillons inclus)
CREATE POLICY "actus_authenticated_select"
  ON actus FOR SELECT TO authenticated USING (true);
CREATE POLICY "actus_insert"
  ON actus FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "actus_update"
  ON actus FOR UPDATE TO authenticated USING (true);
CREATE POLICY "actus_delete"
  ON actus FOR DELETE TO authenticated USING (true);

-- Events : lecture publique (actuellement restreinte à authenticated)
CREATE POLICY "events_anon_select"
  ON events FOR SELECT TO anon USING (true);

-- Live matches : lecture publique (actuellement restreinte à authenticated)
CREATE POLICY "live_matches_anon_select"
  ON live_matches FOR SELECT TO anon USING (true);
```

### 3. Supabase Realtime

Activer Realtime sur `live_matches` depuis le dashboard : Table Editor → `live_matches` → Enable Realtime.
(Si ce n'est pas déjà fait — voir spec LIVE_SCORE.md)

### 4. Bucket `actu-images`

```sql
INSERT INTO storage.buckets (id, name, public)
VALUES ('actu-images', 'actu-images', true);

CREATE POLICY "actu_images_read"
  ON storage.objects FOR SELECT USING (bucket_id = 'actu-images');
CREATE POLICY "actu_images_write"
  ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'actu-images');
CREATE POLICY "actu_images_delete"
  ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'actu-images');
```

---

## Types TypeScript

Copier les types suivants depuis `../src/types.ts` du BO dans `pwa/src/types.ts` :
`ClubEvent`, `EventType`, `LiveMatch`, `LiveMatchStatus`, `LiveMatchType`, `LiveSet3Format`, `LiveMatchWinner`

Ajouter le nouveau type `Actu` :

```ts
export interface Actu {
  id: string;
  titre: string;
  contenu: string;           // Markdown
  image_urls: string[];      // 0..N images
  published: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}
```

---

## Design system

### Couleurs

Copier `src/index.css` du BO dans `pwa/src/index.css` (tokens CSS identiques). Palette :

| Token CSS | Valeur hex | Usage |
|---|---|---|
| `--primary` | `#e51828` | Couleur principale : fonds des CTA, badges |
| `--primary-ink` | `#e51828` (CAC) | La principale écrite en texte / trait sur blanc, assombrie à 4,5:1 par `lib/theme.ts` pour un club en couleur claire |
| `--secondary` | `#f1818a` | Accents, hovers |
| `--accent` | `#f9c9cd` | Fonds légers |
| `--background` | `~#ffffff` | Fond principal |

### Typographie

Police **Manrope** — importer depuis Google Fonts dans `pwa/index.html` :
```html
<link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&display=swap" rel="stylesheet">
```

### Composants spécifiques mobile

- **BottomNav** : `position: fixed; bottom: 0` — hauteur 56px + `padding-bottom: env(safe-area-inset-bottom)` pour iPhone
- **AppHeader** : logo CAC Tennis + nom "CAC Tennis", hauteur 56px, fond blanc, ombre légère
- **Retour** (14/11/2026) : tout lien interne vers une sous-page passe `state: { from }` (`fromHere`, `components/layout/useGoBack.ts`). Le bouton Retour (header et live immersif) revient à cette origine si elle est sûre, sinon au parent déclaré dans `headerConfig.ts`. Ex. Live → « Voir la rencontre » → Retour = Live ; fiche rencontre → score live → Retour = la fiche. Connexion sans origine → `/actu`. Pas de barre d'onglets sur les écrans d'auth ; l'onglet reste actif sur les sous-pages de sa rubrique.
- **Position de défilement** (15/11/2026) : au Retour (app ou navigateur), une liste revient là où on l'avait laissée (`useScrollMemory`, par conteneur et par entrée d'historique) ; une nouvelle navigation repart en haut.
- **Chargement et erreurs** (15/11/2026) : jamais d'écran blanc (`AppLoading` au démarrage), un squelette au premier chargement, « Impossible de charger … » + Réessayer si rien n'est affiché, un bandeau « Actualisation impossible » si des données le sont déjà. Une fiche (actu, événement, live) supprimée affiche « introuvable », sans Réessayer. Messages toujours en français (`uiMessage`).
- **Cartes** : `rounded-xl`, ombre légère (`shadow-sm`), zone de tap minimum 44px
- **Badge LIVE** : fond rouge `#e51828`, texte blanc, animation `pulse` CSS
- **États de chargement** : skeleton cards (pas de spinner générique)
- **Layout** : `padding-top: 56px` (header) + `padding-bottom: 70px` (bottom nav) sur le contenu principal

---

## Fonctionnalités — v1

### Navigation

```
[ Actu ]   [ Match équipes ]   [ Live ]
        ← bottom navigation →
```

Route racine `/` → redirige vers `/actu`.

> Le label de l'onglet **Actu** (compact, pour tenir à côté de « Match équipes ») diverge volontairement du titre du header **Actualités** (long). C'est le seul cas où nav-label et header-title divergent. L'onglet **Live** correspond à la route `/matches` (header `Live`). Icône centrale **Match équipes** : bouclier + coche (`TeamMatchesIcon`).

---

### Onglet Actu — `/actu` (Actualités + Événements fusionnés)

Page `ActuPage.tsx` : deux sous-onglets **soulignés** (style iOS Mail) gérés par `?tab=actus|events` (`useSearchParams`, défaut `actus`), composant `ActuTabSwitcher`. Selon le sous-onglet, monte `<ActusFeed />` ou `<EventsFeed />` — chaque flux conserve sa logique de fetch (mêmes requêtes Supabase, même `PullToRefreshWrapper`).

Compat : les anciennes URLs `/actus` et `/evenements` redirigent vers `/actu?tab=actus` / `/actu?tab=events`.

**Sous-onglet Actualités (`ActusFeed.tsx`)** :
- Source : table `actus`, filtre `published = true`, tri `published_at` DESC.
- Cartes `ActuCard` (image, titre, extrait, date), bouton "Voir plus" (load more via `useInfiniteQuery`).
- Clic → détail `/actus/:id` (`ActuDetailPage.tsx`, retour vers `/actu?tab=actus`).
- État vide : "Aucune actualité pour l'instant".

**Sous-onglet Événements (`EventsFeed.tsx`)** :
- Source : table `events`, événements à venir uniquement (`date_fin >= now` ou, à défaut, `date_debut >= now`), tri `date_debut` ASC.
- Cartes `EventCard` (badge type coloré, titre, dates, image, prix).
- Clic → détail `/evenements/:id` (`EventDetailPage.tsx`, retour vers `/actu?tab=events`).
- État vide : "Aucun événement à venir".

---

### Onglet Match équipes — `/matches-equipes` (lecture)

**Source de données** : tables `team_saisons`, `team_competitions`, `team_equipes`, `team_etapes`, `team_rencontres` (exposées en lecture `anon` par la migration `20260611_team_matches_pwa_read.sql`). **`team_match_lines` (joueurs nominatifs) n'est jamais requêté côté PWA.**

**Page (`MatchesEquipesPage.tsx`)** : rencontres à venir / passées des équipes du club, filtrables par saison et par équipe.
- Filtres dans l'URL (14/11/2026) : `?saison=` (défaut = saison active), `?equipe=` (défaut = toutes), `?periode=passes` (défaut = À venir). Le Retour depuis une fiche rencontre retrouve la liste filtrée.
- Trois queries React Query indépendantes : saisons (cache long), compétitions + équipes de la saison, rencontres (2 round-trips : `team_etapes` puis `team_rencontres`, jointure côté client via `etape_id → equipe_id → competition_id`).
- Filtrage à venir / passés côté client : une rencontre reste « à venir » tant qu'elle n'est pas terminée — passée seulement si WO, résultat confirmé (`confirmed_at`) ou minuit du jour de la rencontre dépassé ; une rencontre en live reste à venir le jour de la rencontre (un live jamais clos ne la retient pas au-delà). Liste groupée par jour (en-tête figé, plus d'espace avant un jour qu'avant une compétition) puis par compétition ; jours croissants dans À venir, décroissants dans Passés ; heure croissante dans une section.
- `MatchEquipeFilterBar` : commandes texte Saison + Équipe sur une ligne, segmented À venir / Passés avec compteurs. Rouge de marque réservé à l'état actif et au direct.
- `CalendarExport` : icône **Calendrier** dans le header, à gauche du profil (connecté uniquement) ; exporte la saison et l'équipe filtrées, rappelées en sous-titre de l'aperçu « Exporter le calendrier ».
- `MatchEquipeFilterSheet` : bottom sheet ouvert au clic sur un chip (liste d'options + check sur l'option active).
- `MatchEquipeCell` : ligne de liste (maquette A2) — pastille maison (au club) ou avion (déplacement) + barre latérale, adversaire en entier, « Équipe N · 9h » (heure en gras si ≠ 9h). À droite : « En direct » + score pour un live, « Provisoire » / « En attente » pour une rencontre commencée, score + puce V / D / N dans Passés (méta « Journée n » ou stade final). Sous la méta, la compo des rencontres à venir (`TeamCompoSummary`, 21/11/2026, cf. `TEAM_MATCHES_PWA.md`).
- `ResultChip` (14/11/2026) : puce d'issue partagée par la liste (lettre) et la fiche rencontre (mot). Victoire `#1f7a3a` sur `#e7f3ea`, Défaite `#b42318` sur `#fdeceb`, Nul `#5c5553` sur `#f1efee` (contraste AA) ; le rouge de marque reste au direct et aux actions. Fiche : puce sous le score, « Changer la date » masqué une fois la rencontre confirmée, « Modifier le résultat » en lien discret. Vocabulaire unique Victoire / Défaite / Nul.
- Noms de clubs : `formatClubName` (`shared/`) à l'affichage — « ASSOCIATION TENNIS MONTAUBAN A.T.M 2 » → « Association Tennis Montauban A.T.M 2 » ; casse mixte intacte, base inchangée.
- Fiche rencontre sans match (14/11/2026) : membre → « Aucun match pour l'instant » + Photographier les feuilles de match / Ajouter un match manuellement ; invité → « Matchs à venir » + « Se connecter pour suivre la rencontre ». « Changer la date » toujours souligné.
- Section « Compo » de la fiche rencontre (19/11/2026) : liste des joueurs retenus par le capitaine, entre l'en-tête et « Matchs ». Voir `TEAM_MATCHES_PWA.md`, *Compo d'équipe*.
- `labels.ts` : helpers `formatGenre`, `formatCategorie`, `competitionShortLabel`, `competitionLabel` (nom complet, suffixe genre + catégorie seulement s'il manque ; liste et sélecteur d'équipe).
- **Annonce des rencontres à venir** (14/12/2026, brief « visuels d'annonce » §3) : `AnnounceCard` en tête de l'onglet À venir (« Annoncer le week-end · N rencontres · Week-end du … ») et `AnnounceButton` sur la fiche d'une rencontre à venir (ni WO, ni confirmée). Droits dédiés `useCanAnnounce` (`lib/announce.ts`) : admin (`course_is_admin`) pour toutes les équipes, capitaine (`team_equipe_captains`, sa ligne) pour les siennes ; ne reprend pas `team_can_reschedule`. Membre ou visiteur : rien, pas de bouton grisé. Rencontres : `announceItems` — semaine (lundi → dimanche) de la première rencontre annonçable parmi celles que l'utilisateur peut annoncer, **passée à J+1** comme le BO, 8 au plus. La feuille (`AnnounceSheet`) rend l'**image story** 1080 × 1920 du modèle du club (`videos.defaults.rencontres`, défaut du sujet sinon) à son `posterTime` — le programme : récap, ou l'écran de la rencontre unique — via `lib/announceStory.ts`, chargé par `import()` : `shared/videoTemplates`, polices et ce module sont **hors du pré-cache** du service worker (`globIgnores`). Sans compo : l'image fixe (récap ou écran de fin) n'en montre pas, d'où aucune case « équipe jeune » dans l'app. Logos adverses par la jointure `tenup_clubs`. « Partager » (pointeur tactile + `canShare({ files })`) ou « Télécharger », via `savePosters` ; annulation silencieuse. Pas de vidéo sur téléphone (phase 2).
- États vides : "Aucune saison disponible.", "Aucune rencontre à venir ou en cours." / "Aucune rencontre passée.". Chargement : squelette de la liste. Échec : « Impossible de charger les rencontres » + Réessayer (bandeau discret si seule l'actualisation échoue).

> Hors scope v1 : page détail d'une rencontre, édition/création (reste BO), exposition des joueurs.

---

### Onglet Live — `/matches`

**Source de données** : table `live_matches`, Supabase Realtime

**Page (`MatchesPage.tsx`)** :
- Affiche : matches du jour (`match_date = today`) + matchs à venir (`match_date > today`), status ≠ `finished`
- Exception : les matches `finished` du jour restent affichés (retirés à minuit)
- Tri : matches `live` en premier (mis en évidence), puis par `match_date` + `start_time` ASC
- Realtime : s'abonner aux changements de `live_matches` → refetch automatique via React Query (`invalidateQueries`)

**Carte match (`MatchCard.tsx`)** :
- Status `live` → badge "LIVE" animé (pulse rouge), score affiché set par set, carte mise en évidence (bordure rouge ou fond légèrement coloré)
- Status `pending` → heure prévue, joueurs, "Commence à HH:MM"
- Status `finished` → score final, badge "Terminé"
- Double : afficher "Équipe 1 : Prenom Nom / Prenom Nom" vs "Équipe 2 : ..."

**Realtime** :
```ts
useEffect(() => {
  const channel = supabase
    .channel('live_matches_pwa')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'live_matches' }, () => {
      queryClient.invalidateQueries({ queryKey: ['matches'] });
    })
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}, [queryClient]);
```

**Requête Supabase** :
```ts
const today = new Date().toISOString().split('T')[0]; // "YYYY-MM-DD"
const { data } = await supabase
  .from('live_matches')
  .select('*')
  .gte('match_date', today)
  .order('match_date', { ascending: true })
  .order('start_time', { ascending: true });
// Filtrer côté client : exclure finished dont match_date < today
```

---

## Structure de fichiers

```
pwa/
├── public/
│   └── icons/
│       ├── icon-192.png        # Généré depuis le logo PNG CAC Tennis
│       └── icon-512.png        # Généré depuis le logo PNG CAC Tennis
├── src/
│   ├── lib/
│   │   └── supabase.ts         # Client Supabase (clé anon publique)
│   ├── types.ts                # Types partagés (copiés/adaptés depuis le BO)
│   ├── components/
│   │   ├── layout/
│   │   │   ├── AppHeader.tsx   # Header avec logo + "CAC Tennis"
│   │   │   └── BottomNav.tsx   # Navigation bas de page — 3 onglets
│   │   ├── actus/
│   │   │   └── ActuCard.tsx    # Carte d'une actu dans la liste
│   │   ├── events/
│   │   │   └── EventCard.tsx   # Carte d'un événement dans la liste
│   │   └── matches/
│   │       ├── MatchCard.tsx   # Carte d'un match (pending/live/finished)
│   │       └── LiveBadge.tsx   # Badge animé "LIVE"
│   ├── pages/
│   │   ├── ActuPage.tsx        # Onglet Actu : sous-onglets Actualités/Événements
│   │   ├── ActuDetailPage.tsx  # Détail d'une actu (markdown rendu)
│   │   ├── EventDetailPage.tsx # Détail d'un événement (markdown rendu)
│   │   ├── MatchesEquipesPage.tsx # Rencontres interclubs (lecture, filtres)
│   │   └── MatchesPage.tsx     # Live : matches du jour + à venir, realtime
│   ├── App.tsx                 # Router + layout (Header + BottomNav + <Outlet>)
│   ├── main.tsx                # Point d'entrée
│   └── index.css               # Tokens CSS du BO + ajouts mobile (safe-area, etc.)
├── index.html                  # Import Manrope + meta PWA
├── package.json
├── vite.config.ts              # Inclut vite-plugin-pwa
├── tailwind.config.js
└── tsconfig.json
```

---

## Configuration vite-plugin-pwa

Dans `vite.config.ts` :

```ts
import { VitePWA } from 'vite-plugin-pwa';

VitePWA({
  registerType: 'autoUpdate',
  manifest: {
    // Neutre depuis le 14/11/2026 : App.tsx pose le manifest du club (nom, nom court,
    // icônes carrées et maskable dessinées depuis le logo, lib/appIcons.ts).
    name: 'Application du club',
    short_name: 'Club',
    description: "L'application de votre club",
    theme_color: '#e51828',
    background_color: '#ffffff',
    display: 'standalone',
    start_url: '/',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  },
  workbox: {
    globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
    runtimeCaching: [
      {
        // Assets Storage uniquement ; ne jamais cacher REST/Auth/Realtime dans le SW.
        urlPattern: ({ url }) => url.hostname.includes('supabase.co') &&
          url.pathname.startsWith('/storage/v1/object/public/'),
        handler: 'StaleWhileRevalidate',
        options: { cacheName: 'supabase-storage', expiration: { maxAgeSeconds: 60 * 5 } },
      },
    ],
  },
})
```

---

## Dépendances (`pwa/package.json`)

```json
{
  "dependencies": {
    "@supabase/supabase-js": "^2.0.0",
    "@tanstack/react-query": "^5.0.0",
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "react-markdown": "^9.0.0",
    "react-router-dom": "^7.0.0"
  },
  "devDependencies": {
    "@tailwindcss/vite": "^4.0.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "@vitejs/plugin-react": "^4.0.0",
    "tailwindcss": "^4.0.0",
    "typescript": "^5.0.0",
    "vite": "^6.0.0",
    "vite-plugin-pwa": "^0.21.0"
  }
}
```

---

## Ordre d'implémentation recommandé

1. **Supabase** : exécuter les migrations SQL (table `actus`, policies RLS anon, bucket `actu-images`), activer Realtime sur `live_matches`
2. **Module Actus BO** : implémenter `docs/specs/ACTUS.md` pour avoir des données de test
3. **PWA setup** : init Vite dans `/pwa`, installer les dépendances, copier les tokens CSS, configurer `vite-plugin-pwa`
4. **PWA layout** : `AppHeader` + `BottomNav` + routing React Router
5. **Onglet Matches** : prioritaire — valide le Realtime + toute la chaîne Supabase `anon`
6. **Onglet Événements** : lecture simple
7. **Onglet Actus** : lecture simple + page détail
8. **Icônes PWA** : redimensionner le logo PNG en 192×192 et 512×512, placer dans `pwa/public/icons/`
9. **Déploiement Vercel** : créer le projet `tmc-pwa`, pointer Root Directory sur `pwa/`, configurer les variables d'env

---

## Feature : Pull-to-Refresh (Actus & Événements)

> Module PWA · `pwa/src/`

### Objectif

Geste "tirer pour rafraîchir" sur `/actus` et `/evenements`. Implémenté via un hook natif (Pointer Events) — aucune librairie externe.

### Comportement

1. Tirer vers le bas depuis le haut de la liste (scroll à 0).
2. Spinner apparaît progressivement en haut de la zone.
3. Seuil atteint (~80 px) → spinner se fixe, rechargement déclenché.
4. Données rechargées → spinner disparaît.
5. Tirage partiel → snap-back sans rechargement.
6. Rechargement en cours → geste ignoré.
7. Desktop (souris) → aucun effet.

### Fichiers à créer / modifier

#### `pwa/src/hooks/usePullToRefresh.ts` — nouveau

```ts
function usePullToRefresh(options: {
  onRefresh: () => Promise<void>;
  isRefreshing: boolean;
  containerRef: React.RefObject<HTMLElement>;
}): { pullProgress: number; isDragging: boolean }
```

**Logique :**
- `pointerdown` sur `containerRef.current` ; `pointermove / pointerup / pointercancel` sur `document`.
- Listener `touchmove` **non-passif** sur `containerRef.current` avec `e.preventDefault()` quand `delta > 0` — indispensable pour éviter que le scroll natif consomme le geste (envoie un `pointercancel` après ~10-15 px).
- S'active uniquement si `pointerType === 'touch'`, `scrollTop === 0` au `pointerdown`, `isRefreshing === false`.
- `THRESHOLD = 80` px. `pullProgress = Math.min(deltaY / THRESHOLD, 1)`.
- Au `pointerup` : si `pullProgress === 1` → appelle `onRefresh()` ; sinon → reset.
- `isDragging` : couper la transition CSS pendant le tirage actif.

#### `pwa/src/components/layout/PullToRefreshWrapper.tsx` — nouveau

```ts
interface Props {
  onRefresh: () => Promise<void>;
  isRefreshing: boolean;
  children: React.ReactNode;
}
```

Structure : `<div ref={containerRef} className="overflow-y-auto h-full relative">` avec indicateur spinner en `absolute`.

**Comportement visuel :**
- Repos : `translateY(-48px)` (caché). Seuil atteint : `translateY(12px)`.
- Rotation : `rotate(${pullProgress * 360}deg)` pendant tirage ; `spin` CSS continu pendant `isRefreshing`.
- Transition `transform 0.2s ease` uniquement pendant snap-back (pas pendant tirage actif).
- `children` se translate de `translateY(${pullProgress * 60}px)` pendant tirage.
- Spinner : SVG inline (cercle arc manquant), couleur `text-primary`.

#### `pwa/src/pages/ActusPage.tsx` — modification

```tsx
const { data, fetchNextPage, isFetching, isFetchingNextPage, isError, hasNextPage, refetch } =
  useInfiniteQuery({ ... });

const isRefreshing = isFetching && !isFetchingNextPage;

return (
  <PullToRefreshWrapper onRefresh={async () => { await refetch(); }} isRefreshing={isRefreshing}>
    {/* contenu existant inchangé */}
  </PullToRefreshWrapper>
);
```

#### `pwa/src/pages/EventsPage.tsx` — modification

```tsx
const { data: events, isLoading, isError, isFetching, refetch } = useQuery({ ... });

return (
  <PullToRefreshWrapper onRefresh={async () => { await refetch(); }} isRefreshing={isFetching}>
    {/* contenu existant inchangé */}
  </PullToRefreshWrapper>
);
```

### Ce qui ne change pas

- `AppHeader`, `BottomNav`, routing.
- `ActuCard`, `EventCard`.
- Aucune dépendance npm ajoutée.
- Comportement "Voir plus" de `ActusPage`.

### Contraintes

- `PullToRefreshWrapper` prend `100%` de la hauteur et gère le scroll vertical.
- Ne pas interférer avec le scroll horizontal ni les swipes React Router.
- Tester sur iOS Safari (PWA installée) et Android Chrome — désactiver `overscroll-behavior-y: contain` si conflit avec PTR natif du navigateur.

### Critères de succès

- [ ] Tirage déclenche rechargement visible sur Actus et Événements
- [ ] Tirage partiel < seuil → snap-back, pas de rechargement
- [ ] Rechargement en cours → pas de second déclenchement
- [ ] Spinner disparaît dès les données rechargées
- [ ] Desktop (souris) → aucun effet
- [ ] Pas de conflit avec PTR natif iOS/Android

---

## Évolutions futures (hors scope v1 — ne pas implémenter)

- Notifications push (service worker déjà prêt via `vite-plugin-pwa`)
- Auth admin dans la PWA pour la saisie du live score
- Publication automatique des actus sur Facebook (via Supabase Edge Function + Graph API)
- Trombinoscope des joueurs du club
- Gestion du bar
- Inscription aux événements depuis la PWA


## Correctif sécurité — audit du 05/09/2026

Le rendu éditorial utilise `rehype-raw` puis `rehype-sanitize` avec une liste
contrôlée de balises/attributs. Le soulignement `<u>` de l'éditeur est conservé ;
styles, scripts, formulaires et contenus embarqués actifs sont supprimés dans
l'aperçu BO et les détails PWA. Les liens, listes, images et légendes sont conservés.
Le contrat réside dans les deux copies de `src/lib/markdown.ts` (BO et PWA),
validées avec les dépendances propres à chaque application.

La résolution d'un club introuvable/suspendu ne bascule plus vers CAC Tennis.
Le chargement hors ligne à froid reste une limite à traiter dans le lot PWA suivant.
→ Traité le 14/11/2026 (PR5 du brief UX) : `navigateFallback: 'index.html'` explicite, bandeau
`OfflineNotice` quand le réseau manque ; les données restent celles du dernier chargement.


## Réduction des appels réseau — septembre 2026

- Un `AuthProvider` partage la session entre les consommateurs. `INITIAL_SESSION` remplace
  les lectures `getSession()` répétées ; le renouvellement du JWT ne recharge pas la configuration.
- `SessionQueryProvider` crée un cache mémoire distinct à chaque connexion/déconnexion ou changement
  de compte. Aucune donnée de la session précédente n'est réutilisée. Les clés restent scopées par club.
- Les contenus (actus, événements, détails et rencontres) restent frais 60 secondes : navigation
  aller-retour et focus pendant ce délai ne déclenchent pas de nouvelle lecture. Après expiration,
  retour sur la page, retour au premier plan ou reconnexion réseau revalident les données.
  Le tirer-pour-rafraîchir reste immédiat, même pendant ce délai. Il n'y a pas de polling éditorial.
- La configuration visuelle est mutualisée par TanStack Query pendant 5 minutes : une seule
  requête pour le shell, le header et la bannière. Aucune lecture de `club_settings` en anonyme,
  conformément aux permissions actuelles. Retour aux valeurs par défaut à la déconnexion.
- Le Live garde `staleTime: 0`, Realtime et le polling de secours toutes les 30 secondes
  (suspendu en arrière-plan par TanStack Query). Les INSERT/UPDATE sont filtrés par club et les
  notifications regroupées par fenêtres de 250 ms. Les DELETE, non filtrables côté Realtime,
  ne déclenchent une lecture que si leur ID figure dans le cache courant. Une reconnexion du
  canal revalide la liste. Seule la clé exacte du club est invalidée.
- Les noms des gestionnaires Live sont chargés par ensemble d'IDs triés, en cache 5 minutes :
  modifier le score n'entraîne plus une nouvelle lecture des mêmes profils. La sélection est limitée
  à `id, prenom, nom`. Ceci ne remplace pas le futur durcissement RLS de `profiles`.
- Aucune requête d'équipes n'est lancée si la saison ne contient aucune compétition.
- Ce cache est en mémoire ; aucune réponse REST/Auth/Realtime n'est ajoutée au Service Worker.

Validation : `npm run test:pwa-network` (React réel en DOM simulé, Supabase simulé).
Aucune migration ni Edge Function à déployer pour ce lot.


### Saisie Live confirmée

Depuis le lot fiabilité Live, la saisie attend la confirmation serveur et désactive les
commandes pendant l'enregistrement. Les conflits entre fenêtres et reprises de contrôle
sont détectés avec `live_matches.revision`. Les erreurs offrent une relecture explicite,
sans rejouer automatiquement une écriture. Un match libéré ou géré par un autre compte
reste consultable en lecture seule depuis son écran. Voir `LIVE_SCORE.md`, section Fiabilité.


### Visibilité des résultats Live

L'onglet Live conserve les matchs terminés pendant trois jours après `finished_at`, triés du plus récent au plus ancien.
Les matchs en attente/en cours et ceux sans date de fin restent visibles. Le filtre est
appliqué dans la requête Supabase ; il remplace la restriction à `match_date >= aujourd'hui`.
Les données restent en base. Voir la règle commune BO/PWA dans `LIVE_SCORE.md`.

## Audience — décembre 2026

`AppShell` appelle `recordVisit` (`lib/visits.ts`) au lancement, au changement de session et au
retour au premier plan. La RPC `pwa_visit_record` garde une ligne par club, jour (Paris) et
appareil, rattachée au membre s'il est connecté ce jour-là. Un appel par jour et par état de
session au plus (marqueur `pwa-visit-sent`). L'identifiant d'appareil est aléatoire, renouvelé
après 13 mois, et ne sert qu'à ce comptage (mesure d'audience exemptée de consentement).
Lecture côté BO : écran `/admin/audience` (RPC `pwa_audience`, admins). Vercel Web Analytics
reste injecté, il ne mesure plus que la tendance.
