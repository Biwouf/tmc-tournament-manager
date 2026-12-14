import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { shareableStory as shareParts } from '../shared/videoTemplates/_kit/storyParts.ts';
import { buildRencontresTimeline, buildRencontresStoryParts, toAnimRencontre, lineupSeconds } from '../shared/videoTemplates/rencontres-classique/timeline.ts';
import { splitOpponent, dayParts } from '../shared/videoTemplates/_kit/rencontres.ts';
import { sortByRanking } from '../shared/tennisRankings.ts';

// Story partagée des premiers pas, telle que l'étape la calcule avec le modèle des rencontres.
const shareableStory = (ms, max, opts) => shareParts(buildRencontresStoryParts(ms, max, opts), () => buildRencontresTimeline(ms, opts));

let id = 0;
const r = (date, time, opponent, location = 'home', extra = {}) => ({
  id: String(++id), competitionName: 'Thénégal', gender: 'hommes', ageCategory: 'seniors', teamNumber: 1,
  opponent, location, date, time, ...extra,
});

test('Opponent names are split into town and club, as on the poster', () => {
  assert.deepEqual(splitOpponent('LAUNAGUET RACING TENNIS CLUB 1'), { name: 'LAUNAGUET', sub: 'RACING TENNIS CLUB 1' });
  assert.deepEqual(splitOpponent('TENNIS CLUB GRISOLLES 1'), { name: 'GRISOLLES', sub: 'TENNIS CLUB 1' });
  assert.deepEqual(splitOpponent('LACROIX FALGARDE T.C 1'), { name: 'LACROIX FALGARDE', sub: 'T.C 1' });
  assert.deepEqual(splitOpponent('Figeac Tennis Club'), { name: 'FIGEAC', sub: 'TENNIS CLUB' });
  assert.deepEqual(splitOpponent('TENNIS CLUB AUCAMVILLE 82 1'), { name: 'AUCAMVILLE 82', sub: 'TENNIS CLUB 1' });
  assert.deepEqual(splitOpponent('Villemur A.S Tennis 1'), { name: 'VILLEMUR', sub: 'A.S TENNIS 1' });
  assert.deepEqual(splitOpponent("VALENCE D'AGEN TENNIS CLUB 4"), { name: "VALENCE D'AGEN", sub: 'TENNIS CLUB 4' });
  assert.deepEqual(splitOpponent('  '), { name: 'À DÉTERMINER', sub: '' });
  assert.deepEqual(splitOpponent('TENNIS'), { name: 'TENNIS', sub: '' });
});

test('Dates read like the skill (1er for the first of the month)', () => {
  assert.deepEqual(dayParts('2026-11-01'), { day: 'DIMANCHE', num: '1er', month: 'NOVEMBRE', label: 'Dimanche 1er novembre' });
  assert.deepEqual(dayParts('2026-11-08'), { day: 'DIMANCHE', num: '8', month: 'NOVEMBRE', label: 'Dimanche 8 novembre' });
});

test('Card data: time, category tag, team and home/away', () => {
  const m = toAnimRencontre(r('2026-11-08', '09:00', 'MOISSAC TENNIS CLUB 1', 'away', { gender: 'femmes', ageCategory: '35_ans', teamNumber: 3 }));
  assert.deepEqual(m, { time: '9h', comp: 'Thénégal', tag: 'FEMMES · +35 ANS', team: 'ÉQUIPE 3', opp: { name: 'MOISSAC', sub: 'TENNIS CLUB 1' }, home: false });
});

test('Final-phase cards carry an upper-case stage; pool cards carry none', () => {
  assert.equal(toAnimRencontre(r('2026-12-06', '09:00', 'ONET TC 1', 'away', { stage: '1/4 de finale' })).stage, '1/4 DE FINALE');
  assert.equal(toAnimRencontre(r('2026-12-06', '09:00', 'A TC 1', 'home', { stage: 'Finale' })).stage, 'FINALE');
  assert.equal('stage' in toAnimRencontre(r('2026-12-06', '09:00', 'A TC 1', 'home', { stage: null })), false);
});

