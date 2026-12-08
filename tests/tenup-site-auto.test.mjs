// Brief SITE_AUTO_TENUP (PR A) — proposition Ten'Up appliquée d'office pour un nouveau club
// self-serve : lignes « à vérifier » ignorées (D1), bureau publié (D2), nouveaux clubs seulement (D4),
// valeurs du club jamais remplacées (D5), une seule application ; puis le composant monté dans l'app.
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

const CLUB = 'c1';
const self = { id: CLUB, slug: 'tc-alpha', name: 'TC Alpha', sport: 'tennis', status: 'active', plan: 'trial', created_via: 'self_serve', site_published: false, trial_ends_at: null, created_at: '2026-12-05T09:00:00Z' };
const STORE = 'https://db.example/storage/v1/object/public/content-images/c1/config/';
let db, log, state, proposal, club, invokeResult, support = false, role = 'admin';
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
    if (file.endsWith('/contexts/ClubContext.tsx')) return { useClub: () => ({ clubId: club.id, club, isSupport: support, loading: false }) };
    if (file.endsWith('/contexts/ClubRoleContext.tsx')) return { useClubRole: () => ({ role, isMember: true, isSuperAdmin: false, loading: false }) };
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
const auto = load('src/lib/tenupSiteAuto.ts');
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

function reset({ config = { brand: { name: 'TC Alpha' } }, withProposal = null, st = { available: true, tenup_club_id: '60820110', running: false, next_read_at: null, failures: 0 }, theClub = self } = {}) {
  db = { club_settings: [{ club_id: CLUB, config: structuredClone(config) }], clubs: [{ ...theClub }] };
  log = []; state = st; club = theClub; support = false; role = 'admin';
  proposal = withProposal ? { club_id: CLUB, status: 'ready', payload: withProposal, read_at: '2026-11-14T10:00:00Z' } : null;
  invokeResult = () => ({ data: null, error: { context: new Response(JSON.stringify({ error: 'non' }), { status: 400 }) } });
}


const ADMIN_CONFIG = () => parseClubConfig(db.club_settings[0].config);
const onboarding = (o = {}) => parseClubConfig({ onboarding: o }).onboarding;

test('D1 + D2: only what needs no look is applied, board and president included', async () => {
  reset();
  const items = auto.autoReview(await moissac(), parseClubConfig({ brand: { name: 'TC Alpha' } }));
  assert.equal(items.every((i) => i.checked && !i.warning && !i.disabled), true);
  assert.equal(items.some((i) => /^Reduction|^Tube|^Nos proposition/.test(i.next)), false, 'doubtful prices and products ignored');
  assert.equal(items.find((i) => i.id === 'club.president_name').next, 'Zoé Michel');
  assert.equal(items.filter((i) => i.list === 'board').length, 3);
});

test('apply: written, consumed, marked once; the site is complete, nothing doubtful', async () => {
  const proposal = await moissac();
  reset({ withProposal: proposal });
  const result = await auto.applyTenupSiteAuto(CLUB);
  assert.equal(result.applied, true);
  const config = ADMIN_CONFIG();
  assert.deepEqual(siteGaps(config), []);
  assert.equal(config.contact.phone, '06 29 33 46 04');
  assert.equal(config.home.hero_title, 'Bienvenue au TC Alpha');
  assert.equal(config.home.hero_image, proposal.club.banner);
  assert.equal(config.club.president.name, 'Zoé Michel');
  assert.equal(config.club.board.length, 3);
  assert.equal(config.infra.courts.length, 3);
  assert.equal(config.pricing.membership.some((m) => m.name === 'Reduction'), false);
  assert.equal(config.pricing.other_fees.some((m) => /Tube/.test(m.label)), false);
  assert.ok(config.onboarding.tenup_applied_at);
  assert.equal(proposal.status, undefined, 'payload untouched');
  assert.ok(log.some(([k, n]) => k === 'rpc' && n === 'club_tenup_site_consume'));
  assert.equal(log.some(([k]) => k === 'remove'), false, 'every proposal image is used');
  // Proposition consommée : une seconde passe ne trouve rien.
  assert.deepEqual(await auto.applyTenupSiteAuto(CLUB), { applied: false, reason: 'no_proposal' });
});

