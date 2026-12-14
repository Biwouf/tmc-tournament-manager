// Photos des joueurs dans la story « Prochaines rencontres » avec la compo (modèle Classique) :
// calcul de `photoUrl` depuis `team_compo_get` + URLs signées, et rendu comparé par le journal des
// appels de dessin du canvas (pas les pixels, qui varient entre GPU et CPU dans Chrome).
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

const { toStoryPlayers, lineupAvatarPaths, playerPhotoUrls } = load(resolve(project, 'src/components/rencontresAnimation/storyCompo.ts'));
const { buildRencontresTimeline } = load(resolve(project, 'shared/videoTemplates/rencontres-classique/timeline.ts'));

const lp = (prenom, nom, classement, avatar_path = null, extra = {}) => ({
  id: `p-${prenom}`, user_id: avatar_path ? `u-${prenom}` : null, is_guest: false, prenom, nom, initials: '', classement,
  is_captain: false, is_me: false, sex: 'male', avatar_path, tone: 1, ...extra,
});

test('photoUrl: set from the signed URL, absent when the RPC gives null or Storage refuses to sign', () => {
  const players = [
    lp('Ana', 'DURAND', '15/3', 'u1/v1'),            // photo visible et signée
    lp('Léa', 'MARTIN', '30/1', null),               // avatar_readable refusé (mineur, hors club) : null
    lp('Zoé', 'PETIT', '30', 'u3/v3'),               // chemin reçu, signature refusée par Storage
    lp('Max', '', null, undefined, { is_guest: true }), // invité : pas de champ
  ];
  const signed = new Map([['u1/v1', 'https://s.test/u1/v1-512?token=a']]);
  const out = toStoryPlayers(players, signed);
  assert.deepEqual(out, [
    { firstName: 'Ana', lastName: 'DURAND', ranking: '15/3', isCaptain: false, photoUrl: 'https://s.test/u1/v1-512?token=a' },
    { firstName: 'Léa', lastName: 'MARTIN', ranking: '30/1', isCaptain: false },
    { firstName: 'Zoé', lastName: 'PETIT', ranking: '30', isCaptain: false },
    { firstName: 'Max', lastName: '', ranking: null, isCaptain: false },
  ]);
  assert.ok(out.slice(1).every((p) => !('photoUrl' in p)), 'no photoUrl key without a photo');
  assert.deepEqual(toStoryPlayers(players, new Map()).filter((p) => p.photoUrl), [], 'signing failed: silhouettes only');
});

test('Paths to sign and URLs to decode: no duplicate when a player is in several matches', () => {
  const a = [lp('Ana', 'D', '15', 'u1/v1'), lp('Léa', 'M', '30', null)];
  const b = [lp('Ana', 'D', '15', 'u1/v1'), lp('Zoé', 'P', '30', 'u3/v3')];
  assert.deepEqual(lineupAvatarPaths([a, b]), ['u1/v1', 'u3/v3']);
  assert.deepEqual(lineupAvatarPaths([[lp('Léa', 'M', '30', null)]]), []);
  const signed = new Map([['u1/v1', 'U1'], ['u3/v3', 'U3']]);
  assert.deepEqual(playerPhotoUrls([{ compo: toStoryPlayers(a, signed) }, { compo: toStoryPlayers(b, signed) }, {}]), ['U1', 'U3']);
});

test('Timeline: the photo URL follows the player after the ranking sort, no key without photo', () => {
  const m = { id: '1', competitionName: 'C', gender: 'hommes', ageCategory: 'seniors', teamNumber: 1, opponent: 'A TC 1', location: 'home', date: '2026-11-29', time: '09:00',
    compo: [{ firstName: 'Léa', lastName: 'M', ranking: '30/1', isCaptain: false }, { firstName: 'Ana', lastName: 'D', ranking: '15/3', isCaptain: true, photoUrl: 'U1' }] };
  assert.deepEqual(buildRencontresTimeline([m], { compo: true }).lineups[0].m.players, [
    { first: 'Ana', last: 'D', rank: '15/3', captain: true, photo: 'U1' },
    { first: 'Léa', last: 'M', rank: '30/1', captain: false },
  ]);
});

