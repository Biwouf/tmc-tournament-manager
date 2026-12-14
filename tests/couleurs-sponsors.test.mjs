// Couleurs du club et partenaires dans les modèles vidéo (spec VIDEO_TEMPLATES.md § Couleurs,
// § Partenaires). Chaque modèle est dessiné sous trois palettes contrastées dans un contexte 2D qui
// consigne les couleurs posées (remplissages, traits, ombres, arrêts de dégradé) et les logos :
// aucune couleur vive ne doit venir d'ailleurs que du club (ou de la courte liste sémantique), les
// 10 partenaires doivent tous être visibles, entiers, non recadrés, dans la zone sûre.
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

/* ---------- Contexte 2D enregistreur ---------- */
let colors = [];
let images = [];
function recorder() {
  const state = { font: '10px sans-serif', globalAlpha: 1 };
  const note = (c) => { if (typeof c === 'string') colors.push(c); };
  const gradient = () => ({ addColorStop: (_o, c) => note(c) });
  const target = {
    canvas: { width: 1080, height: 1920 },
    measureText: (t) => ({ width: String(t).length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2, fontBoundingBoxAscent: 9, fontBoundingBoxDescent: 3 }),
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    createPattern: () => ({ setTransform() {} }),
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    drawImage: (img, ...a) => { if (img?.__logo) images.push({ img, a }); },
  };
  return new Proxy(target, {
    get(t, k) {
      if (k in t) return t[k];
      if (k in state) return state[k];
      return () => {};
    },
    set(_t, k, v) {
      state[k] = v;
      if (k === 'fillStyle' || k === 'strokeStyle' || k === 'shadowColor') note(v);
      return true;
    },
  });
}
globalThis.Path2D ??= class {};
globalThis.OffscreenCanvas = class {
  constructor(w, h) { this.width = w; this.height = h; }
  getContext() { return (this.ctx ??= recorder()); }
};

const registry = load(resolve(project, 'shared/videoTemplates/registry.ts'));
const { animationPalette } = load(resolve(project, 'shared/videoTemplates/_kit/palette.ts'));
const cp = load(resolve(project, 'shared/clubPalette.ts'));
const { partnerRows, partnerCells, MAX_VIDEO_PARTNERS } = load(resolve(project, 'shared/videoTemplates/_kit/partners.ts'));
const { SAFE_BOTTOM } = load(resolve(project, 'shared/videoTemplates/_kit/rencontres.ts'));
const { GOLD } = load(resolve(project, 'shared/videoTemplates/_kit/rencontres.ts'));
const { RECAP_SIZE } = load(resolve(project, 'shared/videoTemplates/_kit/recap.ts'));
const { PARTNERS_BOTTOM: TOURNOI_BOTTOM } = load(resolve(project, 'shared/videoTemplates/tournoi-classique/timeline.ts'));

/** Les trois palettes des rendus de contrôle : sombre + or, vive + blanc, claire + sombre. */
const PALETTES = {
  'marine-or': ['#1b2a4a', '#d4a72c'],
  'rouge-blanc': ['#c8102e', '#ffffff'],
  'vert-citron': ['#c5e86c', '#1e5631'],
};
/** Couleurs sémantiques admises : or des phases finales, balle de tennis. */
const ALLOWED = [GOLD, '#f4ff7a', '#d4e82a', '#9fb316'].map((c) => cp.parseColor(c));
/** Teintes codées en dur avant ce lot : elles ne doivent plus apparaître. */
const LEGACY = ['#ffd54a', 'rgba(110,150,210', 'rgba(190,210,255', 'rgba(8,12,20', 'rgba(10,14,22'];

