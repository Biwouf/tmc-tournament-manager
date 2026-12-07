// SaaS S8 — tableau de bord : bandeau d'essai, checklist, « Ouvrir à Google », mot de passe, reprise.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import { JSDOM } from 'jsdom';
import { isReadyForIndexing, siteGaps } from '../shared/siteReadiness.mjs';

const dom = new JSDOM('<div id="root"></div>', { url: 'https://admin.feelike.pro/' });
globalThis.window = dom.window; globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.KeyboardEvent = dom.window.KeyboardEvent;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
let clipboard = null;
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'node', clipboard: { writeText: async (t) => { clipboard = t; } } } });
const base = resolve(new URL('..', import.meta.url).pathname);
const req = createRequire(resolve(base, 'package.json'));
const { act, createElement: h } = req('react');
const { createRoot } = req('react-dom/client');
const { MemoryRouter, Routes, Route, useLocation } = req('react-router-dom');

// Un site complet au sens de la vitrine.
const COMPLETE = {
  brand: { name: 'TC Alpha', color: '#1d3f8f' },
  home: { published: true, hero_title: 'Bienvenue' },
  pricing: { published: true, season: '2026/2027', membership: [{ name: 'Adulte', price: 180 }] },
  contact: { published: true, address_street: '1 rue du Court', address_postal_code: '82100', address_city: 'Castelsarrasin', email: 'club@example.test' },
};
const self = { id: 'c1', slug: 'tc-alpha', name: 'TC Alpha', sport: 'tennis', status: 'active', plan: 'trial', created_via: 'self_serve', site_published: false, trial_ends_at: new Date(Date.now() + 20 * 86_400_000).toISOString() };
const cac = { ...self, id: 'c2', slug: 'cac', name: 'CAC', plan: 'internal', created_via: 'console', site_published: true, trial_ends_at: null };
const ME = 'u1';

