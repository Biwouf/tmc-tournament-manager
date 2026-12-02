// Brief admin du site, PR1 — les trois écrans dédiés (Accueil du site, Tarifs, Partenaires) :
// barre de publication, erreurs au champ, annuler / rétablir, garde de sortie, point d'intérêt
// replié ; et ce qui change sur `/admin/site` (redirection des anciens liens, une seule garde).
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, dirname } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

const project = resolve(import.meta.dirname, '..');
const require = createRequire(resolve(project, 'package.json'));
const ts = require('typescript');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.HTMLElement.prototype.scrollIntoView = function () {};
const React = require('react');
const { act, createElement: h } = React;
const { createRoot } = require('react-dom/client');
const { createMemoryRouter, RouterProvider } = require('react-router-dom');

const CLUB = 'c1';
// Un club `internal` (le CAC) : le lien « Voir le site » doit pourtant être là.
const club = { id: CLUB, slug: 'cac-tennis', name: 'CAC', plan: 'internal', created_via: 'console', status: 'active' };
let stored;
let failWrite = false;
/** Fichiers supprimés du Storage (`deleteConfigImage`). */
let removedKeys = [];
/** PR4 : migration `site_previews` appliquée ? Absente par défaut (PGRST202), comme avant le déploiement. */
let previewRpc = false;
let rpcCalls = [];
let uploadedKeys = [];
const PREVIEW_TOKEN = 'T'.repeat(32);
const supabase = {
  auth: {
    getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  },
  rpc: async (name, args) => {
    rpcCalls.push({ name, args: structuredClone(args) });
    if (/site_preview/.test(name) && !previewRpc) return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
    if (name === 'create_site_preview') return { data: PREVIEW_TOKEN, error: null };
    return { data: null, error: null };
  },
  from(table) {
    assert.equal(table, 'club_settings');
    let patch;
    const q = {
      select() { return patch ? Promise.resolve(failWrite ? { data: null, error: { message: 'TypeError: Failed to fetch' } } : (stored = structuredClone(patch.config), { data: [{ club_id: CLUB }], error: null })) : q; },
      eq() { return q; },
      update(value) { patch = value; return q; },
      maybeSingle() { return Promise.resolve({ data: { config: structuredClone(stored) }, error: null }); },
    };
    return q;
  },
  storage: { from: () => ({
    remove: async (keys) => { removedKeys.push(...keys); return { error: null }; },
    upload: async (key) => { uploadedKeys.push(key); return { error: null }; },
    getPublicUrl: (key) => ({ data: { publicUrl: `https://storage.example/storage/v1/object/public/content-images/${key}` } }),
  }) },
};

const modules = new Map();
function load(file) {
  if (file.endsWith('/lib/supabase.ts')) return { supabase };
  // `import.meta.env` ne se charge pas ici : la règle (`siteUrlFor`) est testée à part.
  if (file.endsWith('/lib/siteUrl.ts')) return { clubSiteUrl: (slug) => `https://${slug}.feelike.pro` };
  if (file.endsWith('/contexts/ClubContext.tsx')) return { useClub: () => ({ clubId: CLUB, club, isSupport: false, loading: false }) };
  if (modules.has(file)) return modules.get(file).exports;
  const module = { exports: {} };
  modules.set(file, module);
  const code = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const localRequire = (name) => {
    if (name.endsWith('.css')) return {};
    if (!name.startsWith('.')) return require(name);
    const path = resolve(dirname(file), name);
    return load([path, `${path}.ts`, `${path}.tsx`, `${path}.mjs`].find(existsSync));
  };
  vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(localRequire, module, module.exports);
  return module.exports;
}

const { ToastProvider } = load(resolve(project, 'src/components/ui/Toast.tsx'));
const { default: SiteGroupPage } = load(resolve(project, 'src/pages/SiteGroupPage.tsx'));
const { default: SiteConfigPage } = load(resolve(project, 'src/pages/SiteConfigPage.tsx'));
const { isActive, NAV_GROUPS } = load(resolve(project, 'src/components/layout/navItems.ts'));
const { siteUrlFor } = load(resolve(project, 'src/lib/siteScreens.ts'));

const flush = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const text = () => document.body.textContent;
const button = (name) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(name));
/** Bouton d'ajout, précédé d'un « + » décoratif. */
const addButtonNamed = (name) => [...document.querySelectorAll('button')].find((b) => b.textContent.replace(/^\+\s*/, '') === name);
// Comme au clavier : le bouton a le focus quand on l'active.
const click = async (element) => { assert.ok(element); element.focus(); await act(async () => element.click()); await flush(); };
const h1 = () => document.querySelector('h1');
async function type(element, value) {
  const proto = element instanceof dom.window.HTMLTextAreaElement ? dom.window.HTMLTextAreaElement : dom.window.HTMLInputElement;
  Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(element, value);
  await act(async () => element.dispatchEvent(new dom.window.Event('input', { bubbles: true })));
}
const labelled = (label) => [...document.querySelectorAll('input, textarea')].find((el) =>
  el.getAttribute('aria-label') === label || document.querySelector(`label[for="${el.id}"]`)?.textContent.startsWith(label));

