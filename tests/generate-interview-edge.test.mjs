import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { buildInterviewFacts, nameKey } from '../shared/interviewFacts.ts';
import { acceptCorrection, correctionDiff } from '../shared/interviewCorrection.ts';

const P = (prenom, nom, classement = '30') => ({ prenom, nom, classement });
const sets = (s) => ({
  set1_j1: s[0][0], set1_j2: s[0][1], set1_tb_j1: s[0][2] ?? null, set1_tb_j2: s[0][3] ?? null,
  set2_j1: s[1]?.[0] ?? null, set2_j2: s[1]?.[1] ?? null, set2_tb_j1: null, set2_tb_j2: null,
  set3_j1: s[2]?.[0] ?? null, set3_j2: s[2]?.[1] ?? null, set3_tb_j1: null, set3_tb_j2: null,
});
const live = (side, date, j1, j2, score, winner, extra = {}) => ({
  source: 'live', date, side, match_type: 'simple', j1, j2, j3: null, j4: null,
  ...sets(score), set3_format: null, winner, retired_player: null, ...extra,
});

// Joueuse du club en j2 : premier set perdu 6-7 (5), puis 6-2 6-3 contre mieux classée.
function raw() {
  const snapshots = [];
  let a = 0, b = 0;
  for (const side of ['j1', 'j1', 'j1', 'j2', 'j2', 'j2', 'j2', 'j2', 'j2']) {
    if (side === 'j1') a++; else b++;
    snapshots.push({ set1_j1: 7, set1_j2: 6, set2_j1: a, set2_j2: b, at: `2026-11-19T10:${String(snapshots.length).padStart(2, '0')}:00Z` });
  }
  return {
    side: 'j2',
    player: { prenom: 'Élodie', nom: 'Dupré' },
    match: {
      ...live('j2', '2026-11-19T12:00:00Z', P('Alex', 'Martin', '15/2'), P('Élodie', 'Dupré', '15/5'),
        [[7, 6, 7, 5], [3, 6], [3, 6]], 'j2', { first_server: 'j1', finished_at: '2026-11-19T12:00:00Z' }),
      court: '2', started_at: '2026-11-19T10:00:00Z', set1_ended_at: null, set2_ended_at: null,
    },
    recap: { messages: 4, photos: 2, reactions: 9, viewers: 12, score: [{ set1_j1: 7, set1_j2: 6, set2_j1: 0, set2_j2: 0, at: '2026-11-19T10:00:00Z' }, ...snapshots] },
    event: null,
    team: { club_adverse: 'TC Voisin', competition: 'Interclubs', equipe: 2,
      points_total: 5, matchs_avant: 2, club_avant: 1, adverse_avant: 1, ligne_gagnant: 'club', ligne_points: 1 },
    history: [
      live('j1', '2026-11-10T12:00:00Z', P('Élodie', 'Dupré'), P('Zoé', 'Faure'), [[6, 1], [6, 1]], 'j1'),
      live('j2', '2026-11-01T12:00:00Z', P('alex', 'MARTIN'), P('Élodie', 'Dupré'), [[6, 2], [6, 2]], 'j1'),
    ],
    team_history: [{ source: 'team', date: '2026-11-05T12:00:00Z', match_type: 'simple', joueurs_adverse: [P('Paul PIERRE', '')],
      score: '6-4 6-4', gagnant: 'club', result_kind: 'normal', club_adverse: 'AS Rivale' }],
    previous_interviews: [{ date: '2026-11-10T13:00:00Z', opponent: 'Zoé Faure',
      questions: [{ id: 'q1', texte: 'Ton secret ?' }, { id: 'q2', texte: 'Passée ?' }],
      answers: [{ question_id: 'q1', texte: 'Le service.' }, { question_id: 'q2', texte: '' }] }],
  };
}