function hsl({ r, g, b }) {
  const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255, d = mx - mn;
  let h = 0;
  if (d) {
    if (mx === r / 255) h = ((g - b) / 255 / d) % 6;
    else if (mx === g / 255) h = (b - r) / 255 / d + 2;
    else h = (r - g) / 255 / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, chroma: d };
}
const hueGap = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
const same = (a, b) => Math.abs(a.r - b.r) <= 2 && Math.abs(a.g - b.g) <= 2 && Math.abs(a.b - b.b) <= 2;

/** Couleurs vives (saturées, visibles) étrangères au club : ni teinte de la principale ni de la secondaire. */
function foreign(list, primary, secondary) {
  const hues = [primary, secondary].map((c) => cp.parseColor(c)).filter((c) => hsl(c).chroma >= 0.1).map((c) => hsl(c).h);
  const bad = new Set();
  for (const css of new Set(list)) {
    const c = cp.parseColor(css);
    if (!c) continue;
    if ((c.a ?? 1) <= 0.02) continue;
    const { h, chroma } = hsl(c);
    if (chroma < 0.12) continue; // neutres (noirs, blancs, gris, encre, papier)
    if (hues.some((x) => hueGap(x, h) <= 10)) continue;
    if (ALLOWED.some((a) => same(a, c))) continue;
    bad.add(css);
  }
  return [...bad];
}

let n = 0;
const r = (date, time, opponent, location = 'home', extra = {}) => ({
  id: String(++n), competitionName: 'Challenge d’hiver Codep', gender: 'hommes', ageCategory: 'seniors', teamNumber: 1, opponent, location, date, time, ...extra,
});
const COMPO = [
  { firstName: 'Ana', lastName: 'DURAND', ranking: '15/3', isCaptain: true },
  { firstName: 'Léa', lastName: 'MARTIN', ranking: '30/1', isCaptain: false },
];
const rencontres = (compo) => [
  r('2026-11-29', '08:00', 'MONTBARTIER TENNIS CLUB 1', 'home', compo ? { compo: COMPO } : {}),
  r('2026-11-29', '09:00', "VALENCE D'AGEN TENNIS CLUB 4", 'away', compo ? { compo: COMPO } : {}),
  r('2026-11-29', '09:30', 'THÉOPOLITAIN LAGARDAIS TENNIS 4', 'home', { stage: 'Demi-finale', ...(compo ? { compo: COMPO } : {}) }),
];
const PROGRAMME = [1, 2, 3, 4].map((i) => ({ heure: `1${i}:00`, type_tournoi: '30/1 SM Senior', j1_prenom: 'Jean', j1_nom: `A${i}`, j1_classement: '30/1', j1_club: 'TC', j2_prenom: 'Luc', j2_nom: `B${i}`, j2_classement: '30/2', j2_club: 'AS' }));
const recapRow = (i, result, home, extra = {}) => ({
  id: `r${i}`, date: '2026-12-06', team: `ÉQUIPE ${i}`, teamNo: String(i), cat: i % 2 ? 'Seniors H' : 'Seniors F', division: 'Pré-nationale',
  comp: 'Championnat d’hiver', opp: { name: 'MONTBARTIER', sub: 'TENNIS CLUB 1' }, oppFull: `MONTBARTIER TENNIS CLUB ${i}`, oppLogo: null,
  home, scoreClub: result === 'V' ? 4 : result === 'N' ? 3 : 2, scoreOpp: result === 'V' ? 2 : result === 'N' ? 3 : 4, result, wo: false, stage: null, ...extra,
});
const RECAP = { rows: [recapRow(1, 'V', true), recapRow(2, 'D', false), recapRow(3, 'N', true, { stage: 'DEMI-FINALE' }), recapRow(4, 'V', false), recapRow(5, 'V', true), recapRow(6, 'D', true)] };
const TEXTS = {
  tournoi: { title: 'Tournoi Open d’hiver', kicker: 'CAC TENNIS CLUB', datePrefix: 'Programme du ', dateLabel: 'mardi 13 octobre' },
  rencontres: { kicker: 'CAC TENNIS CLUB', title: 'Prochaines rencontres', homeName: 'CASTELSARRASIN' },
  recap: { kicker: 'CAC TENNIS CLUB', title: 'RÉSULTATS DU WEEK-END', dateLabel: '5 – 6 DÉCEMBRE' },
};
/** Logos génériques aux formats variés (bandeau, carré, haut). */
const SHAPES = [[400, 100], [200, 200], [300, 150], [160, 220], [500, 120], [240, 240], [360, 180], [120, 200], [420, 140], [220, 220]];
const logos = (k) => SHAPES.slice(0, k).map(([w, h], i) => ({ width: w, height: h, __logo: `logo${i}` }));