let db, log, user, members, rpcError, context;
function reset({ config = {}, club = self, meta } = {}) {
  db = { club_settings: [{ club_id: club.id, config }], clubs: [{ ...club }] };
  log = []; rpcError = null; clipboard = null;
  user = { id: ME, app_metadata: { created_via: 'club_signup' }, user_metadata: {}, ...meta };
  members = [{ user_id: ME, role: 'admin', status: 'active' }];
  context = { club, role: 'admin', isSupport: false };
  localStorage.clear();
}
const supabase = {
  auth: {
    getSession: async () => ({ data: { session: { user } } }),
    getUser: async () => { log.push(['getUser']); return { data: { user } }; },
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    async updateUser(attrs) { log.push(['updateUser', attrs]); return { data: {}, error: user.updateError ?? null }; },
  },
  async rpc(name, args) {
    log.push(['rpc', name, args]);
    if (rpcError) return { data: null, error: { message: rpcError } };
    if (name === 'club_tenup_site_state') return { data: { available: true, tenup_club_id: db.clubs[0].tenup_club_id ?? null }, error: null };
    db.clubs.find(c => c.id === args.p_club).site_published = args.p_published;
    return { data: args.p_published, error: null };
  },
  functions: { async invoke(name, { body }) { log.push(['invoke', name, body.action]); return { data: { success: true, members }, error: null }; } },
  from(table) {
    log.push(['read', table]);
    let filters = [], write = null, single = false;
    const rows = () => (db[table] || []).filter(row => filters.every(f => f(row)));
    const q = {
      select() { return q; }, order() { return q; }, limit() { return q; },
      eq(key, value) { filters.push(row => row[key] === value); return q; },
      maybeSingle() { single = true; return q; }, single() { single = true; return q; },
      update(payload) { log.push(['update', table, payload]); write = () => { const found = rows(); found.forEach(row => Object.assign(row, payload)); return found; }; return q; },
      then(done) { const data = write ? write() : rows(); done({ data: single ? data[0] ?? null : data, error: null }); },
    };
    return q;
  },
};
function load(relative) {
  const cache = new Map();
  function read(file) {
    if (file.endsWith('/lib/supabase.ts')) return { supabase };
    if (file.endsWith('/contexts/ClubContext.tsx')) return { useClub: () => ({ clubId: context.club.id, club: context.club, isSupport: context.isSupport, loading: false }) };
    if (file.endsWith('/contexts/ClubRoleContext.tsx')) return { useClubRole: () => ({ role: context.role, isMember: true, isSuperAdmin: false, loading: false }) };
    // L'étape affiches (S7b) importe l'export vidéo (Worker, import.meta) : hors de propos ici.
    if (file.endsWith('/rencontresAnimation/useRencontresVideo.ts')) return { useRencontresVideo: () => ({ encoderOk: false, canExport: false, exporting: false, progress: null, exportError: '', cancel() {}, download: async () => {} }) };
    // PR-BO2 : l'agenda de l'accueil a son propre test (admin-inbox-client).
    if (file.endsWith('/home/WeekAgenda.tsx')) return { __esModule: true, default: () => null };
    if (cache.has(file)) return cache.get(file).exports;
    const mod = { exports: {} }; cache.set(file, mod);
    const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
    const require = (name) => {
      if (name.endsWith('.css') || name.startsWith('@fontsource')) return {};
      if (name === 'html-to-image') return { toJpeg: async () => 'data:image/jpeg;base64,' };
      if (!name.startsWith('.')) return req(name);
      const p = resolve(dirname(file), name);
      return read([p, `${p}.ts`, `${p}.tsx`].find(existsSync));
    };
    vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(require, mod, mod.exports);
    return mod.exports;
  }
  return read(resolve(base, relative));
}
const lib = load('src/lib/dashboardChecklist.ts');
const { parseClubConfig } = load('src/lib/clubConfig.ts');
const flush = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0)); });
const text = () => document.body.textContent;
const buttonNamed = (name) => [...document.querySelectorAll('button')].find(b => b.textContent === name);
async function click(name) { const b = buttonNamed(name); assert.ok(b, name); await act(async () => b.click()); await flush(); }
function Where() { const l = useLocation(); return h('p', { 'data-where': l.pathname + l.search }); }
const where = () => document.querySelector('[data-where]')?.dataset.where;

/** Le vrai tableau de bord, avec sa lecture de config (`useClubConfig`). */
async function mountHome(path = '/') {
  const Home = load('src/pages/AppHomePage.tsx').default;
  const Page = load('src/pages/FirstStepsPage.tsx').default;
  const root = createRoot(document.getElementById('root'));
  await act(async () => root.render(h(MemoryRouter, { initialEntries: [path] }, h(Where), h(Routes, null,
    h(Route, { path: '/', element: h(Home, { user }) }),
    h(Route, { path: '/premiers-pas', element: h(Page) }),
    h(Route, { path: '/admin/site', element: h('p', null, 'CONFIG SITE') })))));
  await flush();
  return async () => { await act(async () => root.unmount()); document.body.innerHTML = '<div id="root"></div>'; };
}
const facts = (config = {}, more = {}) => ({ config: parseClubConfig(config), sitePublished: false, team: false, passwordSet: false, ...more });
const ids = (items) => items.map(i => i.id);

