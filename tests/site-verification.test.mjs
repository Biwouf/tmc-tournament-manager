// Brief fin d'onboarding, commit 2 — « Votre site en 3 vérifications » (`/admin/site/verification`) :
// une écriture par carte, `onboarding.site_reviewed`, ouverture à Google au seul clic et seulement
// à 3/3 sans manque, branche manuelle « À remplir », redirection des clubs non self-serve.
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
const React = require('react');
const { act, createElement: h } = React;
const { createRoot } = require('react-dom/client');
const { createMemoryRouter, RouterProvider, Routes, Route } = require('react-router-dom');

const CLUB = 'c1';
const STORE = 'https://db.example/storage/v1/object/public/content-images/c1/config/';
let club;
let stored;
let proposal;
let published;
/** Journal des appels : écritures de config (clés racines changées) et RPC. */
let calls;

const supabase = {
  auth: {
    getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  },
  async rpc(name, args) {
    calls.push(['rpc', name, args]);
    if (name === 'club_tenup_site_state') return { data: { available: true }, error: null };
    if (name === 'club_set_site_published') { published = args.p_published; return { data: published, error: null }; }
    throw new Error(`rpc inattendue : ${name}`);
  },
  from(table) {
    if (table === 'clubs') {
      const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: { site_published: published }, error: null }) };
      return q;
    }
    if (table === 'club_tenup_site_proposals') {
      const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: proposal ? { payload: structuredClone(proposal), read_at: null } : null, error: null }) };
      return q;
    }
    assert.equal(table, 'club_settings');
    let patch;
    const q = {
      select() {
        if (!patch) return q;
        const changed = Object.keys(patch.config).filter((k) => k !== 'version' && JSON.stringify(patch.config[k]) !== JSON.stringify(stored[k]));
        calls.push(['write', changed]);
        stored = structuredClone(patch.config);
        return Promise.resolve({ data: [{ club_id: CLUB }], error: null });
      },
      eq() { return q; },
      update(value) { patch = value; return q; },
      maybeSingle() { return Promise.resolve({ data: { config: structuredClone(stored) }, error: null }); },
    };
    return q;
  },
  storage: { from: () => ({ remove: async (keys) => { calls.push(['remove', keys]); return { error: null }; } }) },
};

const modules = new Map();
function load(file) {
  if (file.endsWith('/lib/supabase.ts')) return { supabase };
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

const { default: SiteVerificationPage } = load(resolve(project, 'src/pages/SiteVerificationPage.tsx'));

const flush = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const text = () => document.body.textContent;
const card = (title) => [...document.querySelectorAll('section')].find((s) => s.querySelector('h2')?.textContent === title);
const buttonIn = (root, name) => [...root.querySelectorAll('button')].find((b) => b.textContent.trim() === name);
const click = async (element) => { assert.ok(element); element.focus(); await act(async () => element.click()); await flush(); };
const openButton = () => buttonIn(document, 'Ouvrir mon site à Google');

async function mount({ config = {}, tenup = null, viaConsole = false, isPublished = false } = {}) {
  club = { id: CLUB, slug: 'tc-alpha', name: 'TC Alpha', plan: 'trial', created_via: viaConsole ? 'console' : 'self_serve', status: 'active', site_published: isPublished };
  stored = structuredClone(config);
  proposal = tenup;
  published = isPublished;
  calls = [];
  const routes = [
    { path: '/admin/site/verification', element: h(SiteVerificationPage) },
    { path: '*', element: h('p', null, 'AILLEURS') },
  ];
  const router = createMemoryRouter([{ path: '*', element: h(Routes, null, routes.map((r) => h(Route, { key: r.path, path: r.path, element: r.element }))) }], { initialEntries: ['/admin/site/verification'] });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(h(RouterProvider, { router })));
  await flush();
  return { router, unmount: async () => { await act(async () => root.unmount()); container.remove(); } };
}

const PROPOSAL = {
  url: 'https://tenup.fft.fr/club/1', pages: { club: 'ok', equipe: 'ok', offres: 'ok', installation: 'ok' }, image_errors: [],
  club: {
    name: 'TC ALPHA', street: 'Avenue du Sarlac', postal_code: '82200', city: 'MOISSAC', phone: '0629334604', email: 'contact@tc-alpha.fr',
    logo: `${STORE}9-tenup-logo.webp`, banner: `${STORE}9-tenup-bandeau.webp`, sports: ['Tennis'], facebook_url: 'https://www.facebook.com/TCAlpha', instagram_url: '',
  },
  board: [{ name: 'Zoé MICHEL', roles: ['Président'] }, { name: 'Alice MOREL', roles: ['Secrétaire'] }],
  courts: [{ sport: 'Tennis', count: 4, covered: 1, surface: 'Résine' }],
  offers: [
    { type: 'Adhésion', title: 'Adulte', year: 2027, description: '', price: 150, from: false },
    { type: 'Adhésion', title: 'Jeune', year: 2027, description: '', price: 90, from: false },
    { type: 'Adhésion', title: 'Réduction', year: 2027, description: '', price: 1, from: false },
  ],
};