/** Toutes les variantes : modèle × format × compo. */
function variants() {
  const out = [];
  for (const domain of ['tournoi', 'rencontres', 'recap']) {
    for (const t of registry.listTemplates(domain, { superAdmin: true })) {
      for (const format of t.formats) {
        for (const compo of t.compo ? [false, true] : [false]) out.push({ domain, t, format, compo });
      }
    }
  }
  return out;
}
const input = (domain, compo) => (domain === 'tournoi' ? { matches: PROGRAMME, homeClub: 'TC' } : domain === 'recap' ? RECAP : { matches: rencontres(compo) });

function draw({ domain, t, format, compo }, pal, partners, times) {
  const tl = t.buildTimeline(input(domain, compo), { format, compo, partners });
  const g = recorder();
  const assets = { logo: null, logoOnDark: null, partners: logos(partners), images: {} };
  colors = [];
  images = [];
  const frames = times(tl);
  const shots = [];
  for (const T of frames) {
    images = [];
    t.render(g, tl, T, pal, TEXTS[domain], assets);
    shots.push({ T, images });
  }
  return { tl, colors, shots };
}
const sweep = (tl) => Array.from({ length: Math.ceil(tl.total / 0.4) + 1 }, (_, i) => Math.min(tl.total, i * 0.4));
const name = (v) => `${v.t.id}/${v.format}${v.compo ? '+compo' : ''}`;

test('Every template paints only club colours (plus neutrals and the semantic gold / ball) under 3 palettes', () => {
  for (const v of variants()) {
    for (const [pn, [primary, secondary]] of Object.entries(PALETTES)) {
      const { colors } = draw(v, animationPalette(primary, secondary), 10, sweep);
      assert.ok(colors.length > 50, `${name(v)} recorded colours`);
      assert.deepEqual(foreign(colors, primary, secondary), [], `${name(v)} · ${pn}: colours foreign to the club`);
      const legacy = colors.filter((c) => LEGACY.some((l) => c.replace(/\s/g, '').toLowerCase().startsWith(l)));
      assert.deepEqual([...new Set(legacy)], [], `${name(v)} · ${pn}: legacy hard-coded tint`);
    }
  }
});

test('The palette follows the club: changing the primary changes what is painted, the secondary is used', () => {
  for (const v of variants()) {
    const a = new Set(draw(v, animationPalette('#1b2a4a', '#d4a72c'), 3, sweep).colors);
    const b = new Set(draw(v, animationPalette('#c5e86c', '#1e5631'), 3, sweep).colors);
    const common = [...a].filter((c) => b.has(c) && hsl(cp.parseColor(c) ?? { r: 0, g: 0, b: 0 }).chroma >= 0.12);
    assert.deepEqual(common.filter((c) => !ALLOWED.some((x) => same(x, cp.parseColor(c)))), [], `${name(v)}: a vivid colour does not depend on the club`);
    // La secondaire (or) apparaît : les accents ne sont plus figés sur la principale.
    const gold = hsl(cp.parseColor('#d4a72c')).h;
    assert.ok([...a].some((c) => { const p = cp.parseColor(c); return p && hsl(p).chroma >= 0.12 && hueGap(hsl(p).h, gold) <= 10 && !same(p, cp.parseColor(GOLD)); }), `${name(v)}: secondary colour never used`);
  }
});

