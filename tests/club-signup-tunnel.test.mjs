// SaaS S3 — logique du tunnel d'inscription (src/lib/clubSignup.ts) et source partagée des
// tokens de marque (shared/brandTokens.mjs). Le module TS est chargé par le type stripping de Node.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { signupSlugProblem } from '../shared/clubSlug.mjs';
import { brandTokens } from '../shared/brandTokens.mjs';
const lib = await import('../src/lib/clubSignup.ts');
const root = new URL('..', import.meta.url).pathname;

test('slugify : mots vides retirés, accents, 32 caractères sans tiret final', () => {
  assert.equal(lib.slugify('Tennis Club de Saint-Aubin'), 'tennis-club-saint-aubin');
  assert.equal(lib.slugify('Étoile Sportive d’Écully'), 'etoile-sportive-ecully');
  assert.equal(lib.slugify("Les Amis du Tennis et de l'Arbre"), 'amis-tennis-arbre');
  assert.equal(lib.slugify('  '), '');
  const long = lib.slugify('Association Sportive Municipale Tennis Castelsarrasin Moissac');
  assert.ok(long.length <= 32 && !long.endsWith('-'), long);
  for (const name of ['Tennis Club de Saint-Aubin', 'CAC Tennis', 'TC Montauban 82']) assert.equal(signupSlugProblem(lib.slugify(name)), null, name);
});

test('saisie et suggestion d’adresse', () => {
  assert.equal(lib.cleanSlugInput('TC Saint Aubin'), 'tc-saint-aubin');
  assert.equal(lib.cleanSlugInput('Été_92!'), 'ete92');
  assert.equal(lib.cleanSlugInput('x'.repeat(40)).length, 32);
  assert.equal(lib.suggestSlug('tc-saint-aubin', 'Montauban'), 'tc-saint-aubin-montauban');
  assert.equal(lib.suggestSlug('tc-montauban', 'Montauban'), null, 'la ville y est déjà');
  assert.equal(lib.suggestSlug('tc', ''), null);
  assert.equal(lib.suggestSlug('a'.repeat(30), 'Albi').length, 32);
});

test('messages de disponibilité', () => {
  assert.equal(lib.slugMessage({ state: 'idle' }), '');
  assert.match(lib.slugMessage({ state: 'available' }), /disponible/);
  assert.match(lib.slugMessage({ state: 'unavailable', reason: 'taken' }), /déjà prise/);
  assert.match(lib.slugMessage({ state: 'unavailable', reason: 'reserved' }), /réservée/);
  assert.match(lib.slugMessage({ state: 'unavailable', reason: 'format' }), /3 à 32/);
});

function pixels(...runs) {
  const data = [];
  for (const [count, [r, g, b, a = 255]] of runs) for (let i = 0; i < count; i++) data.push(r, g, b, a);
  return Uint8ClampedArray.from(data);
}

test('extractPalette : teintes dominantes, sans fond blanc, noir ni transparence', () => {
  const palette = lib.extractPalette(pixels(
    [900, [31, 107, 74]], [300, [232, 197, 71]], [2000, [255, 255, 255]], [500, [0, 0, 0]], [400, [200, 30, 30, 0]],
  ));
  assert.deepEqual(palette, ['#1f6b4a', '#e8c547']);
  // Deux verts voisins ne font qu'une teinte ; jamais plus de quatre.
  assert.equal(lib.extractPalette(pixels([500, [31, 107, 74]], [400, [40, 112, 80]])).length, 1);
  const many = lib.extractPalette(pixels([100, [200, 20, 20]], [100, [20, 200, 20]], [100, [20, 20, 200]], [100, [200, 200, 20]], [100, [200, 20, 200]]));
  assert.equal(many.length, 4);
  assert.deepEqual(lib.extractPalette(pixels([100, [255, 255, 255]])), []);
  // La saturation pèse : un rouge vif minoritaire passe devant un gris majoritaire.
  assert.equal(lib.extractPalette(pixels([300, [120, 120, 120]], [200, [229, 24, 40]]))[0], '#e51828');
});

test('codes de club-signup → message humain et étape à corriger', () => {
  assert.deepEqual(lib.signupOutcome(200), { ok: true });
  const cases = [
    [409, {}, 3, /prise/, true, 'taken'],
    [400, { reason: 'reserved' }, 3, /pas disponible/, true, 'reserved'],
    [400, { error: 'Image attendue : PNG, JPEG ou WebP.' }, 2, /PNG/, true, undefined],
    [400, { error: 'Informations incomplètes ou invalides.' }, 4, /incomplètes/, true, undefined],
    [413, {}, 2, /5 Mo/, true, undefined],
    [429, {}, 4, /une heure/, true, undefined],
    [403, {}, 4, /anti-robot/, true, undefined],
    [502, {}, 4, /e-mail n’a pas pu partir/, true, undefined],
    [500, {}, 4, /momentanément indisponible/, true, undefined],
    [503, undefined, 4, /momentanément indisponible/, true, undefined],
    ['network', undefined, 4, /réseau/, false, undefined],
  ];
  for (const [status, body, step, message, reset, reason] of cases) {
    const outcome = lib.signupOutcome(status, body);
    assert.equal(outcome.ok, false, String(status));
    assert.equal(outcome.step, step, String(status));
    assert.match(outcome.message, message, String(status));
    assert.equal(outcome.resetTurnstile, reset, String(status));
    assert.equal(outcome.slugReason, reason, String(status));
  }
});

test('envoi : formulaire multipart attendu par club-signup, réseau coupé', async () => {
  let sent;
  const ok = await lib.submitClubSignup(async (url, init) => { sent = { url, form: init.body }; return Response.json({ ok: true }); }, 'https://x/functions/v1/club-signup', {
    name: ' TC Nouveau ', city: 'Moissac', slug: 'tc-nouveau', color: '#1f6b4a', email: ' Président@Club.FR ', turnstileToken: 'jeton',
    logo: new Blob(['x'], { type: 'image/webp' }), photo: null,
  });
  assert.deepEqual(ok, { ok: true });
  assert.equal(sent.url, 'https://x/functions/v1/club-signup');
  const fields = Object.fromEntries([...sent.form.entries()].filter(([, v]) => typeof v === 'string'));
  assert.deepEqual(fields, { name: 'TC Nouveau', city: 'Moissac', sport: 'tennis', slug: 'tc-nouveau', color: '#1f6b4a', email: 'président@club.fr', turnstile_token: 'jeton' });
  assert.equal(sent.form.get('logo').name, 'logo.webp');
  assert.equal(sent.form.get('photo'), null);
  const taken = await lib.submitClubSignup(async () => Response.json({ error: 'pris', reason: 'taken' }, { status: 409 }), 'u', { name: 'a', city: 'b', slug: 'c', color: '#000000', email: 'a@b.c', turnstileToken: 't' });
  assert.equal(taken.step, 3);
  const offline = await lib.submitClubSignup(async () => { throw new TypeError('Failed to fetch'); }, 'u', { name: 'a', city: 'b', slug: 'c', color: '#000000', email: 'a@b.c', turnstileToken: 't' });
  assert.equal(offline.status, 0); assert.equal(offline.resetTurnstile, false);
  const html = await lib.submitClubSignup(async () => new Response('<html>', { status: 502 }), 'u', { name: 'a', city: 'b', slug: 'c', color: '#000000', email: 'a@b.c', turnstileToken: 't' });
  assert.equal(html.status, 502);
});

function memoryStorage(quota = Infinity) {
  const map = new Map();
  return { map, getItem: k => map.get(k) ?? null, setItem: (k, v) => { if (v.length > quota) throw new Error('QuotaExceededError'); map.set(k, v); } };
}

test('saisie conservée au rechargement, sans les images trop lourdes', () => {
  const storage = memoryStorage();
  assert.deepEqual(lib.loadDraft(storage), lib.emptyDraft());
  const draft = { ...lib.emptyDraft(), step: 3, name: 'TC Nouveau', city: 'Moissac', slug: 'tc-nouveau', slugEdited: true, color: '#1f6b4a',
    palette: ['#1f6b4a', '#e8c547'], email: 'a@b.fr', logo: 'data:image/webp;base64,AAAA', photo: 'data:image/webp;base64,' + 'A'.repeat(lib.MAX_STORED_IMAGE) };
  lib.saveDraft(storage, draft);
  const back = lib.loadDraft(storage);
  assert.deepEqual(back, { ...draft, photo: null }, 'photo trop lourde abandonnée, le reste conservé');
  // Quota dépassé même sans la grande image : la saisie est écrite sans aucune image.
  const tight = memoryStorage(400);
  lib.saveDraft(tight, { ...draft, logo: 'data:image/webp;base64,' + 'B'.repeat(500), photo: null });
  assert.equal(lib.loadDraft(tight).name, 'TC Nouveau');
  assert.equal(lib.loadDraft(tight).logo, null);
});

test('saisie conservée : lecture tolérante', () => {
  const storage = memoryStorage();
  storage.setItem(lib.DRAFT_KEY, '{abîmé');
  assert.deepEqual(lib.loadDraft(storage), lib.emptyDraft());
  storage.setItem(lib.DRAFT_KEY, JSON.stringify({ step: 9, color: 'red', palette: ['#zzzzzz', '#123456'], sample: 7, slug: 'Mon Club!', logo: 'javascript:alert(1)', name: 42 }));
  const draft = lib.loadDraft(storage);
  assert.equal(draft.step, 'find'); assert.equal(draft.color, lib.BRAND_FALLBACK); assert.deepEqual(draft.palette, ['#123456']);
  assert.equal(draft.sample, null); assert.equal(draft.slug, 'mon-club'); assert.equal(draft.logo, null); assert.equal(draft.name, '');
  storage.setItem(lib.DRAFT_KEY, JSON.stringify({ step: 'sent' }));
  assert.equal(lib.loadDraft(storage).step, 'account', 'confirmation sans envoi connu → écran 03');
  storage.setItem(lib.DRAFT_KEY, JSON.stringify({ step: 'sent', sent: { email: 'a@b.fr', slug: 'tc' } }));
  assert.deepEqual(lib.loadDraft(storage).sent, { email: 'a@b.fr', slug: 'tc' });
});

test('configuration : fermé sans clé Turnstile ni pages juridiques, valeurs de test en dev seulement', () => {
  assert.equal(lib.signupConfig({}).open, false);
  assert.equal(lib.signupConfig({ VITE_TURNSTILE_SITE_KEY: 'k', VITE_SIGNUP_TERMS_URL: 'https://www.feelike.pro/cgu' }).open, false);
  const prod = lib.signupConfig({ VITE_TURNSTILE_SITE_KEY: 'k', VITE_SIGNUP_TERMS_URL: 'https://t', VITE_SIGNUP_PRIVACY_URL: 'https://p' });
  assert.deepEqual(prod, { siteKey: 'k', termsUrl: 'https://t', privacyUrl: 'https://p', open: true });
  const dev = lib.signupConfig({ DEV: true });
  assert.equal(dev.open, true); assert.equal(dev.siteKey, lib.TURNSTILE_TEST_SITE_KEY);
  assert.notEqual(lib.signupConfig({ DEV: false }).siteKey, lib.TURNSTILE_TEST_SITE_KEY);
});

// Critère 3 du brief : l'aperçu et la vitrine posent les mêmes fonds et textes de marque.
test('tokens de marque : une seule fonction pour la vitrine et l’aperçu', () => {
  const light = brandTokens('#e8c547');
  assert.equal(light['--brand-fill'], light['--brand']);
  assert.equal(light['--brand-foreground'], 'hsl(5.5 15.1% 14.3%)', 'encre sur le jaune');
  const green = brandTokens('#3a9a5c');
  assert.equal(green['--brand-fill'], green['--brand']);
  assert.equal(green['--brand-foreground'], 'hsl(5.5 15.1% 14.3%)', 'encre sur le vert moyen');
  const source = (file) => readFileSync(join(root, file), 'utf8');
  assert.match(source('web/src/lib/tokens.ts'), /from '\.\.\/\.\.\/\.\.\/shared\/brandTokens\.mjs'/);
  assert.match(source('src/components/signup/SignupPreview.tsx'), /from '\.\.\/\.\.\/\.\.\/shared\/brandTokens\.mjs'/);
  for (const file of ['web/src/lib/tokens.ts', 'src/components/signup/SignupPreview.tsx', 'src/pages/SignupTunnelPage.tsx']) {
    assert.doesNotMatch(source(file), /function (hexToHsl|luminance|darkenUntil)/, `${file} ne recopie pas le calcul`);
  }
});

// Critère 2 : la règle du slug n'existe qu'une fois côté code (les copies SQL sont testées
// par club-signup-sql.test.mjs).
test('aucune copie de la regex de slug ni de la liste des réservés hors de shared/clubSlug.mjs', () => {
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (['node_modules', 'dist', '.astro', 'migrations', 'tests'].includes(name)) continue;
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(m?[jt]sx?|astro)$/.test(name)) files.push(path);
    }
  };
  for (const dir of ['src', 'pwa/src', 'web/src', 'web/server.mjs', 'shared', 'supabase/functions', 'landing/src']) {
    const path = join(root, dir);
    if (statSync(path).isDirectory()) walk(path); else files.push(path);
  }
  const offenders = files.filter(file => !file.endsWith('shared/clubSlug.mjs'))
    .filter(file => /\{1,30\}|'static',\s*'assets'|"static",\s*"assets"/.test(readFileSync(file, 'utf8')))
    .map(file => relative(root, file));
  assert.deepEqual(offenders, []);
});