async function mount(initialEntries, config) {
  stored = structuredClone(config);
  failWrite = false;
  const routes = [
    { path: '/admin/site', element: h(SiteConfigPage) },
    { path: '/admin/site/accueil', element: h(SiteGroupPage, { key: 'home', screen: 'home' }) },
    { path: '/admin/site/tarifs', element: h(SiteGroupPage, { key: 'pricing', screen: 'pricing' }) },
    { path: '/admin/site/partenaires', element: h(SiteGroupPage, { key: 'partners', screen: 'partners' }) },
    { path: '*', element: h('p', null, 'AILLEURS') },
  ];
  const router = createMemoryRouter([{ path: '*', element: h(ToastProvider, null, h(RouterRoutes, { routes })) }], { initialEntries });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(h(RouterProvider, { router })));
  await flush();
  return { router, unmount: async () => { await act(async () => root.unmount()); container.remove(); } };
}
// Les écrans sous un <Routes> interne, comme dans `App` (route « splat » du routeur de données).
const { Routes, Route } = require('react-router-dom');
function RouterRoutes({ routes }) {
  return h(Routes, null, routes.map((r) => h(Route, { key: r.path, path: r.path, element: r.element })));
}

const HOME = { home: { hero_title: 'Le tennis, ici', hero_image: 'https://example.com/hero.jpg', stats: [{ value: '6', label: 'courts' }] } };
const PRICING = { pricing: { page_title: 'Nos tarifs', lessons: [{ name: 'Loisir', price: 210 }] } };

test('écran Accueil : en-tête, lien vers le site pour tous les clubs, sections titrées, point d’intérêt replié', async () => {
  const view = await mount(['/admin/site/accueil'], HOME);
  try {
    assert.equal(document.querySelector('h1').textContent, 'Accueil du site');
    const site = [...document.querySelectorAll('a')].find((a) => a.textContent.startsWith('Voir le site'));
    assert.equal(site.getAttribute('href'), 'https://cac-tennis.feelike.pro');
    assert.equal(site.getAttribute('target'), '_blank');
    assert.deepEqual([...document.querySelectorAll('h2')].map((x) => x.textContent),
      ['Bandeau d’accueil', 'Chiffres clés', 'Teaser école de tennis', 'Teaser infrastructures', 'Bandeau d’appel final']);
    // Replié : pas de sélecteur tant qu'on ne demande pas à recadrer.
    assert.equal(document.querySelector('[title="Cliquez pour définir le point d’intérêt"]'), null);
    assert.match(text(), /Cadrage : centré/);
    const toggle = button('Recadrer cette image');
    assert.equal(toggle.getAttribute('aria-expanded'), 'false');
    await click(toggle);
    assert.equal(toggle.getAttribute('aria-expanded'), 'true');
    const picture = document.getElementById(toggle.getAttribute('aria-controls')).querySelector('img');
    await act(async () => picture.dispatchEvent(new dom.window.Event('load')));
    const overlay = picture.parentElement.querySelector('[title="Cliquez pour définir le point d’intérêt"]');
    overlay.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 });
    await act(async () => overlay.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, clientX: 30, clientY: 70 })));
    assert.match(text(), /Cadrage : point d’intérêt choisi/);
    assert.match(text(), /1 modification non publiée/);
    // Sans la migration `site_previews` (PGRST202), pas de bouton « Aperçu » : rien ne casse.
    assert.equal(button('Aperçu') === undefined, true);
    assert.ok(button('Publier'));
  } finally { await view.unmount(); }
});

test('Annuler remet l’état publié, « Rétablir » rend la saisie ; Publier écrit et affiche l’heure', async () => {
  const view = await mount(['/admin/site/accueil'], HOME);
  try {
    assert.equal(button('Publier'), undefined, 'clean: no bar');
    await type(labelled('Titre'), 'Nouveau titre');
    await type(labelled('Libellé — chiffre clé n° 1'), 'courts couverts');
    assert.match(text(), /2 modifications non publiées/);
    assert.match(document.title, /^Accueil du site · CAC · feelike\.pro$/);
    await click(button('Annuler'));
    assert.equal(labelled('Titre').value, 'Le tennis, ici');
    assert.equal(button('Publier'), undefined, 'back to clean');
    assert.equal(document.activeElement, h1(), 'focus goes to the page title, not <body>');
    assert.match(text(), /Modifications annulées/);
    await click(button('Rétablir'));
    assert.equal(labelled('Titre').value, 'Nouveau titre');
    assert.equal(document.activeElement, h1());
    assert.match(text(), /2 modifications non publiées/);
    await click(button('Publier'));
    assert.equal(document.activeElement, h1(), 'after publishing too');
    assert.equal(stored.home.hero_title, 'Nouveau titre');
    assert.equal(stored.home.stats[0].label, 'courts couverts');
    assert.match(text(), /Publié à \d\d:\d\d/);
    const link = [...document.querySelectorAll('a')].filter((a) => a.textContent.startsWith('Voir le site'));
    assert.equal(link.length, 2, 'header and bar both link to the site');
  } finally { await view.unmount(); }
});

