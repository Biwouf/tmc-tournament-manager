// Brief admin du site, PR0 — socle : barre d'enregistrement, messages brefs, fenêtre de
// confirmation, garde des modifications non publiées, erreurs au champ.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, dirname } from 'node:path';
import test, { mock } from 'node:test';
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
const { createMemoryRouter, RouterProvider, Link, useNavigate } = require('react-router-dom');

const modules = new Map();
function load(file) {
  if (file.endsWith('/lib/supabase.ts')) return { supabase: {} };
  if (modules.has(file)) return modules.get(file).exports;
  const module = { exports: {} };
  modules.set(file, module);
  const code = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const localRequire = (name) => {
    if (!name.startsWith('.')) return require(name);
    const path = resolve(dirname(file), name);
    return load([path, `${path}.ts`, `${path}.tsx`].find(existsSync));
  };
  vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(localRequire, module, module.exports);
  return module.exports;
}

const { default: SaveBar, SAVED_VISIBLE_MS } = load(resolve(project, 'src/components/ui/SaveBar.tsx'));
const { ToastProvider } = load(resolve(project, 'src/components/ui/Toast.tsx'));
const { useToast, TOAST_DURATION_MS } = load(resolve(project, 'src/components/ui/useToast.ts'));
const { default: ConfirmDialog } = load(resolve(project, 'src/components/ui/ConfirmDialog.tsx'));
const { useUnsavedGuard } = load(resolve(project, 'src/hooks/useUnsavedGuard.tsx'));
const { CLUB_CONFIG_GROUPS, groupValueFromConfig, validateClubConfigGroup } = load(resolve(project, 'src/lib/clubConfigWrite.ts'));
const { parseClubConfig } = load(resolve(project, 'src/lib/clubConfig.ts'));
const { useGroupEditor, countChanges } = load(resolve(project, 'src/components/siteConfig/useGroupEditor.ts'));
const { default: RouteErrorPage } = load(resolve(project, 'src/components/RouteErrorPage.tsx'));

async function mount(element) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(element));
  return {
    container,
    rerender: (next) => act(async () => root.render(next)),
    unmount: async () => { await act(async () => root.unmount()); container.remove(); },
  };
}
const button = (scope, label) =>
  [...scope.querySelectorAll('button')].find((b) => b.textContent.trim() === label);
const click = (el) => act(async () => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true })));
const pointer = (el, type, pointerType) =>
  act(async () => el.dispatchEvent(new window.PointerEvent(type, { bubbles: true, pointerType })));
const statusText = (scope) => scope.querySelector('[role="status"]').textContent;
const alertText = (scope) => scope.querySelector('[role="alert"]').textContent;
const key = (k, init = {}) =>
  act(async () => document.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true, ...init })));

// ── SaveBar ─────────────────────────────────────────────────────────────────

test('SaveBar : masquée à l’état propre, les deux régions d’annonce restent montées', async () => {
  const view = await mount(h(SaveBar, { state: 'clean', onPublish() {} }));
  assert.equal(statusText(view.container), '');
  assert.equal(alertText(view.container), '');
  assert.equal(view.container.querySelector('button'), null);
  await view.unmount();
});

test('SaveBar : publie --savebar-h et un espaceur tant qu’elle est visible, les retire ensuite', async () => {
  const root = document.documentElement;
  const view = await mount(h(SaveBar, { state: 'dirty', onPublish() {} }));
  assert.match(root.style.getPropertyValue('--savebar-h'), /^\d+(\.\d+)?px$/);
  assert.ok(view.container.querySelector('div[aria-hidden]'), 'espaceur en flux');
  await view.rerender(h(SaveBar, { state: 'clean', onPublish() {} }));
  assert.equal(root.style.getPropertyValue('--savebar-h'), '');
  assert.equal(view.container.querySelector('div[aria-hidden]'), null);
  await view.rerender(h(SaveBar, { state: 'dirty', onPublish() {} }));
  await view.unmount();
  assert.equal(root.style.getPropertyValue('--savebar-h'), '', 'retirée au démontage');
});

