import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { extractTenupClubSearch } from '../services/tenup-worker/read-club-search.mjs';
import { validClubSearchUrl as workerValid } from '../services/tenup-worker/server.mjs';
import { cityQuery, clubSearchUrl, parseTenupCities, validClubSearchUrl, validateTenupClubSearch } from '../shared/tenupClubSearch.mjs';

const URL_TOULOUSE = 'https://tenup.fft.fr/recherche/clubs/resultats?lat=43.604&lng=1.444&distance=15&pratique=TENNIS';
const fixture = async () => new JSDOM(await readFile(new URL('./fixtures/tenup-club-search.html', import.meta.url), 'utf8'), { url: URL_TOULOUSE }).window.document;
const page2 = '<main><div id="card-recherche-clubs-60310104"><div><a href="/club/60310104">L\'UNION TENNIS CLUB</a><span>6.7 km</span></div><p>L\'UNION</p></div>'
  + '<div id="card-recherche-clubs-60310999"><div><a href="/club/60310999">  TC   COLOMIERS </a><span>9,4 km</span></div><p>COLOMIERS</p></div></main>';

test('real results page: clubs with id, name, city and distance; committees and leagues left out', async () => {
  const fetched = [];
  const result = await extractTenupClubSearch(await fixture(), URL_TOULOUSE, async (path) => { fetched.push(path); return ''; });
  assert.equal(result.clubs.length, 22, '24 cards minus the two alphanumeric structures');
  assert.deepEqual(result.clubs[0], { tenup_club_id: '60310082', name: 'TEC TENNIS CLUB', city: 'TOULOUSE', distance_km: 1.6 });
  assert.deepEqual(result.clubs.find((c) => c.tenup_club_id === '60310805'), { tenup_club_id: '60310805', name: 'OLYMPE TENNIS CLUB', city: 'TOULOUSE', distance_km: 4.1 }, 'card without courts');
  assert.ok(!result.clubs.some((c) => /L00/.test(c.tenup_club_id)));
  assert.deepEqual(fetched, [2, 3, 4].map((n) => `/recherche/clubs/resultats?lat=43.604&lng=1.444&distance=15&pratique=TENNIS&page=${n}`));
  assert.equal(result.truncated, false);
});

test('following pages are merged without duplicates; a failed page is skipped, a short budget truncates', async () => {
  const doc = await fixture();
  const result = await extractTenupClubSearch(doc, URL_TOULOUSE, async (path) => {
    if (path.endsWith('page=2')) return page2;
    if (path.endsWith('page=3')) throw new Error('boom');
    return '';
  });
  assert.equal(result.clubs.length, 23);
  assert.deepEqual(result.clubs.at(-1), { tenup_club_id: '60310999', name: 'TC COLOMIERS', city: 'COLOMIERS', distance_km: 9.4 });
  const short = await extractTenupClubSearch(doc, URL_TOULOUSE, async () => '', 2);
  assert.equal(short.truncated, true);
});

test('no result: empty list, no other page read', async () => {
  const doc = new JSDOM('<main><p>Aucun résultat</p></main>', { url: URL_TOULOUSE }).window.document;
  assert.deepEqual(await extractTenupClubSearch(doc, URL_TOULOUSE, async () => { throw new Error('not called'); }), { clubs: [], truncated: false });
});

test('the extractor is self-contained (serialized into Chromium)', () => {
  const fn = new Function(`return (${extractTenupClubSearch.toString()})`)();
  assert.equal(typeof fn, 'function');
});

test('search URL: built from coordinates only, same rule in the worker and in shared', () => {
  assert.equal(clubSearchUrl({ lat: 44.048086, lng: 1.13193 }), 'https://tenup.fft.fr/recherche/clubs/resultats?lat=44.048086&lng=1.13193&distance=15&pratique=TENNIS');
  assert.equal(clubSearchUrl({ lat: -21.1151234567, lng: 55.5364 }), 'https://tenup.fft.fr/recherche/clubs/resultats?lat=-21.115123&lng=55.5364&distance=15&pratique=TENNIS');
  for (const bad of [{ lat: '44', lng: 1 }, { lat: 95, lng: 1 }, { lat: 44, lng: NaN }, null]) assert.equal(clubSearchUrl(bad), null);
  for (const url of [URL_TOULOUSE, clubSearchUrl({ lat: -21.11, lng: 55.53 })]) { assert.ok(validClubSearchUrl(url)); assert.ok(workerValid(url)); }
  for (const url of [`${URL_TOULOUSE}&page=2`, URL_TOULOUSE.replace('15', '50'), URL_TOULOUSE.replace('TENNIS', 'PADEL'), 'https://evil.example/recherche/clubs/resultats?lat=1&lng=1&distance=15&pratique=TENNIS']) {
    assert.equal(validClubSearchUrl(url), false); assert.equal(workerValid(url), false);
  }
});

test('worker payload validation and city suggestions', () => {
  const { clubs } = validateTenupClubSearch({ clubs: [
    { tenup_club_id: '60820056', name: ' CASTELSARRASIN  TENNIS CLUB ', city: 'CASTELSARRASIN', distance_km: 2.2 },
    { tenup_club_id: '60L00310', name: 'COMITE' }, { tenup_club_id: '1', name: '' }, { tenup_club_id: '2', name: 'X', distance_km: -1 },
  ] });
  assert.deepEqual(clubs, [
    { tenup_club_id: '60820056', name: 'CASTELSARRASIN TENNIS CLUB', city: 'CASTELSARRASIN', distance_km: 2.2 },
    { tenup_club_id: '2', name: 'X', city: '', distance_km: null },
  ]);
  assert.throws(() => validateTenupClubSearch({}));
  assert.equal(cityQuery(' 8 '), null);
  assert.equal(cityQuery('  Castel   sarrasin '), 'Castel sarrasin');
  assert.equal(cityQuery('x'.repeat(61)), null);
  assert.deepEqual(parseTenupCities([
    { libelle: 'Castelsarrasin 82, Tarn-et-Garonne, Occitanie', codePostal: '82100', codeInsee: '82033', latitude: 44.048086, longitude: 1.13193, ville: 'Castelsarrasin' },
    { libelle: 'Sans coordonnées', ville: 'X' },
  ]), [{ label: 'Castelsarrasin 82, Tarn-et-Garonne, Occitanie', city: 'Castelsarrasin', postal_code: '82100', lat: 44.048086, lng: 1.13193 }]);
  assert.deepEqual(parseTenupCities({ error: true }), []);
});
