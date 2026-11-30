// Menu « Synchroniser les phases finales » (onglet Rencontres) : équipes retenues et reprises.
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';

const dir = new URL('../node_modules/.tmp/tenup-final-batch/', import.meta.url);
await mkdir(dir, { recursive: true });
const output = new URL('final.mjs', dir);
await build({ entryPoints: [new URL('../src/components/teamMatches/tenupFinal.ts', import.meta.url).pathname], outfile: output.pathname, bundle: true, packages: 'external', platform: 'node', format: 'esm' });
const { tenupFinalCandidates, runTenupFinalBatch, tenupFinalMessage } = await import(output.href);

const NOW = new Date('2026-11-30T12:00:00Z');
const cell = (phase, date, score) => ({
  etape: { phase },
  rencontre: date ? { date_heure: date, score_club: score?.[0] ?? null, score_adverse: score?.[1] ?? null } : null,
});
const row = (id, equipe, cells) => ({ equipe: { id, numero: 1, tenup_team_id: '1', tenup_source_url: 'https://tenup.fft.fr/championnat/1?division=2&phase=3&poule=4', qualifiee: null, ...equipe }, cells });
const PAST = '2026-11-08T08:00:00Z';
const FUTURE = '2026-12-06T08:00:00Z';

test('candidates: imported teams, not eliminated, qualified or with their pool over', () => {
  const blocks = [{ competition: { nom: 'Thénégal' }, equipes: [
    row('pool-over', {}, [cell('poule', PAST), cell('poule', PAST)]),
    row('in-pool', {}, [cell('poule', PAST), cell('poule', FUTURE)]),
    row('no-encounter', {}, [cell('poule', null)]),
    row('qualified', { qualifiee: true }, [cell('poule', FUTURE), cell('finale', null)]),
    row('eliminated', { qualifiee: false }, [cell('poule', PAST)]),
    row('lost-quarter', { qualifiee: true }, [cell('poule', PAST), cell('finale', PAST, [1, 3])]),
    row('won-quarter', { qualifiee: true }, [cell('poule', PAST), cell('finale', PAST, [3, 1])]),
    row('manual', { tenup_team_id: null, tenup_source_url: null }, [cell('poule', PAST)]),
  ] }];
  assert.deepEqual(tenupFinalCandidates(blocks, NOW).map((c) => c.equipe.id), ['pool-over', 'qualified', 'won-quarter']);
});

test('runner: one team after the other, quota and busy worker retried, other errors reported', async () => {
  const calls = [], pauses = [], updates = [];
  const answers = {
    a: [new Error('Trop de demandes Ten’Up. Réessayez dans une minute.'), { status: 'absent' }],
    b: [new Error('La phase finale Ten’Up est indisponible. Réessayez plus tard.'), { status: 'ok', phase: 'T', depart: '1/4', created: 1, updated: 0, eliminated: false }],
    c: [new Error('Équipe introuvable.')],
  };
  await runTenupFinalBatch(['a', 'b', 'c'], {
    sync: async (id) => { calls.push(id); const next = answers[id].shift(); if (next instanceof Error) throw next; return next; },
    onUpdate: (id, outcome) => updates.push([id, outcome.status]),
    shouldStop: () => false,
    pause: async (ms) => { pauses.push(ms); },
  });
  assert.deepEqual(calls, ['a', 'a', 'b', 'b', 'c']);
  assert.deepEqual(pauses, [30_000, 15_000]);
  assert.deepEqual(updates.filter(([, s]) => s !== 'reading'), [['a', 'done'], ['b', 'done'], ['c', 'failed']]);

  // Stop requested: the remaining teams are not read.
  const read = [];
  await runTenupFinalBatch(['x', 'y'], { sync: async (id) => { read.push(id); return { status: 'absent' }; }, onUpdate: () => {}, shouldStop: () => read.length > 0 });
  assert.deepEqual(read, ['x']);
});

test('message', () => {
  assert.match(tenupFinalMessage({ status: 'absent' }), /ne figure pas/);
  assert.equal(tenupFinalMessage({ status: 'ok', phase: 'Tableau Final D1', depart: '1/4', created: 1, updated: 0, eliminated: false }), 'Tableau Final D1 — départ en 1/4 de finale. 1 rencontre ajoutée.');
  assert.match(tenupFinalMessage({ status: 'ok', phase: 'T', depart: '1/4', created: 0, updated: 0, eliminated: false }), /dès que Ten’Up connaîtra l’adversaire/);
  assert.match(tenupFinalMessage({ status: 'ok', phase: 'T', depart: '1/4', created: 0, updated: 0, eliminated: true }), /Équipe éliminée/);
});
