// Logos des clubs adverses (modèles vidéo « Prochaines rencontres ») : lecture du worker, liens,
// cache de 30 jours et échecs non bloquants (`shared/tenupOpponentLogos.mjs`), conversion
// `logo_path → opponentLogo` du BO.
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { extractTenupOpponentClubs } from '../services/tenup-worker/read-opponent-logos.mjs';
import {
  LOGO_MAX_BYTES, logoType, opponentLinks, opponentLogoPath, refreshClubLogos, validateTenupOpponentClubs,
} from '../shared/tenupOpponentLogos.mjs';
import { rencontreToTeamMatch } from '../src/components/teamMatches/poster/posterHelpers.ts';

const POOL = 'https://tenup.fft.fr/championnat/82678463?division=144145&phase=233671&poule=513510';
const LOGO = (n) => `https://cmsclub.fft.fr/60/82/${n}/8ff562af-35c4-4859-a8f7-cf7b475c96d3?format=auto`;
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const DAY = 24 * 3600 * 1000;

/** Page de poule : payload Next.js en morceaux, comme Ten'Up (relevé du 02/12/2026). */
function poolDocument() {
  const rencontres = [
    { id: 9885987, dateReelle: '2026-10-11', idEquipe1: 2474060, idEquipe2: 2475657, nomEquipe1: 'CASTELSARRASIN TENNIS CLUB 2', nomEquipe2: 'LABASTIDE TENNIS CLUB 2', jugeArbitre: { idCrm: 1, nom: 'X' } },
    { id: 9885988, dateReelle: '2026-12-06', idEquipe1: 2475657, idEquipe2: 2476424, nomEquipe1: 'LABASTIDE TENNIS CLUB 2', nomEquipe2: 'TC MOISSAC 1' },
    { id: 9885990, dateReelle: '2026-12-13', idEquipe1: 2476424, idEquipe2: 2474060, nomEquipe1: 'TC MOISSAC 1', nomEquipe2: 'CASTELSARRASIN TENNIS CLUB 2' },
  ];
  const chunk = `"rencontres":${JSON.stringify(rencontres)}`;
  const push = (s) => `<script>self.__next_f.push([1,${JSON.stringify(s)}])</script>`;
  return new JSDOM(`<html><body>${push(chunk.slice(0, 80))}${push(chunk.slice(80))}</body></html>`).window.document;
}
const teamPage = (code) => `<script>self.__next_f.push([1,"{\\"numero\\":2,\\"nomClub\\":\\"X\\",\\"codeClub\\":\\"${code}\\",\\"balle\\":null}"])</script>`;
const clubPage = (logo) => `<script type="application/ld+json">{"@type":"Organization","logo":"https://tenup.fft.fr/logo-tenup.svg"}</script>
<script type="application/ld+json">${JSON.stringify({ '@type': 'SportsActivityLocation', name: 'Club', ...(logo ? { logo } : {}) })}</script>`;

test('worker: each pool team is linked to its Ten’Up club and logo; a failing team gives no club', async () => {
  const pages = {
    '/championnat/82678463/equipe/2474060': teamPage('60820056'),
    '/championnat/82678463/equipe/2475657': teamPage('60820692'),
    '/club/60820056': clubPage(null), // club sans logo : champ absent du JSON-LD
    '/club/60820692': clubPage(LOGO('0692')),
  };
  const requested = [];
  const result = await extractTenupOpponentClubs(poolDocument(), POOL, async (path) => {
    requested.push(path);
    if (path.endsWith('/2476424')) throw new Error('network');
    return pages[path] ?? '';
  });
  assert.deepEqual(result.rencontres, [
    { id: '9885987', home_id: '2474060', away_id: '2475657' },
    { id: '9885988', home_id: '2475657', away_id: '2476424' },
    { id: '9885990', home_id: '2476424', away_id: '2474060' },
  ]);
  assert.deepEqual(result.teams, [
    { id: '2474060', club_id: '60820056', logo: '' },
    { id: '2475657', club_id: '60820692', logo: LOGO('0692') },
    { id: '2476424', club_id: null, logo: '' },
  ]);
  assert.ok(requested.every((p) => p.startsWith('/championnat/82678463/equipe/') || p.startsWith('/club/')), 'same-origin pages only');
  // Un payload sans rencontre n'est pas une poule.
  await assert.rejects(extractTenupOpponentClubs(new JSDOM('<html></html>').window.document, POOL, async () => ''), /Incomplete pool/);
  // Contrat et liens : seulement les rencontres de l'équipe, vers le club de l'adversaire.
  validateTenupOpponentClubs(result);
  assert.deepEqual(opponentLinks(result, '2474060'), [{ rencontre: '9885987', club: '60820692' }]);
  assert.throws(() => validateTenupOpponentClubs({ ...result, teams: [{ id: '1', club_id: '../x', logo: '' }] }), /illisible/);
});