test('shared readiness rule: gaps listed, search_indexing kept out of the checklist', () => {
  const config = parseClubConfig(COMPLETE);
  assert.deepEqual(siteGaps(config), []);
  assert.equal(isReadyForIndexing(config), true);
  assert.equal(isReadyForIndexing(parseClubConfig({ ...COMPLETE, settings: { search_indexing: false } })), false);
  assert.deepEqual(siteGaps(parseClubConfig({ ...COMPLETE, settings: { search_indexing: false } })), []);
  assert.deepEqual(siteGaps(parseClubConfig({})), ['accueil', 'tarifs', 'adresse', 'téléphone ou e-mail']);
  assert.deepEqual(siteGaps(parseClubConfig({ ...COMPLETE, contact: { published: false } })), ['contact']);
  assert.deepEqual(siteGaps(parseClubConfig({ ...COMPLETE, pricing: { published: true, membership: [{ name: 'Adulte' }] }, contact: { published: true, phone: '05' } })),
    ['saison des tarifs', 'prix des tarifs', 'adresse']);
  // Pas de copie : la vitrine importe la règle partagée.
  assert.doesNotMatch(readFileSync(resolve(base, 'web/src/lib/site.ts'), 'utf8'), /function isReadyForIndexing/);
});

test('eligibility: self-serve admins only, never internal, members or support', () => {
  assert.equal(lib.eligibleForChecklist(self, 'admin', false), true);
  assert.equal(lib.eligibleForChecklist({ ...self, plan: 'saison' }, 'admin', false), true);
  assert.equal(lib.eligibleForChecklist(cac, 'admin', false), false);
  assert.equal(lib.eligibleForChecklist({ ...self, created_via: 'console' }, 'admin', false), false);
  assert.equal(lib.eligibleForChecklist(self, 'member', false), false);
  assert.equal(lib.eligibleForChecklist(self, 'admin', true), false);
});

test('trial banner: days left in Paris calendar days, accent from J-7, J0 message, nothing outside trial', () => {
  const now = new Date('2026-11-14T10:00:00Z');
  const at = (iso) => lib.trialBanner({ ...self, trial_ends_at: iso }, now);
  assert.deepEqual(at('2026-12-14T10:00:00Z'), { label: 'Essai · 30 jours restants', urgent: false });
  assert.deepEqual(at('2026-11-22T10:00:00Z'), { label: 'Essai · 8 jours restants', urgent: false });
  assert.deepEqual(at('2026-11-21T10:00:00Z'), { label: 'Essai · 7 jours restants', urgent: true });
  assert.deepEqual(at('2026-11-15T08:00:00Z'), { label: 'Essai · 1 jour restant', urgent: true });
  assert.deepEqual(at('2026-11-14T22:00:00Z'), { label: 'Votre essai se termine aujourd’hui', urgent: true });
  // 23 h 30 à Paris le 14 : le lendemain 00 h 30 (Paris) est déjà J-1.
  assert.equal(lib.trialBanner({ ...self, trial_ends_at: '2026-11-14T23:30:00Z' }, new Date('2026-11-14T22:30:00Z')).label, 'Essai · 1 jour restant');
  assert.deepEqual(at('2026-11-14T09:00:00Z'), { label: 'Essai terminé', urgent: true });
  assert.equal(lib.trialBanner({ ...self, plan: 'saison' }, now), null);
  assert.equal(lib.trialBanner(cac, now), null);
});

