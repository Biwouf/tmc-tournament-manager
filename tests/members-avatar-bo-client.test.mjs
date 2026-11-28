// P1-c du brief compte/profil : BO Membres, photo (un seul appel de signature, « Photo » / « Pas de photo »,
// retrait avec motif) et correction de l'année de naissance par l'admin.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/admin/members' });
globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.navigator ??= dom.window.navigator;
globalThis.HTMLElement = dom.window.HTMLElement;
const req = createRequire(new URL('../package.json', import.meta.url));
const { createElement: h, act } = req('react'); const { createRoot } = req('react-dom/client');
const { MemoryRouter } = req('react-router-dom');
const src = resolve(new URL('../src', import.meta.url).pathname);
const YEAR = new Date().getFullYear();

const member = (id, prenom, o = {}) => ({ user_id: id, email: `${prenom.toLowerCase()}@example.test`, prenom, nom: 'Test', sex: 'male',
  classement: null, birth_year: 1985, avatar_path: null, role: 'member', created_at: '2026-01-01', status: 'active', ...o });
let members; let calls; let removeResult;
const supabase = {
  auth: { getUser: async () => ({ data: { user: { id: 'admin' } } }) },
  functions: { invoke: async (name, { body }) => {
    calls.push(['invoke', body.action, body]);
    if (body.action === 'list') return { data: { success: true, members }, error: null };
    if (body.action === 'remove-avatar') return { data: removeResult, error: null };
    return { data: { success: true }, error: null };
  } },
  rpc: (name, args) => { const result = rpcResult(name, args); return Object.assign(result, { abortSignal: () => result }); },
};
async function rpcResult(name, args) {
  {
    calls.push(['rpc', name, args]);
    if (name === 'course_admin_read') return { data: [{ prenom: 'Julien', nom: 'Test', sex: 'male', revision: 1 }], error: null };
    if (name === 'club_member_set_birth_year') return args.p_year === 1066 ? { data: null, error: { message: 'VALIDATION_ERROR' } } : { data: null, error: null };
    return { data: [], error: null };
  }
}
Object.assign(supabase, {
  storage: { from: bucket => ({ createSignedUrls: async names => { calls.push(['sign', bucket, names]);
    // La règle du bucket ne signe pas la photo d'un mineur.
    return { data: names.map(path => ({ path, signedUrl: path.startsWith('minor') ? null : `https://x.test/${path}`, error: path.startsWith('minor') ? 'Not found' : null })), error: null }; } }) },
});
const mocks = {
  '/lib/supabase.ts': { supabase },
  '/contexts/ClubContext.tsx': { useClub: () => ({ clubId: 'club', club: { name: 'CAC Tennis' } }) },
  '/components/SignupRequests.tsx': { default: () => null },
};
const modules = new Map();
function load(file) {
  for (const [suffix, value] of Object.entries(mocks)) if (file.endsWith(suffix)) return value;
  if (file.endsWith('.css')) return {};
  if (modules.has(file)) return modules.get(file).exports;
  const module = { exports: {} }; modules.set(file, module);
  const code = ts.transpileModule(readFileSync(file, 'utf8').replace(/import\.meta\.env\.\w+/g, 'undefined'),
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const require = name => { if (!name.startsWith('.')) return req(name); const path = resolve(dirname(file), name); return load([path, `${path}.ts`, `${path}.tsx`, `${path}.mjs`].find(existsSync)); };
  vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(require, module, module.exports);
  return module.exports;
}
const Page = load(resolve(src, 'pages/MembersPage.tsx')).default;
const flush = () => act(async () => { await new Promise(r => setTimeout(r, 10)); });
const button = text => [...document.querySelectorAll('button')].find(b => b.textContent === text);
const card = name => [...document.querySelectorAll('h3')].find(x => x.textContent === `${name} Test`).closest('.rounded-2xl');
const click = async el => { assert.ok(el); await act(async () => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))); await flush(); };
async function mount() {
  calls = [];
  const root = createRoot(document.getElementById('root'));
  await act(async () => root.render(h(MemoryRouter, null, h(Page))));
  await flush(); await flush();
  return () => act(async () => root.unmount());
}

