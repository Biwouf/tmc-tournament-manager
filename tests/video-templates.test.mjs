// Bibliothèque de modèles vidéo (spec VIDEO_TEMPLATES.md) : registre, contrat de chaque modèle,
// défaut du club lu dans `config.videos`. Les modèles importent leurs polices (`?url` de Vite) :
// on les charge en transpilant le TypeScript, polices et CSS neutralisées.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

const project = resolve(import.meta.dirname, '..');
const require = createRequire(resolve(project, 'package.json'));
const ts = require('typescript');
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file).exports;
  const module = { exports: {} };
  cache.set(file, module);
  const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const localRequire = (name) => {
    if (name.startsWith('@fontsource') || name.endsWith('.css')) return { default: '' };
    if (!name.startsWith('.')) return require(name);
    const p = resolve(dirname(file), name);
    return load([p, `${p}.ts`, `${p}.tsx`, resolve(p, 'index.ts')].find((f) => existsSync(f) && !f.endsWith('/') && !existsSync(`${f}/`)) ?? `${p}.ts`);
  };
  vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(localRequire, module, module.exports);
  return module.exports;
}

const registry = load(resolve(project, 'src/videoTemplates/registry.ts'));
const { parseClubConfig } = load(resolve(project, 'src/lib/clubConfig.ts'));

let id = 0;
const r = (date, time, opponent, location = 'home', extra = {}) => ({
  id: String(++id), competitionName: 'Thénégal', gender: 'hommes', ageCategory: 'seniors', teamNumber: 1, opponent, location, date, time, ...extra,
});
const RENCONTRES = [
  r('2026-11-29', '08:00', 'MONTBARTIER TENNIS CLUB 1'),
  r('2026-11-29', '09:00', "VALENCE D'AGEN TENNIS CLUB 4", 'away'),
  r('2026-11-29', '09:30', 'THÉOPOLITAIN LAGARDAIS TENNIS 4', 'home', { opponentLogo: 'https://x.test/logo.png' }),
];
const PROGRAMME = [{ heure: '18:00', type_tournoi: '30/1 SM Senior', j1_prenom: 'Jean', j1_nom: 'A', j1_classement: '30/1', j1_club: 'TC', j2_prenom: 'Luc', j2_nom: 'B', j2_classement: '30/1', j2_club: 'AS' }];

test('Registry: unique ids, defaults are live, preview templates only for the super-admin', () => {
  const all = [...registry.listTemplates('tournoi', { superAdmin: true }), ...registry.listTemplates('rencontres', { superAdmin: true })];
  assert.equal(new Set(all.map((t) => t.id)).size, all.length);
  assert.deepEqual(registry.listTemplates('rencontres', { superAdmin: true }).map((t) => t.id),
    ['rencontres-classique', 'rencontres-affiche', 'rencontres-court', 'rencontres-broadcast']);
  assert.deepEqual(registry.listTemplates('rencontres').map((t) => t.id), ['rencontres-classique']);
  for (const d of ['tournoi', 'rencontres']) assert.equal(registry.templateById(registry.DEFAULT_TEMPLATE[d]).status, 'live');
});

test('Club default: saved id kept when offered, otherwise the subject default', () => {
  assert.equal(registry.defaultTemplateFor('rencontres', undefined), 'rencontres-classique');
  assert.equal(registry.defaultTemplateFor('rencontres', 'inconnu'), 'rencontres-classique');
  assert.equal(registry.defaultTemplateFor('rencontres', 'tournoi-classique'), 'rencontres-classique', 'another subject');
  assert.equal(registry.defaultTemplateFor('rencontres', 'rencontres-affiche'), 'rencontres-classique', 'preview hidden from admins');
  assert.equal(registry.defaultTemplateFor('rencontres', 'rencontres-affiche', { superAdmin: true }), 'rencontres-affiche');
  assert.equal(registry.getTemplate('rencontres', 'rencontres-court').id, 'rencontres-court');
  assert.equal(registry.getTemplate('tournoi', 'rencontres-court').id, 'tournoi-classique');
});

test('config.videos: read tolerantly, unknown keys and bad types fall back', () => {
  assert.deepEqual(parseClubConfig({}).videos, { defaults: {} });
  assert.deepEqual(parseClubConfig({ videos: { defaults: { rencontres: 'rencontres-affiche' } } }).videos.defaults, { rencontres: 'rencontres-affiche' });
  assert.deepEqual(parseClubConfig({ videos: { defaults: { rencontres: 42 } } }).videos.defaults, { rencontres: undefined });
  assert.deepEqual(parseClubConfig({ videos: 'oops' }).videos, { defaults: {} });
});

test('Every template honours the contract on real data: size, duration, poster frame, story parts ≤ 30 s', () => {
  for (const [domain, input] of [['tournoi', { matches: PROGRAMME, homeClub: 'TC' }], ['rencontres', { matches: RENCONTRES }]]) {
    for (const t of registry.listTemplates(domain, { superAdmin: true })) {
      assert.ok(t.formats.length > 0, t.id);
      for (const format of t.formats) {
        const tl = t.buildTimeline(input, { format, compo: false, partners: 3 });
        assert.equal(tl.W, 1080, t.id);
        assert.equal(tl.H, format === 'story' ? 1920 : 1080, t.id);
        assert.ok(tl.total > 5 && tl.total < 60, `${t.id} lasts ${tl.total}`);
        const p = t.posterTime(tl);
        assert.ok(p >= 0 && p <= tl.total, `${t.id} poster ${p} / ${tl.total}`);
      }
      const parts = t.buildStoryParts(input, 30, { format: 'story', compo: false, partners: 3 });
      assert.ok(parts.length >= 1 && parts.every((x) => x.total <= 30), t.id);
    }
  }
});