test('interview facts: player point of view, highlight, history, continuity, first names only', () => {
  assert.equal(nameKey(P('Jean-Marc', 'Dupré')), 'jeanmarcdupre', 'same key as live_name_key');
  const f = buildInterviewFacts(raw());
  assert.equal(f.joueur, 'Élodie');
  assert.equal(f.match.resultat, 'victoire');
  assert.deepEqual(f.match.score, ['6-7 (tie-break perdu 5-7)', '6-3', '6-3'], 'sets read from the j2 side');
  assert.equal(f.match.perf, true, 'win against a better ranked opponent');
  assert.equal(f.match.duree_minutes, 120);
  assert.match(f.match.moment_fort, /Mené 0–3, Élodie retourne la situation/);
  assert.ok(f.match.breaks.pour >= 1);
  assert.deepEqual(f.match.adversaires, [{ prenom: 'Alex', classement: '15/2' }]);
  assert.equal(f.cadre.adversaire, 'TC Voisin');
  assert.deepEqual(f.cadre.au_moment_du_match, { premier_match_termine: false, score_avant_ce_match: '1-1',
    score_apres_ce_match: '2-1', points_en_jeu: 5, enjeu: 'la rencontre n’est pas encore jouée après ce match : ce point ne la décide pas' });
  assert.deepEqual(f.ambiance, { spectateurs: 12, messages: 4, photos: 2, reactions: 9 });
  assert.deepEqual(f.historique.map((h) => h.resultat), ['victoire', 'victoire', 'défaite']);
  assert.deepEqual(f.historique[1].contre, ['Paul'], 'Ten’Up surname removed');
  assert.equal(f.serie, '3 victoires de suite');
  assert.deepEqual(f.face_a_face, [{ date: '1 novembre', resultat: 'défaite', score: '2-6 2-6' }], 'same opponent, any case');
  assert.deepEqual(f.interviews_precedentes, [{ date: '10 novembre', contre: 'Zoé', echanges: [{ question: 'Ton secret ?', reponse: 'Le service.' }] }]);
  const serialized = JSON.stringify(f);
  for (const surname of ['Martin', 'MARTIN', 'Dupré', 'Faure', 'PIERRE']) assert.ok(!serialized.includes(surname), `${surname} never leaves`);
});

test('interview facts: team encounter seen when the match ended, not its final score', () => {
  const ctx = (team) => buildInterviewFacts({ ...raw(), team: { club_adverse: 'TC Voisin', competition: 'C', equipe: 1, ...team } })
    .cadre.au_moment_du_match;
  // Premier match terminé d'une rencontre 3 simples + 1 double à 2 points, gagnée 5-0 ensuite.
  assert.deepEqual(ctx({ points_total: 5, matchs_avant: 0, club_avant: 0, adverse_avant: 0, ligne_gagnant: 'club', ligne_points: 1 }),
    { premier_match_termine: true, score_avant_ce_match: '0-0', score_apres_ce_match: '1-0', points_en_jeu: 5,
      enjeu: 'la rencontre n’est pas encore jouée après ce match : ce point ne la décide pas' });
  assert.equal(ctx({ points_total: 5, matchs_avant: 2, club_avant: 2, adverse_avant: 0, ligne_gagnant: 'club', ligne_points: 1 }).enjeu,
    'ce match apporte le point qui fait gagner la rencontre au club');
  assert.equal(ctx({ points_total: 5, matchs_avant: 3, club_avant: 3, adverse_avant: 0, ligne_gagnant: 'club', ligne_points: 2 }).enjeu,
    'la rencontre était déjà gagnée par le club avant ce match');
  assert.equal(ctx({ points_total: 4, matchs_avant: 2, club_avant: 0, adverse_avant: 2, ligne_gagnant: 'adverse', ligne_points: 1 }).enjeu,
    'ce match scelle la défaite du club dans la rencontre');
  assert.equal(ctx({ points_total: 4, matchs_avant: 3, club_avant: 2, adverse_avant: 1, ligne_gagnant: 'adverse', ligne_points: 1 }).enjeu,
    'ce match fixe le match nul de la rencontre');
  assert.equal(ctx({ points_total: null, matchs_avant: 0, club_avant: 0, adverse_avant: 0, ligne_gagnant: 'club', ligne_points: 1 }).enjeu, null,
    'unknown format: no stake');
  assert.equal(ctx({}), null, 'old facts without the context');
});