test('checklist states, order and counter; password optional and out of the counter', () => {
  let items = lib.checklistItems(facts());
  // Onboarding P0 (§3.7) : partager l'app d'abord.
  // Brief fin d'onboarding, commit 3 (D2) : 3 lignes comptées + le mot de passe facultatif.
  assert.deepEqual(ids(items), ['share', 'site', 'team', 'password']);
  // Brief SITE_AUTO_TENUP (PR B) : « Compléter », avec ce qui reste à ajouter.
  assert.equal(items[1].title, 'Compléter votre site, puis l’ouvrir à Google');
  assert.match(items[1].detail, /^\d+ éléments à ajouter$/);
  assert.match(lib.checklistItems(facts({}, { tenupPrefilled: true }))[1].detail, /^Prérempli depuis Ten’Up · \d+ éléments à ajouter$/);
  assert.match(lib.checklistItems(facts({ onboarding: { tenup_applied_at: '2026-12-05' } }))[1].detail, /^Prérempli depuis Ten’Up · /);
  // Site indexable et attractif : prêt à ouvrir.
  const full = { ...COMPLETE, brand: { logo: 'x.png' }, home: { ...COMPLETE.home, hero_image: 'x.webp', stats: [{ value: '6', label: 'courts' }] }, club: { president: { quote: 'Bienvenue' } }, partners: [{ logo: 'x' }], social: { facebook_url: 'https://www.facebook.com/x' } };
  assert.equal(lib.checklistItems(facts(full))[1].detail, 'Prêt à ouvrir à Google');
  assert.deepEqual(lib.checklistProgress(items), { done: 0, total: 3 });
  // Site complet mais pas ouvert à Google : la ligne n'est pas faite.
  assert.equal(lib.checklistItems(facts(COMPLETE))[1].done, false);
  items = lib.checklistItems(facts({ ...COMPLETE, onboarding: { app_shared_at: '2026-11-14' } }, { sitePublished: true, team: true, passwordSet: false }));
  assert.deepEqual(items.map(i => i.done), [true, true, true, false]);
  assert.deepEqual(lib.checklistProgress(items), { done: 3, total: 3 });
  assert.equal(lib.checklistComplete(items), true, 'the optional password does not hold the card');
  // Liste des membres pas encore lue : à faire.
  assert.equal(lib.checklistItems(facts({}, { team: null })).find(i => i.id === 'team').done, false);
  // Compte qui n'est pas né du tunnel : pas d'élément mot de passe.
  assert.deepEqual(ids(lib.checklistItems(facts({}, { passwordSet: null }))), ['share', 'site', 'team']);
  assert.equal(lib.passwordState({ app_metadata: { created_via: 'club_signup' }, user_metadata: {} }), false);
  assert.equal(lib.passwordState({ app_metadata: { created_via: 'club_signup' }, user_metadata: { password_set: true } }), true);
  assert.equal(lib.passwordState({ app_metadata: {}, user_metadata: {} }), null);
  assert.equal(lib.passwordState(null), null);
  assert.equal(lib.passwordProblem('12345', '12345'), 'Mot de passe trop court (6 caractères minimum).');
  assert.equal(lib.passwordProblem('123456', '123457'), 'Les mots de passe ne correspondent pas.');
  assert.equal(lib.passwordProblem('123456', '123456'), null);
  assert.match(lib.passwordUpdateError({ code: 'reauthentication_needed', message: 'x' }), /reconnectez-vous/);
});

test('postponed steps: reminded once the course is left, kept and ticked when resumed', () => {
  const steps = (onboarding) => ids(lib.checklistItems(facts({ onboarding }, { passwordSet: null }))).filter(id => id.startsWith('step:'));
  assert.deepEqual(steps({ completed_steps: ['actu'], skipped_steps: ['equipes'] }), [], 'course not left yet');
  assert.deepEqual(steps({ completed_steps: ['actu'], skipped_steps: ['equipes'], finished_at: 'x' }), ['step:equipes', 'step:affiches']);
  assert.deepEqual(steps({ completed_steps: [], postponed_at: 'x' }), ['step:equipes', 'step:affiches', 'step:actu']);
  // Ordre §3.7 : partage, équipes, affiche, site (relire puis ouvrir), bureau, première actu.
  assert.deepEqual(ids(lib.checklistItems(facts({ onboarding: { completed_steps: [], postponed_at: 'x' } }, { passwordSet: null }))),
    ['share', 'step:equipes', 'step:affiches', 'site', 'team', 'step:actu']);
  assert.deepEqual(steps({ completed_steps: ['actu', 'equipes', 'affiches'], finished_at: 'x' }), []);
  const items = lib.checklistItems(facts({ onboarding: { completed_steps: ['actu', 'equipes'], resumed_steps: ['equipes'], finished_at: 'x' } }, { passwordSet: null }));
  assert.deepEqual(items.filter(i => i.id.startsWith('step:')).map(i => [i.id, i.done]), [['step:equipes', true], ['step:affiches', false]]);
  assert.deepEqual(lib.checklistProgress(items), { done: 1, total: 5 });
});

