// S8b — relecture « Remplir depuis Ten'Up » : mapping (cas Moissac : part club, réduction à 1 €,
// produits, « à partir de »), jamais d'écrasement silencieux, écriture par groupe validée, puis le
// parcours réel de `/admin/site` (bandeau, relecture, enregistrement, panneaux remontés, lien collé,
// `internal`, lecture récente).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import { JSDOM } from 'jsdom';
import { siteGaps } from '../shared/siteReadiness.mjs';
import {
  extractTenupClubBoard, extractTenupClubHome, extractTenupClubOffers, extractTenupInstallation, extractTenupOfferTariffs,
} from '../services/tenup-worker/parse-club-profile.mjs';

const dom = new JSDOM('<div id="root"></div>', { url: 'https://admin.feelike.pro/admin/site' });
globalThis.window = dom.window; globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
dom.window.HTMLElement.prototype.scrollIntoView = function () {};
dom.window.confirm = () => true;
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'node' } });
const base = resolve(new URL('..', import.meta.url).pathname);
const req = createRequire(resolve(base, 'package.json'));
const { act, createElement: h } = req('react');
const { createRoot } = req('react-dom/client');
const { createMemoryRouter, RouterProvider } = req('react-router-dom');

const CLUB = 'c1';
const self = { id: CLUB, slug: 'tc-alpha', name: 'TC Alpha', sport: 'tennis', status: 'active', plan: 'trial', created_via: 'self_serve', site_published: false, trial_ends_at: null };
const STORE = 'https://db.example/storage/v1/object/public/content-images/c1/config/';
let db, log, state, proposal, club, invokeResult;
const supabase = {
  auth: {
    getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  },
  async rpc(name, args) {
    log.push(['rpc', name, args]);
    if (name === 'club_tenup_site_state') return { data: state, error: null };
    if (name === 'club_tenup_site_consume') { if (proposal) proposal.status = 'consumed'; return { data: true, error: null }; }
    if (name === 'club_set_site_published') return { data: args.p_published, error: null };
    throw new Error(name);
  },
  functions: { async invoke(name, { body }) { log.push(['invoke', name, body]); return invokeResult(body); } },
  storage: { from: () => ({ remove: async (paths) => { log.push(['remove', ...paths]); return { error: null }; }, upload: async () => ({ error: null }), getPublicUrl: (p) => ({ data: { publicUrl: STORE + p } }) }) },
  from(table) {
    let filters = [], write = null, single = false;
    const rows = () => table === 'club_tenup_site_proposals'
      ? (proposal ? [proposal] : []).filter((row) => filters.every((f) => f(row)))
      : (db[table] || []).filter((row) => filters.every((f) => f(row)));
    const q = {
      select() { return q; }, order() { return q; }, limit() { return q; },
      eq(key, value) { filters.push((row) => row[key] === value); return q; },
      maybeSingle() { single = true; return q; },
      update(payload) { log.push(['update', table, payload]); write = () => { const found = rows(); found.forEach((row) => Object.assign(row, structuredClone(payload))); return found; }; return q; },
      then(done) { const data = write ? write() : rows(); done({ data: single ? data[0] ?? null : structuredClone(data), error: null }); },
    };
    return q;
  },
};
function load(relative) {
  const cache = new Map();
  function read(file) {
    if (file.endsWith('/lib/supabase.ts')) return { supabase };
    if (file.endsWith('/contexts/ClubContext.tsx')) return { useClub: () => ({ clubId: club.id, club, isSupport: false, loading: false }) };
    if (cache.has(file)) return cache.get(file).exports;
    const mod = { exports: {} }; cache.set(file, mod);
    const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
    const require = (name) => {
      if (name.endsWith('.css')) return {};
      if (!name.startsWith('.')) return req(name);
      const p = resolve(dirname(file), name);
      return read([p, `${p}.ts`, `${p}.tsx`, `${p}.mjs`].find(existsSync));
    };
    vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(require, mod, mod.exports);
    return mod.exports;
  }
  return read(resolve(base, relative));
}
const lib = load('src/lib/tenupSiteImport.ts');
const write = load('src/lib/clubConfigWrite.ts');
const { parseClubConfig } = load('src/lib/clubConfig.ts');

const doc = async (name) => new JSDOM(await readFile(new URL(`./fixtures/tenup-profile/${name}.html`, import.meta.url), 'utf8')).window.document;
async function moissac() {
  const { installation: _i, ...home } = extractTenupClubHome(await doc('60820110-club'));
  return {
    url: 'https://tenup.fft.fr/club/60820110', pages: { club: 'ok', equipe: 'ok', offres: 'ok', installation: 'ok' },
    // Images déjà copiées par l'Edge.
    club: { ...home, logo: `${STORE}1-tenup-logo.webp`, banner: `${STORE}1-tenup-bandeau.webp` },
    board: extractTenupClubBoard(await doc('60820110-equipe')).board,
    offers: extractTenupClubOffers(await doc('60820110-offres')).offers,
    courts: extractTenupInstallation(await doc('60820110-installation')).courts,
    image_errors: [],
  };
}
const byId = (items) => Object.fromEntries(items.map((i) => [i.id, i]));
const find = (items, label) => items.find((i) => i.next.startsWith(label));