/* ---------- Journal des appels de dessin ---------- */
const r6 = (v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v);
let log = [];
const states = new Set();
const resetStates = () => states.forEach((st) => Object.assign(st, { font: '10px sans-serif', globalAlpha: 1 }));
/** Contexte 2D qui consigne chaque appel et chaque affectation dans `log` (préfixe : calque). */
function recorder(layer, canvas) {
  const arg = (v) => (v && typeof v === 'object' ? v.__tag ?? '[obj]' : r6(v));
  const tag = (o, name) => Object.assign(o, { __tag: name });
  const gradient = (kind, a) => {
    const id = `${kind}(${a.map(r6)})`;
    log.push([layer, kind, ...a.map(r6)]);
    return tag({ addColorStop: (o, c) => log.push([layer, 'stop', id, r6(o), c]) }, id);
  };
  const state = { font: '10px sans-serif', globalAlpha: 1 };
  states.add(state);
  const target = {
    canvas,
    measureText: (t) => ({ width: String(t).length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2, fontBoundingBoxAscent: 9, fontBoundingBoxDescent: 3 }),
    createLinearGradient: (...a) => gradient('linear', a),
    createRadialGradient: (...a) => gradient('radial', a),
    createPattern: (img, rep) => tag({ setTransform: (m) => log.push([layer, 'patternTransform', m]) }, `pattern(${arg(img)},${rep})`),
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
  };
  return new Proxy(target, {
    get(t, k) {
      if (k in t) return t[k];
      if (k in state) return state[k];
      return (...a) => { log.push([layer, k, ...a.map(arg)]); };
    },
    set(t, k, v) { state[k] = v; log.push([layer, '=', k, arg(v)]); return true; },
  });
}
globalThis.Path2D ??= class { constructor(d) { this.__tag = `path(${d?.length ?? 0})`; } };
let canvases = 0;
globalThis.OffscreenCanvas = class {
  constructor(w, h) { this.width = w; this.height = h; this.__tag = `canvas${canvases++}`; }
  getContext() { return (this.ctx ??= recorder(this.__tag, this)); }
};

const { renderRencontresFrame } = load(resolve(project, 'shared/videoTemplates/rencontres-classique/renderFrame.ts'));
const { animationPalette } = load(resolve(project, 'shared/videoTemplates/_kit/palette.ts'));
const pal = animationPalette('#e51828');
const texts = { kicker: 'TENNIS CLUB', title: 'Prochaines rencontres', homeName: 'CASTEL' };
const bitmap = (name) => ({ width: 512, height: 512, __tag: `bitmap(${name})` });

let id = 0;
const match = (time, opponent, compo) => ({ id: String(++id), competitionName: 'Codep', gender: 'hommes', ageCategory: 'seniors', teamNumber: 1, opponent, location: 'home', date: '2026-11-29', time, compo });
const COMPO = (photo) => [
  { firstName: 'Ana', lastName: 'DURAND', ranking: '15/3', isCaptain: true, ...(photo ? { photoUrl: 'U1' } : {}) },
  { firstName: 'Léa', lastName: 'MARTIN', ranking: '30/1', isCaptain: false },
  { firstName: 'Zoé', lastName: '', ranking: null, isCaptain: false, ...(photo ? { photoUrl: 'U3' } : {}) },
];
const matches = (photo) => [match('09:00', 'MONTBARTIER TENNIS CLUB 1', COMPO(photo)), match('14:00', 'GRISOLLES TC 1', COMPO(photo))];