test('completing a step after leaving the course records it as resumed; not before', async () => {
  const { completeFirstStep } = load('src/lib/firstSteps.ts');
  reset({ config: { onboarding: { completed_steps: [], skipped_steps: ['equipes'], postponed_at: 'x' } } });
  const { state } = await completeFirstStep('c1', 'equipes');
  assert.deepEqual([state.completed_steps, state.skipped_steps, state.resumed_steps], [['equipes'], [], ['equipes']]);
  reset({ config: { onboarding: { completed_steps: [] } } });
  assert.deepEqual((await completeFirstStep('c1', 'actu')).state.resumed_steps, []);
});

test('CAC and internal clubs: no banner, no checklist, no extra read', async () => {
  reset({ club: cac, config: {} });
  const unmount = await mountHome();
  assert.doesNotMatch(text(), /Essai|Pour finir/);
  assert.deepEqual(log.filter(l => l[0] !== 'read' || !['club_settings', 'profiles'].includes(l[1])), [], 'only the existing reads (config, first name)');
  await unmount();
  reset({ config: {} }); context.role = 'member';
  const again = await mountHome();
  assert.doesNotMatch(text(), /Essai|Pour finir/);
  await again();
});

test('trial club, first steps finished: banner, real states, actions lead to the right places', async () => {
  reset({ config: { brand: COMPLETE.brand, onboarding: { completed_steps: ['actu', 'equipes', 'affiches'], finished_at: 'x' } } });
  members.push({ user_id: 'u2', role: 'member', status: 'active' });
  const unmount = await mountHome();
  assert.match(text(), /Essai · 20 jours restants/);
  assert.match(text(), /Pour finir d’installer le club/);
  assert.equal(document.querySelector('[aria-live="polite"]').textContent, '0 / 3 éléments faits');
  assert.equal(document.querySelectorAll('#checklist-items li').length, 4, 'three counted lines and the optional password');
  // Une seule ligne pour le site, « Compléter » vers l'écran dédié (PR B) ; plus d'« Ouvrir à
  // Google » ici, plus d'extras ni de lien « fond d'affiche ».
  assert.match(text(), /Compléter votre site, puis l’ouvrir à Google/);
  assert.match(text(), /\d+ éléments à ajouter/);
  assert.doesNotMatch(text(), /prérempli depuis Ten’Up/, 'no Ten’Up id: not prefilled');
  assert.equal([...document.querySelectorAll('a')].find(a => a.textContent === 'Compléter').getAttribute('href'), '/admin/site/verification');
  assert.equal(buttonNamed('Ouvrir à Google'), undefined);
  assert.doesNotMatch(text(), /Le mot du président·e|Vos partenaires|Vos chiffres clés|propre fond/);
  assert.equal([...document.querySelectorAll('a')].find(a => a.textContent === 'Inviter').getAttribute('href'), '/admin/members');
  assert.ok(log.some(l => l[0] === 'invoke' && l[1] === 'club-members'), 'an adherent who joined is not the board');
  // Repliable, préférence mémorisée.
  await click('Replier');
  assert.equal(document.getElementById('checklist-items').hidden, true);
  assert.equal(localStorage.getItem('feelike_checklist_collapsed:c1'), '1');
  await click('Afficher');
  // Partager : le QR s'affiche, l'élément est fait.
  await click('Partager');
  assert.ok(document.querySelector('[role="dialog"] svg[aria-label="QR code vers l\'app"]'));
  await click('Copier le lien');
  assert.equal(clipboard, 'https://app-tc-alpha.feelike.pro');
  assert.match(document.querySelector('textarea').value, /https:\/\/app-tc-alpha\.feelike\.pro/);
  assert.ok(db.club_settings[0].config.onboarding.app_shared_at);
  // Onboarding P0 : événement interne au premier partage, sans propriété.
  assert.deepEqual(log.filter(l => l[0] === 'rpc' && l[1] === 'onboarding_event_log').map(l => [l[2].p_name, l[2].p_props]), [['app_shared', {}]]);
  await click('Fermer');
  assert.equal(document.querySelector('[aria-live="polite"]').textContent, '1 / 3 éléments faits');
  await unmount();
});