/** L'écriture réelle (`saveClubConfigGroup`) contre la base factice. */
async function saveAll(config, items) {
  const out = lib.applyReview(config, items);
  for (const { group, value } of out.groups) {
    const result = await write.saveClubConfigGroup(CLUB, group, value);
    assert.deepEqual(result, { success: true }, group.key);
  }
  return { ...out, config: parseClubConfig(db.club_settings[0].config) };
}

function reset({ config = { brand: { name: 'TC Alpha' } }, withProposal = null, st = { available: true, tenup_club_id: '60820110', running: false, next_read_at: null, failures: 0 }, theClub = self } = {}) {
  db = { club_settings: [{ club_id: CLUB, config: structuredClone(config) }], clubs: [{ ...theClub }] };
  log = []; state = st; club = theClub;
  proposal = withProposal ? { club_id: CLUB, status: 'ready', payload: withProposal, read_at: '2026-11-14T10:00:00Z' } : null;
  invokeResult = () => ({ data: null, error: { context: new Response(JSON.stringify({ error: 'non' }), { status: 400 }) } });
}

test('mapping Moissac: everything checked except what needs a look; Ten’Up prices as they are', async () => {
  reset();
  const items = lib.buildReview(await moissac(), parseClubConfig({ brand: { name: 'TC Alpha' } }));
  const ids = byId(items);
  assert.equal(ids['brand.logo'].checked, true);
  assert.equal(ids['contact.address_city'].next, 'Moissac');
  assert.equal(ids['contact.phone'].next, '06 29 33 46 04');
  assert.equal(ids['home.hero_title'].next, 'Bienvenue au TC Alpha', 'the tunnel name, not the Ten’Up capitals');
  assert.equal(ids['home.hero_title'].editable, 'text');
  assert.equal(ids['club.president_name'].next, 'Zoé Michel');
  assert.equal(ids['club.president_role'].next, 'Président');
  assert.equal(items.filter((i) => i.list === 'board').length, 3);
  assert.deepEqual(items.filter((i) => i.list === 'courts').map((i) => i.entry), [
    { count: '3', label: 'Courts extérieurs', detail: 'Résine', image: '' },
    { count: '2', label: 'Courts couverts', detail: 'Résine', image: '' },
    { count: '2', label: 'Terrains de padel', detail: 'Gazon synthétique', image: '' },
  ]);
  assert.deepEqual(items.filter((i) => i.list === 'infra_teaser').map((i) => i.entry.detail), ['3 courts · résine', '2 courts · résine', '2 terrains · gazon synthétique']);
  assert.deepEqual(['cta_title', 'cta_text', 'cta_button'].map((k) => [ids[`home.${k}`].next, ids[`home.${k}`].checked]),
    [['Rejoignez notre club', true], [lib.DEFAULT_HOME_CTA.cta_text, true], ['Nous contacter', true]]);
  assert.equal(ids['pricing.season'].next, '2026/2027');
  // Part club sans licence : importée telle quelle, la description reste visible pour corriger.
  const adult = find(items, 'Adhesion Adulte tennis hors padel');
  assert.deepEqual([adult.list, adult.entry.price, adult.checked], ['membership', '117', true]);
  assert.match(adult.note, /Adhérez au club/);
  const from = find(items, 'Accés illimité');
  assert.deepEqual([from.entry.price, from.entry.subtitle], ['147', 'à partir de']);
  assert.equal(find(items, 'Jeu libre + 1h30 cours').list, 'lessons');
  assert.equal(find(items, 'Mini-tennis').list, 'lessons');
  assert.equal(find(items, 'Perf enfant').list, 'membership', 'the label decides, not the description');
  const reduction = find(items, 'Reduction');
  assert.deepEqual([reduction.checked, reduction.warning], [false, 'prix à vérifier']);
  for (const product of items.filter((i) => /^Tube/.test(i.next))) {
    assert.deepEqual([product.list, product.checked], ['other_fees', false]);
    assert.match(product.warning, /produit/);
  }
  assert.equal(find(items, 'Tube 3').entry.price, '6,50 €');
  const tickets = find(items, '5 location tennis');
  assert.deepEqual([tickets.list, tickets.entry.price, tickets.checked], ['other_fees', '60 €', true]);
  assert.equal(find(items, 'Nos proposition').warning, 'prix manquant');
  assert.equal(items.some((i) => /Bénévole|Entraîneur/.test(i.next)), false, 'teachers and volunteers are not imported');
});

