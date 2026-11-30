import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
dom.window.HTMLDialogElement.prototype.close = function () { this.open = false; };
const req = createRequire(new URL('../pwa/package.json', import.meta.url));
const { createElement: h, act, useState } = req('react'); const { createRoot } = req('react-dom/client');
const { MemoryRouter } = req('react-router-dom');

// Lib des visuels réduite à ses effets observables : rendu et enregistrement.
const renders = []; const saves = []; const lineQueries = [];
const brand = { clubName: 'Club', config: { brand: {} }, partners: [] };
const spec = { simples: 2, doubles: 1, doublePoints: 1 };
const posterLib = {
  usePosterBrand: () => ({ data: brand, refetch: async () => ({ data: brand }) }),
  posterReady: r => r.score_club !== null && r.score_club + r.score_adverse === spec.simples + spec.doubles,
  defaultPosterModel: r => r.photo_urls.length ? 'photo' : 'details',
  posterFileName: (r, model) => `resultat-${r.id}-${model}.png`,
  posterInput: (source, _brand, model, photo) => ({ id: source.rencontre.id, model, photo, lines: source.lines.length }),
  renderPosterFile: async (input, name) => { renders.push(input); return { file: { name }, url: `blob:${input.id}` }; },
  savePosters: async files => { saves.push(files.map(f => f.name)); return 'shared'; },
};
const query = { select: () => query, eq: () => query, in: async (_column, ids) => { lineQueries.push(ids); return { data: ids.map(id => ({ rencontre_id: id })), error: null }; } };
const mocks = {
  '/lib/resultPosters.ts': posterLib,
  '/lib/supabase.ts': { supabase: { from: () => query } },
  '/contexts/ClubContext.tsx': { useClub: () => ({ club: { name: 'Club' }, clubId: 'c' }) },
};
const modules = new Map();
function load(file) {
  for (const [suffix, value] of Object.entries(mocks)) if (file.endsWith(suffix)) return value;
  if (file.endsWith('.css')) return {};
  if (modules.has(file)) return modules.get(file).exports;
  const module = { exports: {} }; modules.set(file, module);
  const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const require = name => { if (!name.startsWith('.')) return req(name); const path = resolve(dirname(file), name); return load([path, `${path}.ts`, `${path}.tsx`].find(existsSync)); };
  vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(require, module, module.exports);
  return module.exports;
}
const src = new URL('../pwa/src/components/matchesEquipes/', import.meta.url).pathname;
const Batch = load(`${src}ResultPosterBatch.tsx`).default;
const List = load(`${src}MatchEquipeList.tsx`).default;
const settle = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });
const click = target => act(async () => target.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
const button = text => [...document.querySelectorAll('button')].find(b => b.textContent.includes(text));

const comp = { id: 'comp', nom: 'Interclubs', genre: 'hommes', categorie: 'seniors', format: '2S1D' };
const item = (id, score, photos = []) => ({
  comp, isLive: false, equipe: { id: 'e', numero: 1 }, etape: { phase: 'poule', numero_journee: 1 },
  rencontre: { id, club_adverse: `Adv ${id}`, date_heure: '2026-11-22T09:00:00Z', domicile: true, wo: false, score_club: score, score_adverse: score === null ? null : 3 - score, photo_urls: photos },
});
const items = [item('a', 2, ['https://example.test/p.jpg']), item('b', 1), item('partial', null)];

// Même câblage que MatchesEquipesPage : la page garde la sélection et la passe aux deux.
function Page() {
  const [picked, setPicked] = useState(null);
  const selectFor = picked ? x => ({
    checked: picked.has(x.rencontre.id),
    disabled: !posterLib.posterReady(x.rencontre),
    onToggle: () => setPicked(prev => { const next = new Set(prev); if (!next.delete(x.rencontre.id)) next.add(x.rencontre.id); return next; }),
  }) : undefined;
  return h(MemoryRouter, null, h(Batch, { items, picked, onPick: setPicked }), h(List, { items, state: 'past', selectFor }));
}

test('Batch: finished rencontres only, one render each, one share for all files', async () => {
  const root = createRoot(document.getElementById('root'));
  try {
    await act(async () => root.render(h(Page)));
    // Hors sélection : des liens vers les fiches, aucune case.
    assert.equal(document.querySelectorAll('input[type=checkbox]').length, 0);
    assert.equal(document.querySelectorAll('a').length, 3);
    await click(button('Visuels de résultat'));
    const boxes = [...document.querySelectorAll('input[type=checkbox]')];
    assert.equal(boxes.length, 3);
    assert.equal(document.querySelectorAll('a').length, 0);
    // La rencontre au score partiel n'est pas sélectionnable.
    assert.deepEqual(boxes.map(b => b.disabled).sort(), [false, false, true]);
    assert.equal(button('Choisissez des rencontres').disabled, true);
    await click(button('Tout cocher'));
    assert.equal(document.querySelectorAll('input[type=checkbox]:checked').length, 2);
    await click(button('Générer 2 visuels'));
    await settle();
    assert.deepEqual(lineQueries.at(-1).sort(), ['a', 'b']);
    assert.deepEqual(renders.map(r => [r.id, r.model, r.photo, r.lines]).sort(), [['a', 'photo', 'https://example.test/p.jpg', 1], ['b', 'details', '', 1]]);
    assert.equal(document.querySelectorAll('dialog img').length, 2);
    await click(button('Enregistrer les 2 visuels'));
    assert.deepEqual(saves.at(-1).sort(), ['resultat-a-photo.png', 'resultat-b-details.png']);
    assert.ok(document.body.textContent.includes('Visuels partagés.'));
    // Fermer après l'enregistrement quitte aussi la sélection.
    await click(document.querySelector('dialog button[aria-label="Fermer"]'));
    assert.equal(document.querySelectorAll('input[type=checkbox]').length, 0);
    assert.ok(button('Visuels de résultat'));
  } finally { await act(async () => root.unmount()); }
});

test('Batch: with a photo the admin chooses Esprit d’équipe, détaillés or both; without a photo, détaillés', async () => {
  const root = createRoot(document.getElementById('root'));
  try {
    renders.length = 0;
    await act(async () => root.render(h(Page)));
    await click(button('Visuels de résultat'));
    await click(button('Tout cocher'));
    // Esprit d'équipe seul (défaut) : la rencontre sans photo garde son visuel détaillé.
    assert.ok(document.body.textContent.includes('Sans photo'));
    await click(button('Résultats détaillés'));
    await click(button('Générer 3 visuels'));
    await settle();
    assert.deepEqual(renders.map(r => `${r.id}-${r.model}`).sort(), ['a-details', 'a-photo', 'b-details']);
    await click(document.querySelector('dialog button[aria-label="Fermer"]'));
    // Détaillés seul : un visuel par rencontre, plus aucun Esprit d'équipe.
    renders.length = 0;
    await click(button('Esprit d’équipe'));
    await click(button('Générer 2 visuels'));
    await settle();
    assert.deepEqual(renders.map(r => `${r.id}-${r.model}`).sort(), ['a-details', 'b-details']);
    await click(document.querySelector('dialog button[aria-label="Fermer"]'));
    // Aucun modèle : rien à générer.
    await click(button('Résultats détaillés'));
    assert.equal(button('Choisissez un modèle').disabled, true);
  } finally { await act(async () => root.unmount()); }
});
