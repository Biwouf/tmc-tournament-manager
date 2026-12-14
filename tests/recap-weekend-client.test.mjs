// Panneau « Récap du week-end » de /medias, monté seul (jsdom) : période par défaut, bilan, rencontres
// écartées, période libre, carrousel et noms de fichiers, carte du type réservée au super-admin.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/medias?type=recap' });
globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = () => ({ matches: true });
const req = createRequire(import.meta.url);
const { createElement: h, act } = req('react'); const { createRoot } = req('react-dom/client');

const role = { role: 'admin', isSuperAdmin: true };
const config = { brand: { name: 'CAC Tennis Club', color: '#c8102e', logo: '', logo_inverse: '' }, partners: [], videos: { defaults: {} } };
const pngs = [];
const mocks = {
  '/lib/supabase.ts': { supabase: { storage: { from: () => ({ getPublicUrl: (p) => ({ data: { publicUrl: `https://cdn.test/${p}` } }) }) } } },
  '/contexts/ClubContext.tsx': { useClub: () => ({ clubId: 'c' }) },
  '/contexts/ClubRoleContext.tsx': { useClubRole: () => role },
  '/hooks/useClubConfig.ts': { useClubConfig: () => ({ config, loading: false }) },
  '/lib/clubConfigWrite.ts': { updateClubConfigKey: () => Promise.resolve({ success: true }) },
  '/videoExport/exportMp4.ts': { ExportCancelled: class extends Error {} },
  '/videoTemplates/stillImage.ts': {
    drawStill: () => {},
    stillPng: (t, tl) => Promise.resolve(`${t.id}:${tl.pages[0].index}`),
    downloadBlobs: (files) => { pngs.push(...files.map((f) => f.name)); return Promise.resolve(); },
  },
  // Moteur vidéo réduit à sa timeline : le rendu et l'encodage sont couverts ailleurs.
  '/videoExport/useVideoExport.ts': {
    useVideoExport: ({ template, input, options }) => {
      const tl = template.buildTimeline(input, options);
      return { tl, storyParts: [tl], palette: { dark: '#000' }, assets: { logo: null, logoOnDark: null, partners: [] }, fontsReady: true, encoderOk: true, exporting: false,
        progress: null, exportError: '', canExport: true, thumbs: { draw: null, timelineOf: (t) => t.buildTimeline(input, options) }, setExportError: () => {}, run: async (f) => f(), encode: async () => new Blob(), download: () => {}, cancel: () => {} };
    },
  },
  '/components/teamMatches/poster/TeamPosterGenerator.tsx': { default: ({ mode }) => h('p', null, `generator:${mode}`) },
  '/pages/ProgrammationImagePage.tsx': { default: () => null },
  '/components/layout/PageHeader.tsx': { default: () => null },
};
const modules = new Map();
function load(file) {
  for (const [suffix, value] of Object.entries(mocks)) if (file.endsWith(suffix)) return value;
  if (file.endsWith('.css') || file.includes('@fontsource')) return { default: '' };
  if (modules.has(file)) return modules.get(file).exports;
  const module = { exports: {} }; modules.set(file, module);
  const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const require = (name) => {
    if (name.endsWith('.css') || name.startsWith('@fontsource')) return { default: '' };
    if (!name.startsWith('.')) return req(name);
    const path = resolve(dirname(file), name);
    return load([path, `${path}.ts`, `${path}.tsx`, resolve(path, 'index.ts')].find((f) => existsSync(f) && !existsSync(`${f}/`)) ?? `${path}.ts`);
  };
  vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(require, module, module.exports);
  return module.exports;
}
const src = (p) => new URL(`../src/${p}`, import.meta.url).pathname;
const Panel = load(src('components/teamMatches/recap/WeekendRecapPanel.tsx')).default;

let k = 0;
const entry = (day, sc, so, numero = 1, extra = {}) => ({
  competition: { nom: 'Championnat', genre: 'hommes', categorie: 'seniors', format: '4S2D' },
  equipe: { numero, division: 'Pré-nationale' },
  etape: { phase: 'poule', numero_journee: 1, exempt: false },
  state: 'win',
  rencontre: { id: String(++k), club_adverse: `ADVERSAIRE ${k}`, date_heure: new Date(...day).toISOString(), domicile: true, score_club: sc, score_adverse: so, wo: false, opponent_club: null, confirmed_at: null, ...extra },
});
// Week-end dernier par rapport à « maintenant » : dates relatives pour ne pas vieillir.
const now = new Date();
const mondayIndex = (now.getDay() + 6) % 7;
const lastSat = new Date(now.getFullYear(), now.getMonth(), now.getDate() - mondayIndex - 2);
const day = (offset, hour) => [lastSat.getFullYear(), lastSat.getMonth(), lastSat.getDate() + offset, hour];
const text = () => document.getElementById('root').textContent;
const button = (t) => [...document.querySelectorAll('button')].find((n) => n.textContent.includes(t));