test('nothing is overwritten silently: current values shown, unchecked; lists only grow', async () => {
  reset();
  const config = parseClubConfig({
    brand: { name: 'TC Alpha', logo: `${STORE}old-logo.png` },
    contact: { phone: '05 63 00 00 00', email: 'tennispadelmoissac@gmail.com', address_street: 'avenue du sarlac' },
    club: { board: [{ name: 'Alice Morel', role: 'Secrétaire' }] },
    pricing: { membership: [{ name: 'Adhesion Enfant', price: 40 }] },
    home: { hero_title: 'Bonjour', cta_button: 'Écrivez-nous', infra_teaser: [{ label: 'Club house' }, { label: 'Courts couverts' }] },
    infra: { courts: [{ count: '2', label: 'Courts couverts' }] },
  });
  const items = lib.buildReview(await moissac(), config);
  const ids = byId(items);
  assert.deepEqual([ids['contact.phone'].current, ids['contact.phone'].next, ids['contact.phone'].checked], ['05 63 00 00 00', '06 29 33 46 04', false]);
  assert.equal(ids['contact.phone'].warning, 'remplace la valeur actuelle');
  assert.deepEqual([ids['brand.logo'].current, ids['brand.logo'].checked], [`${STORE}old-logo.png`, false]);
  assert.equal(ids['contact.email'], undefined, 'same value: nothing to review');
  assert.equal(ids['contact.address_street'], undefined, 'same value, other case');
  assert.equal(ids['home.hero_title'], undefined, 'a home title exists: no default proposed');
  assert.equal(ids['home.cta_title'], undefined, 'the final call already has a button: no default');
  assert.deepEqual(items.filter((i) => i.list === 'courts').map((i) => i.entry.label), ['Courts extérieurs', 'Terrains de padel'], 'same label already on the site');
  assert.deepEqual(items.filter((i) => i.list === 'infra_teaser').map((i) => i.entry.label), ['Courts extérieurs'], 'three cards at most');
  assert.equal(items.some((i) => i.list === 'board' && i.entry.name === 'Alice Morel'), false, 'already on the site');
  assert.equal(items.some((i) => i.entry?.name === 'Adhesion Enfant'), false);
  // Coché à la main : l'ancienne image est à supprimer après l'enregistrement.
  ids['brand.logo'].checked = true;
  const saved = await saveAll(config, items);
  assert.deepEqual(saved.replaced, [`${STORE}old-logo.png`]);
  // Fin d'onboarding §8 : les noms du bureau sont proposés décochés.
  assert.equal(saved.config.club.board.some((m) => m.name === 'Bruno Francois'), false);
  assert.equal(saved.config.contact.phone, '05 63 00 00 00', 'unchecked: kept');
  assert.equal(saved.config.pricing.membership[0].name, 'Adhesion Enfant');
});

test('write: validated groups, config parses, the site is complete with the default title', async () => {
  reset();
  const proposal = await moissac();
  const items = lib.buildReview(proposal, parseClubConfig(db.club_settings[0].config));
  // Tarif corrigé sur place, virgule comprise.
  const adult = find(items, 'Adhesion Adulte tennis hors padel');
  Object.assign(adult, { entry: { ...adult.entry, name: 'Adhésion adulte', price: '150,50' } });
  for (const item of lib.applyReview(parseClubConfig(db.club_settings[0].config), items).groups) {
    assert.equal(write.validateClubConfigGroup(item.group, item.value).valid, true, item.group.key);
  }
  const saved = await saveAll(parseClubConfig(db.club_settings[0].config), items);
  const config = saved.config;
  assert.deepEqual(siteGaps(config), [], 'the checklist item « Compléter votre site » is done');
  assert.equal(config.brand.logo, proposal.club.logo);
  assert.equal(config.brand.name, 'TC Alpha');
  assert.equal(config.home.hero_image, proposal.club.banner);
  assert.equal(config.home.hero_title, 'Bienvenue au TC Alpha');
  assert.deepEqual(config.contact, { ...config.contact, address_street: 'Avenue du Sarlac', address_postal_code: '82200', address_city: 'Moissac', phone: '06 29 33 46 04', email: 'tennispadelmoissac@gmail.com' });
  assert.equal(config.social.facebook_url, 'https://www.facebook.com/TCMoissac');
  assert.equal(config.club.president.name, '', 'board names are proposed unchecked');
  assert.equal(config.infra.courts.length, 3);
  assert.equal(config.home.infra_teaser.length, 3);
  assert.equal(config.home.cta_button, 'Nous contacter');
  assert.equal(config.pricing.season, '2026/2027');
  assert.deepEqual(config.pricing.membership[0], { name: 'Adhésion adulte', subtitle: '', price: 150.5 });
  assert.equal(config.pricing.membership.some((m) => m.name === 'Reduction'), false);
  assert.equal(config.pricing.other_fees.some((m) => /Tube/.test(m.label)), false);
  assert.deepEqual(config.pricing.other_fees, [{ label: '5 location tennis', price: '60 €' }, { label: '5 Locations padel', price: '25 €' }]);
  assert.doesNotMatch(JSON.stringify(db.club_settings[0].config), /tenup\.fft\.fr|cmsclub/, 'no Ten’Up URL in the config');
  assert.equal(saved.filled, items.filter((i) => i.checked).length);
  assert.deepEqual(lib.unusedProposalImages(proposal, items), []);
  byId(items)['brand.logo'].checked = false;
  assert.deepEqual(lib.unusedProposalImages(proposal, items), [proposal.club.logo]);
});