test('interview facts: tie-break lost 3-7 is never read as led 7-3', () => {
  const r = raw();
  const f = buildInterviewFacts({ ...r, side: 'j1', player: { prenom: 'Maxime', nom: 'TM' }, recap: null,
    match: { ...r.match, ...live('j1', '2026-12-06T14:12:00Z', P('Maxime', 'TM'), P('Guillaume', 'X'), [[6, 7, 3, 7], [4, 6]], 'j2'),
      court: null, started_at: '2026-12-06T13:43:00Z', set1_ended_at: null, set2_ended_at: null } });
  assert.deepEqual(f.match.score, ['6-7 (tie-break perdu 3-7)', '4-6']);
  assert.equal(f.match.moment_fort, 'Tie-break du set 1 perdu 3-7 par Maxime');
  const won = buildInterviewFacts({ ...r, side: 'j2', recap: null,
    match: { ...r.match, ...live('j2', '2026-12-06T14:12:00Z', P('Maxime', 'TM'), P('Guillaume', 'X'), [[6, 7, 3, 7], [4, 6]], 'j2'),
      court: null, started_at: '2026-12-06T13:43:00Z', set1_ended_at: null, set2_ended_at: null } });
  assert.deepEqual(won.match.score, ['7-6 (tie-break gagné 7-3)', '6-4']);
  assert.equal(won.match.moment_fort, 'Tie-break du set 1 gagné 7-3 par Guillaume');
});