test('Partners: 0 to 10 logos, all visible at the end card, whole, undistorted, uniform plates, in the safe zone', () => {
  for (const v of variants()) {
    for (const k of [0, 1, 4, 5, 6, 7, 10]) {
      const end = (tl) => [tl.total - 0.7];
      const { tl, shots } = draw(v, animationPalette('#c8102e', '#ffffff'), k, end);
      const shown = shots[0].images;
      const ids = new Set(shown.map((s) => s.img.__logo));
      assert.equal(ids.size, k, `${name(v)}: ${k} partners → ${ids.size} drawn at the end card`);
      if (!k) continue;
      for (const { img, a } of shown) {
        assert.equal(a.length, 4, `${name(v)}: logo drawn without a source crop`);
        const [x, y, w, h] = a;
        assert.ok(Math.abs(w / h - img.width / img.height) < 0.01, `${name(v)}: ${img.__logo} distorted`);
        assert.ok(x >= 0 && x + w <= tl.W && y >= 0, `${name(v)}: ${img.__logo} outside the frame`);
        // Zone sûre basse des stories : la marge de 270 px (14 %, recommandation Meta) des modèles
        // Classique (programme et rencontres) ; SAFE_BOTTOM (1540), plus prudent, pour Affiche,
        // Court et Broadcast dont c'est la règle de mise en page.
        // Récap : chaque image porte son bandeau, au-dessus de la zone sûre de son format.
        const classic = v.t.id === 'tournoi-classique' || v.t.id === 'rencontres-classique';
        const bottom = v.domain === 'recap' ? RECAP_SIZE[tl.format].bottom : tl.H !== 1920 ? tl.H : classic ? tl.H - TOURNOI_BOTTOM : SAFE_BOTTOM;
        assert.ok(y + h <= bottom + 0.5, `${name(v)}: ${img.__logo} below the safe zone (${Math.round(y + h)} > ${bottom})`);
      }
    }
  }
});

test('Durations: with 10 partners and the compo, every story part stays at or under 30 s', () => {
  for (const v of variants()) {
    const parts = v.t.buildStoryParts(input(v.domain, v.compo), 30, { format: v.format, compo: v.compo, partners: 10 });
    assert.ok(parts.length >= 1, name(v));
    for (const p of parts) assert.ok(p.total <= 30.0001, `${name(v)} part lasts ${p.total}`);
  }
});

test('partnerRows / partnerCells: one row up to 5, two balanced rows up to 10, uniform, inside, no overlap', () => {
  assert.deepEqual([0, 1, 5, 6, 7, 10, 14].map(partnerRows), [[], [1], [5], [3, 3], [4, 3], [5, 5], [5, 5]]);
  assert.equal(MAX_VIDEO_PARTNERS, 10);
  for (let k = 1; k <= 10; k++) {
    const box = [60, 1300, 960, k > 5 ? 290 : 140];
    const cells = partnerCells(k, ...box, { gap: 12, maxH: 136 });
    assert.equal(cells.length, k);
    assert.equal(new Set(cells.map((c) => `${c.w.toFixed(3)}x${c.h.toFixed(3)}`)).size, 1, `${k}: uniform plates`);
    for (const c of cells) {
      assert.ok(c.x >= box[0] - 1e-6 && c.x + c.w <= box[0] + box[2] + 1e-6 && c.y >= box[1] - 1e-6 && c.y + c.h <= box[1] + box[3] + 1e-6, `${k}: inside`);
    }
    for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) {
      const a = cells[i], b = cells[j];
      assert.ok(a.x + a.w <= b.x + 1e-6 || b.x + b.w <= a.x + 1e-6 || a.y + a.h <= b.y + 1e-6 || b.y + b.h <= a.y + 1e-6, `${k}: overlap ${i}/${j}`);
    }
  }
});