test('unreadable image: shown, never checkable; other clubs and seasons', async () => {
  const p = await moissac();
  const items = lib.buildReview({ ...p, club: { ...p.club, logo: '' }, image_errors: ['logo'] }, parseClubConfig({}));
  const logo = byId(items)['brand.logo'];
  assert.deepEqual([logo.disabled, logo.checked], [true, false]);
  assert.match(logo.warning, /illisible/);
  assert.equal(lib.applyReview(parseClubConfig({}), items).groups.find((g) => g.group.key === 'brand'), undefined);
  assert.equal(lib.pricingSeason([], new Date('2026-11-14')), '2026/2027');
  assert.equal(lib.pricingSeason([], new Date('2027-03-01')), '2026/2027');
  assert.equal(lib.tidyCase('ERMONT'), 'Ermont');
  assert.equal(lib.tidyCase('SAINT-GRATIEN'), 'Saint-Gratien');
  assert.equal(lib.tidyCase('Jean-Christophe FALQUES'), 'Jean-Christophe Falques');
  assert.equal(lib.formatPhone('0134152500'), '01 34 15 25 00');
  assert.equal(lib.formatPhone('+33 5 61 71 24 24'), '+33 5 61 71 24 24');
  // Blagnac : cours depuis « Enseignement (cours) », animation écartée.
  const blagnac = extractTenupClubOffers(await doc('60310304-offres')).offers;
  assert.equal(lib.offerTarget(blagnac.find((o) => o.title === 'Groupe Elite')).list, 'lessons');
  assert.equal(lib.offerTarget(blagnac.at(-1)), null);
  // Ermont : les stages sont des produits, à vérifier.
  const ermont = extractTenupClubOffers(await doc('57950125-offres')).offers;
  assert.deepEqual(ermont.map((o) => lib.offerTarget(o).list), ['other_fees', 'other_fees', 'other_fees']);
  assert.ok(lib.offerTarget(ermont[1]).warning);
});

// ── Parcours réel de `/admin/site` ────────────────────────────────────────────
const flush = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const text = () => document.body.textContent;
const buttonNamed = (name) => [...document.querySelectorAll('button')].find((b) => b.textContent === name || b.textContent.startsWith(name));
async function click(name) { const b = buttonNamed(name); assert.ok(b, name); await act(async () => b.click()); await flush(); }
async function mount() {
  const Page = load('src/pages/SiteConfigPage.tsx').default;
  const root = createRoot(document.getElementById('root'));
  // Routeur de données : la page porte la garde de sortie (`useBlocker`).
  const router = createMemoryRouter([{ path: '*', element: h(Page) }], { initialEntries: ['/admin/site'] });
  await act(async () => root.render(h(RouterProvider, { router })));
  await flush();
  return async () => { await act(async () => root.unmount()); document.body.innerHTML = '<div id="root"></div>'; };
}
const input = (selector) => document.querySelector(selector);
async function type(el, value) {
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
  await act(async () => { setter.call(el, value); el.dispatchEvent(new dom.window.Event('input', { bubbles: true })); });
}

test('/admin/site: background proposal → banner → review → save; panels show the values', async () => {
  reset({ withProposal: await moissac() });
  const unmount = await mount();
  try {
    assert.match(text(), /Votre site a été prérempli depuis Ten’Up — relisez et enregistrez/);
    await click('Relire');
    const legends = [...document.querySelectorAll('fieldset legend')].map((l) => l.textContent);
    assert.deepEqual(legends, ['Identité', 'Contact', 'Réseaux', 'Accueil', 'Le club', 'Infrastructures', 'Tarifs']);
    assert.match(text(), /Ces noms seront publiés sur votre site/);
    assert.match(text(), /à vérifier : prix à vérifier/);
    assert.ok(document.querySelector('[aria-live="polite"]'));
    // Chaque case a son libellé (clavier, lecteur d'écran).
    for (const box of document.querySelectorAll('section[aria-labelledby="tenup-site-title"] input[type="checkbox"]')) assert.ok(document.querySelector(`label[for="${box.id}"]`), box.id);
    const before = buttonNamed('Enregistrer').textContent;
    await act(async () => document.querySelector('#tenup-review-contact-email').click());
    assert.notEqual(buttonNamed('Enregistrer').textContent, before, 'the counter follows the boxes');
    await click('Enregistrer');
    await flush();
    const config = parseClubConfig(db.club_settings[0].config);
    assert.equal(config.contact.email ?? '', '', 'unchecked, not written');
    assert.equal(config.contact.phone, '06 29 33 46 04');
    assert.ok(log.some(([k, n]) => k === 'rpc' && n === 'club_tenup_site_consume'));
    assert.match(text(), /\d+ champs remplis depuis Ten’Up/);
    // Accueil, tarifs et partenaires ont leur écran : le message de fin y renvoie.
    const screens = ['/admin/site/accueil', '/admin/site/tarifs', '/admin/site/partenaires'];
    assert.deepEqual(screens.filter((href) => document.querySelector(`a[href="${href}"]`)), screens);
    // Les panneaux remontés montrent la valeur enregistrée.
    assert.ok([...document.querySelectorAll('input')].some((i) => i.value === '06 29 33 46 04'), 'the contact panel shows the new phone');
    assert.equal(log.filter(([k]) => k === 'update').every(([, t]) => t === 'club_settings'), true);
  } finally { await unmount(); }
});