test('Tarifs : erreur sous le champ, liée, focus dessus, résumé dans la barre ; un échec réseau ne perd rien', async () => {
  const view = await mount(['/admin/site/tarifs'], PRICING);
  try {
    const price = labelled('Prix — Loisir');
    assert.ok(price, 'price field');
    assert.ok(addButtonNamed('Ajouter une formule'), 'feminine article');
    assert.match(document.title, /^Tarifs · /);
    await type(price, 'deux cents');
    await click(button('Publier'));
    assert.equal(price.getAttribute('aria-invalid'), 'true');
    const message = document.getElementById(price.getAttribute('aria-describedby'));
    assert.equal(message.textContent, 'Chiffres seulement. Exemple : 250');
    assert.equal(document.activeElement, price, 'focus on the first field in error');
    assert.match(text(), /1 erreur à corriger avant de publier/);
    assert.equal(button('Publier').disabled, true);
    assert.equal(document.querySelector('[role="alert"]').textContent, '1 erreur à corriger avant de publier');
    await type(price, '250');
    assert.equal(price.getAttribute('aria-invalid'), null, 'the error leaves with its cause');
    failWrite = true;
    const publish = button('Publier');
    await click(publish);
    // Tout est dans la barre : la cause en clair, rien de perdu, Annuler et Réessayer.
    assert.match(text(), /Rien n’a été publié : connexion perdue/);
    assert.match(text(), /Vos modifications sont conservées sur cet écran/);
    assert.doesNotMatch(text(), /Failed to fetch/, 'no raw technical error anywhere');
    assert.ok(button('Annuler'));
    assert.equal(price.value, '250', 'nothing typed is lost');
    assert.equal(document.activeElement, publish, 'focus stays on the same button, now « Réessayer »');
    assert.equal(publish.textContent, 'Réessayer');
    failWrite = false;
    await click(button('Réessayer'));
    assert.equal(stored.pricing.lessons[0].price, 250);
  } finally { await view.unmount(); }
});

test('garde de sortie : modifier puis quitter demande confirmation ; « Rester » ne perd rien', async () => {
  const view = await mount(['/admin/site/partenaires'], { partners: [{ logo: 'https://example.com/a.png', name: 'Boulangerie' }] });
  try {
    assert.equal(document.querySelector('h1').textContent, 'Partenaires');
    await type(labelled('Nom — ligne 1'), 'Boulangerie Martin');
    await act(async () => view.router.navigate('/actus'));
    await flush();
    assert.equal(view.router.state.location.pathname, '/admin/site/partenaires');
    assert.match(document.body.textContent, /Quitter sans publier \?/);
    await click(button('Rester sur la page'));
    assert.equal(labelled('Nom — ligne 1').value, 'Boulangerie Martin');
  } finally { await view.unmount(); }
});

test('/admin/site : les anciennes ancres mènent aux écrans, les autres restent ; une seule garde', async () => {
  for (const [hash, path] of [['#panneau-home', '/admin/site/accueil'], ['#panneau-pricing', '/admin/site/tarifs'], ['#panneau-partners', '/admin/site/partenaires']]) {
    const view = await mount([`/admin/site${hash}`], {});
    try { assert.equal(view.router.state.location.pathname, path, hash); } finally { await view.unmount(); }
  }
  const view = await mount(['/admin/site'], { contact: { phone: '05 63 00 00 00' } });
  try {
    const panels = [...document.querySelectorAll('section[id^="panneau-"]')].map((s) => s.id);
    assert.equal(panels.length, 8);
    for (const moved of ['panneau-home', 'panneau-pricing', 'panneau-partners']) assert.equal(panels.includes(moved), false);
    assert.ok(panels.includes('panneau-posters'));
    // Deux panneaux modifiés : une seule fenêtre à la sortie.
    await type([...document.querySelectorAll('input')].find((i) => i.value === '05 63 00 00 00'), '05 63 11 11 11');
    const brandName = document.querySelector('#site-config-brand input[type="text"]');
    await type(brandName, 'CAC Tennis');
    await act(async () => view.router.navigate('/actus'));
    await flush();
    assert.equal(document.querySelectorAll('[role="dialog"]').length, 1);
    await click(button('Quitter sans publier'));
    assert.equal(view.router.state.location.pathname, '/actus');
  } finally { await view.unmount(); }
});

test('menu : groupe « Site vitrine », « Site et identité » actif sur /admin/site seulement', () => {
  const group = NAV_GROUPS.find((g) => g.label === 'Site vitrine');
  assert.deepEqual(group.items.map((i) => [i.label, i.to]), [
    ['Accueil du site', '/admin/site/accueil'], ['Tarifs', '/admin/site/tarifs'],
    ['Partenaires', '/admin/site/partenaires'], ['Site et identité', '/admin/site'],
  ]);
  for (const item of group.items) assert.deepEqual(item.roles, ['admin']);
  const identity = group.items.at(-1);
  assert.equal(isActive(identity, '/admin/site'), true);
  assert.equal(isActive(identity, '/admin/site/tarifs'), false);
  assert.equal(isActive(group.items[1], '/admin/site/tarifs'), true);
});

test('une valeur remise à l’identique n’est pas une modification : ni barre, ni garde', async () => {
  const view = await mount(['/admin/site/tarifs'], PRICING);
  try {
    const price = labelled('Prix — Loisir');
    await type(price, '999');
    assert.match(text(), /1 modification non publiée/);
    await type(price, '210');
    assert.equal(button('Publier'), undefined, 'no bar');
    await act(async () => view.router.navigate('/actus'));
    await flush();
    assert.equal(view.router.state.location.pathname, '/actus', 'no « Quitter sans publier ? »');
  } finally { await view.unmount(); }
});

test('« Voir le site » : adresse de DEV si fournie, aucun lien vers la prod depuis un serveur local', () => {
  assert.equal(siteUrlFor('cac-tennis', { VITE_ENV: 'production' }), 'https://cac-tennis.feelike.pro');
  assert.equal(siteUrlFor('cac-tennis', {}), 'https://cac-tennis.feelike.pro', 'deployed build');
  assert.equal(siteUrlFor('cac-tennis', { DEV: true, VITE_ENV: 'development' }), null);
  assert.equal(siteUrlFor('cac-tennis', { DEV: true, VITE_SITE_URL: ' http://127.0.0.1:5173 ' }), 'http://127.0.0.1:5173');
});