test('SaveBar : modifié → nombre de modifications, Annuler et Publier', async () => {
  let published = 0, cancelled = 0;
  const view = await mount(h(SaveBar, { state: 'dirty', count: 8, onPublish: () => published++, onCancel: () => cancelled++ }));
  assert.match(view.container.textContent, /8 modifications non publiées/);
  assert.equal(statusText(view.container), 'Modifications non publiées', 'le compteur n’est pas annoncé');
  await view.rerender(h(SaveBar, { state: 'dirty', count: 9, onPublish: () => published++, onCancel: () => cancelled++ }));
  assert.equal(statusText(view.container), 'Modifications non publiées', 'une frappe de plus ne réannonce rien');
  assert.equal(button(view.container, 'Aperçu'), undefined, 'pas d’aperçu sans onPreview');
  await click(button(view.container, 'Publier'));
  await click(button(view.container, 'Annuler'));
  assert.deepEqual([published, cancelled], [1, 1]);
  await view.unmount();
});

test('SaveBar : erreurs → alerte, Publier désactivé avec la raison, lien vers la première', async () => {
  let jumped = 0;
  const view = await mount(h(SaveBar, { state: 'error', errorsCount: 2, onPublish() {}, onCancel() {}, onFirstError: () => jumped++ }));
  assert.equal(alertText(view.container), '2 erreurs à corriger avant de publier');
  assert.equal(statusText(view.container), '');
  assert.equal(button(view.container, 'Publier').disabled, true);
  await click(button(view.container, 'Aller à la première'));
  assert.equal(jumped, 1);
  await view.unmount();
});

test('SaveBar : publication en cours → boutons désactivés, aria-busy', async () => {
  const view = await mount(h(SaveBar, { state: 'saving', count: 1, onPublish() {}, onCancel() {} }));
  assert.equal(view.container.querySelector('[aria-busy]').getAttribute('aria-busy'), 'true');
  assert.equal(view.container.querySelector('[aria-busy]').closest('[role]'), null, 'la barre n’est pas une région live');
  assert.equal(statusText(view.container), 'Publication…');
  // Désactivé sans perdre le focus : `aria-disabled`, et le clic ne publie pas deux fois.
  assert.equal(button(view.container, 'Publication…').getAttribute('aria-disabled'), 'true');
  assert.equal(button(view.container, 'Annuler').disabled, true);
  await view.unmount();
});

test('SaveBar : échec réseau → « Rien n’a été publié », la saisie est conservée, Annuler et Réessayer', async () => {
  let retried = 0, cancelled = 0;
  const view = await mount(h(SaveBar, { state: 'failed', failureReason: 'connexion perdue', onPublish: () => retried++, onCancel: () => cancelled++ }));
  assert.equal(alertText(view.container), 'Rien n’a été publié : connexion perdue. Vos modifications sont conservées sur cet écran.');
  assert.match(view.container.textContent, /Vos modifications sont conservées sur cet écran/);
  await click(button(view.container, 'Réessayer'));
  await click(button(view.container, 'Annuler'));
  assert.deepEqual([retried, cancelled], [1, 1]);
  await view.unmount();
});