test('/admin/site: pasted link → read → review; invalid link refused before any call', async () => {
  reset();
  const p = await moissac();
  invokeResult = (body) => ({ data: { started: true, payload: p }, error: null, body });
  const unmount = await mount();
  try {
    assert.match(text(), /Remplir depuis Ten’Up/);
    await click('Remplir depuis Ten’Up');
    const field = input('#tenup-site-url');
    await type(field, 'https://evil.test/club/1');
    await act(async () => document.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })));
    await flush();
    assert.match(document.querySelector('[role="alert"]').textContent, /Copiez le lien/);
    assert.equal(log.some(([k]) => k === 'invoke'), false);
    await type(field, 'https://tenup.fft.fr/club/60820110/equipe');
    await act(async () => document.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })));
    await flush();
    assert.deepEqual(log.find(([k]) => k === 'invoke').slice(1), ['tenup-site', { club_id: CLUB, url: 'https://tenup.fft.fr/club/60820110' }]);
    assert.match(text(), /Relisez ce que Ten’Up dit de votre club/);
    // « Plus tard » garde la proposition : le bandeau la réannonce.
    await click('Plus tard');
    assert.match(text(), /Votre site a été prérempli depuis Ten’Up/);
  } finally { await unmount(); }
});

test('/admin/site: server refusal shown; recent read gives the date; internal club sees nothing', async () => {
  reset();
  invokeResult = () => ({ data: null, error: { context: new Response(JSON.stringify({ error: 'Ten’Up ne répond pas.' }), { status: 502 }) } });
  let unmount = await mount();
  try {
    await click('Remplir depuis Ten’Up');
    await type(input('#tenup-site-url'), 'https://tenup.fft.fr/club/60820110');
    await act(async () => document.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })));
    await flush();
    assert.match(document.querySelector('[role="alert"]').textContent, /Ten’Up ne répond pas/);
  } finally { await unmount(); }

  reset({ st: { available: true, tenup_club_id: '1', running: false, next_read_at: new Date(Date.now() + 3_600_000).toISOString(), failures: 0 } });
  unmount = await mount();
  try {
    assert.match(text(), /Nouvelle lecture Ten’Up possible le/);
    assert.equal(buttonNamed('Remplir depuis Ten’Up'), undefined);
  } finally { await unmount(); }

  reset({ theClub: { ...self, plan: 'internal', created_via: 'console' }, st: { available: false } });
  unmount = await mount();
  try {
    assert.doesNotMatch(text(), /Ten’Up/);
    assert.equal(log.some(([, n]) => n === 'club_tenup_site_state'), false, 'no call at all for the CAC');
  } finally { await unmount(); }
});

test('S8b-bis — CAC: courts grouped with the photo, home cards, one line per tariff of an « À partir de » offer', async () => {
  const cacDoc = await doc('60820058-installation');
  const { courts } = extractTenupInstallation(cacDoc);
  const p = await moissac();
  const photo = `${STORE}2-tenup-installation.webp`, photoHome = `${STORE}2-tenup-installation-accueil.webp`;
  const tariffs = extractTenupOfferTariffs(await doc('60820058-offre')).tariffs;
  const proposal = {
    ...p, courts, club: { ...p.club, installation_image: photo, installation_image_home: photoHome },
    offers: [{ type: 'Enseignement (cours)', title: 'Cours collectifs Tennis', year: 2027, description: '', price: 20, from: true, tariffs },
      { type: 'Adhésion', title: 'CARTE PADEL', year: 2027, description: '', price: 113, from: true, tariffs: [] }],
  };
  const items = lib.buildReview(proposal, parseClubConfig({ brand: { name: 'CAC' } }));
  assert.deepEqual(items.filter((i) => i.list === 'courts').map((i) => i.entry), [
    { count: '7', label: 'Courts extérieurs', detail: 'Béton poreux, gazon synthétique, terre battue traditionnelle', image: photo },
    { count: '6', label: 'Courts couverts', detail: 'Résine, terre battue traditionnelle', image: '' },
    { count: '2', label: 'Terrains de padel', detail: 'Gazon synthétique', image: '' },
  ], 'padel kept: its surface is also a tennis surface');
  assert.deepEqual(items.filter((i) => i.list === 'infra_teaser').map((i) => [i.entry.label, i.entry.image]),
    [['Courts extérieurs', photoHome], ['Courts couverts', ''], ['Terrains de padel', '']]);
  const lessons = items.filter((i) => i.list === 'lessons');
  assert.equal(lessons.length, 5);
  assert.deepEqual(lessons[0].entry, { ...lessons[0].entry, name: '1 heure de tennis à 2 ni membres ni licenciés', subtitle: 'Cours collectifs Tennis', price: '22' });
  assert.equal(lessons[0].note, 'Tarif par personne, Licence en supplément obligatoire');
  assert.equal(lessons[0].next, '1 heure de tennis à 2 ni membres ni licenciés (Cours collectifs Tennis) — 22 €');
  assert.equal(lessons.every((i) => i.checked), true);
  const padel = items.find((i) => i.entry?.name === 'CARTE PADEL');
  assert.deepEqual([padel.entry.subtitle, padel.next], ['à partir de', 'CARTE PADEL — à partir de 113 €'], 'page not read: lowest price kept');

  reset({ config: { brand: { name: 'CAC' } } });
  const saved = await saveAll(parseClubConfig(db.club_settings[0].config), items);
  assert.equal(saved.config.infra.courts[0].image, photo);
  assert.equal(saved.config.home.infra_teaser[0].image, photoHome);
  assert.equal(saved.config.pricing.lessons.length, 5);
  assert.deepEqual(lib.unusedProposalImages(proposal, items), []);
  // La carte d'accueil suit sa ligne de terrains : la décocher seule ne change rien.
  items.find((i) => i.id === 'home.infra_teaser.0').checked = false;
  assert.deepEqual(lib.unusedProposalImages(proposal, items), []);
  items.find((i) => i.id === 'infra.courts.0').checked = false;
  assert.deepEqual(lib.unusedProposalImages(proposal, items), [photo, photoHome]);
  // Proposition lue avant S8b-bis : ni photo ni grille, rien ne casse.
  const old = lib.buildReview({ ...p, courts }, parseClubConfig({}));
  assert.equal(old.find((i) => i.list === 'courts').entry.image, '');
});