// ── Onboarding « Ten'Up d'abord », PR P0 : retouches du tunnel, rendu réel sous jsdom ───────
async function renderTunnel({ draft, rawDraft, mobile = false, turnstileToken = null, respond, available, palette = [], online = true, teams, verify, otp }) {
  const { JSDOM } = await import('jsdom');
  const ts = (await import('typescript')).default;
  const vm = await import('node:vm');
  const { createRequire } = await import('node:module');
  const { dirname, resolve } = await import('node:path');
  const { existsSync } = await import('node:fs');
  const req = createRequire(join(root, 'package.json'));
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://admin.feelike.pro/inscription', pretendToBeVisual: true });
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'node', onLine: online } });
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  dom.window.matchMedia = () => ({ matches: mobile, addEventListener() {}, removeEventListener() {} });
  dom.window.scrollTo = () => {};
  dom.window.HTMLElement.prototype.scrollIntoView = function () {};
  if (draft) dom.window.sessionStorage.setItem(lib.DRAFT_KEY, JSON.stringify({ ...lib.emptyDraft(), ...draft }));
  if (rawDraft) dom.window.sessionStorage.setItem(lib.DRAFT_KEY, rawDraft);
  // Réseau simulé : `tenup-lookup` (JSON) et `club-signup` (multipart). `respond` choisit la réponse.
  const requests = [];
  // P2 : « N équipes en championnat » (`tenup-lookup`, `{ lookup_token, teams: true }`), à part.
  const teamsRequests = [];
  const galleryFetches = [];
  globalThis.fetch = async (url, init) => {
    // Image déposée (`dataUrlToBlob`) : relue sans réseau.
    if (String(url).startsWith('data:image/')) return new Response(new Blob(['img'], { type: 'image/png' }));
    // Photo de la galerie (`public/default-photos/`), relue par le navigateur à l'envoi.
    if (String(url).startsWith('/default-photos/')) { galleryFetches.push(String(url)); return new Response(new Blob(['jpg'], { type: 'image/jpeg' })); }
    const lookup = String(url).endsWith('/tenup-lookup');
    if (lookup && JSON.parse(init.body).teams === true) {
      teamsRequests.push(JSON.parse(init.body));
      return teams ? teams(JSON.parse(init.body)) : Response.json({ ok: true, teams: null });
    }
    const entry = lookup ? { url, kind: 'lookup', body: JSON.parse(init.body) } : { url, kind: 'signup', form: init.body };
    requests.push(entry);
    return respond ? respond(entry) : Response.json({ ok: true });
  };
  // `slug_available` simulé : `available(slug)` → true / false / null (erreur).
  const rpcs = [];
  const rpc = async (name, args) => {
    rpcs.push(args.slug);
    const free = available ? await available(args.slug) : true;
    return free === null ? { data: null, error: new Error('rpc') } : { data: { available: free, ...(free ? {} : { reason: 'taken' }) }, error: null };
  };
  // Turnstile simulé : `interaction-only` attendu, jeton remis (ou non) dès le rendu ; un reset en donne un neuf.
  const widgets = [];
  let tokens = 0;
  dom.window.turnstile = {
    render: (el, options) => { widgets.push(options); if (turnstileToken) options.callback(`${turnstileToken}-${++tokens}`); return `w${widgets.length}`; },
    reset(id) { const options = widgets[Number(id.slice(1)) - 1]; if (turnstileToken && options) options.callback(`${turnstileToken}-${++tokens}`); },
    remove() {},
  };
  // P2 : `verifyOtp` et le renvoi (`signInWithOtp`) simulés ; `window.location.assign` relevé.
  const auth = { verifies: [], otps: [], assigned: [] };
  const authApi = {
    async verifyOtp(args) { auth.verifies.push(args); return verify ? verify(args) : { data: {}, error: null }; },
    async signInWithOtp(args) { auth.otps.push(args); return otp ? otp(args) : { error: null }; },
  };
  globalThis.__assign = (url) => auth.assigned.push(url);
  const env = JSON.stringify({ DEV: true, VITE_SUPABASE_URL: 'https://x.supabase.co' });
  const cache = new Map();
  function read(file) {
    if (cache.has(file)) return cache.get(file).exports;
    const mod = { exports: {} }; cache.set(file, mod);
    const code = ts.transpileModule(readFileSync(file, 'utf8').replaceAll('import.meta.env', env).replaceAll('window.location.assign(', 'globalThis.__assign('), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
    const require = (name) => {
      if (name.endsWith('.css') || name.startsWith('@fontsource')) return {};
      if (name.endsWith('/lib/supabase') || name.endsWith('/supabase')) return { supabase: { rpc, auth: authApi } };
      if (!name.startsWith('.')) return req(name);
      const p = resolve(dirname(file), name);
      const exports = read([p, `${p}.ts`, `${p}.tsx`, `${p}.mjs`].find(existsSync));
      // Le canvas n'existe pas sous jsdom : les teintes du logo sont simulées.
      if (name.endsWith('/signupImage')) return { ...exports, paletteFromUrl: async () => palette };
      // … et le logo dessiné : une data URL qui dit ses initiales et sa couleur.
      if (name.endsWith('/generatedLogo')) return { ...exports, generatedLogoDataUrl: (initials, color) => `data:image/png;base64,${initials}${color}` };
      return exports;
    };
    vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(require, mod, mod.exports);
    return mod.exports;
  }
  const Page = read(join(root, 'src/pages/SignupTunnelPage.tsx')).default;
  const { act, createElement: h } = req('react');
  const { createRoot } = req('react-dom/client');
  const { MemoryRouter } = req('react-router-dom');
  const container = dom.window.document.getElementById('root');
  const rootNode = createRoot(container);
  const flush = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });
  await act(async () => rootNode.render(h(MemoryRouter, null, h(Page))));
  await flush();
  const button = (name) => [...container.querySelectorAll('button, a')].find(b => b.textContent.replace(/ dans \d+\u00a0s$/, '') === name);
  const click = async (el) => { await act(async () => el.click()); await flush(); };
  // 07/12/2026 : l'écran 01 s'ouvre sur la recherche par ville ; le lien est derrière un bouton.
  const linkMode = async () => { const toggle = button('J’ai le lien Ten’Up de mon club'); if (toggle) await click(toggle); };
  const type = async (id, value, { paste = false } = {}) => {
    if (id === 'fl-tenup-url' && !container.querySelector('#fl-tenup-url')) await linkMode();
    const input = container.querySelector(`#${id}`);
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    await act(async () => {
      if (paste) input.dispatchEvent(new dom.window.Event('paste', { bubbles: true }));
      setter.call(input, value); input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    await flush();
  };
  /** Laisse passer les vérifications d'adresse (300 ms) et les réponses simulées. */
  const settle = async (ms = 350) => { await act(async () => { await new Promise(r => setTimeout(r, ms)); }); await flush(); await flush(); };
  const saved = () => dom.window.sessionStorage.getItem(lib.DRAFT_KEY);
  return { dom, container, requests, teamsRequests, galleryFetches, auth, rpcs, widgets, button, click, type, linkMode, settle, saved, flush, act, unmount: () => act(async () => rootNode.unmount()) };
}

test('P0 étape 1 : ni champ Sport ni placeholder d’exemple, nom en casse réelle ; club-signup reçoit tennis', async () => {
  const t = await renderTunnel({ draft: { step: 1, mode: 'manual' } });
  try {
    assert.doesNotMatch(t.container.textContent, /Sport|Autres sports/);
    assert.equal(t.container.querySelectorAll('[placeholder]').length, 0);
    assert.doesNotMatch(t.container.querySelector('#fl-club').className, /name/, 'plus de police condensée en capitales');
  } finally { await t.unmount(); }
  const source = readFileSync(join(root, 'src/pages/SignupTunnelPage.tsx'), 'utf8');
  assert.doesNotMatch(source, /placeholder=|Saint-Aubin|president@votreclub/);
  assert.doesNotMatch(readFileSync(join(root, 'src/components/signup/signup.css'), 'utf8'), /fl-input-name/);
  assert.equal(lib.signupForm({ name: 'a', city: 'b', slug: 'abc', color: '#000000', email: 'a@b.fr', turnstileToken: 't' }).get('sport'), 'tennis');
});

test('P0 étape 2 : « Continuer » est le bouton principal, « Passer cette étape » un lien', async () => {
  const t = await renderTunnel({ draft: { step: 2, mode: 'manual', name: 'TC Nouveau', city: 'Moissac', slug: 'tc-nouveau' } });
  try {
    assert.equal(t.button('Continuer').className, 'fl-cta');
    assert.equal(t.button('Passer cette étape').className, 'fl-link');
    await t.click(t.button(lib.COLOR_SAMPLES[1].label));
    assert.equal(t.button('Passer cette étape'), undefined, 'une couleur choisie : seulement Continuer');
    assert.equal(t.button('Continuer').className, 'fl-cta');
  } finally { await t.unmount(); }
});

test('P0 étape 4 : bouton jamais grisé ; envoi incomplet → message et focus sur le manque, aucune requête', async () => {
  const t = await renderTunnel({ draft: { step: 'account', mode: 'manual', name: 'TC Nouveau', city: 'Moissac', slug: 'tc-nouveau' } });
  try {
    assert.equal(t.widgets[0].appearance, 'interaction-only', 'Turnstile invisible tant qu’aucun défi');
    const submit = () => t.button('Recevoir mon code');
    const message = (field) => t.container.querySelector(`#fl-${field}-error`)?.textContent ?? '';
    assert.equal(submit().disabled, false);
    await t.click(submit());
    assert.equal(message('email'), 'Indiquez votre e-mail.');
    // Le message se lit sous le champ à corriger, pas sous la case CGU.
    assert.equal(t.container.querySelector('#fl-email-error').previousElementSibling.id, 'fl-email');
    assert.equal(t.dom.window.document.activeElement.id, 'fl-email');
    assert.equal(t.container.querySelector('#fl-email').getAttribute('aria-invalid'), 'true');
    assert.equal(t.container.querySelector('#fl-email').getAttribute('aria-describedby'), 'fl-email-error');
    const email = t.container.querySelector('#fl-email');
    const setter = Object.getOwnPropertyDescriptor(t.dom.window.HTMLInputElement.prototype, 'value').set;
    await t.act(async () => { setter.call(email, 'president@club.fr'); email.dispatchEvent(new t.dom.window.Event('input', { bubbles: true })); });
    await t.click(submit());
    assert.equal(message('email'), '', 'le message de l’e-mail est parti');
    assert.equal(message('consent'), 'Cochez l’acceptation des CGU.');
    assert.ok(t.container.querySelector('#fl-consent-error').previousElementSibling.contains(t.container.querySelector('#fl-consent')), 'sous la case');
    assert.equal(t.dom.window.document.activeElement.id, 'fl-consent');
    await t.click(t.container.querySelector('#fl-consent'));
    await t.click(submit());
    assert.match(message('turnstile'), /anti-robot n’est pas terminée/, 'jeton Turnstile pas encore reçu');
    assert.equal(submit().disabled, false);
    assert.deepEqual(t.requests, [], 'aucune requête tant qu’il manque quelque chose');
    // Le jeton arrive : l'envoi part, avec tennis.
    await t.act(async () => t.widgets[0].callback('jeton'));
    assert.match(t.container.textContent, /Gardez TC Nouveau/, 'titre « Gardez <nom> » en branche manuelle');
    assert.equal(message('turnstile'), '', 'message retiré quand le jeton arrive');
    await t.click(submit());
    assert.equal(t.requests.length, 1);
    assert.equal(t.requests[0].form.get('sport'), 'tennis');
    assert.equal(t.requests[0].form.get('email'), 'president@club.fr');
    assert.equal(t.requests[0].form.get('lookup_token'), null, 'branche manuelle : ni jeton de lecture');
    assert.equal(t.requests[0].form.get('short_name'), null, '… ni nom court');
  } finally { await t.unmount(); }
});

test('P0 étape 1 : bouton jamais grisé ; nom ou ville manquant → message sous le champ et focus, on reste', async () => {
  const t = await renderTunnel({ draft: { step: 1, mode: 'manual' } });
  try {
    const next = () => t.button('Continuer');
    assert.equal(next().disabled, false);
    await t.click(next());
    assert.equal(t.container.querySelector('#fl-name-error').textContent, 'Indiquez le nom du club.');
    assert.equal(t.container.querySelector('#fl-name-error').previousElementSibling.id, 'fl-club');
    assert.equal(t.dom.window.document.activeElement.id, 'fl-club');
    const type = async (id, value) => {
      const input = t.container.querySelector(`#${id}`);
      const setter = Object.getOwnPropertyDescriptor(t.dom.window.HTMLInputElement.prototype, 'value').set;
      await t.act(async () => { setter.call(input, value); input.dispatchEvent(new t.dom.window.Event('input', { bubbles: true })); });
    };
    await type('fl-club', 'Tennis Club de Moissac');
    assert.equal(t.container.querySelector('#fl-name-error'), null, 'message retiré à la saisie');
    await t.click(next());
    assert.equal(t.container.querySelector('#fl-city-error').textContent, 'Indiquez la ville du club.');
    assert.equal(t.dom.window.document.activeElement.id, 'fl-city');
    await type('fl-city', 'Moissac');
    await t.click(next());
    assert.match(t.container.textContent, /Votre logo, votre photo/);
  } finally { await t.unmount(); }
});

test('P0 étape 3 : bouton jamais grisé ; adresse refusée → focus sur le champ ; en vérification → on avance à la réponse', async () => {
  const t = await renderTunnel({ draft: { step: 3, mode: 'manual', name: 'TC Nouveau', city: 'Moissac', slug: 'ab', slugEdited: true } });
  try {
    const reserve = () => t.container.querySelector('form button[type="submit"]');
    assert.equal(reserve().disabled, false);
    await t.click(reserve());
    assert.equal(t.dom.window.document.activeElement.id, 'fl-slug', 'adresse trop courte : focus sur le champ');
    assert.match(t.container.querySelector('#fl-slug-msg').textContent, /3 à 32/);
    assert.match(t.container.textContent, /Votre adresse sur le circuit/, 'on reste à l’étape 3');
    // Adresse valide, vérification en cours : l'envoi attend la réponse puis avance.
    const input = t.container.querySelector('#fl-slug');
    const setter = Object.getOwnPropertyDescriptor(t.dom.window.HTMLInputElement.prototype, 'value').set;
    await t.act(async () => { setter.call(input, 'tc-nouveau'); input.dispatchEvent(new t.dom.window.Event('input', { bubbles: true })); });
    await t.click(reserve());
    assert.equal(reserve().textContent, 'Vérification…');
    // Réponse après le délai de 300 ms : on la guette (suite chargée, minuteries en retard).
    for (let i = 0; i < 40 && !/Gardez TC Nouveau/.test(t.container.textContent); i++) await t.settle(50);
    assert.match(t.container.textContent, /Gardez TC Nouveau/);
  } finally { await t.unmount(); }
});

test('P0 en-tête : « Déjà un compte ? Connexion » reste visible sous 720 px', () => {
  const css = readFileSync(join(root, 'src/components/signup/signup.css'), 'utf8');
  const mobile = css.slice(css.indexOf('@media (max-width: 719px)'));
  assert.doesNotMatch(mobile, /\.fl-head-login\s*\{\s*display:\s*none/);
});

test('P0 mobile : vignette de l’app sous le titre, qui ouvre l’aperçu complet', async () => {
  const t = await renderTunnel({ mobile: true, draft: { step: 2, mode: 'manual', name: 'TC Nouveau', city: 'Moissac', slug: 'tc-nouveau' } });
  try {
    const mini = t.container.querySelector('.fl-mini');
    assert.ok(mini, 'vignette rendue sur mobile');
    assert.equal(mini.previousElementSibling.tagName, 'H1', 'juste sous le titre');
    assert.match(mini.textContent, /app-tc-nouveau\.feelike\.pro/);
    // Coupure possible seulement après un tiret ou avant un point, jamais dans un mot.
    const host = mini.querySelector('.fl-mini-host');
    assert.deepEqual([...host.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent), ['app-', 'tc-', 'nouveau', '.feelike', '.pro']);
    assert.equal(host.querySelectorAll('wbr').length, 4);
    assert.equal(t.container.querySelector('.fl-preview-toggle').textContent, 'Voir l’aperçu', 'la version complète reste');
    await t.click(mini);
    assert.equal(t.container.querySelector('.fl-preview-toggle').getAttribute('aria-expanded'), 'true');
  } finally { await t.unmount(); }
  const desktop = await renderTunnel({ draft: { step: 2, mode: 'manual', name: 'TC Nouveau', city: 'Moissac', slug: 'tc-nouveau' } });
  try { assert.equal(desktop.container.querySelector('.fl-mini'), null, 'rien de plus sur ordinateur'); } finally { await desktop.unmount(); }
});

test('P0 : accountProblem dans l’ordre de l’écran', () => {
  assert.equal(lib.accountProblem({ email: ' ', consent: true, token: 't' }).field, 'email');
  assert.match(lib.accountProblem({ email: 'a@b', consent: true, token: 't' }).message, /incomplète/);
  assert.equal(lib.accountProblem({ email: 'a@b.fr', consent: false, token: null }).field, 'consent');
  assert.equal(lib.accountProblem({ email: 'a@b.fr', consent: true, token: null }).field, 'turnstile');
  assert.equal(lib.accountProblem({ email: 'a@b.fr', consent: true, token: 't' }), null);
});

// ── Onboarding « Ten'Up d'abord », PR P1-front : écrans 01, 01b, 02, branche manuelle ─────────
const MOISSAC = {
  ok: true, tenup_club_id: '60820110', name: 'MOISSAC TENNIS CLUB', street: 'Avenue du Sarlac', postal_code: '82200', city: 'MOISSAC',
  sports: ['Tennis', 'Padel', 'Pickleball'], courts: 7,
  logo_url: 'https://x.supabase.co/storage/v1/object/public/content-images/_lookup/60820110/1-logo.png',
  banner_url: 'https://x.supabase.co/storage/v1/object/public/content-images/_lookup/60820110/1-banner.jpg',
  already_on_feelike: false, cached: false, read_at: '2026-11-15T10:00:00.000Z', lookup_token: 'eyJpZCI6IjYwODIwMTEwIn0.c2ln',
};
const LINK = 'https://tenup.fft.fr/club/60820110/offres';
const LOGO_PALETTE = ['#1f6f43', '#e3b23c', '#26302b', '#888888'];
const json = (status, body) => Response.json(body, { status });

test('P1 : lien de l’écran 01 — vide, autre site, autre page Ten’Up', () => {
  assert.equal(lib.findProblem('  '), 'Collez le lien de votre club.');
  assert.match(lib.findProblem('https://example.com/club/1'), /Copiez le lien de votre club sur Ten’Up/);
  assert.match(lib.findProblem('https://tenup.fft.fr/tournoi/123'), /n’importe quel onglet du club/);
  assert.equal(lib.findProblem(LINK), null);
  assert.equal(lib.findProblem('https://tenup.fft.fr/club/60820110'), null);
});

test('P1 : codes de tenup-lookup → état de l’écran 01', () => {
  assert.deepEqual(lib.lookupOutcome(200, MOISSAC).kind, 'found');
  assert.deepEqual(lib.lookupOutcome(200, { ok: true, tenup_club_id: '60820110', already_on_feelike: true, name: 'MOISSAC TENNIS CLUB' }),
    { kind: 'already', tenupClubId: '60820110', name: 'MOISSAC TENNIS CLUB' });
  assert.equal(lib.lookupOutcome(200, { ok: true, tenup_club_id: '60820110', already_on_feelike: true }).name, null);
  const cases = [
    [400, { reason: 'bad_link', error: 'Copiez le lien…' }, 'bad_link', /Copiez le lien/],
    [403, { reason: 'turnstile' }, 'turnstile', /^La vérification anti-robot a échoué\. Rechargez la page : votre saisie est conservée\.$/],
    [404, { reason: 'not_found' }, 'not_found', /^Nous ne trouvons pas ce club sur Ten’Up\. Vérifiez le lien, ou saisissez votre club à la main\.$/],
    [429, { reason: 'throttled' }, 'throttled', /^Trop de recherches depuis votre connexion\. Réessayez dans quelques minutes, ou continuez à la main\.$/],
    [504, { reason: 'tenup_unavailable' }, 'unavailable', /^Ten’Up ne répond pas pour le moment\. Vous pouvez réessayer, ou continuer à la main : vous pourrez importer vos équipes plus tard\.$/],
    ['network', undefined, 'unavailable', /Ten’Up ne répond pas/],
    ['offline', undefined, 'offline', /^Pas de connexion internet\. Vérifiez votre réseau puis réessayez\.$/],
    [500, {}, 'error', /momentanément indisponible/],
    [503, {}, 'error', /momentanément indisponible/],
    [200, { ok: true, name: 'X' }, 'error', /momentanément indisponible/],
  ];
  for (const [status, body, kind, message] of cases) {
    const outcome = lib.lookupOutcome(status, body);
    assert.equal(outcome.kind, kind, String(status)); assert.match(outcome.message, message, String(status));
  }
});

test('P1 : réponse de lecture assainie (brouillon compris), jamais d’URL autre que https', () => {
  const clean = lib.parseLookupResult({ ...MOISSAC, logo_url: 'javascript:alert(1)', banner_url: 'http://cmsclub.fft.fr/x.png', courts: -1, sports: ['Tennis', 3, ''], phone: '0600000000' });
  assert.equal(clean.logo_url, undefined); assert.equal(clean.banner_url, undefined); assert.equal(clean.courts, undefined);
  assert.deepEqual(clean.sports, ['Tennis']);
  assert.equal(clean.phone, undefined, 'rien d’autre que les champs attendus');
  assert.equal(lib.parseLookupResult({ ...MOISSAC, tenup_club_id: 'abc' }), null);
  assert.equal(lib.parseLookupResult({ ...MOISSAC, lookup_token: '' }), null);
});

test('P1 : carte — adresse, source, initiales, nom court', () => {
  assert.equal(lib.clubAddress('Avenue du Sarlac', '82200', 'Moissac'), 'Avenue du Sarlac, 82200 Moissac');
  assert.equal(lib.clubAddress(undefined, '82200', 'Moissac'), '82200 Moissac');
  assert.equal(lib.clubAddress(undefined, undefined, ''), '');
  assert.equal(lib.lookupSource({ cached: false, read_at: MOISSAC.read_at }), 'Infos publiques Ten’Up, lues à l’instant');
  assert.equal(lib.lookupSource({ cached: true, read_at: '2026-11-14T12:00:00.000Z' }), 'Infos publiques Ten’Up, lues le 14/11');
  assert.equal(lib.clubInitials('Moissac Tennis Club'), 'MTC');
  assert.equal(lib.clubInitials('Tennis Club de Moissac'), 'TCM');
  assert.equal(lib.clubInitials('Castelsarrasin'), 'CA');
  assert.equal(lib.shortNameProblem(' '), 'Indiquez un nom court.');
  assert.match(lib.shortNameProblem('Treize lettres'), /12 caractères/);
  assert.equal(lib.shortNameProblem('Moissac TC'), null);
});

test('P1 : adresse web — première libre parmi 3, sinon en erreur ; vérification impossible → la première', async () => {
  const taken = new Set(['moissac-tc']);
  assert.deepEqual(await lib.firstFreeSlug(['moissac-tc', 'moissac-tc-2', 'moissac-tc-3'], async (s) => !taken.has(s)),
    { slug: 'moissac-tc-2', check: { state: 'available' } });
  const asked = [];
  assert.deepEqual(await lib.firstFreeSlug(['a-tc', 'a-tc-ville', 'a-tc-2', 'a-tc-3'], async (s) => { asked.push(s); return false; }),
    { slug: 'a-tc', check: { state: 'unavailable', reason: 'taken' } });
  assert.deepEqual(asked, ['a-tc', 'a-tc-ville', 'a-tc-2'], 'trois essais au plus');
  assert.deepEqual(await lib.firstFreeSlug(['moissac-tc'], async () => null), { slug: 'moissac-tc', check: { state: 'error' } });
});

test('P1 : en-tête « Étape X sur N » — 3 écrans en Ten’Up, 5 en branche manuelle', () => {
  assert.deepEqual(lib.stepPosition({ step: 'find', mode: 'tenup' }), { index: 1, total: 3 });
  assert.deepEqual(lib.stepPosition({ step: 'confirm', mode: 'tenup' }), { index: 2, total: 3 });
  assert.deepEqual(lib.stepPosition({ step: 'account', mode: 'tenup' }), { index: 3, total: 3 });
  assert.deepEqual(lib.stepPosition({ step: 1, mode: 'manual' }), { index: 2, total: 5 });
  assert.deepEqual(lib.stepPosition({ step: 3, mode: 'manual' }), { index: 4, total: 5 });
  assert.deepEqual(lib.stepPosition({ step: 'account', mode: 'manual' }), { index: 5, total: 5 });
  assert.equal(lib.stepPosition({ step: 'already', mode: 'tenup' }), null);
});

test('P1 : club-signup — jeton de lecture et nom court envoyés ; 409 déjà sur feelike, 400 lecture expirée', () => {
  const form = lib.signupForm({ name: 'Moissac Tennis Club', city: 'Moissac', slug: 'moissac-tc', color: '#1f6f43', email: 'a@b.fr', turnstileToken: 't', lookupToken: 'jeton', shortName: ' Moissac TC ' });
  assert.equal(form.get('lookup_token'), 'jeton'); assert.equal(form.get('short_name'), 'Moissac TC');
  assert.equal(lib.signupForm({ name: 'a', city: 'b', slug: 'abc', color: '#000000', email: 'a@b.fr', turnstileToken: 't' }).get('lookup_token'), null);
  const already = lib.signupOutcome(409, { reason: 'already_on_feelike' });
  assert.equal(already.lookup, 'already'); assert.equal(already.slugReason, undefined);
  assert.equal(lib.signupOutcome(409, { reason: 'taken' }).lookup, undefined, 'adresse prise : comme avant');
  const expired = lib.signupOutcome(400, { reason: 'lookup_expired' });
  assert.equal(expired.lookup, 'expired'); assert.match(expired.message, /expiré/); assert.equal(expired.resetTurnstile, true);
});

test('P1 : brouillon — nouveaux champs, brouillon d’avant P1 repris en branche manuelle', () => {
  const storage = memoryStorage();
  assert.equal(lib.emptyDraft().step, 'find'); assert.equal(lib.emptyDraft().mode, 'tenup');
  const draft = { ...lib.emptyDraft(), step: 'confirm', tenupUrl: LINK, tenup: lib.parseLookupResult(MOISSAC), name: 'Moissac Tennis Club', city: 'Moissac', shortName: 'Moissac TC', slug: 'moissac-tc' };
  lib.saveDraft(storage, draft);
  assert.deepEqual(lib.loadDraft(storage), draft);
  storage.setItem(lib.DRAFT_KEY, JSON.stringify({ ...draft, tenup: { name: 'sans jeton' } }));
  assert.equal(lib.loadDraft(storage).step, 'find', 'carte sans club lisible → on retrouve le club');
  storage.setItem(lib.DRAFT_KEY, JSON.stringify({ step: 4, name: 'TC Nouveau', city: 'Moissac', slug: 'tc-nouveau' }));
  const legacy = lib.loadDraft(storage);
  assert.equal(legacy.step, 'account'); assert.equal(legacy.mode, 'manual'); assert.equal(legacy.name, 'TC Nouveau');
});

test('P1 : lien Ten’Up de la branche manuelle, gardé pour l’étape Équipes de CE club', () => {
  const storage = memoryStorage();
  lib.rememberTenupLink(storage, 'tc-nouveau', LINK);
  assert.equal(lib.rememberedTenupLink(storage, 'tc-nouveau'), 'https://tenup.fft.fr/club/60820110/competitions/rencontres');
  assert.equal(lib.rememberedTenupLink(storage, 'autre-club'), null);
  lib.rememberTenupLink(storage, 'tc-x', 'https://example.com');
  assert.equal(lib.rememberedTenupLink(storage, 'tc-x'), null, 'lien invalide : rien n’est écrit');
});

/** Réponses simulées : `tenup-lookup` → `lookup`, `club-signup` → `signup` (fonctions ou réponses). */
const network = ({ lookup = () => json(200, MOISSAC), signup = () => json(200, { ok: true }) } = {}) =>
  (entry) => (entry.kind === 'lookup' ? lookup(entry) : signup(entry));

test('P1 parcours Ten’Up complet : lien → carte préremplie → e-mail → club-signup avec jeton et nom court', async () => {
  const t = await renderTunnel({ turnstileToken: 'jeton', respond: network(), palette: LOGO_PALETTE });
  try {
    const text = () => t.container.textContent;
    assert.match(text(), /Étape 1 sur 3/);
    assert.equal(t.container.querySelectorAll('.fl-bar span').length, 3);
    assert.match(text(), /Retrouvons votre club/);
    await t.linkMode();
    const field = t.container.querySelector('#fl-tenup-url');
    assert.deepEqual(['type', 'inputmode', 'autocomplete', 'autocapitalize', 'spellcheck'].map(a => field.getAttribute(a)), ['url', 'url', 'off', 'none', 'false']);
    assert.equal(t.container.querySelectorAll('[placeholder]').length, 0);
    assert.equal(document.querySelector('label[for="fl-tenup-url"]').textContent, 'Lien de votre club sur Ten’Up');
    assert.match(t.container.querySelector('#fl-tenup-help').textContent, /N’importe quelle page de votre club sur tenup\.fft\.fr fait l’affaire\./);
    const help = t.container.querySelector('details.fl-help');
    assert.equal(help.querySelector('summary').textContent, 'Où trouver ce lien ?');
    assert.doesNotMatch(help.textContent, /app Ten’Up|Partager/, 'l’aide ne parle que de tenup.fft.fr');
    assert.equal(t.widgets[0].appearance, 'interaction-only');

    // Coller valide sans lire.
    await t.type('fl-tenup-url', LINK, { paste: true });
    assert.equal(t.requests.length, 0, 'coller ne lance pas la lecture');
    await t.click(t.button('Trouver mon club'));
    await t.settle();
    assert.equal(t.requests.length, 1);
    assert.deepEqual(t.requests[0].body, { url: LINK, turnstile_token: 'jeton-1' });

    // 02 : la carte.
    assert.match(text(), /Étape 2 sur 3/);
    assert.equal(document.activeElement.tagName, 'H1', 'focus sur le titre à l’arrivée');
    assert.equal(document.activeElement.textContent, 'C’est bien votre club\u00a0?');
    const card = t.container.querySelector('section.fl-card');
    assert.equal(card.getAttribute('aria-labelledby'), 'fl-card-name');
    assert.equal(card.querySelector('#fl-card-name').textContent, 'Moissac Tennis Club');
    assert.match(card.textContent, /Avenue du Sarlac, 82200 Moissac/);
    assert.deepEqual([...card.querySelectorAll('.fl-card-chips li')].map(li => li.textContent), ['Tennis', 'Padel', 'Pickleball']);
    assert.match(card.textContent, /7 terrains/);
    assert.match(card.textContent, /Infos publiques Ten’Up, lues à l’instant/);
    assert.doesNotMatch(card.innerHTML, /cmsclub/);
    assert.ok([...card.querySelectorAll('img')].every(img => img.getAttribute('alt') === ''), 'images décoratives');
    assert.ok(card.querySelector('.fl-skeleton'), 'squelette tant que les images chargent');
    // Couleur : 3 teintes du logo, la première choisie.
    const group = t.container.querySelector('[role="radiogroup"]');
    const radios = [...group.querySelectorAll('[role="radio"]')];
    assert.deepEqual(radios.map(r => r.getAttribute('aria-label')), ['Couleur 1 : #1f6f43', 'Couleur 2 : #e3b23c', 'Couleur 3 : #26302b']);
    assert.deepEqual(radios.map(r => r.getAttribute('aria-checked')), ['true', 'false', 'false']);
    assert.deepEqual(radios.map(r => r.tabIndex), [0, -1, -1], 'un seul arrêt de tabulation');
    // Nom court et adresse courte dérivée.
    assert.match(text(), /Nom court · écran d’accueilMoissac TC/);
    assert.match(text(), /Adresse webmoissac-tc\.feelike\.pro/);
    assert.deepEqual(t.rpcs, ['moissac-tc']);

    // Tout reste modifiable : couleur au clavier, nom court (l'adresse suit), le nom.
    await t.act(async () => radios[0].dispatchEvent(new t.dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })));
    await t.flush();
    assert.deepEqual([...group.querySelectorAll('[role="radio"]')].map(r => r.getAttribute('aria-checked')), ['false', 'true', 'false']);
    assert.equal(document.activeElement.getAttribute('aria-label'), 'Couleur 2 : #e3b23c');
    await t.click(t.container.querySelector('[aria-label="Modifier le nom court"]'));
    assert.equal(t.container.querySelector('#fl-short').maxLength, 12);
    await t.type('fl-short', 'Moissac');
    assert.match(t.container.querySelector('#fl-short-count').textContent, /7 \/ 12/);
    await t.settle();
    assert.match(text(), /Adresse webmoissac\.feelike\.pro/, 'adresse dérivée du nom court modifié');

    await t.click(t.button('Oui, c’est mon club'));
    // 03 : l'accès.
    assert.match(text(), /Étape 3 sur 3/);
    assert.equal(t.container.querySelector('h1').textContent, 'Gardez Moissac');
    assert.equal(t.container.querySelector('.fl-lede').textContent, 'Votre e-mail sert à vous reconnecter. Pas de mot de passe, pas de carte bancaire.');
    await t.type('fl-email', 'president@moissac-tc.fr');
    await t.click(t.container.querySelector('#fl-consent'));
    await t.click(t.button('Recevoir mon code'));
    await t.settle(10);
    const signup = t.requests.find(r => r.kind === 'signup');
    assert.ok(signup, 'club-signup appelé');
    const fields = Object.fromEntries([...signup.form.entries()].filter(([, v]) => typeof v === 'string'));
    assert.deepEqual(fields, { name: 'Moissac Tennis Club', city: 'Moissac', sport: 'tennis', slug: 'moissac', color: '#e3b23c',
      email: 'president@moissac-tc.fr', turnstile_token: fields.turnstile_token, lookup_token: MOISSAC.lookup_token, short_name: 'Moissac' });
    assert.equal(signup.form.get('logo'), null, 'logo et bandeau copiés par le serveur, rien d’envoyé');
    assert.equal(signup.form.get('photo'), null);
    assert.equal(signup.form.get('photo_illustration'), null, 'bandeau Ten’Up : pas de photo de galerie');
    assert.equal(signup.form.get('logo_generated'), null, 'logo Ten’Up : pas de logo dessiné');
    assert.equal(t.galleryFetches.length, 0);
    assert.equal(signup.form.get('tenup_url'), null, 'le lien Ten’Up n’est jamais envoyé');
    // P2 : on reste dans l'onglet, le code s'attend.
    assert.match(text(), /Code envoyé\. Il arrive en moins d’une minute\./);
    assert.doesNotMatch(text(), /Un lien vous attend/);
  } finally { await t.unmount(); }
});