test('SaveBar : publié → heure et « Voir le site », puis masquée après 6 s', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const savedAt = new Date(2026, 10, 28, 14, 32);
    const view = await mount(h(SaveBar, { state: 'saved', savedAt, siteUrl: 'https://cac.feelike.pro', onPublish() {} }));
    assert.match(view.container.textContent, /Publié à 14:32/);
    assert.equal(view.container.querySelector('a').getAttribute('href'), 'https://cac.feelike.pro');
    assert.match(view.container.querySelector('a').textContent, /\(nouvel onglet\)/);
    await act(async () => mock.timers.tick(SAVED_VISIBLE_MS));
    assert.equal(view.container.textContent, '');
    // Une nouvelle publication se montre de nouveau.
    await view.rerender(h(SaveBar, { state: 'saved', savedAt: new Date(2026, 10, 28, 14, 40), onPublish() {} }));
    assert.match(view.container.textContent, /Publié à 14:40/);
    await act(async () => mock.timers.tick(SAVED_VISIBLE_MS));
    // Sans heure : deux publications successives se montrent chacune.
    await view.rerender(h(SaveBar, { state: 'dirty', onPublish() {} }));
    await view.rerender(h(SaveBar, { state: 'saved', onPublish() {} }));
    assert.match(view.container.textContent, /Publié/);
    await act(async () => mock.timers.tick(SAVED_VISIBLE_MS));
    await view.rerender(h(SaveBar, { state: 'dirty', onPublish() {} }));
    await view.rerender(h(SaveBar, { state: 'saved', onPublish() {} }));
    assert.match(view.container.textContent, /Publié/);
    await view.unmount();
  } finally {
    mock.timers.reset();
  }
});

test('SaveBar : libellés de TournamentPage inchangés', async () => {
  const labels = { dirty: () => 'Modifications non sauvegardées', publish: 'Sauvegarder', publishing: 'Sauvegarde...' };
  const view = await mount(h(SaveBar, { state: 'dirty', onPublish() {}, labels }));
  assert.match(view.container.textContent, /Modifications non sauvegardées/);
  assert.ok(button(view.container, 'Sauvegarder'));
  assert.equal(button(view.container, 'Annuler'), undefined);
  await view.rerender(h(SaveBar, { state: 'saving', onPublish() {}, labels }));
  assert.ok(button(view.container, 'Sauvegarde...'));
  await view.unmount();
});

// ── Toasts ──────────────────────────────────────────────────────────────────

function ToastProbe({ onReady }) {
  onReady(useToast());
  return null;
}

test('Toast : action « Annuler », disparition après 8 s, pause à la souris, 3 au plus', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let api;
    const view = await mount(h(ToastProvider, null, h(ToastProbe, { onReady: (a) => { api = a; } })));
    const region = () => view.container.querySelector('[role="status"]');
    let undone = 0;
    await act(async () => { api.show({ message: 'Partenaire « Gorostis » retiré', actionLabel: 'Annuler', onAction: () => undone++ }); });
    assert.match(region().textContent, /Gorostis/);
    await click(button(region(), 'Annuler'));
    assert.equal(undone, 1);
    assert.equal(region().children.length, 0, 'le message part après l’action');

    await act(async () => { api.show({ message: 'Un' }); });
    await act(async () => mock.timers.tick(TOAST_DURATION_MS - 1));
    assert.equal(region().children.length, 1);
    await act(async () => mock.timers.tick(1));
    assert.equal(region().children.length, 0);

    await act(async () => { api.show({ message: 'Survolé' }); });
    await pointer(region().firstChild, 'pointerover', 'mouse');
    await act(async () => mock.timers.tick(TOAST_DURATION_MS * 3));
    assert.equal(region().children.length, 1, 'suspendu tant que la souris est dessus');
    await pointer(region().firstChild, 'pointerout', 'mouse');
    await act(async () => mock.timers.tick(TOAST_DURATION_MS));
    assert.equal(region().children.length, 0);

    await act(async () => { for (const m of ['1', '2', '3', '4']) api.show({ message: `Message ${m}` }); });
    assert.equal(region().children.length, 3);
    assert.doesNotMatch(region().textContent, /Message 1/, 'le plus ancien part');
    await view.unmount();
  } finally {
    mock.timers.reset();
  }
});