test('clubPalette: text on the primary ≥ 4.5:1, brand-as-text ≥ 4.5:1 on white and on dark, edge cases', () => {
  const samples = ['#c8102e', '#1b2a4a', '#c5e86c', '#ffffff', '#000000', '#ffeb3b', '#00bcd4', '#7a7a7a', '#ff9800', '#e91e63', '#4caf50', '#f5f5dc', '#0d0d0d', '#3f51b5'];
  for (const p of samples) {
    const k = cp.clubPalette({ primary: p });
    assert.ok(cp.contrast(k.onPrimary, k.primary) >= 4.5, `${p}: onPrimary ${k.onPrimary}`);
    assert.ok(cp.contrast(k.primaryInk, '#ffffff') >= 4.5, `${p}: primaryInk ${k.primaryInk}`);
    assert.ok(cp.contrast(k.primaryOnDark, '#141012') >= 4.5, `${p}: primaryOnDark ${k.primaryOnDark}`);
    assert.ok(cp.contrast(k.onAccent, k.accent) >= 4.5, `${p}: onAccent`);
    const pal = animationPalette(p);
    assert.ok(cp.contrast(pal.onPrimary, pal.edge) >= 4.5, `${p}: text on the gradient edge`);
    assert.ok(cp.contrast('#ffffff', pal.dark) >= 7, `${p}: dark`);
  }
  // Pas de secondaire, ou une secondaire presque identique : l'accent retombe sur la principale.
  for (const s of [undefined, '', 'pas une couleur', '#c9112f', '#c8102e']) {
    const k = cp.clubPalette({ primary: '#c8102e', secondary: s });
    assert.equal(k.hasSecondary, false, String(s));
    assert.equal(k.accent, k.primary);
  }
  // Secondaire réelle : retenue, et lisible là où elle sert de texte.
  const k = cp.clubPalette({ primary: '#1b2a4a', secondary: '#d4a72c' });
  assert.equal(k.hasSecondary, true);
  assert.ok(cp.contrast(k.accentOnPrimary, k.primary) >= 4.5);
  assert.ok(cp.contrast(k.accentInk, '#ffffff') >= 4.5);
  // Une secondaire blanche ne devient pas un gris terne en texte sur blanc : la principale prend le relais.
  const w = cp.clubPalette({ primary: '#c8102e', secondary: '#ffffff' });
  assert.ok(cp.deltaE(w.accentInk, w.primaryInk) < 1, w.accentInk);
  // Couleur absente ou invalide : repli rouge historique.
  assert.equal(cp.clubPalette({ primary: '' }).primary.toLowerCase(), cp.PALETTE_FALLBACK);
  assert.equal(cp.clubPalette({ primary: 'n/a' }).primary.toLowerCase(), cp.PALETTE_FALLBACK);
});

test('Recap: with 0 to 10 partners, the list never runs into the partner band (1 to 12 rencontres)', () => {
  const { rowTop } = load(resolve(project, 'shared/videoTemplates/_kit/recap.ts'));
  for (const t of registry.listTemplates('recap', { superAdmin: true })) {
    for (const format of t.formats) for (const k of [0, 3, 6, 10]) for (let n = 1; n <= 12; n++) {
      const rows = Array.from({ length: n }, (_, i) => recapRow(i + 1, i % 3 === 0 ? 'D' : 'V', i % 2 === 0));
      for (const p of t.buildTimeline({ rows }, { format, compo: false, partners: k }).pages) {
        const L = p.layout, m = p.rows.length;
        const bottom = rowTop(L, m - 1, m) + L.rowH;
        assert.ok(bottom <= (k ? L.partnersTop - 8 : RECAP_SIZE[format].bottom) + 0.5, `${t.id}/${format} ${n} rencontres, ${k} partenaires : liste jusqu'à ${bottom}, bandeau à ${L.partnersTop}`);
      }
    }
  }
});
