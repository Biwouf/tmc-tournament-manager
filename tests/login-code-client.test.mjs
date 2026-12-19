// Brief accueil §1 (commit 2) : connexion par code à 6 chiffres dans la PWA, mode par défaut.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<div id="root"></div>', { url: 'https://app-club.feelike.pro/login' });
globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const base = resolve(new URL('..', import.meta.url).pathname);
const req = createRequire(resolve(base, 'pwa/package.json'));
const { act, createElement: h } = req('react');
const { createRoot } = req('react-dom/client');
const { MemoryRouter } = req('react-router-dom');
const { CODE_MESSAGES } = await import('../shared/emailCode.ts');

function fixture() {
  const calls = [];
  let root, destination;
  const replies = { otp: { error: null }, verify: [], password: { error: null } };
  const api = { auth: {
    async signInWithOtp(params) { calls.push(['otp', params]); if (replies.otp instanceof Error) throw replies.otp; return replies.otp; },
    async verifyOtp(params) { calls.push(['verify', params]); const next = replies.verify.shift() ?? { error: null }; if (next instanceof Error) throw next; return next; },
    async signInWithPassword(params) { calls.push(['password', params]); return replies.password; },
  } };
  const cache = new Map();
  function load(file) {
    if (file.endsWith('/lib/supabase.ts')) return { supabase: api };
    if (file.endsWith('/contexts/ClubContext.tsx')) return { useClub: () => ({ club: { name: 'CAC Tennis' } }) };
    if (file.endsWith('/hooks/useClubConfig.ts')) return { useClubConfig: () => ({ config: { brand: { logo: null } } }) };
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} }; cache.set(file, module);
    const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
    const require = (name) => {
      if (name === 'react-router-dom') return { ...req(name), useNavigate: () => (path) => { destination = path; } };
      if (!name.startsWith('.')) return req(name);
      const p = resolve(dirname(file), name);
      return load([p, p + '.ts', p + '.tsx', p.replace(/\.mjs$/, '.mjs')].find(existsSync));
    };
    vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(require, module, module.exports);
    return module.exports;
  }
  const Page = load(resolve(base, 'pwa/src/pages/LoginPage.tsx')).default;
  const lib = load(resolve(base, 'pwa/src/lib/emailLogin.ts'));
  const props = (el) => el[Object.keys(el).find((k) => k.startsWith('__reactProps'))];
  return {
    calls, replies, lib, get destination() { return destination; },
    async mount(path = '/login') { await act(async () => { root = createRoot(document.getElementById('root')); root.render(h(MemoryRouter, { initialEntries: [path] }, h(Page))); }); },
    async close() { await act(async () => root.unmount()); },
    text: () => document.body.textContent,
    alert: () => document.querySelector('[role="alert"]')?.textContent ?? null,
    async type(id, value) { const el = document.getElementById(id); await act(async () => props(el).onChange({ target: { value } })); },
    async submit() { await act(async () => document.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))); },
    async click(label) {
      const el = [...document.querySelectorAll('button,a')].find((b) => b.textContent.trim() === label);
      assert.ok(el, `bouton « ${label} » absent`);
      await act(async () => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })));
    },
    async sendCode(email = 'alice@example.test') { await this.type('login-email', email); await this.submit(); },
  };
}

test('code par défaut : envoi sans création de compte, écran 2, vérification au 6ᵉ chiffre, retour ?suite=', async () => {
  const f = fixture(); await f.mount('/login?suite=%2Fcours');
  try {
    assert.match(f.text(), /Retrouvez les cours et vos inscriptions/);
    assert.match(f.text(), /Recevez un code à 6 chiffres par e-mail\. Pas de mot de passe à retenir\./);
    assert.equal(document.getElementById('login-password'), null, 'pas de mot de passe par défaut');
    const field = document.getElementById('login-email');
    assert.deepEqual([field.type, field.getAttribute('autocomplete'), field.getAttribute('inputmode')], ['email', 'email', 'email']);
    await f.sendCode(' alice@example.test ');
    assert.deepEqual(f.calls[0], ['otp', { email: 'alice@example.test', options: { shouldCreateUser: false, emailRedirectTo: 'https://app-club.feelike.pro/actu' } }]);
    assert.match(f.text(), /Code envoyé à alice@example\.test\. Valable 10 minutes\./);
    assert.match(f.text(), /Renvoyer le code \(60 s\)/);
    assert.equal(document.getElementById('login-code').getAttribute('autocomplete'), 'one-time-code');
    await f.type('login-code', '481 90');
    assert.equal(f.calls.length, 1, 'rien avant le 6ᵉ chiffre');
    await f.type('login-code', '481 902');
    assert.deepEqual(f.calls[1], ['verify', { email: 'alice@example.test', token: '481902', type: 'email' }]);
    assert.equal(f.destination, '/cours');
  } finally { await f.close(); }
});

