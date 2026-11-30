// Edge `tenup-sync`, kind `final` : droits d'abord, worker sur le lien de poule renvoyé par SQL,
// lecture validée enregistrée avec la clé service, puis appliquée avec la session du membre.
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir, readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { extractTenupFinalPage } from '../services/tenup-worker/parse-final.mjs';

const POOL = 'https://tenup.fft.fr/championnat/82660735?division=143971&phase=233441&poule=509462';

test('final edge reads the pool link from SQL, stores a validated table and applies it as the member', async () => {
  const dir = new URL('../node_modules/.tmp/final-edge/', import.meta.url);
  await mkdir(dir, { recursive: true });
  const out = new URL('edge.mjs', dir);
  await build({
    entryPoints: [new URL('../supabase/functions/tenup-sync/index.ts', import.meta.url).pathname],
    outfile: out.pathname, bundle: true, platform: 'node', format: 'esm',
    plugins: [{
      name: 'mock',
      setup(b) {
        b.onResolve({ filter: /^https:/ }, () => ({ path: 'api', namespace: 'mock' }));
        b.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({ contents: 'export const createClient=(...args)=>globalThis.__finalApi(...args)' }));
      },
    }],
  });
  const table = extractTenupFinalPage(
    new JSDOM(await readFile(new URL('./fixtures/tenup-final-table.html', import.meta.url), 'utf8')).window.document,
    { championnat: '82660735', division: '143971', phase: '237941' },
  );
  const previous = { fetch: globalThis.fetch, Deno: globalThis.Deno, api: globalThis.__finalApi };
  let handler, workerBody = { phases: [table] }, workerStatus = 200, beginError = null;
  const calls = [], stored = [], workerCalls = [];
  globalThis.Deno = {
    serve: (fn) => (handler = fn),
    env: { get: (key) => (key === 'TENUP_WORKER_URL' ? 'https://worker.example/api/extract' : key) },
  };
  globalThis.__finalApi = (_url, key) => key === 'SUPABASE_SERVICE_ROLE_KEY'
    ? {
        rpc: async (name, args) => { calls.push(['service', name, args]); return { data: true, error: null }; },
        from: (name) => ({ update: (data) => { stored.push([name, data]); return { eq: () => ({ eq: async () => ({ error: null }) }) }; } }),
      }
    : {
        auth: { getUser: async () => ({ data: { user: { id: 'user-1' } }, error: null }) },
        rpc: async (name, args) => {
          calls.push(['member', name, args]);
          if (name === 'team_tenup_final_begin') return beginError ? { data: null, error: beginError } : { data: { id: 'read-1', url: POOL }, error: null };
          return { data: { status: 'ok', created: 1 }, error: null };
        },
      };
  globalThis.fetch = async (url, init) => { workerCalls.push(JSON.parse(init.body)); return new Response(JSON.stringify(workerBody), { status: workerStatus }); };
  try {
    await import(`${out.href}?t=${Date.now()}`);
    const call = (body) => handler(new Request('https://edge.test', { method: 'POST', headers: { Authorization: 'Bearer member' }, body: JSON.stringify(body) }));
    const body = { kind: 'final', club_id: '00000000-0000-0000-0000-000000000001', equipe_id: '00000000-0000-0000-0000-000000000012', url: 'https://evil.test' };

    let res = await call(body);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'ok', created: 1 });
    // The URL comes from SQL, never from the request.
    assert.deepEqual(workerCalls, [{ kind: 'final', url: POOL }]);
    assert.deepEqual(stored, [['team_tenup_final_previews', { payload: { phases: [table] } }]]);
    assert.deepEqual(calls.map(([who, name]) => `${who}:${name}`), ['member:team_tenup_final_begin', 'member:team_tenup_final_apply']);

    // A malformed table is refused and the read is marked as failed.
    calls.length = 0; stored.length = 0;
    workerBody = { phases: [{ ...table, rencontres: [{ ...table.rencontres[0], url: 'https://evil.test' }] }] };
    res = await call(body);
    assert.equal(res.status, 502);
    assert.equal(stored.length, 0);
    assert.deepEqual(calls.map(([who, name]) => `${who}:${name}`), ['member:team_tenup_final_begin', 'service:team_tenup_read_failed']);

    // Rights refused by SQL: no worker call.
    workerCalls.length = 0; beginError = { code: '42501', message: 'Administration du club requise.' };
    res = await call(body);
    assert.equal(res.status, 403);
    assert.equal(workerCalls.length, 0);

    // Malformed ids.
    res = await call({ ...body, equipe_id: 'x' });
    assert.equal(res.status, 400);
  } finally {
    globalThis.fetch = previous.fetch;
    globalThis.Deno = previous.Deno;
    globalThis.__finalApi = previous.api;
  }
});