test('Ten’Up: three cards prefilled, one write per card, then open at 3/3 only', async () => {
  const { unmount } = await mount({ config: { brand: { name: 'TC Alpha' } }, tenup: PROPOSAL });
  assert.equal(document.querySelector('h1').textContent, 'Votre site est en ligne');
  assert.match(text(), /tc-alpha\.feelike\.pro · pas encore sur Google/);
  assert.match(text(), /0 sur 3 vérifié/);
  const contact = card('Coordonnées');
  assert.match(contact.textContent, /Repris de Ten’Up/);
  assert.match(contact.textContent, /Avenue du Sarlac, 82200 Moissac/);
  assert.match(contact.textContent, /06 29 33 46 04/);
  assert.match(card('Accueil').textContent, /Bienvenue au TC Alpha/);
  assert.equal(card('Accueil').querySelector('img').getAttribute('src'), PROPOSAL.club.banner);
  const pricing = card('Tarifs');
  assert.match(pricing.textContent, /Saison 2026\/2027/);
  assert.match(pricing.textContent, /2 formules · de 90 € à 150 €/);
  assert.match(pricing.textContent, /Ten’Up affiche 1 € pour « Réduction »\. Est-ce le bon prix \?/);

  // Bouton grisé mais focalisable : aria-disabled, aucun appel tant que 3/3 n'est pas atteint.
  assert.equal(openButton().getAttribute('aria-disabled'), 'true');
  assert.equal(openButton().disabled, false);
  assert.match(text(), /Plus que 3 vérifications\./);
  await click(openButton());
  assert.equal(calls.some((c) => c[1] === 'club_set_site_published'), false, 'never opened without 3/3');

  await click(buttonIn(card('Coordonnées'), 'C’est bon'));
  assert.deepEqual(calls.filter((c) => c[0] === 'write'), [['write', ['contact']], ['write', ['onboarding']]], 'one config write for the card, one for site_reviewed');
  assert.equal(stored.contact.phone, '06 29 33 46 04');
  assert.equal(stored.social, undefined, 'the rest is not written here');
  assert.deepEqual(stored.onboarding.site_reviewed, ['contact']);
  assert.match(text(), /1 sur 3 vérifié/);
  assert.match(card('Coordonnées').textContent, /✓ Vérifié/);

  // Prix corrigé sur place, puis « C'est bon » sur Tarifs.
  const price = card('Tarifs').querySelector('input[aria-label="Prix — Réduction"]');
  Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(price, '40');
  await act(async () => price.dispatchEvent(new dom.window.Event('input', { bubbles: true })));
  await click(buttonIn(card('Tarifs'), 'C’est bon'));
  assert.deepEqual(stored.pricing.membership.map((m) => [m.name, m.price]), [['Adulte', 150], ['Jeune', 90], ['Réduction', 40]]);
  await click(buttonIn(card('Accueil'), 'C’est bon'));
  assert.equal(stored.home.hero_title, 'Bienvenue au TC Alpha');
  assert.equal(stored.home.cta_title, '', 'the final call is part of the rest');
  assert.deepEqual(stored.onboarding.site_reviewed, ['contact', 'pricing', 'home']);
  assert.equal(calls.some((c) => c[1] === 'club_tenup_site_consume'), false, 'the proposal stays for the rest');

  assert.equal(openButton().getAttribute('aria-disabled'), 'false');
  assert.match(text(), /Relire le reste de Ten’Up/);
  // Commit 3 : les extras que Ten'Up ne donne pas ne vivent plus qu'ici.
  const further = document.querySelector('details').textContent;
  assert.match(further, /Mot du président·e — Quelques lignes pour accueillir/);
  assert.match(further, /Partenaires — Leurs logos sur le site/);
  await click(openButton());
  assert.deepEqual(calls.filter((c) => c[1] === 'club_set_site_published').map((c) => c[2].p_published), [true]);
  assert.equal(document.activeElement.textContent, 'Votre site est ouvert à Google');
  assert.match(text(), /Vous pourrez le refermer à tout moment, dans Site vitrine\./);
  assert.ok(buttonIn(document, 'Copier le lien'));
  assert.equal([...document.querySelectorAll('a')].find((a) => a.textContent === 'Retour au tableau de bord').getAttribute('href'), '/');
  await unmount();
});

test('manual branch: empty cards say « À remplir » with the edit link; gaps keep Google closed', async () => {
  const { unmount } = await mount({ config: { onboarding: { site_reviewed: ['contact', 'home', 'pricing'] } } });
  for (const [title, href] of [['Coordonnées', '/admin/site#panneau-contact'], ['Accueil', '/admin/site/accueil'], ['Tarifs', '/admin/site/tarifs']]) {
    const section = card(title);
    assert.ok(section, title);
    assert.equal(section.querySelector('a').getAttribute('href'), href, title);
  }
  // Une carte vide n'a pas de « C'est bon » (rien à confirmer).
  const fresh = await (async () => { await unmount(); return mount(); })();
  assert.equal(buttonIn(card('Coordonnées'), 'C’est bon'), undefined);
  assert.equal(card('Coordonnées').querySelector('a').textContent, 'À remplir');
  assert.equal(card('Tarifs').querySelector('a').textContent, 'À remplir');
  await fresh.unmount();
});

test('3/3 but gaps left: still closed, the gaps are links', async () => {
  const { unmount } = await mount({ config: { onboarding: { site_reviewed: ['contact', 'home', 'pricing'] }, home: { hero_title: 'Bonjour' } } });
  assert.match(text(), /3 sur 3 vérifiés/);
  assert.equal(openButton().getAttribute('aria-disabled'), 'true');
  assert.match(text(), /Il manque encore/);
  await click(openButton());
  assert.equal(calls.some((c) => c[1] === 'club_set_site_published'), false);
  await unmount();
});

test('a club created from the console is sent back to /admin/site; an open site shows the success state', async () => {
  let view = await mount({ viaConsole: true });
  assert.equal(view.router.state.location.pathname, '/admin/site');
  await view.unmount();
  view = await mount({ isPublished: true });
  assert.match(text(), /Votre site est ouvert à Google/);
  await view.unmount();
});