test('mobile : les boutons des listes font au moins 44 px sous `sm`', async () => {
  const view = await mount(['/admin/site/accueil'], HOME);
  try {
    assert.match(button('Ajouter un chiffre clé').className, /min-h-11 min-w-11/);
    for (const label of ['Monter le chiffre clé n° 1', 'Descendre le chiffre clé n° 1', 'Retirer le chiffre clé n° 1']) {
      assert.match(document.querySelector(`[aria-label="${label}"]`).className, /min-h-11 min-w-11/, label);
    }
  } finally { await view.unmount(); }
});

// ── Brief admin du site, PR2 : écran Partenaires ──────────────────────────────────────────────

const STORAGE = 'https://db.example/storage/v1/object/public/content-images/c1/config';
const PARTNERS = {
  partners: [
    { logo: `${STORAGE}/a.png`, name: 'Boulangerie' },
    { logo: `${STORAGE}/b.png`, name: 'Garage', url: 'https://garage.example' },
    { logo: `${STORAGE}/c.png` },
  ],
};
const names = () => [...document.querySelectorAll('input[aria-label^="Nom — ligne"]')].map((i) => i.value);
const rows = () => document.querySelectorAll('section[aria-label="Partenaires"] ul > li');
const addButton = () => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Ajouter un partenaire'));
/** « Annuler » du toast de retrait (la barre a aussi son « Annuler »). */
const undoRemoval = () => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Annuler' && /retiré/.test(b.parentElement.textContent));
const menuOf = (label) => document.querySelector(`button[aria-label="Actions — ${label}"]`);