test('PR B — what Ten’Up does not give: the attractive list, in order, with the return parameter', () => {
  const completion = load('src/lib/siteCompletion.ts');
  assert.deepEqual(completion.attractiveItems(parseClubConfig({})).map((e) => [e.id, e.done, e.path]), [
    ['hero_image', false, '/admin/site/accueil?retour=site'],
    ['logo', false, '/admin/site?retour=site#panneau-brand'],
    ['president_quote', false, '/admin/site?retour=site#panneau-club'],
    ['stats', false, '/admin/site/accueil?retour=site'],
    ['partners', false, '/admin/site/partenaires?retour=site'],
    ['social', false, '/admin/site?retour=site#panneau-social'],
  ]);
  assert.equal(completion.attractiveItems(parseClubConfig({
    brand: { logo: 'x.png' },
    home: { hero_image: 'x.webp', stats: [{ value: '6', label: 'courts' }] }, club: { president: { quote: 'Bienvenue' } }, partners: [{ logo: 'x' }], social: { instagram_url: 'https://instagram.com/x' },
  })).every((e) => e.done), true);
  // ONBOARDING_IMAGES_DEFAUT : la photo de la galerie et le logo dessiné posés à l'inscription attendent ceux du club.
  const config = 'https://x.supabase.co/storage/v1/object/public/content-images/c1/config/';
  const defaults = completion.attractiveItems(parseClubConfig({
    brand: { logo: `${config}1733580000000-logo-generated.png` }, home: { hero_image: `${config}1733580000000-hero-illustration.jpg` },
  }));
  assert.deepEqual(defaults.slice(0, 2).map((e) => [e.id, e.done]), [['hero_image', false], ['logo', false]]);
  assert.match(defaults[0].detail, /^Remplacez la photo d’illustration/);
  assert.match(defaults[1].detail, /^Vos initiales tiennent lieu de logo/);
  const replaced = completion.attractiveItems(parseClubConfig({
    brand: { logo: `${config}1733590000000-logo.png` }, home: { hero_image: `${config}1733590000000-hero-image.webp` },
  }));
  assert.deepEqual(replaced.slice(0, 2).map((e) => [e.id, e.done]), [['hero_image', true], ['logo', true]]);
  assert.equal(completion.isReturnSearch('?retour=site'), true);
  assert.equal(completion.isReturnSearch('?retour=autre'), false);
});

// ── Brief fin d'onboarding, commit 1 : « Ouvrir à Google », manques en liens, ⬤ ───────────
test('/admin/site: « visible par lien », gaps as links, ⬤ only on what Google needs', async () => {
  reset();
  const unmount = await mount();
  try {
    const card = document.querySelector('section[aria-labelledby="site-publication-title"]');
    assert.equal(card.querySelector('h2').textContent, 'Visible par lien · pas encore sur Google');
    const links = Object.fromEntries([...card.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]));
    assert.equal(links['la page d’accueil'], '/admin/site/accueil');
    assert.equal(links['les tarifs'], '/admin/site/tarifs');
    assert.equal(links['l’adresse'], '/admin/site#panneau-contact');
    assert.equal(links['un moyen de vous joindre'], '/admin/site#panneau-contact');
    assert.match(card.textContent, /Voir mon site/);
    assert.equal(buttonNamed('Ouvrir à Google'), undefined, 'nothing to click while gaps remain');
    assert.doesNotMatch(text(), /Publier le site|Site non publié|Cliquez sur le titre/);
    // Le ⬤ ne marque que ce qu'exige `siteGaps` (panneaux : le contact), pas le nom du club.
    // Le lien d'un manque déplie le panneau Contact.
    await act(async () => [...card.querySelectorAll('a')].find((a) => a.textContent === 'l’adresse').click());
    await flush();
    const marked = () => [...document.querySelectorAll('label')].filter((l) => l.textContent.includes('⬤')).map((l) => l.firstChild.textContent.trim());
    assert.deepEqual(marked(), ['Rue', 'Code postal', 'Ville', 'Téléphone', 'E-mail public']);
    // Nom accessible : le ⬤ est masqué, un texte le remplace (revue PR #301, M4).
    const street = [...document.querySelectorAll('label')].find((l) => l.firstChild.textContent.trim() === 'Rue');
    assert.equal(street.querySelector('[aria-hidden]').textContent, '⬤');
    assert.equal(street.querySelector('.sr-only').textContent, ' (attendu pour ouvrir le site à Google)');
    assert.equal(street.querySelector('[title]'), null);
    // Téléphone OU e-mail : l'un rempli, aucun des deux n'est plus marqué (M1).
    const phone = document.getElementById([...document.querySelectorAll('label')].find((l) => l.firstChild.textContent.trim() === 'Téléphone').htmlFor);
    await type(phone, '05 63 00 00 00');
    assert.deepEqual(marked(), ['Rue', 'Code postal', 'Ville']);
    // La légende suit le bloc de statut (M3).
    assert.match(card.parentElement.textContent, /attendu pour ouvrir le site à Google$/);
  } finally { await unmount(); }
});

