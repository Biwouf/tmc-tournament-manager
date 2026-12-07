// Recherche du club par ville (07/12/2026) — client du tunnel et des premiers pas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { clubSearchOutcome, distanceLabel, fetchTenupCities, filterClubs, searchTenupClubs, tenupClubUrl } from '../src/lib/tenupClubSearch.ts';
import { findProblem } from '../src/lib/clubSignup.ts';

const ENDPOINT = 'https://project.supabase.co/functions/v1/tenup-lookup';
const CLUBS = [
  { tenup_club_id: '60310344', name: 'T.C METROPOLE TOULOUSAINE', city: 'TOULOUSE', distance_km: 2.4 },
  { tenup_club_id: '60310127', name: 'BALMA TENNIS CLUB', city: 'BALMA', distance_km: 3.5 },
  { tenup_club_id: '60310304', name: 'BLAGNAC TENNIS CLUB', city: 'BLAGNAC', distance_km: 6.1 },
];

test('cities: short input makes no call; answers are filtered; any failure gives an empty list', async () => {
  const calls = [];
  const fetcher = async (url, init) => { calls.push([url, JSON.parse(init.body)]); return Response.json({ ok: true, cities: [
    { label: 'Castelsarrasin 82, Tarn-et-Garonne, Occitanie', city: 'Castelsarrasin', postal_code: '82100', lat: 44.048086, lng: 1.13193 },
    { label: 'Bad', city: 'X', lat: 'x', lng: 1 },
  ] }); };
  assert.deepEqual(await fetchTenupCities(fetcher, ENDPOINT, ' 8 '), []);
  assert.equal(calls.length, 0);
  const cities = await fetchTenupCities(fetcher, ENDPOINT, '82100');
  assert.deepEqual(calls, [[ENDPOINT, { cities: '82100' }]]);
  assert.equal(cities.length, 1);
  assert.deepEqual(await fetchTenupCities(async () => { throw new Error('offline'); }, ENDPOINT, 'castel'), []);
  assert.deepEqual(await fetchTenupCities(async () => new Response('x', { status: 500 }), ENDPOINT, 'castel'), []);
});

test('club search: request body, outcomes by status, offline without request', async () => {
  let sent;
  const ok = await searchTenupClubs(async (_url, init) => { sent = JSON.parse(init.body); return Response.json({ ok: true, clubs: [...CLUBS, { tenup_club_id: '60L00310', name: 'COMITE' }], truncated: true }); },
    ENDPOINT, { lat: 43.604, lng: 1.444 }, 'tok');
  assert.deepEqual(sent, { search: { lat: 43.604, lng: 1.444 }, turnstile_token: 'tok' });
  assert.deepEqual(ok, { kind: 'ok', clubs: CLUBS, truncated: true });
  assert.equal((await searchTenupClubs(async () => { throw new Error('x'); }, ENDPOINT, { lat: 1, lng: 1 }, 'tok', false)).kind, 'offline');
  assert.equal((await searchTenupClubs(async () => { throw new Error('network'); }, ENDPOINT, { lat: 1, lng: 1 }, 'tok')).kind, 'unavailable');
  for (const [status, kind] of [[403, 'turnstile'], [429, 'throttled'], [504, 'unavailable'], [400, 'error'], [500, 'error']]) {
    assert.equal(clubSearchOutcome(status, {}).kind, kind);
  }
});

test('the picked club becomes a link the existing lookup accepts', () => {
  assert.equal(tenupClubUrl('60820056'), 'https://tenup.fft.fr/club/60820056');
  assert.equal(findProblem(tenupClubUrl('60820056')), null);
});

test('filter by name or city, without accents, dots or case; distance in French', () => {
  assert.deepEqual(filterClubs(CLUBS, '').map((c) => c.tenup_club_id), ['60310344', '60310127', '60310304']);
  assert.deepEqual(filterClubs(CLUBS, 'tc métropole').map((c) => c.tenup_club_id), ['60310344']);
  assert.deepEqual(filterClubs(CLUBS, 'blagnac').map((c) => c.tenup_club_id), ['60310304']);
  assert.deepEqual(filterClubs(CLUBS, 'tennis club b').map((c) => c.tenup_club_id), ['60310127', '60310304']);
  assert.equal(distanceLabel(2.2), '2,2 km');
  assert.equal(distanceLabel(null), '');
});