test('Partenaires : liste compacte, une ligne par partenaire, aucun contrôle ni mention d’ordre', async () => {
  const view = await mount(['/admin/site/partenaires'], PARTNERS);
  try {
    assert.equal(rows().length, 3);
    assert.deepEqual(names(), ['Boulangerie', 'Garage', '']);
    assert.match(text(), /3 partenaires · affichés dans un ordre aléatoire sur le site/);
    // Critère §10 : `rg "Monter|Descendre|↑|↓"` vide pour cet écran (texte ET noms accessibles).
    const labels = [...document.querySelectorAll('[aria-label]')].map((el) => el.getAttribute('aria-label')).join(' ');
    assert.doesNotMatch(`${text()} ${labels}`, /Monter|Descendre|↑|↓|n° \d/);
    assert.equal(document.querySelector('[draggable="true"], [aria-roledescription]'), null);
    // Une seule action dans le menu ⋯ : Retirer.
    const menu = menuOf('« Boulangerie »');
    assert.equal(menu.getAttribute('aria-haspopup'), 'menu');
    assert.ok(menuOf('ligne 3'), 'a row without a name is named by its line');
    await click(menu);
    assert.equal(menu.getAttribute('aria-expanded'), 'true');
    const items = [...document.querySelectorAll('[role="menuitem"]')];
    assert.deepEqual(items.map((i) => i.textContent), ['Retirer']);
    assert.ok(document.activeElement === items[0], 'focus goes into the menu');
    await act(async () => items[0].dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    assert.equal(document.querySelector('[role="menu"]'), null);
    assert.ok(document.activeElement === menu, 'Escape gives focus back');
  } finally { await view.unmount(); }
});

test('Partenaires : « Ajouter » insère en haut, focus sur « Choisir un logo », annonce ; logo manquant signalé sur la ligne', async () => {
  const view = await mount(['/admin/site/partenaires'], PARTNERS);
  try {
    await click(addButton());
    assert.equal(rows().length, 4);
    assert.deepEqual(names(), ['', 'Boulangerie', 'Garage', '']);
    const logo = rows()[0].querySelector('[data-focus="logo"]');
    assert.equal(logo.getAttribute('aria-label'), 'Choisir un logo — ligne 1');
    assert.ok(document.activeElement === logo);
    assert.equal(document.querySelector('section[aria-label="Partenaires"] [aria-live="polite"]').textContent,
      'Nouveau partenaire ajouté, ligne 1 sur 4');
    // Les lignes existantes, simplement décalées, ne comptent pas comme modifiées.
    assert.match(text(), /1 modification non publiée/);
    await type(labelled('Nom — ligne 1'), 'Pharmacie');
    await click(button('Publier'));
    assert.equal(logo.getAttribute('aria-invalid'), 'true');
    assert.equal(document.getElementById(logo.getAttribute('aria-describedby')).textContent, 'Le logo est obligatoire.');
    assert.ok(document.activeElement === logo, 'focus on the row in error');
    assert.equal(stored.partners.length, 3, 'nothing written');
  } finally { await view.unmount(); }
});

test('Partenaires : « Retirer » part tout de suite, « Annuler » remet la ligne au même rang ; fichier supprimé après publication', async () => {
  const view = await mount(['/admin/site/partenaires'], PARTNERS);
  removedKeys = [];
  try {
    await click(menuOf('« Garage »'));
    await click(document.querySelector('[role="menuitem"]'));
    assert.deepEqual(names(), ['Boulangerie', '']);
    assert.match(text(), /Partenaire « Garage » retiré/);
    assert.ok(document.activeElement === menuOf('ligne 2'), 'focus on the row that took its place');
    assert.deepEqual(removedKeys, [], 'nothing deleted before publishing');
    await click(undoRemoval());
    assert.deepEqual(names(), ['Boulangerie', 'Garage', ''], 'same rank');
    assert.ok(document.activeElement === menuOf('« Garage »'));
    assert.equal(button('Publier'), undefined, 'back to the published state');
    // Retirer puis publier : le fichier part APRÈS l'écriture.
    await click(menuOf('« Garage »'));
    await click(document.querySelector('[role="menuitem"]'));
    await click(button('Publier'));
    assert.deepEqual(stored.partners.map((p) => p.name ?? ''), ['Boulangerie', '']);
    assert.deepEqual(removedKeys, ['c1/config/b.png']);
    // Le dernier partenaire retiré : état vide, une phrase et le bouton d'ajout.
    for (const label of ['« Boulangerie »', 'ligne 1']) {
      await click(menuOf(label));
      await click(document.querySelector('[role="menuitem"]'));
    }
    assert.equal(rows().length, 0);
    assert.match(text(), /Aucun partenaire pour l’instant/);
    assert.ok(document.activeElement === addButton());
  } finally { await view.unmount(); }
});

test('Partenaires : « exemple.fr » devient « https://exemple.fr » en quittant le champ', async () => {
  const view = await mount(['/admin/site/partenaires'], PARTNERS);
  try {
    const url = labelled('Site web — ligne 1');
    await type(url, 'boulangerie.example');
    await act(async () => url.dispatchEvent(new dom.window.FocusEvent('focusout', { bubbles: true })));
    assert.equal(url.value, 'https://boulangerie.example');
    await click(button('Publier'));
    assert.equal(stored.partners[0].url, 'https://boulangerie.example');
  } finally { await view.unmount(); }
});

test('Partenaires mobile : boutons d’au moins 44 px', async () => {
  const view = await mount(['/admin/site/partenaires'], PARTNERS);
  try {
    assert.match(addButton().className, /min-h-11/);
    assert.match(menuOf('« Boulangerie »').className, /h-11 w-11/);
    assert.match(rows()[0].querySelector('[data-focus="logo"]').className, /h-14/);
  } finally { await view.unmount(); }
});

test('logo : réduit à 480 px de large, même format ; SVG et image étroite tels quels ; > 2 Mo refusé', async () => {
  const { prepareConfigLogo } = load(resolve(project, 'src/lib/signupImage.ts'));
  const drawn = [];
  globalThis.createImageBitmap = async (file) => ({ width: file.size === 10 ? 300 : 1200, height: 600, close() {} });
  const canvas = dom.window.HTMLCanvasElement.prototype;
  canvas.getContext = function () { return { drawImage: (_b, _x, _y, w, h) => drawn.push([w, h]) }; };
  canvas.toBlob = function (done, type, quality) { done(new Blob([`${this.width}x${this.height} ${quality}`], { type })); };
  try {
    const png = await prepareConfigLogo(new dom.window.File(['x'.repeat(2000)], 'logo.png', { type: 'image/png' }));
    assert.equal(png.type, 'image/png');
    assert.equal(png.name, 'logo.png');
    assert.equal(await png.text(), '480x240 undefined');
    assert.deepEqual(drawn, [[480, 240]]);
    const jpeg = await prepareConfigLogo(new dom.window.File(['x'.repeat(2000)], 'logo.jpg', { type: 'image/jpeg' }));
    assert.equal(await jpeg.text(), '480x240 0.85');
    const narrow = new dom.window.File(['x'.repeat(10)], 'petit.png', { type: 'image/png' });
    assert.equal(await prepareConfigLogo(narrow), narrow, 'already narrow enough');
    const svg = new dom.window.File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' });
    assert.equal(await prepareConfigLogo(svg), svg);
    await assert.rejects(prepareConfigLogo(new dom.window.File([new Uint8Array(2 * 1024 * 1024 + 1)], 'lourd.png', { type: 'image/png' })), /2 Mo au plus/);
    await assert.rejects(prepareConfigLogo(new dom.window.File(['x'], 'logo.gif', { type: 'image/gif' })), /Format non accepté/);
  } finally {
    delete globalThis.createImageBitmap;
    delete canvas.getContext;
    delete canvas.toBlob;
  }
});

// ── Brief admin du site, PR3 : écran Tarifs en tableau éditable ───────────────────────────────

const GRID = {
  pricing: {
    page_title: 'Nos tarifs',
    season: '2026 / 2027',
    lessons: [
      { name: 'Mini-tennis', subtitle: '5/6 ans', frequency: '1h / semaine', price: 150 },
      { name: 'Loisir', subtitle: '7 / 11 ans', price: 230 },
      { name: 'Loisir', subtitle: '12 / 18 ans', price: 250 },
    ],
    membership: [{ name: 'Adultes', price: 175 }],
    other_fees: [{ label: 'Location court', price: '15 € / h' }],
  },
};
const { normalizeAmount } = load(resolve(project, 'src/lib/amount.ts'));
const key = async (element, k, init = {}) => {
  await act(async () => element.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init })));
  await flush();
};
const lessonPrices = () => [...document.querySelectorAll('table')][0].querySelectorAll('input[aria-label^="Prix — "]');
/** « Annuler » du toast de suppression (la barre a aussi son « Annuler »). */
const undoDeletion = (name) => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Annuler' && b.parentElement.textContent.includes(`« ${name} » supprimée`));
const menuItem = (name) => [...document.querySelectorAll('[role="menuitem"]')].find((b) => b.textContent === name);

