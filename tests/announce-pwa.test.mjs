// Annonce des rencontres à venir dans l'app (brief « visuels d'annonce » §3, PR 2) : semaine
// présélectionnée, droits (admin, capitaine, membre), feuille « Partager » / « Télécharger ».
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
const { QueryClient, QueryClientProvider } = req('@tanstack/react-query');

// Rôle courant : session, admin du club, équipes dont on est capitaine.
const role = { user: { id: 'u' }, admin: false, captainOf: [] };
const renders = []; const shares = []; const captainQueries = [];
let shareOutcome = 'downloaded';
const config = { brand: { name: 'TC Test', city: 'Moissac', color: '#1d3f8f', logo: 'https://x.test/logo.png' }, partners: [{ logo: 'https://x.test/p.png' }], videos: { defaults: { rencontres: 'rencontres-court' } } };
const chain = (table) => {
  const filters = {};
  const q = {
    select: () => q,
    eq: (k, v) => { filters[k] = v; return q; },
    in: (k, v) => { filters[k] = v; return q; },
    maybeSingle: async () => ({ data: { config }, error: null }),
    then: (ok, ko) => {
      if (table === 'team_equipe_captains') captainQueries.push({ ...filters });
      const data = table === 'team_equipe_captains' ? role.captainOf.map((equipe_id) => ({ equipe_id }))
        : table === 'team_rencontres' ? filters.id.map((id) => ({ id, opponent_club: id === 'a' ? { logo_path: 'logos/adv.png' } : null }))
        : [];
      return Promise.resolve({ data, error: null }).then(ok, ko);
    },
  };
  return q;
};
const mocks = {
  '/lib/supabase.ts': { supabase: { from: chain, storage: { from: () => ({ getPublicUrl: (p) => ({ data: { publicUrl: `https://cdn.test/${p}` } }) }) } } },
  '/contexts/ClubContext.tsx': { useClub: () => ({ club: { name: 'Club' }, clubId: 'c' }) },
  '/hooks/useAuth.ts': { useAuth: () => ({ user: role.user }) },
  '/hooks/useCourses.ts': { useCourseAdminRole: () => ({ data: role.user ? role.admin : undefined }) },
  '/lib/resultPosters.ts': { savePosters: async (files) => { shares.push(files.map((f) => f.name)); return shareOutcome; } },
  '/lib/announceStory.ts': { renderAnnounceStory: async (matches, brand, name) => { renders.push({ matches, brand, name }); return new File(['png'], name, { type: 'image/png' }); } },
};
const modules = new Map();
function load(file) {
  for (const [suffix, value] of Object.entries(mocks)) if (file.endsWith(suffix)) return value;
  if (modules.has(file)) return modules.get(file).exports;
  const module = { exports: {} }; modules.set(file, module);
  const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const require = (name) => { if (!name.startsWith('.')) return req(name); const path = resolve(dirname(file), name); return load([path, `${path}.ts`, `${path}.tsx`].find(existsSync)); };
  vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(require, module, module.exports);
  return module.exports;
}
const pwa = new URL('../pwa/src/', import.meta.url).pathname;
const { announceItems, announceLabel, canAnnounceEquipe, useCanAnnounce, toTeamMatch } = load(`${pwa}lib/announce.ts`);
const { AnnounceCard, AnnounceButton } = load(`${pwa}components/matchesEquipes/AnnounceSheet.tsx`);

const settle = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const click = (target) => act(async () => target.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
const button = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.includes(text));
const mount = async (element) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const root = createRoot(document.getElementById('root'));
  await act(async () => root.render(h(QueryClientProvider, { client }, element)));
  await settle();
  return root;
};

const comp = { nom: 'Interclubs', genre: 'garcons', categorie: '13/14 ans' };
const item = (id, iso, equipeId = 'e1', extra = {}) => ({
  comp, equipe: { id: equipeId, numero: 1 }, etape: { phase: 'poule', stade_finale: null },
  rencontre: { id, club_adverse: `Adv ${id}`, date_heure: iso, domicile: id !== 'b', ...extra },
});

test('Week to announce: J+1 rule, week of the first announceable rencontre (or the focused one), 8 at most', () => {
  const items = [item('next', '2026-12-26T09:00:00'), item('b', '2026-12-20T14:00:00'), item('a', '2026-12-19T09:00:00'), item('old', '2026-12-13T09:00:00')];
  // Le samedi 19 au soir, les rencontres du 19 et du 20 restent à annoncer ; celle du 13 est passée.
  assert.deepEqual(announceItems(items, new Date('2026-12-19T21:00:00')).map((x) => x.rencontre.id), ['a', 'b']);
  // Le lundi 21, le week-end du 19-20 est passé (J+1) : on passe au suivant.
  assert.deepEqual(announceItems(items, new Date('2026-12-21T00:00:00')).map((x) => x.rencontre.id), ['next']);
  // Depuis une rencontre (fiche), sa semaine.
  assert.deepEqual(announceItems(items, new Date('2026-12-19T08:00:00'), 'next').map((x) => x.rencontre.id), ['next']);
  const ten = Array.from({ length: 10 }, (_, i) => item(`r${i}`, `2026-12-19T${String(8 + i).padStart(2, '0')}:00:00`));
  assert.equal(announceItems(ten, new Date('2026-12-18T08:00:00')).length, 8);
  assert.deepEqual(announceItems([], new Date()), []);
  assert.equal(announceLabel(announceItems(items, new Date('2026-12-19T08:00:00'))), 'Week-end du 19 – 20 décembre');
  assert.match(announceLabel([item('w', '2026-12-16T19:00:00'), item('a', '2026-12-19T09:00:00')]), /^Semaine du 14 – 20 décembre$/);
});