test('/admin/site: open and close to Google in one click, no confirmation window', async () => {
  reset({ config: {
    brand: { name: 'TC Alpha' },
    home: { published: true, hero_title: 'Bienvenue' },
    pricing: { published: true, season: '2026/2027', membership: [{ name: 'Adulte', price: 180 }] },
    contact: { published: true, address_street: '1 rue du Court', address_postal_code: '82100', address_city: 'Moissac', email: 'club@example.test' },
  } });
  const confirm = dom.window.confirm;
  dom.window.confirm = () => { throw new Error('no window.confirm'); };
  const unmount = await mount();
  try {
    assert.match(text(), /Votre site apparaîtra dans les résultats de recherche\. Vous pourrez le refermer à tout moment\./);
    await click('Ouvrir à Google');
    assert.deepEqual(log.filter(([, n]) => n === 'club_set_site_published').at(-1)[2], { p_club: CLUB, p_published: true });
    assert.equal(document.querySelector('#site-publication-title').textContent, 'Visible sur Google');
    await click('Refermer à Google');
    assert.deepEqual(log.filter(([, n]) => n === 'club_set_site_published').at(-1)[2], { p_club: CLUB, p_published: false });
    assert.equal(document.querySelector('#site-publication-title').textContent, 'Visible par lien · pas encore sur Google');
  } finally { dom.window.confirm = confirm; await unmount(); }
});

// ── Revue PR #301 : bouton relais, trois états, focus, double clic, liens tapables ─────────
const COMPLETE_SITE = {
  brand: { name: 'TC Alpha' },
  home: { published: true, hero_title: 'Bienvenue' },
  pricing: { published: true, season: '2026/2027', membership: [{ name: 'Adulte', price: 180 }] },
  contact: { published: true, address_street: '1 rue du Court', address_postal_code: '82100', address_city: 'Moissac', email: 'club@example.test' },
};
const statusTitle = () => document.querySelector('#site-publication-title').textContent;

test('/admin/site: three honest states, and the same warning as the checklist when indexing is off', async () => {
  // Ouvert, avec des manques : ouvert à Google, pas visible.
  reset({ theClub: { ...self, site_published: true } });
  let unmount = await mount();
  try {
    assert.equal(statusTitle(), 'Ouvert à Google · pas encore visible');
    assert.match(text(), /Google ne le montrera pas tant qu’il manque/);
    assert.ok(buttonNamed('Refermer à Google'));
  } finally { await unmount(); }
  // Ouvert, complet, référencement coupé : pas visible non plus, et l'avertissement ambre.
  reset({ config: { ...COMPLETE_SITE, settings: { search_indexing: false } }, theClub: { ...self, site_published: true } });
  unmount = await mount();
  try {
    assert.equal(statusTitle(), 'Ouvert à Google · pas encore visible');
    assert.match(text(), /Le référencement est désactivé dans « Affichage des sections »/);
  } finally { await unmount(); }
  // Non ouvert, complet, référencement coupé : aucune promesse « apparaîtra dans les résultats ».
  reset({ config: { ...COMPLETE_SITE, settings: { search_indexing: false } } });
  unmount = await mount();
  try {
    assert.equal(statusTitle(), 'Visible par lien · pas encore sur Google');
    assert.doesNotMatch(text(), /apparaîtra dans les résultats/);
    assert.match(text(), /Le référencement est désactivé dans « Affichage des sections »/);
  } finally { await unmount(); }
  // Ouvert, complet, référencement actif : visible sur Google.
  reset({ config: COMPLETE_SITE, theClub: { ...self, site_published: true } });
  unmount = await mount();
  try {
    assert.equal(statusTitle(), 'Visible sur Google');
  } finally { await unmount(); }
});

test('/admin/site: the button keeps the focus and is never disabled; a double click calls the RPC once', async () => {
  reset({ config: COMPLETE_SITE });
  const unmount = await mount();
  try {
    const open = buttonNamed('Ouvrir à Google');
    open.focus();
    await act(async () => { open.click(); open.click(); });
    await flush();
    assert.equal(log.filter(([, n]) => n === 'club_set_site_published').length, 1, 'one call for a double click');
    assert.equal(document.activeElement, open, 'same button, now « Refermer à Google »');
    assert.equal(open.textContent, 'Refermer à Google');
    assert.equal(open.disabled, false);
    assert.equal(open.getAttribute('aria-busy'), 'false');
    // L'alerte d'erreur est hors de la région polie (pas de double annonce).
    assert.equal(document.querySelector('#site-publication-title').closest('[aria-live]').querySelector('[role="alert"]'), null);
  } finally { await unmount(); }
});