test('Tarifs : trois tableaux natifs, en-têtes de colonne, noms « colonne — ligne », « / an » seulement dans l’aide', async () => {
  const view = await mount(['/admin/site/tarifs'], GRID);
  try {
    const tables = [...document.querySelectorAll('table')];
    assert.deepEqual(tables.map((t) => t.querySelector('caption').textContent),
      ['Formules avec cours', 'Formules d’adhésion', 'Autres frais et prestations']);
    assert.equal(document.querySelector('[role="grid"]'), null);
    assert.deepEqual([...tables[0].querySelectorAll('th[scope="col"]')].map((th) => th.textContent),
      ['Nom', 'Sous-titre', 'Fréquence', 'Prix (€)', 'Public concerné', 'Actions']);
    assert.deepEqual([...tables[2].querySelectorAll('th[scope="col"]')].map((th) => th.textContent),
      ['Libellé', 'Tarif (texte libre)', 'Actions']);
    assert.ok(labelled('Prix — Loisir 7 / 11 ans'));
    assert.ok(labelled('Fréquence — Mini-tennis 5/6 ans'));
    assert.ok(labelled('Tarif (texte libre) — Location court'));
    assert.equal(labelled('Prix — Mini-tennis 5/6 ans').value, '150');
    for (const table of tables) assert.doesNotMatch(table.textContent, /\/ an/);
    assert.match(text(), /Prix en euros par an : « \/ an » est ajouté par le site/);
    assert.equal(document.querySelectorAll('input[value="2026 / 2027"]').length, 1, 'one season field');
    const banner = [...document.querySelectorAll('details')].find((d) => d.querySelector('summary').textContent === 'Bandeau d’inscription');
    assert.equal(banner.open, false, 'collapsed');
    assert.ok([...document.querySelectorAll('details summary')].some((s) => s.textContent.startsWith('Avancé')));
  } finally { await view.unmount(); }
});

test('Tarifs : Entrée / ↓ descendent dans la colonne, Maj+Entrée / ↑ remontent, contenu sélectionné ; rien sur la dernière ligne', async () => {
  const view = await mount(['/admin/site/tarifs'], GRID);
  try {
    const [p1, p2, p3] = lessonPrices();
    p1.focus();
    await key(p1, 'Enter');
    assert.ok(document.activeElement === p2, 'Entrée : ligne suivante, même colonne');
    assert.equal(p2.selectionStart, 0);
    assert.equal(p2.selectionEnd, p2.value.length, 'content selected on keyboard arrival');
    await key(p2, 'ArrowDown');
    assert.ok(document.activeElement === p3);
    await key(p3, 'Enter');
    assert.ok(document.activeElement === p3, 'Entrée sur la dernière ligne : rien');
    assert.equal(lessonPrices().length, 3, 'no row added');
    await key(p3, 'Enter', { shiftKey: true });
    assert.ok(document.activeElement === p2, 'Maj+Entrée : ligne précédente');
    await key(p2, 'ArrowUp');
    assert.ok(document.activeElement === p1);
    // Tab reste natif : l'ordre de lecture est celui du DOM, cellule après cellule.
    const cells = [...document.querySelectorAll('table')[0].querySelectorAll('tbody tr:first-child input')];
    assert.deepEqual(cells.map((c) => c.getAttribute('aria-label').split(' — ')[0]), ['Nom', 'Sous-titre', 'Fréquence', 'Prix', 'Public concerné']);
    assert.equal(document.querySelector('table [tabindex="-1"]'), null);
  } finally { await view.unmount(); }
});

test('Tarifs : le prix accepte « 250 € », « 250,00 », « 1 200 » et devient un entier en quittant la cellule', async () => {
  assert.equal(normalizeAmount('250'), '250');
  assert.equal(normalizeAmount('250 €'), '250');
  assert.equal(normalizeAmount('250€'), '250');
  assert.equal(normalizeAmount('250,00'), '250');
  assert.equal(normalizeAmount(' 1 200 '), '1200');
  assert.equal(normalizeAmount('295,50'), '295.5', 'real decimals are kept, never rounded');
  assert.equal(normalizeAmount('250 euros'), '250 euros', 'not an amount: left for validation');
  assert.equal(normalizeAmount(''), '');
  const view = await mount(['/admin/site/tarifs'], GRID);
  try {
    const price = labelled('Prix — Mini-tennis 5/6 ans');
    price.focus();
    await type(price, '155,00 €');
    await act(async () => price.blur());
    assert.equal(price.value, '155');
    const fee = labelled('Tarif (texte libre) — Location court');
    fee.focus();
    await type(fee, '16 € / h');
    await act(async () => fee.blur());
    assert.equal(fee.value, '16 € / h', 'other fees stay free text');
    assert.match(price.className, /bg-primary\/5/, 'modified cell is tinted');
    assert.doesNotMatch(labelled('Prix — Loisir 7 / 11 ans').className, /bg-primary\/5/);
    await click(button('Publier'));
    assert.equal(stored.pricing.lessons[0].price, 155);
  } finally { await view.unmount(); }
});

test('Tarifs : une valeur non numérique est signalée sous la cellule, liée, focus dessus, résumé dans la barre', async () => {
  const view = await mount(['/admin/site/tarifs'], GRID);
  try {
    const price = labelled('Prix — Loisir 12 / 18 ans');
    await type(price, '250 euros');
    await click(button('Publier'));
    assert.equal(price.getAttribute('aria-invalid'), 'true');
    const message = document.getElementById(price.getAttribute('aria-describedby'));
    assert.equal(message.textContent, 'Chiffres seulement. Exemple : 250');
    assert.ok(message.closest('td') === price.closest('td'), 'message under the cell');
    assert.ok(document.activeElement === price);
    assert.match(document.querySelector('[role="alert"]').textContent, /1 erreur à corriger avant de publier/);
  } finally { await view.unmount(); }
});