test('D5: a value typed by the club is never replaced; lists only grow', async () => {
  reset({
    withProposal: await moissac(),
    config: { brand: { name: 'TC Alpha', logo: `${STORE}old-logo.png` }, contact: { phone: '05 63 00 00 00' }, home: { hero_title: 'Bonjour' }, club: { board: [{ name: 'Alice Morel', role: 'Secrétaire' }] } },
  });
  assert.equal((await auto.applyTenupSiteAuto(CLUB)).applied, true);
  const config = ADMIN_CONFIG();
  assert.equal(config.contact.phone, '05 63 00 00 00');
  assert.equal(config.brand.logo, `${STORE}old-logo.png`);
  assert.equal(config.home.hero_title, 'Bonjour');
  assert.equal(config.club.board[0].name, 'Alice Morel');
  assert.equal(config.club.board.filter((m) => m.name === 'Alice Morel').length, 1, 'never twice');
  assert.ok(config.club.board.length > 1, 'the others are added');
  assert.ok(log.some(([k, path]) => k === 'remove' && /tenup-logo/.test(path)), 'the unused Ten’Up logo is deleted');
});

test('already applied (another tab): nothing written', async () => {
  reset({ withProposal: await moissac(), config: { brand: { name: 'TC Alpha' }, onboarding: { tenup_applied_at: '2026-12-05T10:00:00Z' } } });
  assert.deepEqual(await auto.applyTenupSiteAuto(CLUB), { applied: false, reason: 'already' });
  assert.equal(log.some(([k]) => k === 'update'), false);
});

test('D4: eligible = admin of a recent self-serve club, outside support, never applied', () => {
  reset();
  const ok = (c = self, r = 'admin', s = false, o = onboarding()) => auto.eligibleForTenupAuto(c, r, s, o);
  assert.equal(ok(), true);
  assert.equal(ok({ ...self, created_at: '2026-11-20T09:00:00Z' }), false, 'created before: keeps the review');
  assert.equal(ok({ ...self, created_at: undefined }), false);
  assert.equal(ok({ ...self, created_via: 'console' }), false);
  assert.equal(ok({ ...self, plan: 'internal' }), false);
  assert.equal(ok(self, 'manager'), false);
  assert.equal(ok(self, 'admin', true), false, 'support never writes');
  assert.equal(ok(self, 'admin', false, onboarding({ tenup_applied_at: '2026-12-05T10:00:00Z' })), false);
  assert.equal(ok(null), false);
});

const flush = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
async function mountAuto() {
  const Auto = load('src/components/siteConfig/TenupSiteAutoApply.tsx').default;
  const root = createRoot(document.getElementById('root'));
  await act(async () => root.render(h(Auto)));
  await flush();
  return async () => { await act(async () => root.unmount()); document.body.innerHTML = '<div id="root"></div>'; };
}

test('component: a ready proposal is applied on mount, without anything shown', async () => {
  reset({ withProposal: await moissac() });
  const unmount = await mountAuto();
  try {
    await flush();
    assert.ok(ADMIN_CONFIG().onboarding.tenup_applied_at);
    assert.equal(document.getElementById('root').innerHTML, '');
  } finally { await unmount(); }
});

test('component: an older club, or a manager, keeps the review: nothing read, nothing written', async () => {
  for (const setup of [() => { club = { ...self, created_at: '2026-11-01T00:00:00Z' }; }, () => { role = 'manager'; }]) {
    reset({ withProposal: await moissac() });
    setup();
    const unmount = await mountAuto();
    try {
      assert.equal(log.some(([k, n]) => k === 'rpc' && n === 'club_tenup_site_state'), false);
      assert.equal(log.some(([k]) => k === 'update'), false);
    } finally { await unmount(); }
  }
});

