// Edge `tenup-sync`, kind `opponent-logos` : SQL décide s'il faut lire (droits, besoin, 6 h), le
// lien de poule vient de SQL, les rencontres sont reliées avec la clé service, les logos copiés.
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';

const POOL = 'https://tenup.fft.fr/championnat/82678463?division=144145&phase=233671&poule=513510';
const LOGO = 'https://cmsclub.fft.fr/60/82/0692/8ff562af-35c4-4859-a8f7-cf7b475c96d3?format=auto';
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);

test('opponent-logos edge reads only when SQL asks, links encounters and copies logos', async () => {
  const dir = new URL('../node_modules/.tmp/opponent-logos-edge/', import.meta.url);
  await mkdir(dir, { recursive: true });
  const out = new URL('edge.mjs', dir);
  await build({
    entryPoints: [new URL('../supabase/functions/tenup-sync/index.ts', import.meta.url).pathname],
    outfile: out.pathname, bundle: true, platform: 'node', format: 'esm',
    plugins: [{
      name: 'mock',
      setup(b) {
        b.onResolve({ filter: /^https:/ }, () => ({ path: 'api', namespace: 'mock' }));
        b.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({ contents: 'export const createClient=(...args)=>globalThis.__logosApi(...args)' }));
      },
    }],
  });
  const previous = { fetch: globalThis.fetch, Deno: globalThis.Deno, api: globalThis.__logosApi };
  let handler, begun = { needed: true, url: POOL, team_id: '2474060' }, workerStatus = 200;
  const calls = [], uploads = [], updates = [], workerCalls = [];
  const workerBody = {
    rencontres: [
      { id: '9885987', home_id: '2474060', away_id: '2475657' },
      { id: '9885988', home_id: '2475657', away_id: '2476424' },
    ],
    teams: [
      { id: '2474060', club_id: '60820056', logo: '' },
      { id: '2475657', club_id: '60820692', logo: LOGO },
      { id: '2476424', club_id: '60820058', logo: LOGO },
    ],
  };
  globalThis.Deno = {
    serve: (fn) => (handler = fn),
    env: { get: (key) => (key === 'TENUP_WORKER_URL' ? 'https://worker.example/api/extract' : key) },
  };
  globalThis.__logosApi = (_url, key) => key === 'SUPABASE_SERVICE_ROLE_KEY'
    ? {
        rpc: async (name, args) => { calls.push(['service', name, args]); return { data: 1, error: null }; },
        from: () => ({
          select: () => ({ in: async () => ({ data: [], error: null }) }),
          update: (values) => ({ eq: async (_col, id) => { updates.push([id, values.logo_path]); return { error: null }; } }),
        }),
        storage: { from: (bucket) => ({ upload: async (path, _bytes, options) => { uploads.push([bucket, path, options.upsert]); return { error: null }; } }) },
      }
    : {
        auth: { getUser: async () => ({ data: { user: { id: 'user-1' } }, error: null }) },
        rpc: async (name, args) => { calls.push(['member', name, args]); return { data: begun, error: null }; },
      };
  globalThis.fetch = async (url, init) => {
    if (String(url) === LOGO) return new Response(PNG);
    workerCalls.push(JSON.parse(init.body));
    return new Response(JSON.stringify(workerBody), { status: workerStatus });
  };
  try {
    await import(`${out.href}?t=${Date.now()}`);
    const call = (body) => handler(new Request('https://edge.test', { method: 'POST', headers: { Authorization: 'Bearer member' }, body: JSON.stringify(body) }));
    const body = { kind: 'opponent-logos', club_id: '00000000-0000-0000-0000-000000000001', equipe_id: '00000000-0000-0000-0000-000000000012', url: 'https://evil.test' };

    let res = await call(body);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'ok', linked: 1, logos: { fetched: 1, none: 0, failed: 0, fresh: 0 } });
    // Le lien de poule vient de SQL, jamais de la requête.
    assert.deepEqual(workerCalls, [{ kind: 'opponent-logos', url: POOL }]);
    assert.deepEqual(calls, [
      ['member', 'team_tenup_opponent_logos_begin', { p_club: body.club_id, p_equipe: body.equipe_id }],
      ['service', 'team_tenup_opponent_links_apply', { p_equipe: body.equipe_id, p_links: [{ rencontre: '9885987', club: '60820692' }] }],
    ]);
    // Seul le club adverse de l'équipe est copié, sous son chemin stable.
    assert.deepEqual(uploads, [['content-images', '_tenup-clubs/60820692/logo', true]]);
    assert.deepEqual(updates, [['60820692', '_tenup-clubs/60820692/logo']]);

    // Rien à faire selon SQL : aucune lecture Ten'Up.
    begun = { needed: false }; workerCalls.length = 0;
    res = await call(body);
    assert.deepEqual(await res.json(), { status: 'fresh' });
    assert.equal(workerCalls.length, 0);

    // Worker occupé : 8 essais espacés au plus, puis erreur sans écriture (le BO l'ignore, repli
    // typographique). Pauses de 4 s neutralisées dans le test.
    const realTimeout = globalThis.setTimeout;
    globalThis.setTimeout = (fn) => realTimeout(fn, 0);
    begun = { needed: true, url: POOL, team_id: '2474060' }; workerStatus = 429; calls.length = 0; uploads.length = 0; workerCalls.length = 0;
    try { res = await call(body); } finally { globalThis.setTimeout = realTimeout; }
    assert.equal(res.status, 502);
    assert.equal(workerCalls.length, 8, 'bounded retries, no loop');
    assert.deepEqual(calls.map((c) => c[1]), ['team_tenup_opponent_logos_begin']);
    assert.equal(uploads.length, 0);
    // Worker en erreur : pas de nouvel essai.
    workerStatus = 502; workerCalls.length = 0;
    assert.equal((await call(body)).status, 502);
    assert.equal(workerCalls.length, 1);

    // Requête mal formée.
    assert.equal((await call({ ...body, equipe_id: 'x' })).status, 400);
  } finally {
    globalThis.fetch = previous.fetch; globalThis.Deno = previous.Deno; globalThis.__logosApi = previous.api;
  }
});