test('generate-interview: rights and quota before Claude, questions saved by the service role', async () => {
  const dir = new URL('../node_modules/.tmp/generate-interview-edge/', import.meta.url);
  await mkdir(dir, { recursive: true });
  const out = new URL('edge.mjs', dir);
  await build({
    entryPoints: [new URL('../supabase/functions/generate-interview/index.ts', import.meta.url).pathname], outfile: out.pathname, bundle: true, platform: 'node', format: 'esm',
    plugins: [{ name: 'mocks', setup(b) {
      b.onResolve({ filter: /^https:/ }, () => ({ path: 'supabase', namespace: 'mock' }));
      b.onResolve({ filter: /^npm:@anthropic-ai\/sdk/ }, () => ({ path: 'anthropic', namespace: 'mock' }));
      b.onLoad({ filter: /^supabase$/, namespace: 'mock' }, () => ({ contents: 'export const createClient=(...args)=>globalThis.__ivClient(...args);' }));
      b.onLoad({ filter: /^anthropic$/, namespace: 'mock' }, () => ({ contents: `class APIError extends Error { constructor(status){ super('api'); this.status=status; } }
        class RateLimitError extends APIError {} class APIConnectionTimeoutError extends Error {}
        export default class Anthropic { static APIError=APIError; static RateLimitError=RateLimitError; static APIConnectionTimeoutError=APIConnectionTimeoutError;
          constructor(options){ this.messages={create:p=>globalThis.__ivCreate(p)}; } }` }));
    } }],
  });
  const previous = { Deno: globalThis.Deno, log: console.log };
  const ID = '00000000-0000-0000-0000-0000000000aa';
  let handler, user = { id: 'u103' }, key = 'sk', begin = { data: { status: 'pending', facts: raw() }, error: null }, params = null;
  const calls = [];
  let reply = { stop_reason: 'end_turn', usage: { input_tokens: 800, output_tokens: 90 }, content: [{ type: 'text', text: JSON.stringify({
    questions: ['1. **Mené 0-3**, qu’est-ce qui a changé ?', '- Et ce premier set au tie-break ?', ' ', 'Q3 ?', 'Q4 ?', 'Q5 ?'] }) }] };
  globalThis.Deno = { serve: (fn) => { handler = fn; }, env: { get: (n) => n === 'ANTHROPIC_API_KEY' ? key : n === 'INTERVIEW_GEN_GLOBAL_DAILY_LIMIT' ? '200' : n } };
  globalThis.__ivClient = (url, apiKey) => ({
    auth: { getUser: async () => ({ data: { user }, error: user ? null : { message: 'expired' } }) },
    rpc: async (name, args) => {
      calls.push([name, apiKey, args]);
      if (name === 'interview_gen_begin') return begin;
      return { data: args.p_questions.map((t, i) => ({ id: `q${i + 1}`, texte: t })), error: null };
    },
  });
  let created = 0;
  globalThis.__ivCreate = async (p) => { created++; params = p; if (reply instanceof Error) throw reply; return reply; };
  const logs = [];
  console.log = (line) => logs.push(line);
  const request = (body = { interview_id: ID }, auth = 'Bearer jwt') => new Request('https://x/functions/v1/generate-interview', {
    method: 'POST', headers: auth ? { Authorization: auth } : {}, body: JSON.stringify(body) });
  try {
    await import(out.href);
    assert.equal((await handler(request(undefined, null))).status, 401);
    assert.equal((await handler(request({ interview_id: 'x' }))).status, 400);
    for (const [code, status] of [['42501', 403], ['P0002', 404], ['PT429', 429]]) {
      begin = { data: null, error: { code, message: 'Refusé.' } };
      const res = await handler(request());
      assert.equal(res.status, status);
      assert.equal((await res.json()).error, 'Refusé.');
    }
    assert.equal(created, 0, 'no Claude call when refused');

    begin = { data: { status: 'ready', questions: [{ id: 'q1', texte: 'Déjà prête ?' }] }, error: null };
    assert.deepEqual((await (await handler(request())).json()).questions, [{ id: 'q1', texte: 'Déjà prête ?' }]);
    assert.equal(created, 0, 'ready questions are not regenerated');

    begin = { data: { status: 'pending', facts: raw() }, error: null };
    calls.length = 0;
    const ok = await handler(request());
    assert.equal(ok.status, 200);
    assert.deepEqual((await ok.json()).questions.map((q) => q.texte),
      ['Mené 0-3, qu’est-ce qui a changé ?', 'Et ce premier set au tie-break ?', 'Q3 ?', 'Q4 ?']);
    assert.equal(params.model, 'claude-haiku-5-5');
    assert.match(params.system, /Tutoiement/);
    assert.ok(!params.messages[0].content.includes('Dupré'), 'first names only');
    assert.deepEqual(calls.map(([name, apiKey]) => [name, apiKey]),
      [['interview_gen_begin', 'SUPABASE_ANON_KEY'], ['interview_gen_save', 'SUPABASE_SERVICE_ROLE_KEY']]);
    assert.equal(calls[1][2].p_member, 'u103', 'saved for the authenticated player');
    assert.ok(logs.every((l) => !l.includes('Mené')), 'no question in logs');

    reply = { stop_reason: 'end_turn', usage: {}, content: [{ type: 'text', text: '{"questions":["Une seule ?"]}' }] };
    assert.equal((await handler(request())).status, 502, 'fewer than 2 questions');
    key = undefined;
    assert.equal((await handler(request())).status, 503);
  } finally {
    globalThis.Deno = previous.Deno;
    console.log = previous.log;
    delete globalThis.__ivClient;
    delete globalThis.__ivCreate;
  }
});