test('Toast : un toucher ne fige jamais le délai ; Échap ferme', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let api;
    const view = await mount(h(ToastProvider, null, h(ToastProbe, { onReady: (a) => { api = a; } })));
    const region = () => view.container.querySelector('[role="status"]');
    await act(async () => { api.show({ message: 'Touché' }); });
    await pointer(region().firstChild, 'pointerover', 'touch');
    await act(async () => mock.timers.tick(TOAST_DURATION_MS));
    assert.equal(region().children.length, 0, 'disparu après 8 s malgré le toucher');

    await act(async () => { api.show({ message: 'Échap', actionLabel: 'Annuler', onAction() {} }); });
    await act(async () => region().firstChild.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    assert.equal(region().children.length, 0);
    await view.unmount();
  } finally {
    mock.timers.reset();
  }
});

// ── ConfirmDialog ───────────────────────────────────────────────────────────

test('ConfirmDialog : focus sur le choix sûr, piégé, Échap annule, focus rendu', async () => {
  const origin = document.createElement('button');
  document.body.append(origin);
  origin.focus();
  let cancelled = 0, confirmed = 0;
  const view = await mount(h(ConfirmDialog, {
    title: 'Quitter sans publier ?', confirmLabel: 'Quitter sans publier', cancelLabel: 'Rester sur la page',
    onConfirm: () => confirmed++, onCancel: () => cancelled++,
  }));
  const dialog = document.querySelector('[role="dialog"]');
  assert.equal(dialog.getAttribute('aria-modal'), 'true');
  assert.equal(document.getElementById(dialog.getAttribute('aria-labelledby')).textContent, 'Quitter sans publier ?');
  const stay = button(dialog, 'Rester sur la page');
  const leave = button(dialog, 'Quitter sans publier');
  assert.equal(document.activeElement, stay);
  await key('Tab');
  assert.equal(document.activeElement, leave, 'Tab sur le dernier revient au premier');
  await key('Tab', { shiftKey: true });
  assert.equal(document.activeElement, stay, 'Maj+Tab sur le premier va au dernier');
  await key('Escape');
  assert.equal(cancelled, 1);
  await click(leave);
  assert.equal(confirmed, 1);
  await view.unmount();
  assert.equal(document.activeElement, origin);
  origin.remove();
});

// ── useUnsavedGuard ─────────────────────────────────────────────────────────

function Editor({ dirty }) {
  const { dialog, release } = useUnsavedGuard(dirty);
  const navigate = useNavigate();
  return h('div', null,
    h(Link, { to: '/actus' }, 'Actus'),
    h('button', { type: 'button', onClick: () => navigate('/admin/site#panneau-home') }, 'Ancre'),
    // Publication puis redirection dans le même geste : le rendu voit encore `dirty = true`.
    h('button', { type: 'button', onClick: () => { release(); navigate('/actus'); } }, 'Publier et partir'),
    h('button', { type: 'button', onClick: () => navigate('/actus') }, 'Partir'),
    dialog,
  );
}

async function mountRouter(dirty) {
  const router = createMemoryRouter([
    { path: '/admin/site', element: h(Editor, { dirty }) },
    { path: '/actus', element: h('p', null, 'Page Actus') },
  ], { initialEntries: ['/admin/site'] });
  const view = await mount(h(RouterProvider, { router }));
  return { ...view, router };
}

test('useUnsavedGuard : rien de modifié → navigation libre', async () => {
  const view = await mountRouter(false);
  await click(view.container.querySelector('a'));
  assert.equal(view.router.state.location.pathname, '/actus');
  await view.unmount();
});

test('useUnsavedGuard : modifié → « Quitter sans publier ? », Rester garde la page, Quitter part', async () => {
  const view = await mountRouter(true);
  await click(view.container.querySelector('a'));
  const dialog = document.querySelector('[role="dialog"]');
  assert.ok(dialog, 'la fenêtre s’ouvre');
  assert.equal(view.router.state.location.pathname, '/admin/site');
  await click(button(dialog, 'Rester sur la page'));
  assert.equal(document.querySelector('[role="dialog"]'), null);
  assert.equal(view.router.state.location.pathname, '/admin/site');

  await click(view.container.querySelector('a'));
  await click(button(document.querySelector('[role="dialog"]'), 'Quitter sans publier'));
  assert.equal(view.router.state.location.pathname, '/actus');
  await view.unmount();
});

