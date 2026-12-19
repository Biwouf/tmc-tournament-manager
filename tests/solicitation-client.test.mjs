// Brief accueil §2.4 et §2.5 C (commit 8) : une seule sollicitation visible, une entrée par visite,
// bandeau d'installation à partir de la deuxième visite, consigne iOS 26.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<div id="root"></div>', { url: 'https://app-club.feelike.pro/actu', pretendToBeVisual: true });
globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.localStorage = dom.window.localStorage;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const base = resolve(new URL('..', import.meta.url).pathname);
const req = createRequire(resolve(base, 'pwa/package.json'));
const { act, createElement: h } = req('react');
const { createRoot } = req('react-dom/client');

function load(file, cache = new Map()) {
  if (cache.has(file)) return cache.get(file).exports;
  const module = { exports: {} }; cache.set(file, module);
  const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const require = (name) => {
    if (!name.startsWith('.')) return req(name);
    const p = resolve(dirname(file), name);
    return load([p, p + '.ts', p + '.tsx'].find(existsSync), cache);
  };
  vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(require, module, module.exports);
  return module.exports;
}
const logic = load(resolve(base, 'pwa/src/lib/solicitation.ts'));

test('visite : 30 minutes d’inactivité en ouvrent une nouvelle', () => {
  const t = 1_000_000_000;
  assert.deepEqual(logic.nextVisit(null, t), { n: 1, last: t });
  assert.deepEqual(logic.nextVisit({ n: 1, last: t }, t + 29 * 60_000), { n: 1, last: t + 29 * 60_000 });
  assert.deepEqual(logic.nextVisit({ n: 1, last: t }, t + 31 * 60_000), { n: 2, last: t + 31 * 60_000 });
  assert.deepEqual(logic.nextVisit({ n: 'x', last: t }, t), { n: 1, last: t }, 'valeur abîmée');
});

test('priorité : une seule, la plus prioritaire ; une moins prioritaire attend la visite suivante', () => {
  const g = logic.grantedSolicitation;
  assert.equal(g([], null), null);
  assert.equal(g(['install', 'profile', 'alerts'], null), 'profile');
  assert.equal(g(['install', 'interview'], null), 'interview');
  assert.equal(g(['welcome', 'action'], null), 'action');
  assert.equal(g(['install'], 'profile'), null, 'profil déjà montré dans cette visite');
  assert.equal(g(['alerts'], 'alerts'), 'alerts');
  assert.equal(g(['interview'], 'install'), 'interview', 'une plus prioritaire remplace');
  assert.deepEqual(Object.entries(logic.SOLICITATION_PRIORITY).sort((a, b) => a[1] - b[1]).map(([k]) => k),
    ['action', 'interview', 'welcome', 'missions', 'profile', 'alerts', 'install']);
  assert.equal(logic.installAllowed({ n: 1, last: 0 }, false), false);
  assert.equal(logic.installAllowed({ n: 1, last: 0 }, true), true, 'juste après l’activation des alertes');
  assert.equal(logic.installAllowed({ n: 2, last: 0 }, false), true);
});

test('hook : jamais deux sollicitations ensemble ; installation à la deuxième visite ou après activation', async () => {
  localStorage.clear();
  const hook = load(resolve(base, 'pwa/src/hooks/useSolicitationSlot.ts'));
  const Probe = ({ kind, wants }) => (hook.useSolicitationSlot(kind, wants) ? h('p', { 'data-kind': kind }, kind) : null);
  const root = createRoot(document.getElementById('root'));
  const shown = () => [...document.querySelectorAll('[data-kind]')].map((e) => e.dataset.kind);
  const render = (items) => act(async () => root.render(h('div', null, ...items.map(([kind, wants], i) => h(Probe, { key: i, kind, wants })))));
  try {
    // Visite 1 : installation retenue, même seule.
    await render([['install', true]]);
    assert.deepEqual(shown(), []);
    await render([['install', true], ['alerts', true]]);
    assert.deepEqual(shown(), ['alerts']);
    // Les alertes sont refusées (« Plus tard ») : rien d'autre dans cette visite.
    await render([['install', true], ['alerts', false]]);
    assert.deepEqual(shown(), []);
    // Une invitation d'interview passe quand même, seule.
    await render([['install', true], ['interview', true], ['alerts', true]]);
    assert.deepEqual(shown(), ['interview']);
    // Activation des alertes : l'entrée est libérée, l'installation peut suivre dans la même visite.
    await render([['install', true]]);
    await act(async () => hook.releaseSolicitationSlot());
    assert.deepEqual(shown(), ['install']);
    // Deux de même type : la première arrivée seulement.
    await render([['alerts', true], ['alerts', true]]);
    assert.equal(shown().length, 1);
    // Visite 2 (30 min plus tard) : l'installation s'affiche seule.
    await render([]);
    localStorage.setItem('fl:visit', JSON.stringify({ n: 1, last: Date.now() - 31 * 60_000 }));
    await act(async () => document.dispatchEvent(new window.Event('visibilitychange')));
    await render([['install', true]]);
    assert.deepEqual(shown(), ['install']);
    assert.equal(JSON.parse(localStorage.getItem('fl:visit')).n, 2);
  } finally { await act(async () => root.unmount()); }
});

test('installation : consigne iOS 26 (⋯ puis Partager), un seul texte', () => {
  const banner = readFileSync(resolve(base, 'pwa/src/components/install/InstallBanner.tsx'), 'utf8');
  assert.match(banner, /Touchez Partager <ShareIcon \/> \(ou ⋯ puis Partager\), puis « Sur l’écran d’accueil »\./);
  assert.match(banner, /useSolicitationSlot\('install'/);
  for (const [file, kind] of [['components/live/LivePush.tsx', 'alerts'], ['components/interviews/InterviewInvite.tsx', 'interview'], ['components/courses/CoursePushSettings.tsx', 'alerts']])
    assert.match(readFileSync(resolve(base, 'pwa/src', file), 'utf8'), new RegExp(`useSolicitationSlot\\((?:onClose \\? 'action' : )?'${kind}'`), file);
});