test('Story input: same conversion as the BO (local date and time, home/away, opponent logo, final stage)', () => {
  const m = toTeamMatch({ ...item('a', '2026-12-19T09:30:00'), rencontre: { ...item('a', '2026-12-19T09:30:00').rencontre, opponent_club: { logo_path: 'l.png' } }, etape: { phase: 'finale', stade_finale: '1/2' } }, (p) => `https://cdn.test/${p}`);
  assert.deepEqual(m, {
    id: 'a', competitionName: 'Interclubs', gender: 'garcons', ageCategory: '13/14 ans', teamNumber: 1, opponent: 'Adv a',
    opponentLogo: 'https://cdn.test/l.png', location: 'home', date: '2026-12-19', time: '09:30', stage: 'Demi-finale',
  });
  assert.equal(toTeamMatch(item('b', '2026-12-20T14:00:00'), () => '').location, 'away');
});

test('Rights: admin announces every team, a captain only theirs, a member or a visitor nothing', async () => {
  assert.equal(canAnnounceEquipe(null, 'e1'), false);
  assert.equal(canAnnounceEquipe({ admin: true, captainOf: new Set() }, 'e1'), true);
  assert.equal(canAnnounceEquipe({ admin: false, captainOf: new Set(['e1']) }, 'e1'), true);
  assert.equal(canAnnounceEquipe({ admin: false, captainOf: new Set(['e1']) }, 'e2'), false);
  const seen = [];
  const Probe = () => { const r = useCanAnnounce(); seen.push(r && { admin: r.admin, captainOf: [...r.captainOf] }); return null; };
  const cases = [
    [{ user: { id: 'u' }, admin: true, captainOf: [] }, { admin: true, captainOf: [] }],
    [{ user: { id: 'u' }, admin: false, captainOf: ['e1'] }, { admin: false, captainOf: ['e1'] }],
    [{ user: { id: 'u' }, admin: false, captainOf: [] }, { admin: false, captainOf: [] }],
    [{ user: null, admin: false, captainOf: [] }, null],
  ];
  for (const [r, expected] of cases) {
    Object.assign(role, r);
    seen.length = 0;
    const root = await mount(h(Probe));
    assert.deepEqual(seen.at(-1), expected);
    await act(async () => root.unmount());
  }
  // Le capitaine est cherché pour cet utilisateur, dans ce club.
  assert.deepEqual(captainQueries.at(-1), { club_id: 'c', user_id: 'u' });
});

test('Card: nothing without rencontres; the sheet shows the club story, ready before the tap, then « Télécharger »', async () => {
  let root = await mount(h(AnnounceCard, { items: [] }));
  assert.equal(document.querySelectorAll('button').length, 0);
  await act(async () => root.unmount());

  const items = [item('a', '2026-12-19T09:00:00'), item('b', '2026-12-20T14:00:00')];
  root = await mount(h(AnnounceCard, { items }));
  try {
    const card = button('Annoncer le week-end');
    assert.ok(card.textContent.includes('2 rencontres · Week-end du 19 – 20 décembre'));
    renders.length = 0;
    await click(card);
    await settle();
    assert.equal(renders.length, 1);
    const [{ matches, brand, name }] = renders;
    assert.deepEqual(matches.map((m) => [m.id, m.opponentLogo]), [['a', 'https://cdn.test/logos/adv.png'], ['b', null]]);
    // Modèle et couleurs du club, sans choix dans l'app.
    assert.deepEqual([brand.templateId, brand.color, brand.homeName, brand.partnerLogos], ['rencontres-court', '#1d3f8f', 'Moissac', ['https://x.test/p.png']]);
    assert.equal(name, 'annonce-2026-12-19.png');
    assert.equal(document.querySelector('dialog h2').textContent, 'Week-end du 19 – 20 décembre');
    assert.ok(document.querySelector('dialog img'));
    // Pas de feuille de partage sur cet appareil (pas de pointeur tactile) : « Télécharger ».
    assert.equal(button('Partager'), undefined);
    shareOutcome = 'downloaded';
    await click(button('Télécharger'));
    assert.deepEqual(shares.at(-1), ['annonce-2026-12-19.png']);
    assert.equal(document.querySelector('dialog p[role=status]').textContent, 'Image téléchargée.');
  } finally { await act(async () => root.unmount()); }
});

test('Rencontre page button: one rencontre, « Partager » on a phone, a cancelled share says nothing', async () => {
  window.matchMedia = () => ({ matches: true });
  const nav = globalThis.navigator;
  const restore = { share: nav.share, canShare: nav.canShare };
  Object.assign(nav, { share: async () => {}, canShare: () => true });
  const root = await mount(h(AnnounceButton, { source: item('a', '2026-12-19T09:00:00') }));
  try {
    renders.length = 0;
    await click(button('Annoncer cette rencontre'));
    await settle();
    assert.deepEqual(renders[0].matches.map((m) => m.id), ['a']);
    shareOutcome = 'cancelled';
    await click(button('Partager'));
    assert.equal(document.querySelector('dialog p[role=status]'), null);
    shareOutcome = 'shared';
    await click(button('Partager'));
    assert.equal(document.querySelector('dialog p[role=status]').textContent, 'Image partagée.');
  } finally {
    await act(async () => root.unmount());
    Object.assign(nav, restore);
    delete window.matchMedia;
  }
});