test('P1 écran 01 : envoi vide ou mauvais lien → message sous le champ, focus, aucune requête ; bouton jamais grisé', async () => {
  const t = await renderTunnel({ turnstileToken: 'jeton', respond: network() });
  try {
    const submit = () => t.button('Trouver mon club');
    await t.linkMode();
    assert.equal(submit().disabled, false);
    await t.click(submit());
    assert.equal(t.container.querySelector('#fl-tenup-error').textContent, 'Collez le lien de votre club.');
    const field = t.container.querySelector('#fl-tenup-url');
    assert.equal(field.getAttribute('aria-invalid'), 'true');
    assert.equal(field.getAttribute('aria-describedby'), 'fl-tenup-help fl-tenup-error');
    assert.equal(document.activeElement.id, 'fl-tenup-url');
    await t.type('fl-tenup-url', 'https://tenup.fft.fr/tournoi/82123', { paste: true });
    assert.match(t.container.querySelector('#fl-tenup-error').textContent, /^Copiez le lien de votre club sur Ten’Up : https:\/\/tenup\.fft\.fr\/club\/… \(n’importe quel onglet du club\)\.$/, 'validé au collage');
    await t.click(submit());
    assert.deepEqual(t.requests, [], 'aucune requête');
    // « Saisir à la main » toujours proposé en pied (bouton-lien).
    assert.match(t.container.querySelector('.fl-foot').textContent, /Club non affilié à la FFT \? Saisir à la main/);
  } finally { await t.unmount(); }
});

