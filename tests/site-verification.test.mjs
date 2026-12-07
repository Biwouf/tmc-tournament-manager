// Brief SITE_AUTO_TENUP (PR B) — « Compléter votre site » (`/admin/site/verification`) : rien à
// confirmer ni à écrire, l'indispensable d'abord, la liste « attractif » dans l'ordre, chaque lien
// avec `?retour=site`, ouverture à Google au seul clic dès que l'indispensable est là, redirection des
// clubs non self-serve, lien de retour sur les écrans d'édition.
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


/** Un site indexable : adresse, téléphone, accueil, tarifs avec saison ; rien d'« attractif ». */
const COMPLETE = {
  contact: { address_street: '1 rue du Stade', address_postal_code: '82200', address_city: 'Moissac', phone: '05 63 00 00 00' },
  home: { hero_title: 'Bienvenue au TC Alpha' },
  pricing: { season: '2026/2027', membership: [{ name: 'Adulte', price: 150 }] },
};
const links = (root = document) => [...root.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]);
const attractive = () => card('Pour un site attractif');

test('complete site: no « indispensable », the attractive list in order with return links; open in one click', async () => {
  const { unmount } = await mount({ config: COMPLETE });
  assert.equal(card('Indispensable avant Google'), undefined);
  assert.match(attractive().textContent, /0 sur 6/);
  assert.deepEqual([...attractive().querySelectorAll('li p.font-semibold')].map((p) => p.textContent), [
    'Une photo d’accueil', 'Votre logo', 'Le mot du président·e', 'Vos chiffres clés', 'Vos partenaires', 'Vos réseaux sociaux',
  ]);
  assert.deepEqual(links(attractive()), [
    ['Ajouter', '/admin/site/accueil?retour=site'],
    ['Ajouter', '/admin/site?retour=site#panneau-brand'],
    ['Ajouter', '/admin/site?retour=site#panneau-club'],
    ['Ajouter', '/admin/site/accueil?retour=site'],
    ['Ajouter', '/admin/site/partenaires?retour=site'],
    ['Ajouter', '/admin/site?retour=site#panneau-social'],
  ]);
  assert.equal(openButton().getAttribute('aria-disabled'), 'false');
  await click(openButton());
  assert.deepEqual(calls.filter((c) => c[1] === 'club_set_site_published').map((c) => c[2].p_published), [true]);
  assert.match(text(), /Votre site est ouvert à Google/);
  assert.equal(document.activeElement?.id, 'site-verif-done');
  assert.equal(calls.some((c) => c[0] === 'write'), false, 'nothing to confirm, nothing written');
  await unmount();
});

test('gaps first: « indispensable » as return links; Google stays closed, a click does nothing', async () => {
  const { unmount } = await mount({ config: { home: { hero_title: 'Bonjour' } } });
  const essentials = card('Indispensable avant Google');
  assert.ok(essentials);
  assert.ok(links(essentials).length > 0);
  assert.equal(links(essentials).every(([, href]) => href.includes('retour=site')), true);
  assert.ok(links(essentials).some(([, href]) => href === '/admin/site/tarifs?retour=site'));
  assert.ok(links(essentials).some(([, href]) => href === '/admin/site?retour=site#panneau-contact'));
  assert.equal(openButton().getAttribute('aria-disabled'), 'true');
  await click(openButton());
  assert.equal(calls.some((c) => c[1] === 'club_set_site_published'), false);
  await unmount();
});

test('done items: ✓, « Modifier », counted; Ten’Up applied is said; a pending proposal links to the review', async () => {
  const { unmount } = await mount({
    config: { ...COMPLETE, home: { ...COMPLETE.home, hero_image: `${STORE}hero.webp` }, social: { facebook_url: 'https://www.facebook.com/TCAlpha' }, onboarding: { tenup_applied_at: '2026-12-05T10:00:00Z' } },
    tenup: { club: {} },
  });
  assert.match(attractive().textContent, /2 sur 6/);
  assert.equal(attractive().querySelector('a').textContent, 'Modifier');
  assert.equal(attractive().querySelector('a').getAttribute('aria-label'), 'Modifier — Une photo d’accueil');
  assert.match(text(), /Prérempli depuis Ten’Up/);
  assert.deepEqual(links().find(([t]) => t === 'Les relire'), ['Les relire', '/admin/site']);
  await unmount();
});

test('return link: shown on an edit screen opened with ?retour=site, nowhere else', async () => {
  const { default: SiteReturnLink } = load(resolve(project, 'src/components/siteConfig/SiteReturnLink.tsx'));
  for (const [entry, shown] of [['/admin/site/accueil?retour=site', true], ['/admin/site?retour=site#panneau-club', true], ['/admin/site/accueil', false]]) {
    const router = createMemoryRouter([{ path: '*', element: h(SiteReturnLink) }], { initialEntries: [entry] });
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => root.render(h(RouterProvider, { router })));
    const a = container.querySelector('a');
    assert.equal(Boolean(a), shown, entry);
    if (a) assert.deepEqual([a.textContent, a.getAttribute('href')], ['←\u00a0Revenir à « Compléter votre site »', '/admin/site/verification']);
    await act(async () => root.unmount());
    container.remove();
  }
});

test('a club created from the console is sent back to /admin/site; an open site shows the success state', async () => {
  let view = await mount({ viaConsole: true });
  assert.equal(view.router.state.location.pathname, '/admin/site');
  await view.unmount();
  view = await mount({ isPublished: true });
  assert.match(text(), /Votre site est ouvert à Google/);
  await view.unmount();
});