test('Panel: last weekend preselected, summary, pending rencontre reported, carousel download names', async () => {
  const entries = [
    ...Array.from({ length: 7 }, (_, i) => entry(day(i % 2, 9 + i), i % 3 ? 4 : 2, i % 3 ? 2 : 4, i + 1)),
    entry(day(1, 18), 3, 3, 8),
    entry(day(1, 19), 2, 1, 9), // score partiel : écarté
    entry(day(-14, 9), 4, 2, 1), // un week-end plus ancien
  ];
  const root = createRoot(document.getElementById('root'));
  try {
    await act(async () => root.render(h(Panel, { entries })));
    const select = document.querySelector('select');
    assert.equal(select.options.length, 3, 'two weekends with results + custom period');
    assert.match(select.options[select.selectedIndex].textContent, /8 rencontres/);
    assert.match(text(), /8 rencontres : 4 victoires · 1 nul · 3 défaites\./);
    assert.match(text(), /1 rencontre de la période n’a pas de résultat définitif/);
    // Sélecteur de modèles (4 en aperçu pour le super-admin), format 4:5 par défaut : 2 images
    assert.ok(button('Affiche') && button('Court') && button('Broadcast TV') && button('Tableau'));
    assert.match(button('Télécharger les').textContent, /les 2 images/);
    await act(async () => button('Télécharger les').click());
    const date = `${lastSat.getFullYear()}-${String(lastSat.getMonth() + 1).padStart(2, '0')}-${String(lastSat.getDate()).padStart(2, '0')}`;
    assert.deepEqual(pngs.splice(0), [`recap-${date}-feed-1.png`, `recap-${date}-feed-2.png`]);
    // Story : 8 lignes tiennent sur une image ; un autre modèle suffixe le fichier
    await act(async () => button('Story 9:16').click());
    await act(async () => button('Court').click());
    assert.match(button('Télécharger l’image').textContent, /l’image \(PNG\)/);
    await act(async () => button('Télécharger l’image').click());
    assert.deepEqual(pngs.splice(0), [`recap-${date}-story-court.png`]);
    assert.ok(button('Publier en story Facebook'));
  } finally { await act(async () => root.unmount()); }
});

test('Panel: custom period shows date inputs; empty period says so', async () => {
  const root = createRoot(document.getElementById('root'));
  try {
    await act(async () => root.render(h(Panel, { entries: [entry(day(0, 9), 4, 2)] })));
    const select = document.querySelector('select');
    await act(async () => { select.value = 'custom'; select.dispatchEvent(new window.Event('change', { bubbles: true })); });
    const inputs = document.querySelectorAll('input[type=date]');
    assert.equal(inputs.length, 2);
    assert.match(text(), /1 rencontre : 1 victoire\./);
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    await act(async () => { setter.call(inputs[0], '2001-01-01'); inputs[0].dispatchEvent(new window.Event('input', { bubbles: true })); });
    await act(async () => { setter.call(inputs[1], '2001-01-02'); inputs[1].dispatchEvent(new window.Event('input', { bubbles: true })); });
    assert.match(text(), /Aucune rencontre terminée sur cette période/);
    assert.equal(button('Télécharger'), undefined);
  } finally { await act(async () => root.unmount()); }
});

test('/medias: the « Récap du week-end » card is offered to the super-admin only while its templates are in preview', async () => {
  const { MemoryRouter } = req('react-router-dom');
  const Page = load(src('pages/MediaGeneratorPage.tsx')).default;
  const root = createRoot(document.getElementById('root'));
  try {
    await act(async () => root.render(h(MemoryRouter, { initialEntries: ['/medias?type=recap'] }, h(Page))));
    assert.ok(button('Récap du week-end'));
    assert.match(text(), /generator:recap/);
    role.isSuperAdmin = false;
    await act(async () => root.render(h(MemoryRouter, { initialEntries: ['/medias?type=recap'] }, h(Page))));
    assert.equal(button('Récap du week-end'), undefined);
    assert.doesNotMatch(text(), /generator:recap/);
  } finally { role.isSuperAdmin = true; await act(async () => root.unmount()); }
});