test('P1 écran 01 : lecture en cours — bouton occupé, champ en lecture seule, étapes de lecture positives', async () => {
  let release;
  const t = await renderTunnel({ turnstileToken: 'jeton', respond: network({ lookup: () => new Promise(r => { release = () => r(json(200, MOISSAC)); }) }) });
  try {
    await t.type('fl-tenup-url', LINK);
    await t.click(t.button('Trouver mon club'));
    const busy = t.container.querySelector('button[type="submit"]');
    assert.equal(busy.textContent, 'Recherche de votre club…');
    assert.equal(busy.getAttribute('aria-busy'), 'true');
    assert.ok(busy.querySelector('.fl-spin'));
    assert.equal(t.container.querySelector('#fl-tenup-url').readOnly, true);
    const status = t.container.querySelector('.fl-slow');
    assert.equal(status.getAttribute('role'), 'status');
    assert.equal(status.textContent, '');
    await t.settle(1600);
    assert.equal(status.textContent, 'Nous ouvrons la page de votre club sur Ten’Up…');
    await t.settle(3500);
    assert.equal(status.textContent, 'Nous récupérons votre logo et la photo du club…');
    assert.doesNotMatch(t.container.textContent, /trop de temps|met un peu de temps/);
    await t.act(async () => release());
    await t.settle(10);
    assert.match(t.container.textContent, /C’est bien votre club\u00a0\?/);
  } finally { await t.unmount(); }
});

test('P1 écran 01 : introuvable, trop de demandes, anti-robot, erreur — messages et repli manuel', async () => {
  for (const [status, message, manual] of [
    [404, /Nous ne trouvons pas ce club sur Ten’Up/, true],
    [429, /Trop de recherches depuis votre connexion/, true],
    [403, /La vérification anti-robot a échoué\. Rechargez la page/, false],
    [500, /momentanément indisponible/, true],
  ]) {
    const t = await renderTunnel({ turnstileToken: 'jeton', respond: network({ lookup: () => json(status, { reason: 'x' }) }) });
    try {
      await t.type('fl-tenup-url', LINK);
      await t.click(t.button('Trouver mon club'));
      await t.settle(10);
      assert.match(t.container.querySelector('#fl-tenup-error').textContent, message, String(status));
      assert.equal(t.container.querySelector('#fl-tenup-error').getAttribute('role'), 'alert');
      // Seul un club introuvable met le lien en cause (WCAG 3.3.1) ; 429 / 403 / 500 ne disent rien du lien.
      assert.equal(t.container.querySelector('#fl-tenup-url').getAttribute('aria-invalid'), String(status === 404), `${status} : aria-invalid`);
      assert.equal(document.activeElement.id, 'fl-tenup-url', 'focus sur le champ');
      assert.equal(Boolean(t.container.querySelector('.fl-field .fl-ghost')), manual, `${status} : « Saisir à la main » sous le champ`);
      assert.equal(t.widgets.length, 1); assert.equal(t.requests.length, 1);
      if (status === 404) {
        await t.click(t.container.querySelector('.fl-field .fl-ghost'));
        assert.match(t.container.textContent, /Comment s’appelle votre club\u00a0\?/);
        assert.equal(t.container.querySelector('#fl-club').value, '', 'le nom n’est pas connu, rien à reporter');
      }
    } finally { await t.unmount(); }
  }
});

test('P1 écran 01 : hors ligne → message, aucune requête ; Ten’Up injoignable → Réessayer, ou M1 avec le lien gardé jusqu’à l’étape Équipes', async () => {
  const offline = await renderTunnel({ turnstileToken: 'jeton', respond: network(), online: false });
  try {
    await offline.type('fl-tenup-url', LINK);
    await offline.click(offline.button('Trouver mon club'));
    assert.equal(offline.container.querySelector('#fl-tenup-error').textContent, 'Pas de connexion internet. Vérifiez votre réseau puis réessayez.');
    assert.equal(offline.container.querySelector('#fl-tenup-url').getAttribute('aria-invalid'), 'false', 'hors ligne : le lien n’est pas en cause');
    assert.deepEqual(offline.requests, []);
    assert.ok(offline.button('Réessayer'));
  } finally { await offline.unmount(); }

  let calls = 0;
  const t = await renderTunnel({ turnstileToken: 'jeton', respond: network({ lookup: () => (++calls === 1 ? json(504, { reason: 'tenup_unavailable' }) : Promise.reject(new TypeError('Failed to fetch'))) }) });
  try {
    await t.type('fl-tenup-url', LINK);
    await t.click(t.button('Trouver mon club'));
    await t.settle(10);
    assert.match(t.container.querySelector('#fl-tenup-error').textContent, /^Ten’Up ne répond pas pour le moment\./);
    assert.equal(t.container.querySelector('#fl-tenup-url').getAttribute('aria-invalid'), 'false', '504 : le lien n’est pas en cause');
    assert.equal(t.button('Réessayer').className, 'fl-cta fl-cta-wide', 'Réessayer en principal');
    assert.equal(t.button('Continuer à la main').className, 'fl-ghost fl-cta-wide', 'Continuer à la main en secondaire');
    await t.click(t.button('Réessayer'));
    await t.settle(10);
    assert.equal(calls, 2);
    assert.deepEqual(t.requests.map(r => r.body.turnstile_token), ['jeton-1', 'jeton-2'], 'jeton neuf à chaque lecture');
    assert.match(t.container.querySelector('#fl-tenup-error').textContent, /Ten’Up ne répond pas/, 'coupure réseau : même message');
    await t.click(t.button('Continuer à la main'));
    // M1 : branche manuelle, 5 étapes, lien gardé ; « Retrouver mon club sur Ten’Up » ramène à 01.
    assert.match(t.container.textContent, /Étape 2 sur 5/);
    assert.equal(JSON.parse(t.saved()).tenupUrl, LINK);
    assert.equal(JSON.parse(t.saved()).mode, 'manual');
    await t.click(t.button('← Retrouver mon club sur Ten’Up'));
    assert.equal(t.container.querySelector('#fl-tenup-url').value, LINK, 'lien conservé');
    await t.click(t.container.querySelector('.fl-foot button'));
    await t.type('fl-club', 'TC Nouveau'); await t.type('fl-city', 'Moissac');
    await t.click(t.button('Continuer'));
    assert.match(t.container.textContent, /Étape 3 sur 5/);
    await t.click(t.button('Continuer'));
    await t.settle();
    assert.match(t.container.textContent, /Étape 4 sur 5/);
    await t.click(t.button('Réserver cette adresse'));
    assert.match(t.container.textContent, /Étape 5 sur 5/);
    assert.equal(t.container.querySelector('h1').textContent, 'Gardez TC Nouveau');
    await t.type('fl-email', 'president@club.fr');
    await t.click(t.container.querySelector('#fl-consent'));
    await t.click(t.button('Recevoir mon code'));
    await t.settle(10);
    const signup = t.requests.find(r => r.kind === 'signup');
    assert.equal(signup.form.get('name'), 'TC Nouveau');
    assert.equal(signup.form.get('lookup_token'), null);
    assert.equal(signup.form.get('tenup_url'), null, 'jamais envoyé à club-signup (P1-back ne le traite pas)');
    assert.equal(lib.rememberedTenupLink(t.dom.window.localStorage, 'tc-nouveau'), 'https://tenup.fft.fr/club/60820110/competitions/rencontres');
    assert.ok(t.container.querySelector('#fl-code'), 'P2 : écran du code');
  } finally { await t.unmount(); }
});

test('P1 écran 01b : club déjà sur feelike — pas de support, Se connecter, Ce n’est pas mon club', async () => {
  const t = await renderTunnel({ turnstileToken: 'jeton', respond: network({ lookup: () => json(200, { ok: true, tenup_club_id: '60820110', already_on_feelike: true, name: 'MOISSAC TENNIS CLUB' }) }) });
  try {
    await t.type('fl-tenup-url', LINK);
    await t.click(t.button('Trouver mon club'));
    await t.settle(10);
    assert.equal(t.container.querySelector('h1').textContent, 'Moissac Tennis Club a déjà son espace feelike');
    assert.equal(document.activeElement.tagName, 'H1');
    assert.match(t.container.textContent, /Un responsable de votre club l’a déjà créé\. Demandez-lui de vous inviter depuis le back-office \(Membres › Inviter\), ou connectez-vous si c’est vous\./);
    assert.equal(t.button('Se connecter').getAttribute('href'), '/login');
    assert.doesNotMatch(t.container.innerHTML, /mailto:|support/i, 'aucune adresse de support');
    await t.click(t.button('Ce n’est pas mon club'));
    assert.match(t.container.textContent, /Retrouvons votre club/);
    assert.equal(t.container.querySelector('#fl-tenup-url'), null, 'champ vidé : retour à la recherche par ville');
    assert.ok(t.button('J’ai le lien Ten’Up de mon club'));
  } finally { await t.unmount(); }
});