test('Tarifs : menu ⋯ (Dupliquer, Monter, Descendre, Supprimer) ; « Supprimer la formule » se défait par « Annuler »', async () => {
  const view = await mount(['/admin/site/tarifs'], GRID);
  try {
    const names = () => [...lessonPrices()].map((p) => p.getAttribute('aria-label').replace('Prix — ', ''));
    const before = names();
    await click(menuOf('« Mini-tennis »'));
    assert.deepEqual([...document.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent),
      ['Dupliquer', 'Descendre d’une ligne', 'Supprimer la formule'], 'first row cannot move up');
    assert.ok(document.activeElement === menuItem('Dupliquer'), 'focus on the first action');
    await key(document.activeElement, 'ArrowDown');
    assert.ok(document.activeElement === menuItem('Descendre d’une ligne'));
    await key(document.activeElement, 'Escape');
    assert.equal(document.querySelector('[role="menu"]'), null);
    assert.ok(document.activeElement === menuOf('« Mini-tennis »'), 'Échap rend le focus au bouton');

    await click(menuOf('« Mini-tennis »'));
    await click(menuItem('Descendre d’une ligne'));
    assert.deepEqual(names(), [before[1], before[0], before[2]]);
    assert.ok(document.activeElement === document.querySelector('[data-row-menu="1"]'), 'focus follows the moved row');
    await click(document.querySelector('[data-row-menu="1"]'));
    await click(menuItem('Monter d’une ligne'));
    assert.deepEqual(names(), before);
    assert.equal(button('Publier'), undefined, 'back in place: no change');

    await click(document.querySelector('[data-row-menu="0"]'));
    await click(menuItem('Dupliquer'));
    assert.equal(lessonPrices().length, 4);
    assert.ok(document.activeElement === document.querySelector('[data-cell="1:0"]'), 'focus on the copy');
    assert.equal(document.activeElement.value, 'Mini-tennis');

    await click(document.querySelector('[data-row-menu="1"]'));
    await click(menuItem('Supprimer la formule'));
    assert.deepEqual(names(), before, 'the copy is gone');
    await click(menuOf('« Loisir »'));
    await click(menuItem('Supprimer la formule'));
    assert.deepEqual(names(), [before[0], before[2]], 'removed at once');
    assert.match(text(), /Formule « Loisir » supprimée/);
    assert.match(text(), /modifications? non publiées?/);
    await click(undoDeletion('Loisir'));
    assert.deepEqual(names(), before, 'back at the same rank');
    assert.equal(button('Publier'), undefined, 'nothing left to publish');
    assert.ok(document.activeElement === document.querySelector('[data-row-menu="1"]'));
  } finally { await view.unmount(); }
});

test('Tarifs : « Ajouter » en fin de tableau, focus sur la première cellule ; tableau vide = phrase + bouton', async () => {
  const view = await mount(['/admin/site/tarifs'], { pricing: { lessons: [{ name: 'Loisir', price: 210 }] } });
  try {
    assert.match(text(), /Aucune adhésion\./);
    await click(addButtonNamed('Ajouter une formule'));
    assert.equal(lessonPrices().length, 2);
    assert.ok(document.activeElement === document.querySelector('[data-cell="1:0"]'));
    assert.equal(document.activeElement.getAttribute('aria-label'), 'Nom — ligne 2');
    await click(addButtonNamed('Ajouter un frais'));
    assert.ok(labelled('Libellé — ligne 1'));
  } finally { await view.unmount(); }
});

test('Tarifs mobile : une carte par formule, quatre champs par deux, « … N autres formules » replié', async () => {
  const matchMedia = dom.window.matchMedia;
  dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  const lessons = Array.from({ length: 7 }, (_, i) => ({ name: `Formule ${i + 1}`, price: 100 + i }));
  const view = await mount(['/admin/site/tarifs'], { pricing: { lessons } });
  try {
    assert.equal(document.querySelector('table'), null);
    const cards = document.querySelectorAll('ul[aria-label="Formules avec cours"] > li');
    assert.equal(cards.length, 4);
    assert.equal(cards[0].querySelectorAll('.grid-cols-2 input').length, 4);
    assert.ok(labelled('Prix — Formule 1'));
    await click(button('… 3 autres formules'));
    assert.equal(document.querySelectorAll('ul[aria-label="Formules avec cours"] > li').length, 7);
    assert.match(addButtonNamed('Ajouter une formule').className, /min-h-11/);
  } finally {
    dom.window.matchMedia = matchMedia;
    await view.unmount();
  }
});

// ── Brief admin du site, PR4 : aperçu éphémère signé ──────────────────────────────────────────

/** Faux onglet de `window.open` : on lit où il est envoyé, s'il est fermé et son `opener`. */
function stubWindowOpen() {
  const calls = [];
  const original = dom.window.open;
  dom.window.open = (url, target, features) => {
    const tab = { document: { title: '', body: { textContent: '' } }, location: { href: url || '' }, closed: false, opener: dom.window,
      close() { this.closed = true; } };
    calls.push({ url, target, features, tab });
    return tab;
  };
  return { calls, restore: () => { dom.window.open = original; } };
}