test('Durations: 1 day / 1 match ≈ 11 s, 1 day / 3 matches ≈ 14 s, no recap on one screen', () => {
  const one = buildRencontresTimeline([r('2026-11-08', '09:00', 'A TC 1')]);
  assert.equal(one.total.toFixed(1), '11.4');
  assert.equal(one.recap, null);
  assert.deepEqual([one.W, one.H], [1080, 1920]);
  assert.equal(one.cards[0].CH, 400);

  const three = buildRencontresTimeline([r('2026-11-08', '09:00', 'A TC 1'), r('2026-11-08', '09:00', 'B TC 1', 'away'), r('2026-11-08', '14:00', 'C TC 1', 'away')]);
  assert.equal(three.total.toFixed(1), '14.4');
  assert.equal(three.recap, null);
  assert.deepEqual(three.cards.map((c) => c.CH), [320, 320, 320]);
  assert.equal(three.days[0].hours, '9h · 14h');
  assert.deepEqual([three.nHome, three.nAway], [1, 2]);
});

// 0,9 + 2 × (2,3 + 6,5) + récap 6,5 + clôture 4,7
test('2 days / 6 matches: one screen per day, recap, 30.2 s', () => {
  const sat = ['09:00', '09:00', '14:00'].map((t, i) => r('2026-11-07', t, `S${i} TC 1`, i % 2 ? 'away' : 'home'));
  const sun = ['09:00', '09:00', '09:00'].map((t, i) => r('2026-11-08', t, `D${i} TC 1`));
  const tl = buildRencontresTimeline([...sat, ...sun]);
  assert.deepEqual(tl.days.map((d) => [d.label, d.matches.length]), [['Samedi 7 novembre', 3], ['Dimanche 8 novembre', 3]]);
  assert.ok(tl.recap);
  assert.equal(tl.total.toFixed(1), '30.2');
  // balayages : changement de jour, récap, écran final
  assert.equal(tl.wipes.length, 3);
});

test('4 matches on a day split 2 + 2, 5 split 3 + 2', () => {
  const day = (n) => buildRencontresTimeline(Array.from({ length: n }, (_, i) => r('2026-11-08', '09:00', `X${i} TC 1`)));
  assert.deepEqual(day(4).cards.map((c) => c.CH), [400, 400, 400, 400]);
  assert.ok(day(4).recap);
  assert.deepEqual(day(5).cards.map((c) => c.CH), [320, 320, 320, 400, 400]);
});

test('Recap of 8 matches on 3 days stays above the bottom safe zone', () => {
  const dates = ['2026-11-06', '2026-11-07', '2026-11-07', '2026-11-07', '2026-11-08', '2026-11-08', '2026-11-08', '2026-11-08'];
  const tl = buildRencontresTimeline(dates.map((d, i) => r(d, '09:00', `X${i} TC 1`)));
  const rows = tl.recap.items.filter((it) => it.type === 'row');
  assert.equal(rows.length, 8);
  assert.ok(rows.at(-1).y + tl.recap.rowH <= 1650, `dernière ligne à ${rows.at(-1).y + tl.recap.rowH}`);
  assert.ok(tl.recap.rowH >= 80);
});

test('Facebook story: one part under 30 s, otherwise split between screens, each part a full story', () => {
  const day = (date, n) => Array.from({ length: n }, (_, i) => r(date, '09:00', `CLUB${i} TC 1`));
  const three = day('2026-11-08', 3);
  assert.deepEqual(buildRencontresStoryParts(three), [buildRencontresTimeline(three)]);

  // Un jour de 6 : 3 + 3 et un récap, 28,2 s → une seule story
  const six = day('2026-11-08', 6);
  assert.deepEqual(buildRencontresStoryParts(six), [buildRencontresTimeline(six)]);

  // Deux jours de 3 : un écran par jour et un récap, 30,2 s → une story par jour, sans récap
  const twoDays = [...day('2026-11-07', 3), ...day('2026-11-08', 3)];
  assert.ok(buildRencontresTimeline(twoDays).total > 30);
  const p6 = buildRencontresStoryParts(twoDays);
  assert.deepEqual(p6.map((tl) => [tl.cards.length, tl.recap]), [[3, null], [3, null]]);

  // Deux jours de 4 (l'affiche en compte 8 au plus) : une story par jour, chacune avec son récap
  const eight = [...day('2026-11-14', 4), ...day('2026-11-15', 4)];
  const p8 = buildRencontresStoryParts(eight);
  assert.deepEqual(p8.map((tl) => tl.days.map((d) => d.date)), [['2026-11-14'], ['2026-11-15']]);
  assert.ok(p8.every((tl) => tl.total <= 30 && tl.recap));
  assert.equal(buildRencontresStoryParts(eight, 60).length, 1);
});

