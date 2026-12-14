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

const registry = load(resolve(project, 'shared/videoTemplates/registry.ts'));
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
const recapRow = (i, result, scoreClub, scoreOpp, extra = {}) => ({
  id: `r${i}`, date: '2026-12-05', team: `ÉQUIPE ${i}`, teamNo: String(i), cat: 'Seniors H', division: 'Pré-nationale', comp: 'Championnat',
  opp: { name: 'MONTBARTIER', sub: 'TENNIS CLUB 1' }, oppFull: 'MONTBARTIER TENNIS CLUB 1', oppLogo: null, home: i % 2 === 0, scoreClub, scoreOpp, result, wo: false, stage: null, ...extra,
});
const RECAP = [recapRow(1, 'V', 4, 2, { oppLogo: 'https://x.test/logo.png' }), recapRow(2, 'N', 3, 3), recapRow(3, 'D', 1, 3)];
const PROGRAMME = [{ heure: '18:00', type_tournoi: '30/1 SM Senior', j1_prenom: 'Jean', j1_nom: 'A', j1_classement: '30/1', j1_club: 'TC', j2_prenom: 'Luc', j2_nom: 'B', j2_classement: '30/1', j2_club: 'AS' }];

test('Registry: unique ids, defaults are live, the four rencontres templates offered to everyone', () => {
  const all = [...registry.listTemplates('tournoi', { superAdmin: true }), ...registry.listTemplates('rencontres', { superAdmin: true })];
  assert.equal(new Set(all.map((t) => t.id)).size, all.length);
  assert.deepEqual(registry.listTemplates('rencontres', { superAdmin: true }).map((t) => t.id),
    ['rencontres-classique', 'rencontres-affiche', 'rencontres-court', 'rencontres-broadcast']);
  assert.deepEqual(registry.listTemplates('rencontres').map((t) => t.id),
    ['rencontres-classique', 'rencontres-affiche', 'rencontres-court', 'rencontres-broadcast']);
  for (const d of ['tournoi', 'rencontres']) assert.equal(registry.templateById(registry.DEFAULT_TEMPLATE[d]).status, 'live');
});

test('Registry: weekend recap catalogue in preview (super-admin only), default is one of them', () => {
  const ids = registry.listTemplates('recap', { superAdmin: true }).map((t) => t.id);
  assert.deepEqual(ids, ['recap-affiche', 'recap-court', 'recap-broadcast', 'recap-tableau']);
  assert.deepEqual(registry.listTemplates('recap'), [], 'hidden from club admins while in preview');
  assert.ok(ids.includes(registry.DEFAULT_TEMPLATE.recap));
  assert.equal(registry.defaultTemplateFor('recap', 'recap-court', { superAdmin: true }), 'recap-court');
  assert.equal(registry.defaultTemplateFor('recap', 'rencontres-court', { superAdmin: true }), registry.DEFAULT_TEMPLATE.recap);
  const all = [...registry.listTemplates('tournoi', { superAdmin: true }), ...registry.listTemplates('rencontres', { superAdmin: true }), ...registry.listTemplates('recap', { superAdmin: true })];
  assert.equal(new Set(all.map((t) => t.id)).size, all.length);
});

test('Recap templates: image catalogue (feed 1080 × 1350 and story), still = poster frame of each page', () => {
  for (const t of registry.listTemplates('recap', { superAdmin: true })) {
    assert.deepEqual(t.formats, ['feed', 'story'], t.id);
    assert.equal(typeof t.buildStills, 'function', t.id);
    for (const [format, H] of [['feed', 1350], ['story', 1920]]) {
      const stills = t.buildStills({ rows: RECAP }, { format, compo: false, partners: 2 });
      assert.equal(stills.length, 1, t.id);
      assert.deepEqual([stills[0].W, stills[0].H], [1080, H], t.id);
      assert.ok(t.posterTime(stills[0]) <= stills[0].total, t.id);
    }
  }
});

test('Club default: saved id kept when offered, otherwise the subject default', () => {
  assert.equal(registry.defaultTemplateFor('rencontres', undefined), 'rencontres-classique');
  assert.equal(registry.defaultTemplateFor('rencontres', 'inconnu'), 'rencontres-classique');
  assert.equal(registry.defaultTemplateFor('rencontres', 'tournoi-classique'), 'rencontres-classique', 'another subject');
  assert.equal(registry.defaultTemplateFor('rencontres', 'rencontres-affiche'), 'rencontres-affiche');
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
  for (const [domain, input] of [['tournoi', { matches: PROGRAMME, homeClub: 'TC' }], ['rencontres', { matches: RENCONTRES }], ['recap', { rows: RECAP }]]) {
    for (const t of registry.listTemplates(domain, { superAdmin: true })) {
      assert.ok(t.formats.length > 0, t.id);
      for (const format of t.formats) {
        const tl = t.buildTimeline(input, { format, compo: false, partners: 3 });
        assert.equal(tl.W, 1080, t.id);
        assert.equal(tl.H, format === 'story' ? 1920 : format === 'feed' ? 1350 : 1080, t.id);
        assert.ok(tl.total > 5 && tl.total < 60, `${t.id} lasts ${tl.total}`);
        const p = t.posterTime(tl);
        assert.ok(p >= 0 && p <= tl.total, `${t.id} poster ${p} / ${tl.total}`);
      }
      const parts = t.buildStoryParts(input, 30, { format: 'story', compo: false, partners: 3 });
      assert.ok(parts.length >= 1 && parts.every((x) => x.total <= 30), t.id);
    }
  }
});

// Brief « visuels d'annonce » (14/12/2026) : l'image fixe d'une story de rencontres (vignette, image
// story du BO et de l'app) montre le programme, jamais le seul écran de fin.
test('Rencontres still frame shows the programme: the recap, or the only rencontre screen', () => {
  const one = [RENCONTRES[0]];
  for (const t of registry.listTemplates('rencontres', { superAdmin: true })) {
    for (const [label, matches] of [['one', one], ['all', RENCONTRES]]) {
      for (const compo of [false, true]) {
        const tl = t.buildTimeline({ matches: compo ? matches.map((m) => ({ ...m, compo: [] })) : matches }, { format: 'story', compo, partners: 3 });
        const p = t.posterTime(tl);
        const recap = tl.recap ? [tl.recap.s ?? tl.recap.start, tl.recap.e ?? tl.recap.end] : null;
        const outroStart = tl.outro?.s ?? tl.end;
        assert.ok(p < outroStart, `${t.id} ${label} compo=${compo}: ${p} is on the end screen (${outroStart})`);
        if (recap) assert.ok(p > recap[0] && p < recap[1], `${t.id} ${label}: ${p} outside the recap ${recap}`);
      }
    }
  }
});
