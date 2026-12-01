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
const supabase = {
  auth: {
    getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  },
  rpc: async () => ({ data: null, error: null }),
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
  storage: { from: () => ({ remove: async () => ({ error: null }) }) },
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
    // Aucune barre affichée au chargement, pas de bouton « Aperçu » avant la PR4.
    assert.equal(button('Aperçu'), undefined);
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
    const price = labelled('Prix — formule n° 1');
    assert.ok(price, 'price field');
    assert.ok(button('Ajouter une formule'), 'feminine article');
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
    await type(labelled('Nom — partenaire n° 1'), 'Boulangerie Martin');
    await act(async () => view.router.navigate('/actus'));
    await flush();
    assert.equal(view.router.state.location.pathname, '/admin/site/partenaires');
    assert.match(document.body.textContent, /Quitter sans publier \?/);
    await click(button('Rester sur la page'));
    assert.equal(labelled('Nom — partenaire n° 1').value, 'Boulangerie Martin');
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
    const price = labelled('Prix — formule n° 1');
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
