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

const editor = () => document.querySelector('section[aria-label="Modifier le profil"]');
const openEditor = name => click([...card(name).querySelectorAll('button')].find(b => b.textContent === 'Modifier le profil'));
const inEditor = text => [...editor().querySelectorAll('button')].find(b => b.textContent === text);

test('Membres : photos en un seul appel (128 px), « Photo » / « Pas de photo », mineur masqué et compté à part', async () => {
  members = [member('admin', 'Alice', { role: 'admin', avatar_path: 'admin/v1' }), member('u1', 'Julien', { avatar_path: 'u1/v1' }),
    member('u2', 'Nicolas'), member('u3', 'Léo', { avatar_path: 'minor/v1', birth_year: YEAR - 15 })];
  const unmount = await mount();
  try {
    assert.deepEqual(calls.filter(c => c[0] === 'sign'), [['sign', 'avatars', ['admin/v1-128', 'u1/v1-128', 'minor/v1-128']]]);
    assert.match(document.body.textContent, /3 photos \(dont 1 masquée\)/);
    assert.equal(card('Julien').querySelector('img').getAttribute('src'), 'https://x.test/u1/v1-128');
    assert.match(card('Julien').textContent, /Photo/);
    assert.match(card('Nicolas').textContent, /Pas de photo/);
    assert.equal(card('Léo').querySelector('img'), null, 'mineur : initiales');
    assert.match(card('Léo').textContent, /Photo masquée \(mineur ou année inconnue\)/);
    // « Retirer la photo » n'est plus à côté de « Retirer » (le membre) : il est dans l'éditeur.
    assert.equal([...document.querySelectorAll('button')].some(b => b.textContent === 'Retirer la photo'), false);
  } finally { await unmount(); }
});

test('Éditeur : amené à l’écran avec le focus sur son titre ; à la fermeture, focus rendu au bouton du membre', async () => {
  members = [member('admin', 'Alice', { role: 'admin' }), member('u1', 'Julien', { avatar_path: 'u1/v1' })];
  const unmount = await mount();
  try {
    let scrolled = 0;
    window.HTMLElement.prototype.scrollIntoView = function () { scrolled++; };
    await openEditor('Julien');
    assert.equal(scrolled, 1);
    assert.equal(document.activeElement, editor().querySelector('h2'));
    await click(button('Fermer'));
    assert.equal(document.activeElement.id, 'edit-profile-u1');
    // Sa propre photo : pas de retrait (le hub le fait).
    await openEditor('Alice');
    assert.equal(inEditor('Retirer la photo'), undefined);
  } finally { delete window.HTMLElement.prototype.scrollIntoView; await unmount(); }
});