test('P1 écran 02 : « Ce n’est pas le bon club » ; adresse courte prise → variante ; 3 prises → ligne en erreur et champ ouvert', async () => {
  const taken = new Set(['moissac-tc']);
  const t = await renderTunnel({ turnstileToken: 'jeton', respond: network(), available: (slug) => !taken.has(slug) });
  try {
    await t.type('fl-tenup-url', LINK);
    await t.click(t.button('Trouver mon club'));
    await t.settle();
    assert.match(t.container.textContent, /Adresse webmoissac-tc-2\.feelike\.pro/);
    assert.deepEqual(t.rpcs, ['moissac-tc', 'moissac-tc-2']);
    // Sans logo lisible (palette vide) : les échantillons, le premier choisi.
    assert.deepEqual([...t.container.querySelectorAll('[role="radio"]')].map(r => r.getAttribute('aria-label')), ['Rouge : #c8102e', 'Vert : #1f6b4a', 'Bleu marine : #1d3f8f']);
    assert.equal(t.container.querySelector('[role="radio"][aria-checked="true"]').getAttribute('aria-label'), 'Rouge : #c8102e');
    await t.click(t.button('Ce n’est pas le bon club'));
    assert.match(t.container.textContent, /Retrouvons votre club/);
    assert.equal(t.container.querySelector('#fl-tenup-url'), null, 'retour à la recherche par ville');
  } finally { await t.unmount(); }

  const full = await renderTunnel({ turnstileToken: 'jeton', respond: network(), available: () => false });
  try {
    await full.type('fl-tenup-url', LINK);
    await full.click(full.button('Trouver mon club'));
    await full.settle();
    assert.equal(full.rpcs.length, 3, 'trois essais au plus');
    const slug = full.container.querySelector('#fl-slug');
    assert.ok(slug, 'champ ouvert');
    assert.equal(slug.getAttribute('aria-invalid'), 'true');
    assert.match(full.container.querySelector('#fl-slug-msg').textContent, /déjà prise/);
    assert.match(full.container.querySelector('#fl-slug-app').textContent, /Votre app : app-moissac-tc\.feelike\.pro/);
    // Le bouton reste actif : l'envoi met le focus sur la ligne en erreur.
    await full.click(full.button('Oui, c’est mon club'));
    await full.act(async () => { await new Promise(r => setTimeout(r, 30)); });
    assert.equal(document.activeElement.id, 'fl-slug');
    assert.match(full.container.textContent, /C’est bien votre club\u00a0\?/);
    await full.type('fl-slug', 'moissac-82');
    await full.settle();
    assert.match(full.container.querySelector('#fl-slug-msg').textContent, /✕/, 'toujours prise selon la base simulée');
  } finally { await full.unmount(); }
});

test('P1 écran 02 : nom court vidé → message et focus ; nom modifié → nom court recalculé', async () => {
  const t = await renderTunnel({ turnstileToken: 'jeton', respond: network() });
  try {
    await t.type('fl-tenup-url', LINK);
    await t.click(t.button('Trouver mon club'));
    await t.settle();
    await t.click(t.button('Modifier le nom'));
    await t.type('fl-club', 'Tennis Club de Moissac');
    assert.match(t.container.textContent, /Nom court · écran d’accueilMoissacModifier/, 'recalculé par shortNameFor (était Moissac TC)');
    await t.click(t.container.querySelector('[aria-label="Modifier le nom court"]'));
    await t.type('fl-short', '');
    await t.click(t.button('Oui, c’est mon club'));
    await t.act(async () => { await new Promise(r => setTimeout(r, 30)); });
    assert.equal(t.container.querySelector('#fl-short-error').textContent, 'Indiquez un nom court.');
    assert.equal(document.activeElement.id, 'fl-short');
    assert.equal(document.activeElement.getAttribute('aria-describedby'), 'fl-short-count fl-short-error');
  } finally { await t.unmount(); }
});

test('P1 : brouillon conservé au rechargement, en 01 comme en 02', async () => {
  const t = await renderTunnel({ turnstileToken: 'jeton', respond: network(), palette: LOGO_PALETTE });
  let raw;
  try {
    await t.type('fl-tenup-url', LINK);
    raw = t.saved();
    assert.equal(JSON.parse(raw).tenupUrl, LINK);
  } finally { await t.unmount(); }
  const again = await renderTunnel({ rawDraft: raw, turnstileToken: 'jeton', respond: network(), palette: LOGO_PALETTE });
  try {
    assert.equal(again.container.querySelector('#fl-tenup-url').value, LINK, 'lien gardé au rechargement de 01');
    await again.click(again.button('Trouver mon club'));
    await again.settle();
    await again.click(again.container.querySelector('[aria-label="Modifier le nom court"]'));
    await again.type('fl-short', 'MTC');
    await again.settle();
    raw = again.saved();
  } finally { await again.unmount(); }
  const third = await renderTunnel({ rawDraft: raw, turnstileToken: 'jeton', respond: network(), palette: LOGO_PALETTE });
  try {
    assert.match(third.container.textContent, /C’est bien votre club\u00a0\?/, 'retour sur la carte, sans relire Ten’Up');
    assert.deepEqual(third.requests, []);
    assert.match(third.container.textContent, /Nom court · écran d’accueilMTC/);
    assert.match(third.container.textContent, /Adresse webmtc\.feelike\.pro/);
    assert.equal(third.container.querySelector('[role="radio"][aria-checked="true"]').getAttribute('aria-label'), 'Couleur 1 : #1f6f43');
  } finally { await third.unmount(); }
});

test('P1 écran 03 : 409 déjà sur feelike → 01b ; 400 lecture expirée → 01 avec le lien, puis la carte avec les retouches', async () => {
  for (const [body, expect] of [[{ reason: 'already_on_feelike' }, 'already'], [{ reason: 'lookup_expired' }, 'expired']]) {
    const t = await renderTunnel({ turnstileToken: 'jeton', respond: network({ signup: () => json(body.reason === 'lookup_expired' ? 400 : 409, body) }) });
    try {
      await t.type('fl-tenup-url', LINK);
      await t.click(t.button('Trouver mon club'));
      await t.settle();
      await t.click(t.container.querySelector('[aria-label="Modifier le nom court"]'));
      await t.type('fl-short', 'MTC');
      await t.settle();
      await t.click(t.button('Oui, c’est mon club'));
      await t.type('fl-email', 'a@b.fr');
      await t.click(t.container.querySelector('#fl-consent'));
      await t.click(t.button('Recevoir mon code'));
      await t.settle(10);
      if (expect === 'already') {
        assert.equal(t.container.querySelector('h1').textContent, 'Moissac Tennis Club a déjà son espace feelike');
      } else {
        assert.match(t.container.textContent, /Retrouvons votre club/);
        assert.match(t.container.querySelector('.fl-alert').textContent, /expiré/);
        assert.equal(t.container.querySelector('#fl-tenup-url').value, LINK);
        await t.click(t.button('Trouver mon club'));
        await t.settle();
        assert.equal(t.requests.filter(r => r.kind === 'lookup').length, 2, 'lecture relancée');
        assert.match(t.container.textContent, /Nom court · écran d’accueilMTC/, 'retouches gardées pour le même club');
      }
    } finally { await t.unmount(); }
  }
});

test('P1 mobile : bouton principal collé en bas dans le flux, pas de vignette jusqu’à la carte comprise', async () => {
  const css = readFileSync(join(root, 'src/components/signup/signup.css'), 'utf8');
  const mobile = css.slice(css.indexOf('@media (max-width: 719px)'));
  assert.match(mobile, /\.fl-sticky \{ position: sticky; bottom: 0;/);
  assert.doesNotMatch(css, /position: fixed/);
  const t = await renderTunnel({ mobile: true, turnstileToken: 'jeton', respond: network() });
  try {
    assert.equal(t.container.querySelector('.fl-mini'), null, 'rien à montrer avant le club');
    await t.linkMode();
    assert.ok(t.container.querySelector('.fl-sticky button[type="submit"]'));
    await t.type('fl-tenup-url', LINK);
    await t.click(t.button('Trouver mon club'));
    await t.settle();
    assert.ok(t.container.textContent.includes('C’est bien votre club\u00a0?'));
    // Ses rencontres d'exemple passeraient pour le vrai calendrier du club.
    assert.equal(t.container.querySelector('.fl-mini'), null, 'pas de vignette sur la carte');
  } finally { await t.unmount(); }
});

// ── Recherche par ville (07/12/2026) : plus besoin d'aller chercher le lien sur Ten'Up ─────────
const CASTEL = { label: 'Castelsarrasin 82, Tarn-et-Garonne, Occitanie', city: 'Castelsarrasin', postal_code: '82100', lat: 44.048086, lng: 1.13193 };
const AROUND = [
  { tenup_club_id: '60820056', name: 'CASTELSARRASIN TENNIS CLUB', city: 'CASTELSARRASIN', distance_km: 2.2 },
  { tenup_club_id: '60820110', name: 'MOISSAC TENNIS CLUB', city: 'MOISSAC', distance_km: 6.5 },
];
const byCity = ({ clubs = AROUND, search } = {}) => network({ lookup: (entry) => {
  if ('cities' in entry.body) return json(200, { ok: true, cities: entry.body.cities.length >= 2 ? [CASTEL] : [] });
  if ('search' in entry.body) return search ? search(entry) : json(200, { ok: true, clubs, truncated: false });
  return json(200, MOISSAC);
} });

test('Recherche par ville : écran 01 par défaut, ville → clubs à 15 km → clic → la carte du club', async () => {
  const t = await renderTunnel({ turnstileToken: 'jeton', respond: byCity() });
  try {
    assert.equal(t.container.querySelector('#fl-tenup-url'), null, 'plus de lien demandé d’emblée');
    const input = t.container.querySelector('input[role="combobox"]');
    assert.equal(document.querySelector(`label[for="${input.id}"]`).textContent, 'Ville ou code postal de votre club');
    assert.equal(t.container.querySelector('.fl-sticky'), null, 'pas de bouton principal : le clic sur le club suffit');
    assert.equal(t.widgets.length, 1, 'Turnstile de la recherche chargé seulement à la frappe');
    await t.type(input.id, '82100');
    await t.settle();
    assert.deepEqual(t.requests.map((r) => r.body), [{ cities: '82100' }], 'villes proposées sans jeton');
    assert.equal(t.widgets.length, 2);
    const option = t.container.querySelector('[role="option"]');
    assert.equal(option.textContent, CASTEL.label);
    await t.act(async () => option.dispatchEvent(new t.dom.window.MouseEvent('mousedown', { bubbles: true })));
    await t.settle();
    const search = t.requests.find((r) => 'search' in r.body);
    assert.deepEqual(search.body.search, { lat: 44.048086, lng: 1.13193 });
    assert.match(search.body.turnstile_token, /^jeton-\d+$/);
    assert.match(t.container.textContent, /2 clubs à 15 km de Castelsarrasin\. Choisissez le vôtre/);
    const club = t.button('Moissac Tennis ClubMoissac · 6,5 km');
    assert.ok(club, 'nom et ville mis en forme, distance en français');
    await t.click(club);
    await t.settle();
    const lookup = t.requests.at(-1);
    assert.equal(lookup.body.url, 'https://tenup.fft.fr/club/60820110');
    assert.notEqual(lookup.body.turnstile_token, search.body.turnstile_token, 'un jeton neuf pour la lecture du club');
    assert.ok(t.container.textContent.includes('C’est bien votre club\u00a0?'));
  } finally { await t.unmount(); }
});

test('Recherche par ville : Ten’Up injoignable → message et Réessayer ; aucun club → ville voisine ; le lien reste possible', async () => {
  let fail = true;
  const t = await renderTunnel({ turnstileToken: 'jeton', respond: byCity({ search: () => (fail ? json(504, { reason: 'tenup_unavailable' }) : json(200, { ok: true, clubs: [], truncated: false })) }) });
  try {
    const input = t.container.querySelector('input[role="combobox"]');
    await t.type(input.id, 'castel');
    await t.settle();
    await t.act(async () => t.container.querySelector('[role="option"]').dispatchEvent(new t.dom.window.MouseEvent('mousedown', { bubbles: true })));
    await t.settle();
    assert.match(t.container.querySelector('[role="alert"]').textContent, /Ten’Up ne répond pas pour le moment/);
    fail = false;
    await t.click(t.button('Réessayer'));
    await t.settle();
    assert.match(t.container.textContent, /Aucun club de tennis à 15 km de Castelsarrasin\. Essayez une ville voisine\./);
    await t.click(t.button('J’ai le lien Ten’Up de mon club'));
    assert.ok(t.container.querySelector('#fl-tenup-url'));
    await t.click(t.button('Chercher plutôt par ville'));
    assert.equal(t.container.querySelector('#fl-tenup-url'), null);
  } finally { await t.unmount(); }
});

// ── W3 : logo « pimpé », dit et réversible (brief §13.4, maquettes wow/07a et 07b) ─────────────
const STORE = 'https://x.supabase.co/storage/v1/object/public/content-images/_lookup/60820110';
const W3_NAMES = ['clean-1024', 'avatar-256', 'maskable-512', 'maskable-192', 'any-512', 'apple-180', 'email-128'];
const MOISSAC_W3 = {
  ...MOISSAC, logo_verdict: 'cleaned', logo_clean_url: `${STORE}/1-logo-clean-1024.png`,
  logo_variants: Object.fromEntries(W3_NAMES.map(n => [n, `${STORE}/1-logo-${n}.png`])),
  logo_changes: { background: 'black', trimmed: true, upscaled: true },
  logo_palette: ['#f36524', '#051a87', '#5667a7', '#c6a497'], logo_source: { width: 200, height: 200, format: 'jpeg' },
};

test('W3 : réponse de lecture — logo retouché lu, assaini, ignoré sans original ; logo affiché selon le choix', () => {
  const parsed = lib.parseLookupResult(MOISSAC_W3);
  assert.equal(parsed.logo_verdict, 'cleaned');
  assert.deepEqual(Object.keys(parsed.logo_variants), W3_NAMES);
  assert.deepEqual(lib.tenupLogo(parsed, 'clean'), { retouched: true, card: `${STORE}/1-logo-avatar-256.png`, full: `${STORE}/1-logo-clean-1024.png` });
  assert.deepEqual(lib.tenupLogo(parsed, 'original'), { retouched: true, card: MOISSAC.logo_url, full: MOISSAC.logo_url });
  // Hors contrat (variante non https) : l'original, sans ligne avant / après.
  const bad = lib.parseLookupResult({ ...MOISSAC_W3, logo_variants: { ...MOISSAC_W3.logo_variants, 'avatar-256': 'javascript:alert(1)' } });
  assert.equal(bad.logo_variants, undefined);
  assert.equal(lib.tenupLogo(bad, 'clean').retouched, false);
  assert.equal(lib.parseLookupResult({ ...MOISSAC_W3, logo_url: undefined }).logo_verdict, undefined, 'pas de retouche sans original');
  const mono = lib.parseLookupResult({ ...MOISSAC, logo_verdict: 'monogram' });
  assert.deepEqual(lib.tenupLogo(mono, 'clean'), { retouched: false, card: null, full: null }, 'monogramme : initiales');
  assert.deepEqual(lib.tenupLogo(lib.parseLookupResult(MOISSAC), 'clean'), { retouched: false, card: MOISSAC.logo_url, full: MOISSAC.logo_url }, 'lecture d’avant W3');
  // Brouillon et envoi.
  assert.equal(lib.loadDraft({ getItem: () => JSON.stringify({ step: 'confirm', mode: 'tenup', tenup: MOISSAC_W3, logoChoice: 'original' }) }).logoChoice, 'original');
  assert.equal(lib.loadDraft({ getItem: () => JSON.stringify({ step: 'confirm', mode: 'tenup', tenup: MOISSAC_W3, logoChoice: 'ia' }) }).logoChoice, 'clean');
  const form = lib.signupForm({ name: 'Moissac TC', city: 'Moissac', slug: 'moissac-tc', color: '#f36524', email: 'a@b.fr', turnstileToken: 't', lookupToken: 'x', logoVariant: 'original' });
  assert.equal(form.get('logo_variant'), 'original');
  assert.equal(lib.signupForm({ name: 'M', city: 'M', slug: 's', color: '#f36524', email: 'a@b.fr', turnstileToken: 't', logoVariant: 'clean' }).get('logo_variant'), null, 'branche manuelle : jamais');
});

test('W3 mobile : retouché par défaut, ligne avant / après, bascule au clavier reflétée sur la carte, l’aperçu et l’envoi', async () => {
  const t = await renderTunnel({ mobile: true, turnstileToken: 'jeton', respond: network({ lookup: () => json(200, MOISSAC_W3) }) });
  try {
    await t.type('fl-tenup-url', LINK, { paste: true });
    await t.click(t.button('Trouver mon club'));
    await t.settle();
    const cardImg = () => t.container.querySelector('.fl-card-logo img');
    assert.equal(cardImg().getAttribute('src'), `${STORE}/1-logo-avatar-256.png`, 'retouché par défaut');
    const row = t.container.querySelector('.fl-logo-row');
    assert.ok(row, 'ligne affichée');
    assert.match(row.textContent, /Logo retouché pour l’app/);
    assert.match(row.textContent, /Fond noir retiré, recadré et net\./);
    const group = row.querySelector('[role="radiogroup"]');
    assert.equal(group.getAttribute('aria-labelledby'), 'fl-logo-title');
    let radios = [...group.querySelectorAll('[role="radio"]')];
    assert.deepEqual(radios.map(r => [r.textContent, r.getAttribute('aria-checked'), r.tabIndex]), [['Retouché', 'true', 0], ['Original', 'false', -1]]);
    // Couleurs : palette recalculée sur le logo détouré (sans le fond noir).
    const colors = [...t.container.querySelectorAll('.fl-swatches [role="radio"]')].map(r => r.getAttribute('aria-label'));
    assert.deepEqual(colors, ['Couleur 1 : #f36524', 'Couleur 2 : #051a87', 'Couleur 3 : #5667a7']);

    await t.act(async () => radios[0].dispatchEvent(new t.dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })));
    await t.flush();
    radios = [...group.querySelectorAll('[role="radio"]')];
    assert.deepEqual(radios.map(r => r.getAttribute('aria-checked')), ['false', 'true']);
    assert.equal(document.activeElement.textContent, 'Original');
    assert.equal(cardImg().getAttribute('src'), MOISSAC.logo_url, 'original sur la carte');
    assert.equal(JSON.parse(t.saved()).logoChoice, 'original', 'brouillon');

    await t.click(t.button('Oui, c’est mon club'));
    assert.ok([...t.container.querySelectorAll('.fl-mini img')].some(img => img.getAttribute('src') === MOISSAC.logo_url), 'aperçu de l’app : le logo choisi');
    await t.type('fl-email', 'president@moissac-tc.fr');
    await t.click(t.container.querySelector('#fl-consent'));
    await t.click(t.button('Recevoir mon code'));
    await t.settle(10);
    assert.equal(t.requests.find(r => r.kind === 'signup').form.get('logo_variant'), 'original');
  } finally { await t.unmount(); }
});