test('erreurs : code faux, 429, réseau, 5 essais épuisés, code expiré ; jamais de message brut', async () => {
  const f = fixture(); await f.mount();
  try {
    await f.sendCode();
    f.replies.verify.push({ error: { status: 403, code: 'otp_expired', message: 'Token has expired or is invalid' } });
    await f.type('login-code', '111111');
    assert.equal(f.alert(), CODE_MESSAGES.wrong);
    assert.equal(document.activeElement?.id, 'login-code', 'focus rendu au champ');
    assert.equal(document.getElementById('login-code').disabled, false);
    f.replies.verify.push({ error: { status: 429 } });
    await f.type('login-code', '222222');
    assert.equal(f.alert(), CODE_MESSAGES.throttled);
    f.replies.verify.push(new Error('network'));
    await f.type('login-code', '333333');
    assert.equal(f.alert(), CODE_MESSAGES.failed);
    for (const n of ['444444', '555555', '666666', '777777']) {
      f.replies.verify.push({ error: { status: 403 } });
      await f.type('login-code', '');
      await f.type('login-code', n);
    }
    assert.match(f.alert(), /Trop d’essais avec ce code\. Vous pourrez en demander un nouveau à la fin du décompte/, '5 refus : nouveau code imposé, renvoi encore bloqué');
    const verifies = f.calls.filter((c) => c[0] === 'verify').length;
    await f.type('login-code', '888888');
    assert.equal(f.calls.filter((c) => c[0] === 'verify').length, verifies, 'plus de vérification sans nouveau code');
    assert.doesNotMatch(f.text(), /Token has expired/);
  } finally { await f.close(); }

  // Décompte terminé : le renvoi est possible, le message le dit.
  const realNow = Date.now;
  const e = fixture(); await e.mount();
  try {
    await e.sendCode();
    Date.now = () => realNow() + 61 * 1000;
    for (const n of ['111111', '222222', '333333', '444444', '555555']) {
      e.replies.verify.push({ error: { status: 403 } });
      await e.type('login-code', n);
    }
    assert.equal(e.alert(), CODE_MESSAGES.exhausted);
  } finally { Date.now = realNow; await e.close(); }

  const g = fixture(); await g.mount();
  try {
    await g.sendCode();
    Date.now = () => realNow() + 11 * 60 * 1000;
    g.replies.verify.push({ error: { status: 403 } });
    await g.type('login-code', '123456');
    assert.equal(g.alert(), 'Ce code a expiré. Demandez-en un nouveau.');
  } finally { Date.now = realNow; await g.close(); }

  for (const [reply, message] of [[{ error: { status: 429 } }, /Trop de demandes/], [new Error('offline'), /Connexion impossible/], [{ error: { status: 503 } }, /Connexion impossible/]]) {
    const h2 = fixture(); h2.replies.otp = reply; await h2.mount();
    try { await h2.sendCode(); assert.match(h2.alert(), message); assert.equal(document.getElementById('login-code'), null); } finally { await h2.close(); }
  }
  // Adresse inconnue (GoTrue 4xx) : même écran qu'une adresse connue.
  const u = fixture(); u.replies.otp = { error: { status: 422, code: 'otp_disabled' } }; await u.mount();
  try { await u.sendCode('inconnu@example.test'); assert.match(u.text(), /Code envoyé à inconnu@example\.test/); } finally { await u.close(); }
});

test('mot de passe conservé ; « Modifier » revient à l’adresse', async () => {
  const f = fixture(); await f.mount('/login?suite=%2Fprofil');
  try {
    await f.sendCode();
    await f.click('Modifier');
    assert.equal(document.getElementById('login-email').value, 'alice@example.test');
    await f.click('Utiliser mon mot de passe');
    assert.match(f.text(), /Mot de passe oublié/);
    await f.type('login-email', 'alice@example.test');
    await f.type('login-password', 'secret123');
    await f.submit();
    assert.deepEqual(f.calls.at(-1), ['password', { email: 'alice@example.test', password: 'secret123' }]);
    assert.equal(f.destination, '/profil');
    await f.click('Recevoir un code par e-mail');
    assert.match(f.text(), /Pas de mot de passe à retenir/);
  } finally { await f.close(); }
});

test('retour : chemin interne seulement', () => {
  const { loginReturnPath } = fixture().lib;
  assert.equal(loginReturnPath(undefined, '/actu', null), '/actu');
  assert.equal(loginReturnPath(undefined, '/matches/abc', null), '/matches/abc');
  assert.equal(loginReturnPath('/cours', '/actu', null), '/cours', 'state.from d’abord');
  assert.equal(loginReturnPath(undefined, null, '/cours?view=mine'), '/cours?view=mine');
  for (const bad of ['//evil.test', 'https://evil.test', '/\\evil.test', '/\t/evil.test', '/\n/evil.test', '/\r/evil.test', 'javascript:alert(1)', '/login', null])
    assert.equal(loginReturnPath(undefined, bad, null), '/actu', String(bad));
});