test('Onboarding (W1): under 30 s the whole story is shared; above, only the first part, the full length kept to say so', () => {
  const day = (date, n) => Array.from({ length: n }, (_, i) => r(date, '09:00', `CLUB${i} TC 1`));
  const three = day('2026-11-22', 3);
  const one = shareableStory(three);
  assert.deepEqual([one.parts, one.tl, one.fullSeconds], [1, buildRencontresTimeline(three), buildRencontresTimeline(three).total]);
  const eight = [...day('2026-11-21', 4), ...day('2026-11-22', 4)];
  const first = shareableStory(eight);
  assert.equal(first.parts, 2);
  assert.deepEqual(first.tl, buildRencontresStoryParts(eight)[0]);
  assert.deepEqual(first.tl.days.map((d) => d.date), ['2026-11-21']);
  assert.ok(first.tl.total <= 30);
  assert.equal(first.fullSeconds, buildRencontresTimeline(eight).total);
});

const player = (firstName, lastName, ranking, isCaptain = false) => ({ firstName, lastName, ranking, isCaptain });
const squad = (n) => Array.from({ length: n }, (_, i) => player(`P${i}`, `NOM${i}`, '15/2'));
const withCompo = (ms, n = 3) => ms.map((m) => ({ ...m, compo: squad(n) }));

test('Rankings sort from best to worst: -15 … 0, 1/6 … 15, 15/1 … 40, NC, then unranked', () => {
  const order = ['-15', '-4/6', '-2/6', '0', '1/6', '5/6', '15', '15/1', '15/5', '30', '30/1', '30/5', '40', 'NC'];
  const shuffled = [...order].reverse().flatMap((r, i) => (i === 3 ? [null, r, ''] : [r]));
  assert.deepEqual(sortByRanking(shuffled, (r) => r), [...order, null, '']);
  assert.deepEqual(sortByRanking(['nc', ' 15/1 ', 'Top', '40/1', '40'], (r) => r), ['Top', ' 15/1 ', '40', '40/1', 'nc']);
  // tri stable : à classement égal, l'ordre reçu (par nom, `team_compo_get`) est gardé
  const ps = [player('A', 'ALPHA', '30'), player('B', 'BRAVO', '15'), player('C', 'CHARLIE', '30')];
  assert.deepEqual(sortByRanking(ps, (p) => p.ranking).map((p) => p.lastName), ['BRAVO', 'ALPHA', 'CHARLIE']);
});

test('Compo off: the story is the current one, whatever compo data the matches carry', () => {
  const day = (date, n) => Array.from({ length: n }, (_, i) => r(date, '09:00', `CLUB${i} TC 1`));
  for (const ms of [day('2026-11-08', 1), day('2026-11-08', 3), [...day('2026-11-07', 3), ...day('2026-11-08', 3)], [...day('2026-11-14', 4), ...day('2026-11-15', 4)]]) {
    const base = buildRencontresTimeline(ms);
    assert.deepEqual(buildRencontresTimeline(withCompo(ms)), base);
    assert.deepEqual(buildRencontresTimeline(withCompo(ms), { compo: false }), base);
    assert.deepEqual(base.lineups, []);
    assert.ok(base.days.every((d) => d.matches.every((m) => !('players' in m))));
    assert.deepEqual(buildRencontresStoryParts(withCompo(ms)), buildRencontresStoryParts(ms));
  }
  // repères de la story d'origine (2 jours de 3) : cartes, balayages, durée
  const tl = buildRencontresTimeline([...day('2026-11-07', 3), ...day('2026-11-08', 3)]);
  assert.deepEqual(tl.cards.map((c) => +c.s.toFixed(2)), [3.2, 3.7, 4.2, 12, 12.5, 13]);
  assert.deepEqual(tl.wipes.map((w) => +w.toFixed(2)), [9.7, 18.5, 25.5]);
  assert.equal(tl.total.toFixed(1), '30.2');
});

test('Compo on: one screen per match, 0.7 + 0.28 × players + 3.6 s, 2.9 s without compo, 0.3 s wipe before each', () => {
  assert.equal(lineupSeconds(3).toFixed(2), '5.14');
  assert.equal(lineupSeconds(0), 2.9);
  const one = buildRencontresTimeline(withCompo([r('2026-11-29', '14:00', 'A TC 1')]), { compo: true });
  assert.deepEqual(one.cards, []);
  assert.equal(one.lineups.length, 1);
  const [L] = one.lineups;
  // la grosse date (0,9 → 2,9 s) : le balayage part à 2,8 s, pendant sa réduction
  assert.deepEqual([one.days[0].compact, one.wipes[0], +L.start.toFixed(2), +(L.end - L.start).toFixed(2)], [2.9, 2.8, 3.1, 5.14]);
  assert.equal(L.dayLabel, 'Dimanche 29 novembre');
  assert.equal(one.recap, null);
  assert.equal(one.total.toFixed(2), '12.94');

  const none = buildRencontresTimeline([r('2026-11-29', '14:00', 'A TC 1'), r('2026-11-29', '09:00', 'B TC 1')], { compo: true });
  assert.deepEqual(none.lineups.map((l) => [l.m.opp.name, l.m.time, l.m.players, +(l.end - l.start).toFixed(2)]), [['B', '9h', [], 2.9], ['A', '14h', [], 2.9]]);
  assert.ok(none.recap, 'two match screens: recap');
  assert.deepEqual(none.lineups.map((l) => +l.start.toFixed(2)), [3.1, 6.3]);
});