test('/admin/site: closing a site with gaps moves the focus to the status title', async () => {
  reset({ theClub: { ...self, site_published: true } });
  const unmount = await mount();
  try {
    const close = buttonNamed('Refermer à Google');
    close.focus();
    await act(async () => close.click());
    await flush();
    assert.equal(buttonNamed('Ouvrir à Google'), undefined, 'the button is gone (gaps)');
    assert.equal(document.activeElement, document.getElementById('site-publication-title'));
  } finally { await unmount(); }
});

test('gaps: a sentence from sm, a list of 44 px links below', async () => {
  reset();
  const unmount = await mount();
  try {
    const card = document.querySelector('section[aria-labelledby="site-publication-title"]');
    assert.ok(card.querySelector('p.hidden.sm\\:block a[href="/admin/site/accueil"]'), 'inline sentence from sm');
    const mobile = [...card.querySelectorAll('.sm\\:hidden li a')];
    assert.deepEqual(mobile.map((a) => a.getAttribute('href')), ['/admin/site/accueil', '/admin/site/tarifs', '/admin/site#panneau-contact', '/admin/site#panneau-contact']);
    assert.ok(mobile.every((a) => a.classList.contains('min-h-11')));
    assert.equal(card.querySelector('p ul, p div'), null, 'no list inside a paragraph');
  } finally { await unmount(); }
});

test('Ten’Up import done on a complete site: no relay button, the real one is in the status block', async () => {
  reset({ withProposal: await moissac() });
  const unmount = await mount();
  try {
    await click('Relire');
    await click('Enregistrer');
    await flush();
    const importCard = document.querySelector('section[aria-labelledby="tenup-site-title"]');
    assert.match(importCard.textContent, /\d+ champs remplis depuis Ten’Up/);
    assert.equal([...importCard.querySelectorAll('button')].find((b) => b.textContent === 'Ouvrir à Google'), undefined);
    assert.ok(importCard.querySelector('.basis-64'), 'the text column keeps 16 rem at 390 px');
  } finally { await unmount(); }
});

// ── Brief fin d'onboarding, commit 2 : terrains une fois, bureau décoché ──
test('commit 2 — courts proposed once, board unchecked without warning', async () => {
  reset();
  const items = lib.buildReview(await moissac(), parseClubConfig({}));
  const teasers = items.filter((i) => i.list === 'infra_teaser');
  assert.ok(teasers.length > 0);
  assert.deepEqual(teasers.map((i) => i.follows), teasers.map((_, i) => `infra.courts.${i}`));
  const board = items.filter((i) => i.list === 'board' || i.id.startsWith('club.president_'));
  assert.ok(board.length > 0);
  assert.equal(board.every((i) => !i.checked && !i.warning), true);
  // Ligne de terrains déjà sur le site : la carte d'accueil reste visible, cochable seule.
  const kept = lib.buildReview(await moissac(), parseClubConfig({ infra: { courts: [{ count: '3', label: 'Courts extérieurs' }] } }));
  assert.equal(kept.find((i) => i.id === 'home.infra_teaser.0').follows, undefined);
});

test('commit 2 — an image already copied from Ten’Up is not « replaced »', async () => {
  reset();
  const fromTenup = (name) => `${STORE}1700000000000-${name}`;
  for (const [logo, banner] of [[fromTenup('tenup-logo.png'), fromTenup('tenup-banner.webp')], [fromTenup('logo.png'), fromTenup('hero-image.jpg')]]) {
    const items = lib.buildReview(await moissac(), parseClubConfig({ brand: { logo }, home: { hero_image: banner } }));
    assert.equal(items.some((i) => i.id === 'brand.logo' || i.id === 'home.hero_image'), false, logo);
  }
  assert.equal(lib.isTenupImage(`${STORE}1700000000000-logo-mon-logo.png`), false, 'uploaded from the BO');
});

test('commit 2 — review rows: the whole line toggles its box (≥ 44 px), club accent, nothing written', async () => {
  reset({ withProposal: await moissac() });
  const unmount = await mount();
  try {
    await click('Relire');
    const box = document.querySelector('#tenup-review-contact-email');
    const row = box.closest('li');
    assert.match(row.className, /min-h-11/);
    assert.match(box.className, /accent-primary/);
    const writes = log.length;
    const before = box.checked;
    await act(async () => row.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })));
    assert.equal(document.querySelector('#tenup-review-contact-email').checked, !before, 'a click on the row toggles');
    await act(async () => document.querySelector('#tenup-review-contact-email').click());
    assert.equal(document.querySelector('#tenup-review-contact-email').checked, before, 'a click on the box toggles once');
    assert.equal(log.length, writes, 'nothing written on change');
    // Les cartes d'accueil suivent leurs terrains : non affichées.
    assert.equal(document.querySelector('[id^="tenup-review-home-infra_teaser"]'), null);
  } finally { await unmount(); }
});