test('W3 ordinateur : ligne « Logo retouché » dans le formulaire, l’aperçu du site reste à droite et suit la couleur ; rien quand le logo n’a pas été modifié', async () => {
  const t = await renderTunnel({ turnstileToken: 'jeton', respond: network({ lookup: () => json(200, MOISSAC_W3) }) });
  try {
    await t.type('fl-tenup-url', LINK, { paste: true });
    await t.click(t.button('Trouver mon club'));
    await t.settle();
    const row = t.container.querySelector('.fl-logo-row');
    assert.ok(row, 'la ligne, comme sur mobile');
    assert.equal(t.container.querySelector('.fl-logo-panel'), null, 'plus de panneau à la place de l’aperçu');
    assert.ok(t.container.querySelector('.fl-preview .fl-site-slot'), 'aperçu du site affiché');
    const radios = [...row.querySelectorAll('[role="radiogroup"] [role="radio"]')];
    assert.deepEqual(radios.map(r => r.textContent), ['Retouché', 'Original']);
    await t.click(radios[1]);
    assert.equal(t.container.querySelector('.fl-card-logo img').getAttribute('src'), MOISSAC.logo_url);
    const swatch = t.container.querySelector('.fl-swatches [role="radio"][aria-checked="false"]');
    await t.click(swatch);
    assert.ok(t.container.querySelector('.fl-preview .fl-site-slot'), 'toujours là après le choix de couleur');
  } finally { await t.unmount(); }

  for (const lookup of [{ ...MOISSAC, logo_verdict: 'unchanged' }, { ...MOISSAC, logo_verdict: 'monogram' }]) {
    const u = await renderTunnel({ mobile: true, turnstileToken: 'jeton', respond: network({ lookup: () => json(200, lookup) }) });
    try {
      await u.type('fl-tenup-url', LINK, { paste: true });
      await u.click(u.button('Trouver mon club'));
      await u.settle();
      assert.equal(u.container.querySelector('.fl-logo-row'), null, lookup.logo_verdict);
      if (lookup.logo_verdict === 'monogram') {
        // Logo trop petit : le logo dessiné aux initiales (ONBOARDING_IMAGES_DEFAUT), envoyé à part.
        assert.equal(u.container.querySelector('.fl-card-logo img').dataset.logo, 'generated');
        assert.match(u.container.querySelector('.fl-card-logo img').getAttribute('src'), /base64,MTC#/, 'initiales');
      }
      await u.click(u.button('Oui, c’est mon club'));
      await u.type('fl-email', 'president@moissac-tc.fr');
      await u.click(u.container.querySelector('#fl-consent'));
      await u.click(u.button('Recevoir mon code'));
      await u.settle(10);
      assert.equal(u.requests.find(r => r.kind === 'signup').form.get('logo_variant'), null, 'rien à choisir');
      assert.equal(Boolean(u.requests.find(r => r.kind === 'signup').form.get('logo_generated')), lookup.logo_verdict === 'monogram');
    } finally { await u.unmount(); }
  }
});

test('écran 02 : photo du club toujours modifiable — « Ajouter » sans photo Ten’Up, « Changer » sinon', async () => {
  const { banner_url: _b, ...noBanner } = MOISSAC;
  // Sans bandeau Ten'Up, une photo de la galerie est posée d'office (ONBOARDING_IMAGES_DEFAUT) : « Changer ».
  for (const [lookup, label] of [[MOISSAC, 'Changer la photo'], [noBanner, 'Changer la photo']]) {
    const t = await renderTunnel({ turnstileToken: 'jeton', respond: network({ lookup: () => json(200, lookup) }) });
    try {
      await t.type('fl-tenup-url', LINK, { paste: true });
      await t.click(t.button('Trouver mon club'));
      await t.settle();
      const pick = t.container.querySelector('.fl-card-photo');
      assert.equal(pick.textContent, label);
      const input = pick.querySelector('input[type="file"]');
      assert.match(input.getAttribute('accept'), /image\/webp/);
      // Galerie et message réservés aux clubs sans photo Ten'Up (07/12/2026).
      const galleryButton = [...t.container.querySelectorAll('button')].find(b => /galerie/.test(b.textContent));
      const note = t.container.querySelector('#fl-gallery-note');
      if (lookup === MOISSAC) {
        assert.equal(galleryButton, undefined, 'photo Ten’Up : pas de galerie');
        assert.equal(note, null);
        assert.equal(t.container.querySelector('#fl-gallery'), null);
      } else {
        assert.equal(note.textContent, 'Ten’Up n’a pas de photo de votre club\u00a0: nous en avons choisi une d’illustration.');
        assert.equal(galleryButton.textContent, 'Choisir une autre photo dans la galerie');
        assert.equal(galleryButton.getAttribute('aria-describedby'), 'fl-gallery-note');
      }
    } finally { await t.unmount(); }
  }
});

test('écran 02 : logo toujours modifiable — « Ajouter » sans logo Ten’Up, « Changer » sinon ; le logo déposé l’emporte', async () => {
  const { logo_url: _l, ...noLogo } = MOISSAC;
  for (const [lookup, label] of [[MOISSAC, 'Changer le logo'], [noLogo, 'Ajouter un logo'], [{ ...MOISSAC, logo_verdict: 'monogram' }, 'Ajouter un logo']]) {
    const t = await renderTunnel({ turnstileToken: 'jeton', respond: network({ lookup: () => json(200, lookup) }) });
    try {
      await t.type('fl-tenup-url', LINK, { paste: true });
      await t.click(t.button('Trouver mon club'));
      await t.settle();
      const pick = t.container.querySelector('.fl-card-logo-pick');
      assert.equal(pick.textContent, label);
      assert.match(pick.querySelector('input[type="file"]').getAttribute('accept'), /image\/webp/);
    } finally { await t.unmount(); }
  }

  // Logo déposé sur un club au logo retouché : il remplace la pastille, plus de bascule ni de `logo_variant`.
  const own = 'data:image/png;base64,iVBORw0KGgo=';
  const t = await renderTunnel({ turnstileToken: 'jeton', respond: network({}),
    draft: { step: 'confirm', mode: 'tenup', tenup: MOISSAC_W3, name: 'Moissac Tennis Club', city: 'Moissac', shortName: 'Moissac TC', logo: own } });
  try {
    await t.settle();
    assert.equal(t.container.querySelector('.fl-card-logo img').getAttribute('src'), own);
    assert.equal(t.container.querySelector('.fl-logo-row'), null, 'pas de Retouché / Original');
    assert.equal(t.container.querySelector('.fl-card-logo-pick').textContent, 'Changer le logo');
    await t.click(t.button('Oui, c’est mon club'));
    await t.settle();
    await t.type('fl-email', 'president@moissac-tc.fr');
    await t.click(t.container.querySelector('#fl-consent'));
    await t.click(t.button('Recevoir mon code'));
    await t.settle(10);
    const form = t.requests.find(r => r.kind === 'signup').form;
    assert.ok(form.get('logo'), 'le fichier part');
    assert.equal(form.get('logo_variant'), null);
  } finally { await t.unmount(); }
});

test('écran 02, club sans logo ni photo : photo de la galerie d’office, logo dessiné ; galerie au clavier ; les deux partent à l’envoi', async () => {
  const { banner_url: _b, logo_url: _l, ...bare } = MOISSAC;
  const t = await renderTunnel({ turnstileToken: 'jeton', respond: network({ lookup: () => json(200, bare) }) });
  try {
    await t.type('fl-tenup-url', LINK, { paste: true });
    await t.click(t.button('Trouver mon club'));
    await t.settle();
    const banner = () => t.container.querySelector('.fl-card-banner > img');
    const auto = lib.signupPhoto({ photo: null, galleryPhoto: null }, bare);
    assert.equal(auto.kind, 'gallery');
    assert.equal(banner().getAttribute('src'), auto.src, 'la photo choisie d’office');
    assert.equal(banner().dataset.photo, 'gallery');
    assert.equal(lib.signupPhoto({ photo: null, galleryPhoto: null }, bare).src, auto.src, 'toujours la même pour ce club');
    // Mention dès que la photo est chargée.
    await t.act(async () => banner().dispatchEvent(new t.dom.window.Event('load')));
    assert.equal(t.container.querySelector('.fl-card-illustration').textContent, 'Photo d’illustration');
    // Logo dessiné : initiales du club sur la couleur choisie (premier échantillon, sans logo).
    const logo = t.container.querySelector('.fl-card-logo img');
    assert.equal(logo.dataset.logo, 'generated');
    assert.equal(logo.getAttribute('src'), `data:image/png;base64,MTC${lib.COLOR_SAMPLES[0].colors[0]}`);
    assert.equal(t.container.querySelector('.fl-card-logo-pick').textContent, 'Ajouter un logo');

    // Galerie : le sport du club d'abord (Tennis), boutons radio, flèches.
    const open = t.button('Choisir une autre photo dans la galerie');
    assert.equal(open.getAttribute('aria-expanded'), 'false');
    assert.equal(open.getAttribute('aria-controls'), 'fl-gallery');
    await t.click(open);
    assert.equal(t.button('Fermer la galerie').getAttribute('aria-expanded'), 'true');
    const items = () => [...t.container.querySelectorAll('#fl-gallery [role="radio"]')];
    assert.equal(items().length, 10);
    assert.match(items()[0].getAttribute('aria-label'), /^Tennis/);
    const padel = items().find(item => /^Padel couvert, gazon bleu/.test(item.getAttribute('aria-label')));
    await t.click(padel);
    assert.equal(banner().getAttribute('src'), '/default-photos/padel-couvert-1.jpg');
    assert.equal(items().find(item => item.getAttribute('aria-checked') === 'true').getAttribute('aria-label'), 'Padel couvert, gazon bleu');
    await t.act(async () => items().find(item => item.tabIndex === 0).dispatchEvent(new t.dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })));
    await t.flush();
    assert.equal(banner().getAttribute('src'), '/default-photos/padel-couvert-2.jpg');
    assert.equal(JSON.parse(t.saved()).galleryPhoto, 'padel-couvert-2', 'gardée au rechargement');
    assert.equal(t.container.querySelector('#fl-gallery-note').textContent, 'Ten’Up n’a pas de photo de votre club\u00a0: vous avez choisi une photo d’illustration.');

    await t.click(t.button('Oui, c’est mon club'));
    await t.type('fl-email', 'president@moissac-tc.fr');
    await t.click(t.container.querySelector('#fl-consent'));
    await t.click(t.button('Recevoir mon code'));
    await t.settle(10);
    const form = t.requests.find(r => r.kind === 'signup').form;
    assert.deepEqual(t.galleryFetches, ['/default-photos/padel-couvert-2.jpg']);
    assert.equal(form.get('photo'), null);
    assert.equal(form.get('photo_illustration').type, 'image/jpeg');
    assert.equal(form.get('logo'), null);
    assert.equal(form.get('logo_generated').type, 'image/png');
  } finally { await t.unmount(); }
});