test('commit 3 — the site line is done once the site is open to Google; then the card leaves', async () => {
  reset({ config: { ...COMPLETE, onboarding: { completed_steps: ['actu', 'equipes', 'affiches'], finished_at: 'x', app_shared_at: 'x' } } });
  db.clubs[0].tenup_club_id = '60820110';
  members.push({ user_id: 'u2', role: 'admin', status: 'active' });
  let unmount = await mountHome();
  assert.equal(document.querySelector('[aria-live="polite"]').textContent, '2 / 3 éléments faits', 'a complete site is not done until it is open');
  assert.match(text(), /Prérempli depuis Ten’Up · \d+ éléments? à ajouter/);
  assert.equal(log.some(l => l[1] === 'club_set_site_published'), false, 'never opened from the dashboard');
  await unmount();
  db.clubs[0].site_published = true;
  unmount = await mountHome();
  assert.doesNotMatch(text(), /Pour finir/, 'only the optional password was left');
  assert.match(text(), /Essai · 20 jours restants/, 'the banner stays');
  await unmount();
});

test('password: validation, updateUser sets password_set, then the line is ticked', async () => {
  reset({ config: { brand: COMPLETE.brand, onboarding: { finished_at: 'x', completed_steps: ['actu', 'equipes', 'affiches'] } } });
  const unmount = await mountHome();
  await click('Choisir');
  const [pass, confirm] = document.querySelectorAll('[role="dialog"] input');
  const type = async (input, value) => { await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  }); };
  await type(pass, 'abc'); await type(confirm, 'abc');
  await click('Enregistrer');
  assert.match(document.querySelector('[role="alert"]').textContent, /trop court/);
  assert.equal(log.filter(l => l[0] === 'updateUser').length, 0);
  await type(pass, 'secret-123'); await type(confirm, 'secret-123');
  await click('Enregistrer');
  assert.deepEqual(log.find(l => l[0] === 'updateUser')[1], { password: 'secret-123', data: { password_set: true } });
  assert.equal(document.querySelector('[role="dialog"]'), null);
  assert.ok(!buttonNamed('Choisir'));
  assert.match(text(), /Fait :Choisir un mot de passe/);
  await unmount();
});

test('a postponed step reopens from the checklist; the page refuses a done step and an internal club', async () => {
  reset({ config: { brand: COMPLETE.brand, onboarding: { completed_steps: [], postponed_at: 'x' } } });
  let unmount = await mountHome();
  const resume = [...document.querySelectorAll('a')].filter(a => a.textContent === 'Reprendre').map(a => a.getAttribute('href'));
  assert.deepEqual(resume, ['/premiers-pas?etape=equipes', '/premiers-pas?etape=affiches', '/premiers-pas?etape=actu']);
  await unmount();
  unmount = await mountHome('/premiers-pas?etape=actu');
  assert.equal(where(), '/premiers-pas?etape=actu');
  assert.match(text(), /Première actu/);
  await unmount();
  reset({ config: { brand: COMPLETE.brand, onboarding: { completed_steps: ['actu'], postponed_at: 'x' } } });
  unmount = await mountHome('/premiers-pas?etape=actu');
  assert.equal(where(), '/');
  await unmount();
  reset({ club: cac, config: { onboarding: { completed_steps: [], postponed_at: 'x' } } });
  unmount = await mountHome('/premiers-pas?etape=actu');
  assert.equal(where(), '/');
  await unmount();
});

// ── Revue PR #301 : focus, double clic, lien d'aperçu, référencement coupé ───────────────────