test('useUnsavedGuard : release() avant navigate() → aucune fenêtre ; sans release() → fenêtre', async () => {
  const released = await mountRouter(true);
  await click(button(released.container, 'Publier et partir'));
  assert.equal(document.querySelector('[role="dialog"]'), null);
  assert.equal(released.router.state.location.pathname, '/actus');
  await released.unmount();

  const guarded = await mountRouter(true);
  await click(button(guarded.container, 'Partir'));
  assert.ok(document.querySelector('[role="dialog"]'));
  assert.equal(guarded.router.state.location.pathname, '/admin/site');
  await guarded.unmount();
});

test('useUnsavedGuard : Retour du navigateur bloqué aussi', async () => {
  const router = createMemoryRouter([
    { path: '/actus', element: h('p', null, 'Page Actus') },
    { path: '/admin/site', element: h(Editor, { dirty: true }) },
  ], { initialEntries: ['/actus', '/admin/site'], initialIndex: 1 });
  const view = await mount(h(RouterProvider, { router }));
  await act(async () => { router.navigate(-1); });
  assert.ok(document.querySelector('[role="dialog"]'));
  assert.equal(router.state.location.pathname, '/admin/site');
  await click(button(document.querySelector('[role="dialog"]'), 'Quitter sans publier'));
  assert.equal(router.state.location.pathname, '/actus');
  await view.unmount();
});

test('useUnsavedGuard : changer seulement d’ancre ne bloque pas', async () => {
  const view = await mountRouter(true);
  await click(button(view.container, 'Ancre'));
  assert.equal(document.querySelector('[role="dialog"]'), null);
  assert.equal(view.router.state.location.hash, '#panneau-home');
  await view.unmount();
});

