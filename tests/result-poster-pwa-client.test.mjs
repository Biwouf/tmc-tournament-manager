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
const { createElement: h, act } = req('react'); const { createRoot } = req('react-dom/client');
const { MemoryRouter } = req('react-router-dom');

// Lib des visuels réduite à ses effets observables : rendus et partages.
const renders = []; const shares = []; const lineQueries = [];
let shareOutcome = 'shared';
const brand = { clubName: 'Club', config: { brand: {} }, partners: [{ name: 'A' }, { name: 'B' }] };
const posterLib = {
  usePosterBrand: () => ({ data: brand, isError: false, refetch: async () => ({ data: brand }) }),
  posterReady: r => r.score_club !== null && r.score_club + r.score_adverse === 3,
  defaultPosterModel: r => r.photo_urls.length ? 'photo' : 'details',
  posterFileName: (r, model, format = 'feed') => `resultat-${r.id}-${model}-${format}.png`,
  posterInput: (source, _brand, model, photo, seed, format = 'feed') => ({ id: source.rencontre.id, model, photo, seed, format, lines: source.lines.length }),
  renderPosterFile: async (input, name) => { renders.push(input); return { file: { name }, url: `blob:${name}` }; },
  savePosters: async files => { shares.push(files.map(f => f.name)); return shareOutcome; },
};
const query = { select: () => query, eq: () => query, in: (_column, ids) => { lineQueries.push(ids); return Promise.resolve({ data: ids.map(id => ({ rencontre_id: id })), error: null }); } };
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
const pwa = new URL('../pwa/src/components/', import.meta.url).pathname;
const List = load(`${pwa}matchesEquipes/MatchEquipeList.tsx`).default;
const DayResultsShare = load(`${pwa}matchesEquipes/DayResultsShare.tsx`).default;
const TeamResultPoster = load(`${pwa}teamMatches/TeamResultPoster.tsx`).default;
const settle = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0)); });
const click = target => act(async () => target.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
const button = text => [...document.querySelectorAll('button')].find(b => b.textContent.includes(text));
const status = () => document.querySelector('[role=status]')?.textContent;

const comp = { id: 'comp', nom: 'Interclubs', genre: 'hommes', categorie: 'seniors', format: '2S1D' };
const item = (id, date, score, photos = []) => ({
  comp, isLive: false, equipe: { id: 'e', numero: 1 }, etape: { phase: 'poule', numero_journee: 1 },
  rencontre: { id, club_adverse: `Adv ${id}`, date_heure: date, domicile: true, wo: false, score_club: score, score_adverse: score === null ? null : 3 - score, photo_urls: photos },
});
const sunday = '2026-11-29T09:00:00Z';
const items = [item('a', sunday, 2, ['https://example.test/p1.jpg', 'https://example.test/p2.jpg']), item('b', sunday, 1), item('partial', sunday, null), item('old', '2026-11-22T09:00:00Z', null)];
// Même câblage que MatchesEquipesPage.
const dayAction = (dayItems, label) => {
  label = 'Dimanche 29 novembre';
  const ready = dayItems.filter(x => posterLib.posterReady(x.rencontre));
  return ready.length ? h(DayResultsShare, { items: ready, dayLabel: label }) : null;
};
const mount = async element => { const root = createRoot(document.getElementById('root')); await act(async () => root.render(element)); await settle(); return root; };

test('List: no selection mode, one share button per day with finished rencontres, rows stay links', async () => {
  const root = await mount(h(MemoryRouter, null, h(List, { items, state: 'past', dayAction })));
  try {
    assert.equal(document.querySelectorAll('input[type=checkbox]').length, 0);
    assert.equal(document.querySelectorAll('a').length, 4);
    // Le 22 novembre n'a aucune rencontre terminée : pas de bouton.
    assert.deepEqual([...document.querySelectorAll('button')].map(b => b.textContent), ['Partager les 2 résultats']);
    renders.length = 0;
    await click(button('Partager les 2 résultats'));
    await settle();
    assert.deepEqual(lineQueries.at(-1).sort(), ['a', 'b']);
    // Story et modèle photo par défaut ; sans photo, le détail des matchs.
    assert.deepEqual(renders.map(r => `${r.id}-${r.model}-${r.format}`).sort(), ['a-photo-story', 'b-details-story']);
    assert.equal(document.querySelectorAll('dialog img').length, 2);
    // Titre court : le jour seul, jamais caché par le bouton Fermer.
    assert.equal(document.querySelector('dialog h2').textContent, 'Dimanche 29 novembre');
    // Plusieurs photos : on change celle d'une rencontre sans refaire les autres.
    const before = renders.length;
    await click(button('Autre photo (1/2)'));
    await settle();
    assert.equal(renders.length, before + 1);
    assert.deepEqual([renders.at(-1).id, renders.at(-1).photo], ['a', 'https://example.test/p2.jpg']);
    assert.ok(button('Autre photo (2/2)'));
    await click(button('Fil'));
    await settle();
    assert.deepEqual(renders.slice(-2).map(r => r.format), ['feed', 'feed']);
    // La photo choisie est gardée au changement de format.
    assert.ok(renders.slice(-2).some(r => r.photo === 'https://example.test/p2.jpg'));
    await click(button('Détail des matchs'));
    await settle();
    assert.deepEqual(renders.slice(-3).map(r => `${r.id}-${r.model}`).sort(), ['a-details', 'a-photo', 'b-details']);
    await click(button('Partager les 3 visuels'));
    assert.deepEqual(shares.at(-1).sort(), ['resultat-a-details-feed.png', 'resultat-a-photo-feed.png', 'resultat-b-details-feed.png']);
    assert.equal(status(), 'Visuels partagés.');
  } finally { await act(async () => root.unmount()); }
});

test('Rencontre: preview rendered at once (no “Générer”), Story/Fil, other draw, “Partager” confirms the share', async () => {
  renders.length = 0;
  const source = { ...items[0], competition: comp, lines: [] };
  const root = await mount(h(TeamResultPoster, { source }));
  try {
    assert.equal(button('Générer'), undefined);
    assert.equal(renders.length, 1);
    assert.deepEqual([renders[0].model, renders[0].format], ['photo', 'story']);
    assert.ok(document.querySelector('img').alt.includes('2–1'));
    await click(button('Fil'));
    await settle();
    assert.equal(renders.at(-1).format, 'feed');
    await click(button('Voir le détail des matchs'));
    await settle();
    assert.equal(renders.at(-1).model, 'details');
    const seed = renders.at(-1).seed;
    await click(button('Autre tirage'));
    await settle();
    assert.notEqual(renders.at(-1).seed, seed);
    shareOutcome = 'shared';
    await click(button('Partager'));
    assert.deepEqual(shares.at(-1), ['resultat-a-details-feed.png']);
    assert.equal(status(), 'Visuel partagé.');
  } finally { await act(async () => root.unmount()); }
});
