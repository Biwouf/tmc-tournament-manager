# Landing `www.feelike.pro`

Site marketing **statique** de la plateforme (brief S1). Astro 7, aucun JavaScript de framework :
quatre petits scripts en ligne (score animé, barre fixe mobile, menu mobile, villes proposées sous le champ ville) et, si configuré,
Plausible. Tout le texte est dans le HTML généré.

Maquette de référence : `docs/briefs/design_handoff_saas_onboarding/Main.dc.html` (non versionnée).
Tokens repris de `tokens/` (palette « Terre battue » seulement) dans `src/styles/tokens.css`.

## Développement

```bash
cd landing
npm ci
npm run dev                    # http://localhost:4321
npm run build && npm test      # astro check + build statique, puis vérification du HTML de dist/
PUBLIC_SIGNUP_URL=https://admin.feelike.pro/inscription sh -c 'npm run build && npm test'   # CTA vers le tunnel
```

Node 22 (Astro 7.3 exige ≥ 22.12).

## Contenu

| Fichier | Rôle |
|---|---|
| `src/pages/index.astro` | Assemble les sections + JSON-LD (`Organization`, `WebSite`, `SoftwareApplication` avec les offres, `FAQPage`) |
| `src/data/content.ts` | Textes des listes (écrans, récit, étapes, comparatif, tarifs, FAQ). Rien que le produit ne fasse aujourd'hui : pas de paiement en ligne, de facture automatique ni de lecture seule avant S9 |
| `src/components/*.astro` | Une section = un composant |
| `src/config.ts` | Lecture des variables `PUBLIC_*` et règle des CTA |
| `src/assets/affiche-resultat.png` | Moitié « Avec feelike.pro » du curseur : affiche de résultat produite par `renderResultPoster()` du BO, données fictives de la rencontre de gauche |
| `src/assets/hero/` | Hero : capture réelle de l'app du CAC Tennis Club (fil des actus, avec photos de joueurs), coupée en deux images 780 px de large (`app-cac-actus` jusqu'à y = 1574, `app-cac-onglets` pour la barre d'onglets) et logo du CAC. La barre d'état et l'indicateur d'accueil sont ajoutés en HTML/CSS aux cotes d'un iPhone. Accord du club CAC donné par Maxime le 22/11/2026 ; accord écrit des personnes photographiées confirmé par Maxime le 25/11/2026 ; aucun autre club sans accord noté ici |
| `src/assets/captures/` | Captures **obligatoires** (le build échoue s'il en manque une). `site` : accueil du site du CAC, **accord écrit des 7 personnes visibles confirmé par Maxime le 25/11/2026** ; `app` + `app-onglets` : app publique du CAC, onglet Équipes, prise le 25/11/2026 à 390 × 844 @2x et coupée à y = 1574 ; `backoffice` : grille Rencontres du BO du CAC, prise le 25/11/2026 et rognée (bandeau, menu plateforme et nom de l'utilisateur exclus) ; clubs et scores seulement, aucun joueur ; `tunnel` : écran réel « C'est bien votre club ? », club fictif |
| `public/` | `robots.txt` (robots IA autorisés), `llms.txt`, `og.png` (1200×630), `favicon.svg`, `favicon.ico` et `apple-touch-icon.png` (tirés de `logo.png`), `logo.png` |
| `src/pages/mentions-legales.astro`, `cgv.astro` | **Contenu à fournir.** Pages en `noindex` et hors sitemap tant qu'elles sont vides |

## Variables d'environnement (Vercel → Settings → Environment Variables)

| Variable | Rôle | Si absente |
|---|---|---|
| `PUBLIC_SIGNUP_URL` | Cible des CTA d'essai (tunnel S3, `https://admin.feelike.pro/inscription`), complétée par `utm_source=landing&utm_content=<emplacement>` (`header`, `barre-mobile`, `saisie-manuelle`, `tarifs-essai`, `tarifs-saison` ; champs ville : `hero`, `echauffement`, `cta-final`) | Les CTA d'essai deviennent « Demander un accès » et mènent au call |
| `PUBLIC_TENUP_LOOKUP_URL` | Edge publique `tenup-lookup` du projet Supabase (`https://<ref>.supabase.co/functions/v1/tenup-lookup`, CORS ouvert, sans clé) : villes proposées sous le champ « Ville ou code postal » | Le champ reste une saisie libre : le tunnel propose les villes au prochain écran |
| `PUBLIC_BOOKING_URL` | Call de 20 min (Cal.com ou agenda Google) | Repli sur `PUBLIC_CONTACT_EMAIL` ; sans les deux, le bouton « Réserver un créneau » est masqué |
| `PUBLIC_ANALYTICS_DOMAIN` | Domaine Plausible (`www.feelike.pro`) | Aucun script chargé |
| `PUBLIC_PRICE_NOTE` | Mention TVA sous le prix Saison | `[mention TVA à confirmer]` |
| `PUBLIC_CONTACT_EMAIL` | Lien « Contact » du pied de page, repli du call | Lien masqué |

Ce sont des variables **de build** : un changement demande un redéploiement.

Événements Plausible (sans cookie) : `cta_trial_click`, `cta_call_click`, `pricing_view`,
`faq_open` (propriété `question`), `cta_tenup_submit` (champ Ten'Up envoyé, propriété `emplacement`). À déclarer comme *goals* dans Plausible.

## Mise en service — opérations à faire par Maxime

Rien de ceci n'est exécuté par le code.

1. **Vercel** : nouveau projet (4ᵉ) sur ce dépôt, *Root Directory* `landing`, preset **Astro**
   (détecté), Node **22.x**. Renseigner les variables ci-dessus en *Production*.
2. **Domaines du projet** : ajouter `www.feelike.pro` (domaine exact : il prime sur le wildcard
   `*.feelike.pro` de la vitrine, comme `admin`) et `feelike.pro`. `vercel.json` redirige déjà
   l'apex en **301** vers `www` ; on peut aussi le régler dans Vercel (*Redirect to www.feelike.pro*, 301).
3. **DNS OVH** (zone `feelike.pro`) : `www` en CNAME vers la cible indiquée par Vercel ; l'apex
   en A vers l'IP indiquée par Vercel. Conserver les enregistrements MX/SPF/DKIM existants
   (cf. `docs/DOMAINS_DELIVERY.md`).
4. **Indexation** : `vercel.json` pose `X-Robots-Tag: noindex` sur tout hôte autre que
   `www.feelike.pro` (previews, `*.vercel.app`). Après mise en ligne : Search Console et Bing
   Webmaster Tools, soumettre `https://www.feelike.pro/sitemap.xml`.
5. **Avant l'ouverture publique** : contenu des mentions légales et des CGV (obligation légale),
   lien de réservation, mention TVA.