test('écran 02 : une photo déposée l’emporte sur la galerie ; le formulaire n’envoie jamais deux photos ni deux logos', async () => {
  const own = 'data:image/png;base64,iVBORw0KGgo=';
  const { banner_url: _b, logo_url: _l, ...bare } = MOISSAC;
  assert.deepEqual(lib.signupPhoto({ photo: own, galleryPhoto: 'tennis-dur-1' }, bare), { src: own, kind: 'own', gallery: null });
  assert.equal(lib.signupPhoto({ photo: null, galleryPhoto: 'tennis-dur-1' }, bare).src, '/default-photos/tennis-dur-1.jpg', 'choisie à la main, sans bandeau Ten’Up');
  assert.deepEqual(lib.signupPhoto({ photo: null, galleryPhoto: 'tennis-dur-1' }, MOISSAC), { src: MOISSAC.banner_url, kind: 'tenup', gallery: null }, 'brouillon ancien : le bandeau Ten’Up l’emporte');
  assert.equal(lib.signupPhoto({ photo: null, galleryPhoto: null }, MOISSAC).kind, 'tenup');
  assert.equal(lib.signupPhoto({ photo: null, galleryPhoto: 'inconnue' }, MOISSAC).kind, 'tenup');
  const blob = new Blob(['x'], { type: 'image/png' });
  const base = { name: 'a', city: 'b', slug: 'abc', color: '#000000', email: 'a@b.fr', turnstileToken: 't' };
  const both = lib.signupForm({ ...base, photo: blob, photoIllustration: blob, logo: blob, logoGenerated: blob });
  assert.ok(both.get('photo')); assert.equal(both.get('photo_illustration'), null);
  assert.ok(both.get('logo')); assert.equal(both.get('logo_generated'), null);
  const defaults = lib.signupForm({ ...base, photoIllustration: blob, logoGenerated: blob });
  assert.ok(defaults.get('photo_illustration')); assert.ok(defaults.get('logo_generated'));
  // Brouillon : une photo de galerie inconnue retombe sur le choix d'office.
  const storage = new Map();
  const store = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) };
  store.setItem(lib.DRAFT_KEY, JSON.stringify({ ...lib.emptyDraft(), galleryPhoto: '../../etc' }));
  assert.equal(lib.loadDraft(store).galleryPhoto, null);
  store.setItem(lib.DRAFT_KEY, JSON.stringify({ ...lib.emptyDraft(), galleryPhoto: 'padel-exterieur-1' }));
  assert.equal(lib.loadDraft(store).galleryPhoto, 'padel-exterieur-1');
});

test('écran 02, brouillon ancien avec une photo de galerie sur un club à photo Ten’Up : bandeau Ten’Up partout, rien de la galerie à l’envoi', async () => {
  const t = await renderTunnel({ turnstileToken: 'jeton', respond: network({}),
    draft: { step: 'confirm', mode: 'tenup', tenup: MOISSAC, name: 'Moissac Tennis Club', city: 'Moissac', shortName: 'Moissac TC', galleryPhoto: 'tennis-dur-1' } });
  try {
    await t.settle();
    const banner = t.container.querySelector('.fl-card-banner > img');
    assert.equal(banner.getAttribute('src'), MOISSAC.banner_url);
    assert.equal(banner.dataset.photo, 'tenup');
    assert.equal(t.container.querySelector('#fl-gallery-note'), null);
    assert.equal([...t.container.querySelectorAll('button')].find(b => /galerie/.test(b.textContent)), undefined);
    await t.click(t.button('Oui, c’est mon club'));
    await t.settle();
    await t.type('fl-email', 'president@moissac-tc.fr');
    await t.click(t.container.querySelector('#fl-consent'));
    await t.click(t.button('Recevoir mon code'));
    await t.settle(10);
    const form = t.requests.find(r => r.kind === 'signup').form;
    assert.equal(form.get('photo_illustration'), null);
    assert.equal(t.galleryFetches.length, 0);
  } finally { await t.unmount(); }
});

test('arrivée depuis la landing (?tenup=) : lien repris, recherche automatique s’il est valide', () => {
  const link = 'https://tenup.fft.fr/club/60820110';
  const empty = lib.emptyDraft();
  assert.deepEqual(lib.draftFromLanding(empty, ''), { draft: empty, autoFind: false });
  assert.deepEqual(lib.draftFromLanding(empty, '?utm_source=landing'), { draft: empty, autoFind: false });
  const arrived = lib.draftFromLanding(empty, `?tenup=${encodeURIComponent(link)}&utm_source=landing&utm_content=hero`);
  assert.equal(arrived.autoFind, true);
  assert.deepEqual(arrived.draft, { ...empty, tenupUrl: link });
  // Sans « https:// », comme l'exemple du champ de la landing : complété, recherche lancée.
  assert.deepEqual(lib.draftFromLanding(empty, '?tenup=tenup.fft.fr/club/60820110'), { draft: { ...empty, tenupUrl: link }, autoFind: true });
  // Lien hors Ten'Up : prérempli, mais pas de recherche (le message s'affichera à l'envoi).
  const bad = lib.draftFromLanding(empty, '?tenup=https://example.com');
  assert.equal(bad.draft.tenupUrl, 'https://example.com'); assert.equal(bad.autoFind, false);
  // Autre saisie en cours (manuelle, autre club) : remplacée par le lien de la landing.
  const manual = { ...empty, mode: 'manual', step: 2, name: 'TC Ancien' };
  assert.deepEqual(lib.draftFromLanding(manual, `?tenup=${link}`).draft, { ...empty, tenupUrl: link });
  // Même club déjà lu : rien ne change.
  const read = { ...empty, step: 'confirm', tenupUrl: link, tenup: { tenup_club_id: '60820110' }, name: 'TC Lu' };
  assert.deepEqual(lib.draftFromLanding(read, `?tenup=${link}`), { draft: read, autoFind: false });
  assert.deepEqual(lib.draftFromLanding(read, `?tenup=${link}/offres`), { draft: read, autoFind: false }, 'même club, autre onglet');
  assert.equal(lib.draftFromLanding(read, '?tenup=https://tenup.fft.fr/club/12345678').autoFind, true, 'autre club');
});

test('arrivée depuis la landing (?ville=) : ville choisie → recherche des clubs, saisie seule → villes proposées', () => {
  const empty = lib.emptyDraft();
  const chosen = '?ville=Castelsarrasin+82%2C+Tarn-et-Garonne%2C+Occitanie&commune=Castelsarrasin&lat=44.048086&lng=1.13193&utm_source=landing&utm_content=hero';
  assert.deepEqual(lib.landingCity(chosen), {
    query: 'Castelsarrasin 82, Tarn-et-Garonne, Occitanie',
    city: { label: 'Castelsarrasin 82, Tarn-et-Garonne, Occitanie', city: 'Castelsarrasin', postal_code: '', lat: 44.048086, lng: 1.13193 },
  });
  // Saisie envoyée sans choisir (ou sans JavaScript) : la saisie seule.
  assert.deepEqual(lib.landingCity('?ville=82100'), { query: '82100', city: null });
  // Coordonnées hors bornes ou bricolées : la saisie seule, jamais de recherche à l'aveugle.
  assert.deepEqual(lib.landingCity('?ville=X&commune=X&lat=95&lng=1').city, null);
  assert.deepEqual(lib.landingCity('?ville=X&commune=X&lat=1e3&lng=1').city, null);
  assert.deepEqual(lib.landingCity('?ville=X&lat=44&lng=1').city, null, 'sans commune');
  assert.equal(lib.landingCity(''), null);
  assert.equal(lib.landingCity('?ville=%20'), null);
  // Une ville repart d'une saisie vide (écran 01), même avec un brouillon avancé.
  const advanced = { ...empty, mode: 'manual', step: 2, name: 'TC Ancien' };
  assert.deepEqual(lib.draftFromLanding(advanced, chosen), { draft: empty, autoFind: false });
  // Un lien Ten'Up tapé dans le champ ville (sans JavaScript) vaut `?tenup=`.
  const link = 'https://tenup.fft.fr/club/60820110';
  assert.equal(lib.landingCity('?ville=tenup.fft.fr/club/60820110'), null);
  assert.deepEqual(lib.draftFromLanding(empty, '?ville=tenup.fft.fr/club/60820110'), { draft: { ...empty, tenupUrl: link }, autoFind: true });
  // Paramètres retirés de l'adresse une fois lus ; les utm restent.
  assert.deepEqual(lib.landingParams(chosen), ['ville', 'commune', 'lat', 'lng']);
  assert.deepEqual(lib.landingParams('?tenup=x&utm_source=landing'), ['tenup']);
});

// ── Onboarding « Ten'Up d'abord », PR P2 : code à 6 chiffres dans l'onglet, ligne « équipes » ──
const code = await import('../src/lib/emailCode.ts');

test('P2 : code — collage nettoyé, faux / expiré (par l’heure de l’envoi), 429, réseau', () => {
  assert.equal(code.cleanCode('481 902'), '481902');
  assert.equal(code.cleanCode(' 481-902 7'), '481902', '6 chiffres au plus');
  assert.equal(code.cleanCode('abc'), '');
  const sent = 1_000_000;
  assert.equal(code.codeResult(null, sent, sent + 1), 'ok');
  // GoTrue répond 403 `otp_expired` pour un code faux comme pour un code expiré.
  assert.equal(code.codeResult({ status: 403, code: 'otp_expired' }, sent, sent + 60_000), 'wrong');
  assert.equal(code.codeResult({ status: 403, code: 'otp_expired' }, sent, sent + code.CODE_TTL_MS), 'expired');
  assert.equal(code.codeResult({ status: 400 }, null, sent), 'wrong', 'heure inconnue : faux');
  assert.equal(code.codeResult({ status: 429 }, sent, sent), 'throttled');
  assert.equal(code.codeResult({ status: 0 }, sent, sent), 'failed');
  assert.equal(code.codeResult({ status: 500 }, sent, sent), 'failed');
  assert.equal(code.CODE_MESSAGES.wrong, 'Ce code ne correspond pas. Vérifiez-le ou demandez-en un nouveau.');
  assert.equal(code.CODE_MESSAGES.expired, 'Ce code a expiré. Nous vous en envoyons un nouveau.');
  assert.equal(code.CODE_MESSAGES.throttled, 'Trop d’essais. Réessayez dans quelques minutes.');
});

test('P2 : renvoi bloqué 60 s, annoncé toutes les 15 s au plus', () => {
  const sent = 1_000_000;
  assert.equal(code.resendWait(null, sent), 0);
  assert.equal(code.resendWait(sent, sent), 60);
  assert.equal(code.resendWait(sent, sent + 36_200), 24);
  assert.equal(code.resendWait(sent, sent + 60_000), 0);
  const spoken = Array.from({ length: 61 }, (_, i) => code.resendAnnouncement(60 - i)).filter(Boolean);
  assert.deepEqual(spoken, ['Renvoi du code possible dans 60 secondes.', 'Renvoi du code possible dans 45 secondes.',
    'Renvoi du code possible dans 30 secondes.', 'Renvoi du code possible dans 15 secondes.', 'Vous pouvez renvoyer le code.']);
});

test('P2 : brouillon et en-tête — écran du code, heure de l’envoi gardée', () => {
  const storage = memoryStorage();
  storage.setItem(lib.DRAFT_KEY, JSON.stringify({ mode: 'manual', step: 'code', sent: { email: 'a@b.fr', slug: 'tc', at: 1234 } }));
  assert.deepEqual(lib.loadDraft(storage).sent, { email: 'a@b.fr', slug: 'tc', at: 1234 });
  assert.equal(lib.loadDraft(storage).step, 'code');
  storage.setItem(lib.DRAFT_KEY, JSON.stringify({ mode: 'manual', step: 'code' }));
  assert.equal(lib.loadDraft(storage).step, 'account', 'sans envoi, retour à l’e-mail');
  assert.deepEqual(lib.stepPosition({ step: 'code', mode: 'tenup' }), { index: 3, total: 3 });
  assert.deepEqual(lib.stepPosition({ step: 'code', mode: 'manual' }), { index: 5, total: 5 });
});

test('P2 : ligne « N équipes en championnat » — lue sur preuve de lecture, absente au moindre doute', async () => {
  const calls = [];
  const fetcher = (answer) => async (url, init) => { calls.push([url, JSON.parse(init.body)]); return answer(); };
  assert.deepEqual(await lib.fetchTeamsCount(fetcher(() => json(200, { ok: true, teams: 8, championships: 3 })), 'https://x/tenup-lookup', 'jeton'), { teams: 8, championships: 3 });
  assert.deepEqual(calls[0], ['https://x/tenup-lookup', { lookup_token: 'jeton', teams: true }]);
  for (const answer of [() => json(200, { ok: true, teams: null }), () => json(200, { teams: 0 }), () => json(429, {}), () => json(200, { teams: '8' }),
    () => { throw new Error('réseau'); }]) {
    assert.equal(await lib.fetchTeamsCount(fetcher(answer), 'https://x/tenup-lookup', 'jeton'), null);
  }
  assert.equal(lib.teamsLine({ teams: 8, championships: 3 }), '8 équipes en championnat');
  assert.equal(lib.teamsLine({ teams: 1, championships: 1 }), '1 équipe en championnat');
});

test('P2 carte 02 : la ligne arrive après la carte quand le worker est libre ; sinon rien', async () => {
  const t = await renderTunnel({ turnstileToken: 'jeton', respond: network(), palette: LOGO_PALETTE, teams: () => json(200, { ok: true, teams: 8, championships: 3 }) });
  try {
    await t.type('fl-tenup-url', LINK);
    await t.click(t.button('Trouver mon club'));
    await t.settle();
    assert.deepEqual(t.teamsRequests, [{ lookup_token: MOISSAC.lookup_token, teams: true }]);
    assert.equal(t.container.querySelector('.fl-card-facts').textContent, '7 terrains · 8 équipes en championnat');
  } finally { await t.unmount(); }
  const u = await renderTunnel({ turnstileToken: 'jeton', respond: network(), palette: LOGO_PALETTE });
  try {
    await u.type('fl-tenup-url', LINK);
    await u.click(u.button('Trouver mon club'));
    await u.settle();
    assert.match(u.container.textContent, /C’est bien votre club/);
    assert.equal(u.container.querySelector('.fl-card-facts').textContent, '7 terrains', 'worker occupé : la ligne n’apparaît pas');
  } finally { await u.unmount(); }
});

/** Jusqu'à l'écran du code, en branche Ten'Up. */
async function toCodeScreen(options = {}) {
  const t = await renderTunnel({ turnstileToken: 'jeton', respond: network(), palette: LOGO_PALETTE, ...options });
  await t.type('fl-tenup-url', LINK);
  await t.click(t.button('Trouver mon club'));
  await t.settle();
  await t.click(t.button('Oui, c’est mon club'));
  await t.type('fl-email', 'President@Moissac-TC.fr');
  await t.click(t.container.querySelector('#fl-consent'));
  await t.click(t.button('Recevoir mon code'));
  await t.settle(10);
  return t;
}