test('interview correction guards: spelling only, names and scores kept, diff for the review step', () => {
  const o = 'Je me suis re concentré je me suis dit que j’allais pas lâcher un seul point j’ai étais focus sur chaque point';
  const c = 'Je me suis reconcentré, je me suis dit que j’allais pas lâcher un seul point, j’ai été focus sur chaque point';
  assert.equal(acceptCorrection(o, c), c);
  assert.equal(acceptCorrection(o, o), null, 'identical');
  assert.equal(acceptCorrection(o, 42), null);
  assert.equal(acceptCorrection('Contre Paul j’ai gagné 6-4 6-2 facile', 'Contre Pierre j’ai gagné 6-4 6-2 facile.'), null, 'name changed');
  assert.equal(acceptCorrection('Contre Paul j’ai gagné 6-4 6-2 facile', 'Contre Paul, j’ai gagné 6-3 6-2 facile.'), null, 'score changed');
  assert.equal(acceptCorrection('Merci a Theo pour le coaching', 'Merci à Théo pour le coaching.'), 'Merci à Théo pour le coaching.', 'accents on a name');
  assert.equal(acceptCorrection('Super match vraiment', 'Un super match, vraiment génial'), null, 'content added');
  assert.equal(acceptCorrection('Le premier set était dur mais après ça allait mieux', 'Le premier set fut difficile, mais ensuite ça allait mieux'), null, 'rephrased');
  const d = correctionDiff(o, c);
  assert.equal(d.changes, 3);
  assert.deepEqual(d.parts.filter((p) => p.ins).map((p) => p.text), ['reconcentré,', ',', 'été']);
  assert.equal(d.parts.map((p) => p.text).join(''), c, 'parts rebuild the corrected text');
  assert.deepEqual(d.summary, ['reconcentré,', 'virgule ajoutée', 'été']);
  assert.deepEqual(correctionDiff('Bien joué bien joué', 'Bien joué').summary, ['« bien joué » retiré']);
});