/** Journal de toutes les images (une tous les 0,25 s) d'une story. */
function journal(ms, compo, images) {
  const tl = buildRencontresTimeline(ms, { compo });
  const assets = { logo: null, logoOnDark: null, partners: [], images };
  const g = recorder('main', { width: 1080, height: 1920 });
  log = [];
  resetStates();
  for (let T = 0; T <= tl.total; T += 0.25) { log.push(['frame', r6(T)]); renderRencontresFrame(g, tl, T, pal, texts, assets); }
  return log;
}
// Grain, calques et métriques de police (`metricsCache`, qui pose `g.font` au premier usage) une
// fois pour toutes, avant les journaux comparés.
journal(matches(false), true, {});
journal(matches(false), false, {});

test('Draw calls: players without photo, or whose photo failed to load, draw exactly the silhouette', () => {
  id = 0; const none = journal(matches(false), true, {});
  id = 0; const failed = journal(matches(true), true, {});
  assert.deepEqual(failed, none);
  assert.ok(!none.some((c) => String(c[2]).startsWith('bitmap(')), 'no bitmap drawn without logo nor photo');
  // sans l'option compo, les photos ne changent rien
  id = 0; const off = journal(matches(false), false, {});
  id = 0; const offPhotos = journal(matches(true), false, { U1: bitmap('U1'), U3: bitmap('U3') });
  assert.deepEqual(offPhotos, off);
});

test('Draw calls: a decoded photo replaces the silhouette on the card and in the recap circle', () => {
  id = 0; const log = journal(matches(true), true, { U1: bitmap('U1'), U3: bitmap('U3') });
  const draws = log.filter((c) => c[1] === 'drawImage' && String(c[2]).startsWith('bitmap('));
  assert.ok(draws.some((c) => c[2] === 'bitmap(U1)') && draws.some((c) => c[2] === 'bitmap(U3)'));
  // cercle du récap : recadrage « cover » fixe, image carrée agrandie sans déformation
  const circles = draws.filter((c) => c.length === 7);
  assert.ok(circles.length > 0, 'recap circle photos drawn');
  for (const [, , , , , w, h] of circles) assert.equal(w, h, 'square photo keeps its ratio');
  // carte joueur, plus large que haute : travelling lent (rectangle source) dans le cadrage de base,
  // qui garde le haut de la photo (visage) : un quart du surplus coupé au-dessus, trois quarts en dessous
  const cards = log.flatMap((c, i) => {
    if (c[1] !== 'drawImage' || !String(c[2]).startsWith('bitmap(') || c.length !== 11) return [];
    const clip = log.slice(0, i).reverse().find((d) => d[1] === 'rect');
    return [[c, clip]];
  });
  assert.ok(cards.length > 0, 'player card photos drawn');
  const IMG = 512, eps = 1e-3;
  let widest = 0;
  for (const [[, , , sx, sy, sw, sh, dx, dy, dw, dh], [, , rx, ry, rw, rh]] of cards) {
    assert.deepEqual([dx, dy, dw, dh], [rx, ry, rw, rh], 'photo fills its zone of the card');
    assert.ok(Math.abs(sw / sh - dw / dh) < eps, 'no distortion');
    const baseH = IMG * dh / dw, baseY = 0.25 * (IMG - baseH);
    assert.ok(sx >= -eps && sx + sw <= IMG + eps, 'inside the image horizontally');
    assert.ok(sy >= baseY - eps && sy + sh <= baseY + baseH + eps, 'inside the top-anchored base framing');
    widest = Math.max(widest, sw);
  }
  assert.ok(widest > IMG * 0.98, 'the travelling starts from the full base framing');
  // une seule des deux photos décodée : l'autre joueur garde sa silhouette, sans planter
  id = 0; const half = journal(matches(true), true, { U1: bitmap('U1') });
  assert.ok(half.some((c) => c[2] === 'bitmap(U1)') && !half.some((c) => c[2] === 'bitmap(U3)'));
});