test('Compo on: players sorted by ranking, guests by first name, captain kept', () => {
  const m = { ...r('2026-11-29', '09:00', 'A TC 1'), compo: [player('Léa', 'MARTIN', '30/1'), player('Zoé', '', null), player('Ana', 'DURAND', '15/3', true)] };
  const tl = buildRencontresTimeline([m], { compo: true });
  assert.deepEqual(tl.lineups[0].m.players, [
    { first: 'Ana', last: 'DURAND', rank: '15/3', captain: true },
    { first: 'Léa', last: 'MARTIN', rank: '30/1', captain: false },
    { first: 'Zoé', last: '', rank: '', captain: false },
  ]);
  // le récap reprend les mêmes joueurs (visages)
  const two = buildRencontresTimeline([m, r('2026-11-29', '14:00', 'B TC 1')], { compo: true });
  assert.deepEqual(two.recap.items.filter((it) => it.type === 'row').map((it) => it.m.players.length), [3, 0]);
});

test('Compo on, Facebook story: split between two match screens, each part opening on its day', () => {
  // 4 rencontres de 4 joueurs le même jour : 37 s → 2 parties de 2 écrans
  const four = withCompo(['09:00', '09:00', '14:00', '14:00'].map((t, i) => r('2026-11-29', t, `CLUB${i} TC 1`)), 4);
  assert.ok(buildRencontresTimeline(four, { compo: true }).total > 30);
  const parts = buildRencontresStoryParts(four, undefined, { compo: true });
  assert.equal(parts.length, 2);
  assert.ok(parts.every((p) => p.total <= 30 && p.days.length === 1 && p.days[0].start === 0.9 && p.cards.length === 0));
  assert.deepEqual(parts.map((p) => p.lineups.map((l) => l.m.opp.name)), [['CLUB0', 'CLUB1'], ['CLUB2', 'CLUB3']]);

  // deux jours : aucune partie ne commence sans l'intro de son jour
  const twoDays = withCompo([...['09:00', '14:00', '16:00'].map((t, i) => r('2026-11-28', t, `S${i} TC 1`)), ...['09:00', '14:00'].map((t, i) => r('2026-11-29', t, `D${i} TC 1`))], 4);
  const p2 = buildRencontresStoryParts(twoDays, undefined, { compo: true });
  assert.ok(p2.length >= 2);
  assert.deepEqual(p2.flatMap((p) => p.lineups.map((l) => l.m.opp.name)), ['S0', 'S1', 'S2', 'D0', 'D1']);
  for (const p of p2) {
    assert.ok(p.total <= 30);
    for (const d of p.days) assert.ok(p.lineups.filter((l) => l.dayLabel === d.label).every((l) => l.start > d.start));
  }

  // partage W1 : la première partie, avec la durée de la vidéo entière
  const share = shareableStory(four, undefined, { compo: true });
  assert.deepEqual([share.parts, share.tl, share.fullSeconds], [2, parts[0], buildRencontresTimeline(four, { compo: true }).total]);
});