test('generate-interview correct mode: proposal guarded and saved, never blocks publication', async () => {
  const dir = new URL('../node_modules/.tmp/generate-interview-edge/', import.meta.url);
  await mkdir(dir, { recursive: true });
  const out = new URL('edge-correct.mjs', dir);
  await build({
    entryPoints: [new URL('../supabase/functions/generate-interview/index.ts', import.meta.url).pathname], outfile: out.pathname, bundle: true, platform: 'node', format: 'esm',
    plugins: [{ name: 'mocks', setup(b) {
      b.onResolve({ filter: /^https:/ }, () => ({ path: 'supabase', namespace: 'mock' }));
      b.onResolve({ filter: /^npm:@anthropic-ai\/sdk/ }, () => ({ path: 'anthropic', namespace: 'mock' }));
      b.onLoad({ filter: /^supabase$/, namespace: 'mock' }, () => ({ contents: 'export const createClient=(...args)=>globalThis.__ivClient(...args);' }));
      b.onLoad({ filter: /^anthropic$/, namespace: 'mock' }, () => ({ contents: `class APIError extends Error { constructor(status){ super('api'); this.status=status; } }
        class RateLimitError extends APIError {} class APIConnectionTimeoutError extends Error {}
        export default class Anthropic { static APIError=APIError; static RateLimitError=RateLimitError; static APIConnectionTimeoutError=APIConnectionTimeoutError;
          constructor(options){ globalThis.__ivOptions=options; this.messages={create:p=>globalThis.__ivCreate(p)}; } }` }));
    } }],
  });
  const previous = { Deno: globalThis.Deno, log: console.log };
  const ID = '00000000-0000-0000-0000-0000000000aa';
  const answers = [{ question_id: 'q1', texte: 'J’ai étais focus sur chaque point du match' }, { question_id: 'q2', texte: '' },
    { question_id: 'q3', texte: 'Contre Paul j’ai gagné 6-4 6-2' }];
  let handler, begin, params, reply, saveError = null;
  const calls = [];
  globalThis.Deno = { serve: (fn) => { handler = fn; }, env: { get: (n) => n === 'ANTHROPIC_API_KEY' ? 'sk' : n } };
  globalThis.__ivClient = (url, apiKey) => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u103' } }, error: null }) },
    rpc: async (name, args) => {
      calls.push([name, apiKey, args]);
      if (name === 'interview_correct_begin') return begin;
      return saveError ? { data: null, error: saveError } : { data: args.p_corrected, error: null };
    },
  });
  let created = 0;
  globalThis.__ivCreate = async (p) => { created++; params = p; if (reply instanceof Error) throw reply; return reply; };
  const logs = [];
  console.log = (line) => logs.push(line);
  const request = () => new Request('https://x/functions/v1/generate-interview', {
    method: 'POST', headers: { Authorization: 'Bearer jwt' }, body: JSON.stringify({ interview_id: ID, mode: 'correct', answers }) });
  const corrections = async () => { const res = await handler(request()); assert.equal(res.status, 200); return (await res.json()).corrections; };
  try {
    await import(out.href);
    begin = { data: null, error: { code: '42501', message: 'Refusé.' } };
    assert.equal((await handler(request())).status, 403);
    begin = { data: { status: 'proposed', corrected: [{ question_id: 'q1', texte: 'Déjà.' }] }, error: null };
    assert.deepEqual(await corrections(), [{ question_id: 'q1', texte: 'Déjà.' }], 'reopened: same proposal');
    begin = { data: { status: 'none', answers }, error: null };
    assert.equal(await corrections(), null);
    assert.equal(created, 0, 'no Claude call without status correct');

    begin = { data: { status: 'correct', answers }, error: null };
    reply = { stop_reason: 'end_turn', usage: { input_tokens: 100, output_tokens: 40 }, content: [{ type: 'text', text: JSON.stringify({ corrections: [
      { question_id: 'q1', texte_corrige: 'J’ai été focus sur chaque point du match.' },
      { question_id: 'q3', texte_corrige: 'Contre Pierre, j’ai gagné 6-4 6-2.' },
      { question_id: 'q2', texte_corrige: 'Inventée' }] }) }] };
    calls.length = 0;
    assert.deepEqual(await corrections(), [{ question_id: 'q1', texte: 'J’ai été focus sur chaque point du match.' }], 'name change rejected');
    assert.equal(globalThis.__ivOptions.timeout, 4000);
    assert.equal(globalThis.__ivOptions.maxRetries, 0);
    assert.equal(params.model, 'claude-haiku-5-5');
    assert.match(params.system, /reformuler/);
    assert.ok(!params.messages[0].content.includes('"q2"'), 'empty answers are not sent');
    assert.deepEqual(calls.map(([name, apiKey]) => [name, apiKey]),
      [['interview_correct_begin', 'SUPABASE_ANON_KEY'], ['interview_correct_save', 'SUPABASE_SERVICE_ROLE_KEY']]);
    assert.equal(calls[1][2].p_member, 'u103');
    assert.ok(logs.every((l) => !l.includes('focus') && !l.includes('Paul')), 'no answer in logs');

    reply = { ...reply, content: [{ type: 'text', text: JSON.stringify({ corrections: [{ question_id: 'q1', texte_corrige: answers[0].texte }] }) }] };
    assert.equal(await corrections(), null, 'nothing to correct');
    reply = new Error('délai dépassé');
    assert.equal(await corrections(), null, 'timeout or API error: publish the player text');
    reply = { stop_reason: 'end_turn', usage: {}, content: [{ type: 'text', text: 'pas du json' }] };
    assert.equal(await corrections(), null);
    reply = { stop_reason: 'end_turn', usage: {}, content: [{ type: 'text', text: JSON.stringify({ corrections: [{ question_id: 'q1', texte_corrige: 'J’ai été focus sur chaque point du match.' }] }) }] };
    saveError = { code: 'P0002', message: 'Interview introuvable.' };
    assert.equal(await corrections(), null, 'save failed');
  } finally {
    globalThis.Deno = previous.Deno;
    console.log = previous.log;
    delete globalThis.__ivClient;
    delete globalThis.__ivCreate;
    delete globalThis.__ivOptions;
  }
});