test('Aperçu : onglet ouvert au clic, brouillon déposé (pas publié), « Rouvrir » sans nouvel envoi', async () => {
  previewRpc = true; rpcCalls = [];
  const open = stubWindowOpen();
  const view = await mount(['/admin/site/tarifs'], PRICING);
  try {
    assert.equal(button('Aperçu') === undefined, true, 'clean: no bar');
    await type(labelled('Prix — Loisir'), '230');
    const previewButton = button('Aperçu');
    assert.ok(previewButton);
    assert.match(previewButton.textContent, /\(nouvel onglet\)/);
    await click(previewButton);
    assert.equal(open.calls.length, 1);
    assert.deepEqual([open.calls[0].url, open.calls[0].target], ['', '_blank'], 'blank tab opened on click');
    const create = rpcCalls.filter((c) => c.name === 'create_site_preview');
    assert.equal(create.length, 1);
    assert.equal(create[0].args.p_club_id, CLUB);
    assert.deepEqual(Object.keys(create[0].args.p_config), ['pricing']);
    assert.equal(create[0].args.p_config.pricing.lessons[0].price, 230);
    assert.equal(create[0].args.p_config.pricing.page_title, 'Nos tarifs', 'rest of the raw group kept');
    const tab = open.calls[0].tab;
    assert.equal(tab.location.href, `https://cac-tennis.feelike.pro/tarifs?preview=${PREVIEW_TOKEN}`);
    assert.equal(tab.opener, null);
    assert.equal(tab.closed, false);
    assert.equal(stored.pricing.lessons[0].price, 210, 'nothing published');
    // État « Aperçu ouvert » de la barre.
    assert.match(text(), /1 modification non publiée · visibles seulement dans l’aperçu/);
    await click(button('Rouvrir l’aperçu'));
    assert.equal(open.calls.length, 2);
    assert.deepEqual([open.calls[1].url, open.calls[1].features], [tab.location.href, 'noopener']);
    assert.equal(rpcCalls.filter((c) => c.name === 'create_site_preview').length, 1, 'no new draft');
    // Une nouvelle saisie : l'aperçu ouvert n'est plus le bon.
    await type(labelled('Prix — Loisir'), '240');
    assert.doesNotMatch(text(), /visibles seulement dans l’aperçu/);
    assert.ok(button('Aperçu'));
    // Publier reste le seul geste qui écrit.
    await click(button('Publier'));
    assert.equal(stored.pricing.lessons[0].price, 240);
  } finally { await view.unmount(); open.restore(); previewRpc = false; }
});

test('Aperçu : saisie invalide → onglet refermé, aucun dépôt, focus sur le champ en erreur', async () => {
  previewRpc = true; rpcCalls = [];
  const open = stubWindowOpen();
  const view = await mount(['/admin/site/tarifs'], PRICING);
  try {
    const price = labelled('Prix — Loisir');
    await type(price, 'deux cents');
    await click(button('Aperçu'));
    assert.equal(open.calls[0].tab.closed, true);
    assert.equal(rpcCalls.filter((c) => c.name === 'create_site_preview').length, 0);
    assert.equal(price.getAttribute('aria-invalid'), 'true');
    assert.equal(document.activeElement, price);
  } finally { await view.unmount(); open.restore(); previewRpc = false; }
});

test('Aperçu : image en attente envoyée sous config/preview/, réutilisée telle quelle à la publication', async () => {
  previewRpc = true; rpcCalls = []; uploadedKeys = []; removedKeys = [];
  const open = stubWindowOpen();
  const { createObjectURL, revokeObjectURL } = URL;
  URL.createObjectURL = () => 'blob:aperçu';
  URL.revokeObjectURL = () => {};
  const view = await mount(['/admin/site/accueil'], HOME);
  try {
    const input = document.querySelector('input[type="file"]');
    const file = new dom.window.File(['<svg/>'], 'fond.svg', { type: 'image/svg+xml' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    await act(async () => input.dispatchEvent(new dom.window.Event('change', { bubbles: true })));
    await flush();
    await click(button('Aperçu'));
    assert.equal(uploadedKeys.length, 1);
    assert.match(uploadedKeys[0], /^c1\/config\/preview\/\d+-hero-image-fond\.svg$/);
    const draft = rpcCalls.find((c) => c.name === 'create_site_preview').args.p_config;
    assert.ok(draft.home.hero_image.endsWith(uploadedKeys[0]));
    assert.equal(open.calls[0].tab.location.href, `https://cac-tennis.feelike.pro/?preview=${PREVIEW_TOKEN}`);
    await click(button('Publier'));
    assert.equal(uploadedKeys.length, 1, 'not uploaded twice');
    assert.equal(stored.home.hero_image, draft.home.hero_image);
  } finally {
    await view.unmount(); open.restore(); previewRpc = false;
    Object.assign(URL, { createObjectURL, revokeObjectURL });
  }
});

test('écran Accueil : « un titre ou un paragraphe suffit » tant que l’accueil manque pour ouvrir le site à Google', async () => {
  let view = await mount(['/admin/site/accueil'], {});
  try {
    assert.match(text(), /Un titre ou un paragraphe suffit pour ouvrir l’accueil\./);
  } finally { await view.unmount(); }
  view = await mount(['/admin/site/accueil'], { home: { ...HOME.home, published: true } });
  try {
    assert.doesNotMatch(text(), /Un titre ou un paragraphe suffit/);
  } finally { await view.unmount(); }
});