test('logo formats: png, jpeg, webp and clean svg only', () => {
  const text = (s) => new TextEncoder().encode(s);
  assert.equal(logoType(PNG), 'image/png');
  assert.equal(logoType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
  assert.equal(logoType(text('RIFF\0\0\0\0WEBPVP8 ')), 'image/webp');
  assert.equal(logoType(text('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>')), 'image/svg+xml');
  assert.equal(logoType(text('<svg onload="alert(1)"></svg>')), null);
  assert.equal(logoType(text('<svg><script>alert(1)</script></svg>')), null);
  assert.equal(logoType(text('<html>404</html>')), null);
  assert.equal(logoType(text('GIF89a')), null);
});

/** Banc d'essai de `refreshClubLogos` : réseau, Storage et `tenup_clubs` simulés. */
function bench(responses) {
  const uploads = [], saved = new Map(), logs = [], fetched = [];
  return {
    uploads, saved, logs, fetched,
    deps: {
      fetchImpl: async (url) => {
        fetched.push(url);
        const r = responses[url];
        if (r instanceof Error) throw r;
        return r ?? new Response('missing', { status: 404 });
      },
      upload: async (path, bytes, type) => { uploads.push([path, type, bytes.length]); },
      save: async (id, values) => { saved.set(id, values); },
      log: (...args) => logs.push(args),
    },
  };
}

test('import: a club without logo gets null, a network failure keeps the old logo, nothing throws', async () => {
  const now = Date.parse('2026-12-02T10:00:00Z');
  const b = bench({
    [LOGO('0692')]: new Response(PNG, { headers: { 'content-type': 'image/png' } }),
    [LOGO('0058')]: new TypeError('fetch failed'),
    [LOGO('0554')]: new Response(new Uint8Array(LOGO_MAX_BYTES + 1)),
  });
  const current = new Map([
    ['60820058', { logo_path: opponentLogoPath('60820058'), logo_fetched_at: new Date(now - 40 * DAY).toISOString() }],
  ]);
  const outcome = await refreshClubLogos({
    clubs: [
      { club_id: '60820692', logo: LOGO('0692') },
      { club_id: '60820692', logo: LOGO('0692') }, // deux équipes du même club : un seul téléchargement
      { club_id: '60820056', logo: '' }, // pas de logo sur Ten'Up
      { club_id: '60820058', logo: LOGO('0058') }, // échec réseau, logo déjà connu
      { club_id: '60310554', logo: LOGO('0554') }, // trop lourd
      { club_id: '60460038', logo: 'https://tenup.fft.fr/logo-tenup.svg' }, // visuel générique hors CMS des clubs
    ],
    current, now, ...b.deps,
  });
  const at = new Date(now).toISOString();
  assert.deepEqual(outcome, { fetched: 1, none: 2, failed: 2, fresh: 0 });
  assert.deepEqual(b.uploads, [[opponentLogoPath('60820692'), 'image/png', PNG.length]]);
  assert.deepEqual(Object.fromEntries(b.saved), {
    60820692: { logo_path: '_tenup-clubs/60820692/logo', logo_fetched_at: at },
    60820056: { logo_path: null, logo_fetched_at: at },
    60820058: { logo_path: '_tenup-clubs/60820058/logo', logo_fetched_at: at }, // l'ancien logo reste
    60310554: { logo_path: null, logo_fetched_at: at },
    60460038: { logo_path: null, logo_fetched_at: at },
  });
  assert.equal(b.fetched.filter((u) => u === LOGO('0692')).length, 1);
  assert.equal(b.logs.length, 2, 'each failure is logged once');

  // Dépôt Storage en échec : rien n'est levé, le club garde son état précédent (null).
  const failing = bench({ [LOGO('0692')]: new Response(PNG) });
  failing.deps.upload = async () => { throw new Error('storage down'); };
  await refreshClubLogos({ clubs: [{ club_id: '60820692', logo: LOGO('0692') }], current: new Map(), now, ...failing.deps });
  assert.deepEqual(failing.saved.get('60820692'), { logo_path: null, logo_fetched_at: at });
});

test('cache: a logo read less than 30 days ago is not fetched again; after 30 days it is', async () => {
  const now = Date.parse('2026-12-02T10:00:00Z');
  const row = (days) => ({ logo_path: opponentLogoPath('60820692'), logo_fetched_at: new Date(now - days * DAY).toISOString() });
  const clubs = [{ club_id: '60820692', logo: LOGO('0692') }];

  const fresh = bench({});
  assert.deepEqual(await refreshClubLogos({ clubs, current: new Map([['60820692', row(29)]]), now, ...fresh.deps }), { fetched: 0, none: 0, failed: 0, fresh: 1 });
  assert.equal(fresh.fetched.length, 0);
  assert.equal(fresh.saved.size, 0);

  const stale = bench({ [LOGO('0692')]: new Response(PNG) });
  assert.equal((await refreshClubLogos({ clubs, current: new Map([['60820692', row(31)]]), now, ...stale.deps })).fetched, 1);
  assert.equal(stale.saved.get('60820692').logo_fetched_at, new Date(now).toISOString());
});

test('BO: logo_path becomes the public URL of opponentLogo, otherwise null', () => {
  const equipe = { numero: 2 };
  const competition = { nom: 'Interclubs', genre: 'dames', categorie: 'seniors' };
  const rencontre = (extra) => ({ id: 'r1', club_adverse: 'LABASTIDE TENNIS CLUB 2', domicile: false, date_heure: '2026-12-06T09:00:00+01:00', ...extra });
  const publicUrl = (path) => `https://x.supabase.co/storage/v1/object/public/content-images/${path}`;

  const withLogo = rencontreToTeamMatch(rencontre({ opponent_club: { logo_path: '_tenup-clubs/60820692/logo' } }), equipe, competition, publicUrl);
  assert.equal(withLogo.opponent, 'LABASTIDE TENNIS CLUB 2');
  assert.equal(withLogo.opponentLogo, 'https://x.supabase.co/storage/v1/object/public/content-images/_tenup-clubs/60820692/logo');
  assert.equal(rencontreToTeamMatch(rencontre({ opponent_club: { logo_path: null } }), equipe, competition, publicUrl).opponentLogo, null);
  assert.equal(rencontreToTeamMatch(rencontre({ opponent_club: null }), equipe, competition, publicUrl).opponentLogo, null);
  assert.equal(rencontreToTeamMatch(rencontre({}), equipe, competition, publicUrl).opponentLogo, null);
  // Le stade de phase finale suit la rencontre jusqu'à l'affiche et à la story.
  assert.equal(rencontreToTeamMatch(rencontre({}), equipe, competition, publicUrl, { phase: 'finale', stade_finale: '1/4' }).stage, '1/4 de finale');
  assert.equal(rencontreToTeamMatch(rencontre({}), equipe, competition, publicUrl, { phase: 'poule', stade_finale: null }).stage, null);
});