test('Membres : photos en un seul appel (128 px), « Photo » / « Pas de photo », mineur masqué, pas de retrait de sa propre photo', async () => {
  members = [member('admin', 'Alice', { role: 'admin', avatar_path: 'admin/v1' }), member('u1', 'Julien', { avatar_path: 'u1/v1' }),
    member('u2', 'Nicolas'), member('u3', 'Léo', { avatar_path: 'minor/v1', birth_year: YEAR - 15 })];
  const unmount = await mount();
  try {
    assert.deepEqual(calls.filter(c => c[0] === 'sign'), [['sign', 'avatars', ['admin/v1-128', 'u1/v1-128', 'minor/v1-128']]]);
    assert.match(document.body.textContent, /3 avec photo/);
    assert.equal(card('Julien').querySelector('img').getAttribute('src'), 'https://x.test/u1/v1-128');
    assert.match(card('Julien').textContent, /Photo/);
    assert.match(card('Nicolas').textContent, /Pas de photo/);
    assert.equal(card('Léo').querySelector('img'), null, 'mineur : initiales');
    assert.match(card('Léo').textContent, /Photo masquée \(mineur ou année inconnue\)/);
    assert.equal([...card('Alice').querySelectorAll('button')].some(b => b.textContent === 'Retirer la photo'), false);
    assert.equal([...card('Nicolas').querySelectorAll('button')].some(b => b.textContent === 'Retirer la photo'), false);
  } finally { await unmount(); }
});

test('Retirer la photo : motif choisi, envoyé, liste rechargée ; e-mail non parti annoncé', async () => {
  members = [member('u1', 'Julien', { avatar_path: 'u1/v1' })];
  for (const [result, text] of [[{ success: true, email_sent: true }, /Photo de Julien Test retirée\. Un e-mail lui a été envoyé avec le motif\./],
    [{ success: true, email_sent: false }, /L’e-mail n’a pas pu être envoyé : prévenez-la directement\./]]) {
    removeResult = result;
    const unmount = await mount();
    try {
      await click([...card('Julien').querySelectorAll('button')].find(b => b.textContent === 'Retirer la photo'));
      const box = document.querySelector('[role=dialog]');
      assert.match(box.textContent, /Retirer la photo de Julien Test \?/);
      assert.match(box.textContent, /La photo disparaît de tous ses clubs\. Julien reçoit un e-mail avec le motif/);
      const radio = [...box.querySelectorAll('input[type=radio]')].find(r => r.value === 'Contenu inapproprié');
      await act(async () => radio.click());
      await click([...box.querySelectorAll('button')].find(b => b.textContent === 'Retirer la photo'));
      const sent = calls.find(c => c[1] === 'remove-avatar')[2];
      assert.deepEqual(sent, { club_id: 'club', action: 'remove-avatar', user_id: 'u1', reason: 'Contenu inapproprié' });
      assert.equal(document.querySelector('[role=dialog]'), null);
      assert.match(document.body.textContent, text);
      assert.equal(calls.filter(c => c[1] === 'list').length, 2, 'liste rechargée');
    } finally { await unmount(); }
  }
  // Refus du serveur : la fenêtre reste ouverte avec le message.
  removeResult = { success: false, error: 'Vous ne pouvez pas retirer cette photo.' };
  const unmount = await mount();
  try {
    await click([...card('Julien').querySelectorAll('button')].find(b => b.textContent === 'Retirer la photo'));
    await click([...document.querySelector('[role=dialog]').querySelectorAll('button')].find(b => b.textContent === 'Retirer la photo'));
    assert.match(document.querySelector('[role=dialog] [role=alert]').textContent, /Vous ne pouvez pas retirer cette photo\./);
  } finally { await unmount(); }
});

test('Année de naissance : corrigée par l’admin dans Modifier le profil ; la sienne, non', async () => {
  members = [member('admin', 'Alice', { role: 'admin' }), member('u1', 'Julien', { birth_year: YEAR - 10 })]; // faute de frappe : un adulte passé pour un mineur
  const unmount = await mount();
  try {
    await click([...card('Julien').querySelectorAll('button')].find(b => b.textContent === 'Modifier le profil'));
    const panel = document.querySelector('section[aria-label="Modifier le profil"]');
    assert.match(panel.textContent, new RegExp(`Actuellement : ${YEAR - 10} : mineure`));
    const input = [...panel.querySelectorAll('input')].find(i => i.getAttribute('inputmode') === 'numeric');
    const set = async value => act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await set('1066');
    await act(async () => input.form.requestSubmit());
    await flush();
    assert.match(input.closest('div').querySelector('[role=alert]').textContent, /Saisissez une année entre 1900 et/);
    await set('1980');
    await act(async () => input.form.requestSubmit());
    await flush();
    assert.deepEqual(calls.filter(c => c[1] === 'club_member_set_birth_year').at(-1)[2], { p_club: 'club', p_user: 'u1', p_year: 1980 });
    assert.match(panel.textContent, /Année enregistrée\./);
    await click(button('Fermer'));
    await click([...card('Alice').querySelectorAll('button')].find(b => b.textContent === 'Modifier le profil'));
    assert.match(document.querySelector('section[aria-label="Modifier le profil"]').textContent,
      /Votre propre année ne peut être corrigée que par un autre administrateur\./);
  } finally { await unmount(); }
});