test('P2 écran 03 : « Recevoir mon code », puis un seul champ à 6 cases ; le 6ᵉ chiffre collé vérifie et ouvre l’app', async () => {
  const t = await toCodeScreen();
  try {
    const text = () => t.container.textContent;
    assert.match(text(), /Étape 3 sur 3/);
    assert.equal(t.container.querySelector('h1').textContent, 'Gardez Moissac TC');
    assert.equal(t.container.querySelector('.fl-sent-email').textContent, 'president@moissac-tc.fr', 'e-mail en lecture');
    assert.ok(t.button('Modifier'));
    // I5 : région live toujours dans le DOM, texte sans « ✓ » ; la ligne visible est décorative.
    assert.equal(t.container.querySelector('p[role="status"].fl-sr').textContent, 'Code envoyé. Il arrive en moins d’une minute.');
    assert.equal(t.container.querySelector('.fl-code-status').getAttribute('aria-hidden'), 'true');
    assert.equal(t.container.querySelector('.fl-code-status').textContent, '✓ Code envoyé. Il arrive en moins d’une minute.');
    // I2 : ni vignette ni chapô sur cet écran.
    assert.equal(t.container.querySelector('.fl-mini'), null);
    assert.equal(t.container.querySelector('.fl-lede'), null);
    const field = t.container.querySelector('#fl-code');
    assert.equal(t.container.querySelectorAll('input#fl-code').length, 1, 'un seul champ');
    assert.deepEqual(['type', 'inputmode', 'autocomplete', 'pattern', 'maxlength'].map(a => field.getAttribute(a)), ['text', 'numeric', 'one-time-code', '[0-9]{6}', '6']);
    assert.equal(t.container.querySelector('label[for="fl-code"]').textContent, 'Code à 6 chiffres');
    assert.equal(t.container.querySelectorAll('.fl-otp-box').length, 6);
    assert.equal(document.activeElement, field, 'focus sur le code à l’arrivée');
    // Renvoyer : bloqué 60 s, décompte visible et annoncé (une fois par palier de 15 s).
    const resend = t.button('Renvoyer le code');
    assert.equal(resend.disabled, true);
    assert.equal(t.container.querySelector('#fl-code-help').textContent, 'Rien reçu ? Regardez les indésirables.');
    assert.equal(resend.textContent, 'Renvoyer le code dans 60\u00a0s');
    assert.equal(resend.querySelector('span').getAttribute('aria-hidden'), 'true', 'nom accessible stable');
    assert.equal(t.container.querySelector('[aria-live="polite"].fl-sr').textContent, 'Renvoi du code possible dans 60 secondes.');
    assert.equal(t.auth.verifies.length, 0);
    // Collage « 481 902 » : espaces retirés, envoi automatique au 6ᵉ chiffre.
    await t.type('fl-code', '481 902', { paste: true });
    await t.settle(10);
    assert.deepEqual(t.auth.verifies, [{ email: 'president@moissac-tc.fr', token: '481902', type: 'email' }]);
    assert.deepEqual(t.auth.assigned, ['/?inscription=moissac-tc'], 'AdminEntry active le club puis ouvre les premiers pas');
    assert.equal(t.saved(), null, 'brouillon effacé');
  } finally { await t.unmount(); }
});

test('P2 écran 03 : code faux, trop d’essais, code expiré (renvoyé d’office) — message, champ vidé, focus', async () => {
  let answer = { error: { status: 403, code: 'otp_expired' } };
  const t = await toCodeScreen({ verify: () => ({ data: {}, error: answer.error }) });
  try {
    const field = () => t.container.querySelector('#fl-code');
    await t.type('fl-code', '111111');
    await t.settle(10);
    assert.equal(t.container.querySelector('#fl-code-error').textContent, 'Ce code ne correspond pas. Vérifiez-le ou demandez-en un nouveau.');
    assert.equal(field().value, '', 'champ vidé');
    assert.equal(field().getAttribute('aria-invalid'), 'true');
    assert.match(field().getAttribute('aria-describedby'), /fl-code-error/);
    assert.equal(document.activeElement, field());
    assert.deepEqual(t.auth.assigned, []);
    // Envoi incomplet par le bouton de repli : rien ne part.
    await t.type('fl-code', '12');
    await t.click(t.button('Créer mon club · 30 jours offerts'));
    assert.equal(t.container.querySelector('#fl-code-error').textContent, 'Saisissez les 6 chiffres du code.');
    assert.equal(t.auth.verifies.length, 1);
    answer = { error: { status: 429, code: 'over_request_rate_limit' } };
    await t.type('fl-code', '222222');
    await t.settle(10);
    assert.equal(t.container.querySelector('#fl-code-error').textContent, 'Trop d’essais. Réessayez dans quelques minutes.');
    assert.equal(t.auth.otps.length, 0, 'aucun renvoi');
  } finally { await t.unmount(); }

  // Code expiré : envoyé il y a plus de 10 minutes ; un nouveau part d'office (la limite le permet).
  const draft = { step: 'code', mode: 'manual', name: 'TC Nouveau', city: 'Moissac', slug: 'tc-nouveau',
    email: 'a@b.fr', sent: { email: 'a@b.fr', slug: 'tc-nouveau', at: Date.now() - 11 * 60_000 } };
  const u = await renderTunnel({ draft, verify: () => ({ data: {}, error: { status: 403, code: 'otp_expired' } }) });
  try {
    assert.equal(u.button('Renvoyer le code').disabled, false, 'plus de 60 s : renvoi possible');
    await u.type('fl-code', '333333');
    await u.settle(10);
    assert.equal(u.container.querySelector('#fl-code-error').textContent, 'Ce code a expiré. Nous vous en envoyons un nouveau.');
    assert.deepEqual(u.auth.otps, [{ email: 'a@b.fr', options: { shouldCreateUser: false, emailRedirectTo: 'https://admin.feelike.pro/?inscription=tc-nouveau' } }]);
    assert.equal(u.button('Renvoyer le code').disabled, true, 'nouveau décompte');
    assert.equal(u.requests.length, 0, 'le renvoi ne repasse pas par club-signup');
  } finally { await u.unmount(); }
});

test('P2 écran 03 : renvoyer après 60 s ; « Modifier » l’e-mail ; repli « Un lien vous attend »', async () => {
  const draft = { step: 'code', mode: 'manual', name: 'TC Nouveau', city: 'Moissac', slug: 'tc-nouveau',
    email: 'a@b.fr', sent: { email: 'a@b.fr', slug: 'tc-nouveau', at: Date.now() - 61_000 } };
  const t = await renderTunnel({ draft });
  try {
    await t.click(t.button('Renvoyer le code'));
    assert.equal(t.auth.otps.length, 1);
    assert.equal(t.auth.otps[0].options.shouldCreateUser, false);
    assert.equal(t.container.querySelector('p[role="status"].fl-sr').textContent, 'Nouveau code envoyé. Il arrive en moins d’une minute.');
    assert.equal(t.button('Renvoyer le code').disabled, true);
    assert.ok(JSON.parse(t.saved()).sent.at > Date.now() - 5_000, 'heure du nouvel envoi gardée');
    await t.click(t.button('Je n’ai reçu qu’un lien'));
    assert.match(t.container.textContent, /Un lien vous attend/);
    await t.click(t.button('Saisir le code reçu'));
    assert.ok(t.container.querySelector('#fl-code'));
    await t.click(t.button('Modifier'));
    assert.equal(t.container.querySelector('#fl-email').value, 'a@b.fr');
  } finally { await t.unmount(); }
});

// ── Retours PR #277 ───────────────────────────────────────────────────────────────────────────
test('I1 : le champ du code n’est jamais désactivé pendant la vérification ; focus gardé, frappe ignorée, recentré sur l’erreur', async () => {
  let answer;
  const t = await toCodeScreen({ mobile: true, verify: () => new Promise(resolve => { answer = resolve; }) });
  try {
    const field = () => t.container.querySelector('#fl-code');
    const scrolled = [];
    t.dom.window.HTMLElement.prototype.scrollIntoView = function (options) { scrolled.push([this.contains(field()), options?.block]); };
    for (const [error, message] of [[{ status: 403 }, /ne correspond pas/], [{ status: 429 }, /Trop d’essais/], [{ status: 0 }, /Connexion impossible/]]) {
      await t.type('fl-code', '');
      await t.type('fl-code', '111111');
      assert.equal(field().disabled, false, 'pendant la vérification');
      assert.equal(field().readOnly, false);
      assert.equal(field().getAttribute('aria-busy'), 'true');
      const sent = t.auth.verifies.length;
      await t.type('fl-code', '222222');
      assert.equal(t.auth.verifies.length, sent, 'frappe ignorée pendant la vérification');
      await t.act(async () => answer({ data: {}, error }));
      await t.flush();
      assert.match(t.container.querySelector('#fl-code-error').textContent, message);
      assert.equal(document.activeElement, field(), String(message));
      assert.deepEqual(scrolled.at(-1), [true, 'center'], 'I2 : champ, erreur et renvoi ramenés au centre');
    }
  } finally { await t.unmount(); }
});

test('M2 : 5 refus sur le même code → nouveau code imposé, sans autre vérification ; compté au rechargement', async () => {
  const wrong = () => ({ data: {}, error: { status: 403, code: 'otp_expired' } });
  const draft = (at) => ({ step: 'code', mode: 'manual', name: 'TC Nouveau', city: 'Moissac', slug: 'tc-nouveau', email: 'a@b.fr', sent: { email: 'a@b.fr', slug: 'tc-nouveau', at } });
  const t = await renderTunnel({ draft: draft(Date.now()), verify: wrong });
  let raw;
  try {
    for (let i = 0; i < 5; i++) { await t.type('fl-code', String(111111 + i)); await t.settle(5); }
    assert.equal(t.container.querySelector('#fl-code-error').textContent, 'Trop d’essais avec ce code. Demandez-en un nouveau.');
    assert.equal(t.auth.otps.length, 0, 'moins de 60 s : pas de renvoi d’office');
    raw = t.saved();
  } finally { await t.unmount(); }
  const u = await renderTunnel({ rawDraft: raw, verify: wrong });
  try {
    await u.type('fl-code', '999999'); await u.settle(5);
    assert.equal(u.auth.verifies.length, 0);
    assert.match(u.container.querySelector('#fl-code-error').textContent, /Demandez-en un nouveau/);
  } finally { await u.unmount(); }
  const v = await renderTunnel({ draft: draft(Date.now() - 61_000), verify: wrong });
  try {
    for (let i = 0; i < 5; i++) { await v.type('fl-code', String(111111 + i)); await v.settle(5); }
    assert.equal(v.container.querySelector('#fl-code-error').textContent, 'Trop d’essais avec ce code. Nous vous en envoyons un nouveau.');
    assert.equal(v.auth.otps.length, 1);
    await v.type('fl-code', '123456'); await v.settle(5);
    assert.equal(v.auth.verifies.length, 6, 'le nouveau code a ses propres essais');
  } finally { await v.unmount(); }
});

test('B1 : e-mail corrigé après l’envoi → même club (jeton de reprise), jamais « déjà sur feelike » ; code envoyé à la nouvelle adresse', async () => {
  const signups = [];
  const t = await toCodeScreen({ respond: network({ signup: (entry) => {
    signups.push(Object.fromEntries(entry.form.entries()));
    return json(200, { ok: true, resume_token: `reprise-${signups.length}` });
  } }) });
  try {
    assert.equal(JSON.parse(t.saved()).sent.resume, 'reprise-1');
    await t.click(t.button('Modifier'));
    assert.equal(t.button('← Retour'), undefined, 'le club est créé : seule l’adresse se corrige');
    // Adresse inchangée, code de moins d'une minute : retour au code, sans requête.
    await t.click(t.button('Recevoir mon code'));
    assert.ok(t.container.querySelector('#fl-code'));
    assert.equal(signups.length, 1);
    await t.click(t.button('Modifier'));
    await t.click(t.button('← Revenir au code envoyé à president@moissac-tc.fr'));
    assert.ok(t.container.querySelector('#fl-code'));
    await t.click(t.button('Modifier'));
    await t.type('fl-email', 'Presidente@Moissac-TC.fr');
    await t.settle(5);
    await t.click(t.button('Recevoir mon code'));
    await t.settle(10);
    const { turnstile_token, ...sentFields } = signups[1];
    assert.ok(turnstile_token);
    assert.deepEqual(sentFields, { resume_token: 'reprise-1', email: 'presidente@moissac-tc.fr' });
    assert.equal(t.container.querySelector('.fl-sent-email').textContent, 'presidente@moissac-tc.fr');
    const sent = JSON.parse(t.saved()).sent;
    assert.deepEqual([sent.slug, sent.resume], ['moissac-tc', 'reprise-2']);
    await t.type('fl-code', '481902'); await t.settle(10);
    assert.deepEqual(t.auth.verifies, [{ email: 'presidente@moissac-tc.fr', token: '481902', type: 'email' }]);
    assert.deepEqual(t.auth.assigned, ['/?inscription=moissac-tc']);
  } finally { await t.unmount(); }
});

test('B1 : « Changer d’adresse » passe aussi par la reprise ; délai passé → message et retour au code ; e-mail non parti → corrigeable', async () => {
  const draft = { step: 'sent', mode: 'manual', name: 'TC Nouveau', city: 'Moissac', slug: 'tc-nouveau',
    email: 'a@b.fr', sent: { email: 'a@b.fr', slug: 'tc-nouveau', at: Date.now() - 61_000, resume: 'reprise' } };
  const forms = [];
  const t = await renderTunnel({ draft, turnstileToken: 'jeton', respond: (entry) => { forms.push(Object.fromEntries(entry.form.entries())); return json(400, { reason: 'resume_expired' }); } });
  try {
    await t.click(t.button('Changer d’adresse'));
    await t.type('fl-email', 'b@b.fr');
    await t.click(t.container.querySelector('#fl-consent'));
    await t.click(t.button('Recevoir mon code'));
    await t.settle(10);
    assert.equal(forms[0].resume_token, 'reprise');
    assert.equal(forms[0].name, undefined, 'le club n’est pas recréé');
    assert.match(t.container.querySelector('.fl-alert').textContent, /délai pour changer d’adresse est passé/);
    await t.click(t.button('← Revenir au code envoyé à a@b.fr'));
    assert.ok(t.container.querySelector('#fl-code'));
  } finally { await t.unmount(); }

  const answers = [json(502, { resume_token: 'reprise' }), json(200, { ok: true, resume_token: 'reprise-2' })];
  const seen = [];
  const u = await renderTunnel({ draft: { step: 'account', mode: 'manual', name: 'TC Nouveau', city: 'Moissac', slug: 'tc-nouveau' }, turnstileToken: 'jeton',
    respond: (entry) => { seen.push(Object.fromEntries(entry.form.entries())); return answers.shift(); } });
  try {
    await u.type('fl-email', 'faute@b.fr');
    await u.click(u.container.querySelector('#fl-consent'));
    await u.click(u.button('Recevoir mon code')); await u.settle(10);
    assert.match(u.container.querySelector('.fl-alert').textContent, /l’e-mail n’a pas pu partir/);
    await u.type('fl-email', 'juste@b.fr');
    await u.click(u.button('Recevoir mon code')); await u.settle(10);
    assert.equal(seen[1].resume_token, 'reprise');
    assert.equal(u.container.querySelector('.fl-sent-email').textContent, 'juste@b.fr');
  } finally { await u.unmount(); }
});