test('useUnsavedGuard : beforeunload retenu seulement tant que c’est modifié', async () => {
  const fire = () => {
    const event = new window.Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const view = await mountRouter(true);
  assert.equal(fire(), true);
  await view.unmount();
  const clean = await mountRouter(false);
  assert.equal(fire(), false);
  await clean.unmount();
});

// ── Erreurs au champ ────────────────────────────────────────────────────────

const group = (key) => CLUB_CONFIG_GROUPS.find((g) => g.key === key);

test('validateClubConfigGroup : fieldErrors au chemin du champ, messages en français', () => {
  const pricing = validateClubConfigGroup(group('pricing'), {
    lessons: [{ name: 'Loisir', subtitle: '', frequency: '', price: '150 €', audience: '' }],
  });
  assert.equal(pricing.valid, false);
  assert.equal(pricing.fieldErrors['lessons.0.price'], 'Chiffres seulement. Exemple : 250');
  assert.ok(pricing.errors.some((e) => e.includes('« Prix »')), 'le résumé global reste');

  const partners = validateClubConfigGroup(group('partners'), { partners: [{ logo: '', name: 'Gorostis', url: 'pas une url' }] });
  assert.equal(partners.valid, false);
  assert.equal(partners.fieldErrors['partners.0.logo'], 'Ce champ est obligatoire.');
  assert.match(partners.fieldErrors['partners.0.url'], /^Cette valeur n’est pas une adresse web valide/);
});

// ── useGroupEditor ──────────────────────────────────────────────────────────

test('countChanges : champs et entrées qui diffèrent, montants comparés comme texte, fichiers en attente', () => {
  const persisted = { title: 'A', lessons: [{ name: 'Loisir', price: 150 }, { name: 'Compétition', price: 240 }] };
  assert.equal(countChanges(persisted, persisted, {}), 0);
  assert.equal(countChanges({ ...persisted, lessons: [{ name: 'Loisir', price: '150' }, persisted.lessons[1]] }, persisted, {}), 0);
  assert.equal(countChanges({ title: 'B', lessons: [{ name: 'Loisir', price: '155' }, { name: 'Compét', price: '245' }] }, persisted, {}), 4);
  assert.equal(countChanges({ ...persisted, lessons: [...persisted.lessons, { name: '', price: '' }] }, persisted, {}), 1, 'entrée ajoutée');
  assert.equal(countChanges(persisted, persisted, { 'partners.0.logo': {} }), 1);
  // Liste sans ordre (partenaires) : un déplacement n'est pas une modification.
  const partners = { partners: [{ logo: 'a.png', name: 'A' }, { logo: 'b.png', name: 'B' }] };
  const unordered = new Set(['partners']);
  assert.equal(countChanges({ partners: [...partners.partners].reverse() }, partners, {}, unordered), 0);
  assert.equal(countChanges({ partners: [{ logo: '', name: '' }, ...partners.partners] }, partners, {}, unordered), 1, 'ajout en tête');
  assert.equal(countChanges({ partners: [partners.partners[1], { logo: 'a.png', name: 'A2' }] }, partners, {}, unordered), 1);
  assert.equal(countChanges({ partners: [partners.partners[1]] }, partners, {}, unordered), 1, 'retrait');
  assert.equal(countChanges({ partners: [...partners.partners].reverse() }, partners, {}), 4, 'liste ordonnée : position comptée');
});

function EditorProbe({ onReady, group, initial }) {
  onReady(useGroupEditor({ group, initial, clubId: 'club-1', onSaved() {} }));
  return null;
}

test('useGroupEditor : après un échec, corriger un champ ne retire que son erreur', async () => {
  let editor;
  const pricing = group('pricing');
  const initial = groupValueFromConfig(pricing, parseClubConfig({ pricing: { lessons: [{ name: 'Loisir' }, { name: 'Compétition' }] } }));
  const view = await mount(h(EditorProbe, { onReady: (e) => { editor = e; }, group: pricing, initial }));
  const list = pricing.items.find((i) => i.key === 'lessons');
  const setPrice = (index, price) => act(async () => {
    editor.setEntries(list, editor.entriesOf(list).map((e, i) => (i === index ? { ...e, price } : e)));
  });

  await setPrice(0, 'abc');
  await setPrice(1, 'def');
  assert.deepEqual(editor.fieldErrors, {}, 'pas d’erreur avant la première publication');
  assert.equal(editor.changeCount, 2);
  await act(async () => { await editor.handleSave(); });
  assert.deepEqual(Object.keys(editor.fieldErrors).sort(), ['lessons.0.price', 'lessons.1.price']);
  assert.equal(editor.errors.length, 2);

  await setPrice(0, '155');
  assert.deepEqual(Object.keys(editor.fieldErrors), ['lessons.1.price']);
  assert.equal(editor.errors.length, 1);
  await setPrice(1, '245');
  assert.deepEqual(editor.fieldErrors, {});
  assert.deepEqual(editor.errors, []);
  await view.unmount();
});

// ── Erreur de rendu ─────────────────────────────────────────────────────────

test('errorElement : message sobre, recharger ou revenir à l’accueil, jamais la pile', async () => {
  const errors = [];
  const original = console.error;
  console.error = (...args) => errors.push(args);
  try {
    function Boom() { throw new Error('Rendu cassé'); }
    const router = createMemoryRouter([{ path: '*', element: h(Boom), errorElement: h(RouteErrorPage) }], { initialEntries: ['/admin/site'] });
    const view = await mount(h(RouterProvider, { router }));
    assert.match(view.container.textContent, /Une erreur est survenue/);
    assert.ok(button(view.container, 'Recharger la page'));
    assert.equal(view.container.querySelector('a').getAttribute('href'), '/');
    assert.doesNotMatch(view.container.textContent, /Rendu cassé|at Boom/);
    assert.ok(errors.some((args) => args.some((a) => a instanceof Error && a.message === 'Rendu cassé')), 'erreur gardée en console');
    await view.unmount();
  } finally {
    console.error = original;
  }
});