test('component: the background read started from the first steps is awaited, then applied', async () => {
  reset({ st: { available: true, tenup_club_id: '60820110', running: false, next_read_at: null, failures: 0 } });
  const unmount = await mountAuto();
  try {
    assert.equal(log.filter(([, n]) => n === 'club_tenup_site_state').length, 1);
    // Fin de l'import des équipes : la lecture part, la proposition arrive.
    const client = load('src/lib/tenupSiteClient.ts');
    invokeResult = () => ({ data: null, error: null });
    state = { ...state, running: true };
    await act(async () => client.startTenupSiteBackground(supabase, CLUB));
    await flush();
    assert.equal(log.filter(([, n]) => n === 'club_tenup_site_state').length, 2);
    proposal = { club_id: CLUB, status: 'ready', payload: await moissac(), read_at: '2026-12-05T10:00:00Z' };
    state = { ...state, running: false };
    await act(async () => { await new Promise((r) => setTimeout(r, 8_100)); });
    await flush();
    assert.ok(ADMIN_CONFIG().onboarding.tenup_applied_at);
  } finally { await unmount(); }
});

// Chiffres clés préremplis (08/12/2026) : terrains Ten'Up + équipes de la saison, bande vide seulement.
const { tenupStats } = load('src/lib/tenupSiteImport.ts');
const court = (sport, count, covered = 0) => ({ sport, surface: 'Résine', count, covered });

test('key figures: tennis, covered, teams, then other sports; 4 at most, none under 2', () => {
  const stats = (courts, teams) => tenupStats(courts, teams).map((s) => `${s.value} ${s.label}`);
  assert.deepEqual(stats([court('Tennis', 6, 2), court('Tennis', 1), court('Padel', 2, 2)], 12),
    ['7 courts de tennis', '2 courts couverts', '12 équipes en championnat', '2 terrains de padel']);
  assert.deepEqual(stats([court('Tennis', 4), court('Padel', 1), court('Pickleball', 2)], 1),
    ['4 courts de tennis', '1 équipe en championnat', '1 terrain de padel', '2 terrains de pickleball']);
  assert.deepEqual(stats([court('Tennis', 5, 1), court('Padel', 2), court('Pickleball', 2)], 3).length, 4, 'four at most');
  assert.deepEqual(stats([court('Tennis', 4)], 0), [], 'a single figure: nothing');
  assert.deepEqual(stats([], 0), []);
});

test('key figures: applied with the season teams; never mixed with the club’s own', async () => {
  const withTeams = () => {
    db.team_saisons = [{ id: 's-old', club_id: CLUB, actif: false }, { id: 's1', club_id: CLUB, actif: true }];
    db.team_competitions = [{ id: 'k1', club_id: CLUB, saison_id: 's1' }, { id: 'k0', club_id: CLUB, saison_id: 's-old' }];
    db.team_equipes = [{ competition_id: 'k1', club_id: CLUB }, { competition_id: 'k1', club_id: CLUB }, { competition_id: 'k0', club_id: CLUB }];
  };
  const proposal = await moissac();
  reset({ withProposal: proposal });
  withTeams();
  assert.equal((await auto.applyTenupSiteAuto(CLUB)).applied, true);
  const expected = tenupStats(proposal.courts, 2);
  assert.ok(expected.some((s) => s.label === 'équipes en championnat' && s.value === '2'), 'active season only');
  assert.deepEqual(ADMIN_CONFIG().home.stats, expected);

  reset({ withProposal: await moissac(), config: { brand: { name: 'TC Alpha' }, home: { stats: [{ value: '1920', label: 'fondé en' }] } } });
  withTeams();
  assert.equal((await auto.applyTenupSiteAuto(CLUB)).applied, true);
  assert.deepEqual(ADMIN_CONFIG().home.stats, [{ value: '1920', label: 'fondé en' }]);
});