test('Partners show from the recap on, rows kept above their panel; final screen only when there is no recap or no room', () => {
  const day = (date, n) => Array.from({ length: n }, (_, i) => r(date, '09:00', `CLUB${i} TC 1`));
  const four = day('2026-11-29', 4);
  const base = buildRencontresTimeline(four);
  const tl = buildRencontresTimeline(four, { partners: 4 });
  assert.equal(base.partners, base.end + 0.7);
  assert.equal(tl.partners, tl.recap.start + 0.3);
  assert.equal(tl.recap.partners, true);
  assert.equal(tl.total, base.total, 'same length, only the partners arrive earlier');
  const lastRow = (t) => { const rows = t.recap.items.filter((it) => it.type === 'row'); return rows.at(-1).y + t.recap.rowH; };
  assert.ok(lastRow(tl) <= 1920 - 270 - 126 - 24);
  // deux rangées de partenaires (plus de 5 logos) : panneau plus haut
  const ten = buildRencontresTimeline([...day('2026-11-28', 3), ...day('2026-11-29', 3)], { partners: 10, compo: true });
  assert.ok(ten.recap.partners && lastRow(ten) <= 1920 - 270 - 166 - 24 && ten.recap.rowH >= 80);
  // 8 rencontres sur 3 jours et 2 rangées : pas la place, partenaires à l'écran final seulement
  const dates = ['2026-11-06', '2026-11-07', '2026-11-07', '2026-11-07', '2026-11-08', '2026-11-08', '2026-11-08', '2026-11-08'];
  const eight = dates.map((d, i) => r(d, '09:00', `X${i} TC 1`));
  const tight = buildRencontresTimeline(eight, { partners: 10 });
  assert.deepEqual([tight.recap.partners, tight.partners, tight.recap.rowH], [false, tight.end + 0.7, buildRencontresTimeline(eight).recap.rowH]);
  // une seule rencontre, pas de récap : partenaires à l'écran final
  const one = buildRencontresTimeline(day('2026-11-29', 1), { partners: 4 });
  assert.equal(one.partners, one.end + 0.7);
  // les stories gardent l'option
  assert.ok(buildRencontresStoryParts(four, undefined, { partners: 4 }).every((p) => !p.recap || p.recap.partners));
});

// `encodeAnimation.ts` sans navigateur : WebCodecs, canvas et muxer simulés, rendu neutralisé.
function loadEncoder() {
  const ts = createRequire(import.meta.url)('typescript');
  const file = new URL('../src/components/videoExport/encodeAnimation.ts', import.meta.url);
  const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const mod = { exports: {} };
  const stubs = {
    'mp4-muxer': { ArrayBufferTarget: class { buffer = new ArrayBuffer(8); }, Muxer: class { constructor(o) { this.target = o.target; } addVideoChunk() {} finalize() {} } },
    '../../../shared/videoTemplates/_kit/palette': { animationPalette: () => ({}) },
    '../../../shared/videoTemplates/registry': { templateById: (id) => (id === 'rencontres-classique' ? { render() {} } : undefined) },
  };
  vm.runInThisContext(`(function(require,module,exports){${code}\n})`)((name) => stubs[name] ?? {}, mod, mod.exports);
  return mod.exports;
}

test('Encoding bitrate: 8 Mb/s by default (/medias), 4 Mb/s when asked (onboarding share)', async () => {
  const configured = [];
  globalThis.VideoEncoder = class {
    static async isConfigSupported(config) { return { supported: config.codec === 'avc1.640032' }; }
    state = 'configured'; encodeQueueSize = 0;
    configure(config) { configured.push(config.bitrate); }
    encode() {} async flush() {} close() { this.state = 'closed'; }
  };
  globalThis.VideoFrame = class { close() {} };
  globalThis.OffscreenCanvas = class { getContext() { return {}; } };
  // Le `MessageChannel` de `yieldTask` garderait le processus ouvert : un tour de boucle suffit ici.
  const Channel = globalThis.MessageChannel;
  globalThis.MessageChannel = class { port1 = {}; port2 = { postMessage: () => setImmediate(() => this.port1.onmessage()) }; };
  try {
    const { pickEncoderConfig, encodeAnimation, DEFAULT_BITRATE, SHARE_BITRATE } = loadEncoder();
    assert.deepEqual([DEFAULT_BITRATE, SHARE_BITRATE], [8_000_000, 4_000_000]);
    assert.equal((await pickEncoderConfig(1080, 1920)).bitrate, 8_000_000);
    assert.equal((await pickEncoderConfig(1080, 1920, SHARE_BITRATE)).bitrate, 4_000_000);
    const tl = { W: 1080, H: 1920, total: 0.2 };
    await encodeAnimation({ templateId: 'rencontres-classique', tl, color: '#f26524', texts: {}, assets: {} }, () => {});
    await encodeAnimation({ templateId: 'rencontres-classique', tl, color: '#f26524', texts: {}, assets: {}, bitrate: SHARE_BITRATE }, () => {});
    assert.deepEqual(configured, [8_000_000, 4_000_000], 'the job bitrate reaches the encoder, /medias unchanged');
  } finally {
    delete globalThis.VideoEncoder; delete globalThis.VideoFrame; delete globalThis.OffscreenCanvas;
    globalThis.MessageChannel = Channel;
  }
});