test('Retirer la photo : depuis l’éditeur, miniature, aucun motif précoché, motif envoyé, e-mail non parti annoncé', async () => {
  members = [member('u1', 'Julien', { avatar_path: 'u1/v1' })];
  for (const [result, text] of [[{ success: true, email_sent: true }, /Photo de Julien Test retirée\. Un e-mail lui a été envoyé avec le motif\./],
    [{ success: true, email_sent: false }, /L’e-mail n’a pas pu être envoyé : prévenez-la directement\./]]) {
    removeResult = result;
    const unmount = await mount();
    try {
      await openEditor('Julien');
      await click(inEditor('Retirer la photo'));
      const box = document.querySelector('[role=dialog]');
      assert.match(box.textContent, /Retirer la photo de Julien Test \?/);
      assert.match(box.textContent, /La photo disparaît de tous ses clubs\. Julien reçoit un e-mail avec le motif/);
      assert.equal(box.querySelector('img').getAttribute('src'), 'https://x.test/u1/v1-128');
      const radios = [...box.querySelectorAll('input[type=radio]')];
      assert.deepEqual(radios.map(r => r.value), ['La photo ne vous montre pas', 'Contenu inapproprié', 'Retrait demandé']);
      assert.ok(radios.every(r => !r.checked), 'aucun motif précoché');
      assert.equal(document.activeElement, radios[0], 'focus sur le premier motif');
      const submit = [...box.querySelectorAll('button')].find(b => b.textContent === 'Retirer la photo');
      assert.equal(submit.disabled, true);
      await act(async () => radios[1].click());
      assert.equal(submit.disabled, false);
      await click(submit);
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
    await openEditor('Julien');
    await click(inEditor('Retirer la photo'));
    const box = document.querySelector('[role=dialog]');
    await act(async () => box.querySelector('input[type=radio]').click());
    await click([...box.querySelectorAll('button')].find(b => b.textContent === 'Retirer la photo'));
    assert.match(document.querySelector('[role=dialog] [role=alert]').textContent, /Vous ne pouvez pas retirer cette photo\./);
  } finally { await unmount(); }
});

test('Année de naissance : confirmée quand la photo est en jeu, directe sinon ; la sienne, non', async () => {
  members = [member('admin', 'Alice', { role: 'admin' }), member('u1', 'Julien', { birth_year: YEAR - 10 }), member('u2', 'Nina', { birth_year: 1985 })];
  const unmount = await mount();
  try {
    await openEditor('Julien');
    let panel = editor();
    assert.match(panel.textContent, new RegExp(`Actuellement : ${YEAR - 10} : mineure`));
    let input = [...panel.querySelectorAll('input')].find(i => i.getAttribute('inputmode') === 'numeric');
    const set = async value => act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    const submit = async () => { await act(async () => input.form.requestSubmit()); await flush(); };
    const saved = () => calls.filter(c => c[1] === 'club_member_set_birth_year');
    await set('1066');
    await submit();
    assert.match(panel.querySelector('[role=alert]').textContent, /Saisissez une année entre 1900 et/);
    assert.equal(saved().length, 0);
    // Mineur → majeur : confirmation avec la conséquence, rien n'est envoyé avant.
    await set('1980');
    await submit();
    assert.equal(saved().length, 0);
    assert.match(panel.textContent, new RegExp(`Passer ${YEAR - 10} à 1980 : Julien pourra de nouveau ajouter une photo, visible des membres du club\\. Vérifiez l’année\\.`));
    assert.equal(document.activeElement.textContent, 'Confirmer');
    await click([...panel.querySelectorAll('button')].find(b => b.textContent === 'Annuler'));
    assert.equal(saved().length, 0, 'Annuler : rien');
    await submit();
    await click([...panel.querySelectorAll('button')].find(b => b.textContent === 'Confirmer'));
    assert.deepEqual(saved().at(-1)[2], { p_club: 'club', p_user: 'u1', p_year: 1980 });
    assert.match(panel.querySelector('[role=status]').textContent, /Année enregistrée\. Julien peut de nouveau ajouter une photo\./);
    await click(button('Fermer'));
    // Majeur → mineur : la conséquence pour la photo.
    await openEditor('Nina');
    panel = editor();
    input = [...panel.querySelectorAll('input')].find(i => i.getAttribute('inputmode') === 'numeric');
    await set(String(YEAR - 12));
    await submit();
    assert.match(panel.textContent, /Nina passera mineur : sa photo ne sera plus visible dans les compos\./);
    await click([...panel.querySelectorAll('button')].find(b => b.textContent === 'Confirmer'));
    assert.match(panel.querySelector('[role=status]').textContent, /Année enregistrée\. La photo de Nina n’est plus visible\./);
    // Même statut (majeur → majeur) : directement.
    const before = saved().length;
    await set('1984');
    await submit();
    assert.equal(saved().length, before + 1);
    assert.match(panel.querySelector('[role=status]').textContent, /^Année enregistrée\.$/);
    await click(button('Fermer'));
    await openEditor('Alice');
    assert.match(editor().textContent, /Votre propre année ne peut être corrigée que par un autre administrateur\. Aucun autre administrateur \? Contactez le support de Feelike\./);
  } finally { await unmount(); }
});
