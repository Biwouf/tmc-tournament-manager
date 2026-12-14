// Compo d'équipe dans les modèles Affiche, Court et Broadcast, et travelling lent (Ken Burns) du
// modèle Classique : données, mises en page de 2 à 6 joueurs, durées, bornes du travelling.
import test from 'node:test';
import assert from 'node:assert/strict';
import { toTplRencontre, groupDays } from '../shared/videoTemplates/_kit/rencontres.ts';
import { toTplPlayers, playerPhotoUrls, playerPhoto, playerBig, playerSmall, lineupRows, lineupGrid, lineupCols, kenBurnsRect, FACE_CROP } from '../shared/videoTemplates/_kit/lineup.ts';
import { buildAfficheTimeline, buildAfficheStoryParts } from '../shared/videoTemplates/rencontres-affiche/timeline.ts';
import { buildCourtTimeline, buildCourtStoryParts } from '../shared/videoTemplates/rencontres-court/timeline.ts';
import { lineupCardHeight, portraitD } from '../shared/videoTemplates/rencontres-court/lineupLayout.ts';
import { buildBroadcastTimeline, buildBroadcastParts } from '../shared/videoTemplates/rencontres-broadcast/timeline.ts';
import { buildRencontresTimeline, toAnimPlayers } from '../shared/videoTemplates/rencontres-classique/timeline.ts';

const P = (firstName, lastName, ranking, isCaptain = false, photoUrl) => ({ firstName, lastName, ranking, isCaptain, ...(photoUrl ? { photoUrl } : {}) });
const SQUAD = [
  P('Gatien', 'Barthe', '30/1'), P('Simon', 'Richard', '15/2', true, 'https://x.test/simon.jpg'), P('Benoît', 'Custody', null),
  P('Jérémy', 'Raimondi', '-4/6', false, 'https://x.test/jeremy.jpg'), P('Alexandre', 'Saint-André', '15/5'), P('Théo', 'De La Fontaine-Beaumarchais', '30/3'),
];
let id = 0;
const r = (time, opponent, location, teamNumber, compo) => ({
  id: String(++id), competitionName: "Challenge d'Hiver Codep", gender: 'hommes', ageCategory: 'seniors', teamNumber, opponent, location,
  date: '2026-11-29', time, ...(compo ? { compo } : {}),
});
const four = (compo) => [
  r('08:00', 'MONTBARTIER TENNIS CLUB 1', 'home', 3, compo), r('09:00', "VALENCE D'AGEN TENNIS CLUB 4", 'away', 4, compo),
  r('09:00', 'MONTBARTIER TENNIS CLUB 1', 'away', 1, compo), r('09:30', 'THÉOPOLITAIN LAGARDAIS TENNIS 4', 'home', 2, compo),
];
const BUILDERS = [
  ['affiche', buildAfficheTimeline, buildAfficheStoryParts],
  ['court', buildCourtTimeline, buildCourtStoryParts],
  ['broadcast', buildBroadcastTimeline, buildBroadcastParts],
];

test('Players: sorted from best to worst ranking, captain kept, photo URL trimmed, monogram initials', () => {
  const ps = toTplPlayers(SQUAD);
  assert.deepEqual(ps.map((p) => p.last), ['Raimondi', 'Richard', 'Saint-André', 'Barthe', 'De La Fontaine-Beaumarchais', 'Custody']);
  assert.deepEqual(ps.map((p) => p.rank), ['-4/6', '15/2', '15/5', '30/1', '30/3', '']);
  assert.equal(ps.filter((p) => p.captain).length, 1);
  assert.equal(ps[1].initials, 'SR');
  assert.equal(ps[1].photo, 'https://x.test/simon.jpg');
  assert.equal(ps[0].photo, 'https://x.test/jeremy.jpg');
  assert.equal(ps[2].photo, null);
  assert.deepEqual(toTplPlayers(undefined), []);
  assert.equal(toTplPlayers([P('Rachel', '', '40')])[0].initials, 'R');
  assert.equal(toTplPlayers([P(' ', ' ', '40')])[0].initials, '');
});

test('Guest with first name only: big name is the first name, no small line', () => {
  const [g] = toTplPlayers([P('Rachel', '', '40')]);
  assert.equal(playerBig(g), 'RACHEL');
  assert.equal(playerSmall(g), '');
  const [h] = toTplPlayers([P('Simon', 'Richard', '15/2')]);
  assert.equal(playerBig(h), 'RICHARD');
  assert.equal(playerSmall(h), 'Simon');
});

test('Lineup option: players present only with the compo option, [] when not entered yet', () => {
  const ms = four(SQUAD);
  assert.equal(toTplRencontre(ms[0]).players, null);
  assert.equal(toTplRencontre(ms[0], true).players.length, 6);
  assert.deepEqual(toTplRencontre(four()[0], true).players, []);
  assert.equal(groupDays(ms)[0].matches[0].players, null);
  assert.equal(groupDays(ms, true)[0].matches[0].players.length, 6);
});

test('Photos: URLs deduplicated for loading, bitmap looked up by URL, failed load or no photo → null (monogram)', () => {
  assert.deepEqual(playerPhotoUrls(four(SQUAD)), ['https://x.test/simon.jpg', 'https://x.test/jeremy.jpg']);
  assert.deepEqual(playerPhotoUrls(four()), []);
  const [a, b] = [toTplPlayers(SQUAD)[0], toTplPlayers(SQUAD)[2]];
  assert.deepEqual(playerPhoto(a, { 'https://x.test/jeremy.jpg': { fake: 1 } }), { fake: 1 });
  assert.equal(playerPhoto(a, {}), null);
  assert.equal(playerPhoto(b, { 'https://x.test/jeremy.jpg': { fake: 1 } }), null);
  assert.equal(playerPhoto(a, undefined), null);
});

test('Layouts: 2 to 9 players fit their area, in order, without overlap; last row centred', () => {
  const area = { x: 56, y: 650, w: 968, h: 880 };
  for (let n = 2; n <= 9; n++) {
    const rows = lineupRows(n, area, { gap: 14, maxH: 172 });
    assert.equal(rows.length, n);
    rows.forEach((s, i) => {
      assert.ok(s.y >= area.y - 1e-6 && s.y + s.h <= area.y + area.h + 1e-6, `rows ${n}/${i}`);
      assert.ok(s.h <= 172 + 1e-6 && s.h > 60, `rows ${n}/${i} height ${s.h}`);
      if (i) assert.ok(s.y >= rows[i - 1].y + rows[i - 1].h, `rows ${n}/${i} overlap`);
    });
    const { slots, cols, rows: nr } = lineupGrid(n, { x: 36, y: 128, w: 828, h: 640 }, { gap: 10, ratio: 1.3 });
    assert.equal(cols, lineupCols(n));
    assert.equal(slots.length, n);
    assert.equal(nr, Math.ceil(n / cols));
    slots.forEach((s, i) => {
      assert.ok(s.x >= 36 - 1e-6 && s.x + s.w <= 36 + 828 + 1e-6 && s.y >= 128 - 1e-6 && s.y + s.h <= 128 + 640 + 1e-6, `grid ${n}/${i}`);
      slots.slice(0, i).forEach((o) => assert.ok(s.x >= o.x + o.w || o.x >= s.x + s.w || s.y >= o.y + o.h || o.y >= s.y + s.h, `grid ${n}/${i} overlap`));
    });
    // Dernière rangée centrée : marges gauche et droite égales
    const last = slots.filter((s) => s.y === slots[n - 1].y);
    assert.ok(Math.abs((last[0].x - 36) - (36 + 828 - (last.at(-1).x + last.at(-1).w))) < 1e-6, `grid ${n} centred`);
  }
  assert.deepEqual(lineupRows(0, area, { gap: 1, maxH: 1 }), []);
  assert.deepEqual(lineupGrid(0, area, { gap: 1, ratio: 1 }).slots, []);
});

test('Court lineup card: 2 to 6 players stay under the header (y ≥ 220) and above the bottom safe zone', () => {
  for (let n = 0; n <= 6; n++) {
    const h = lineupCardHeight(n);
    // Posée à ~1300 px (spot projeté, caméra py = 1300) moins 26 px ; l’en-tête compact finit à y ≈ 410.
    assert.ok(1300 - 26 - h >= 440, `card of ${n} players reaches y=${1300 - 26 - h}`);
    if (n) assert.ok(portraitD(n) >= 170);
  }
});

test('Timelines without the compo option are unchanged (no lineup screen)', () => {
  for (const [name, build] of BUILDERS) {
    const tl = build(four(SQUAD));
    assert.ok(tl.total >= 15 && tl.total <= 20, `${name}: ${tl.total}`);
    assert.equal(tl.lineups?.length ?? 0, 0, name);
    assert.equal(build(four(SQUAD)).total, build(four(SQUAD), { compo: false }).total, name);
  }
  assert.ok(buildCourtTimeline(four(SQUAD)).legs.every((l) => l.lineup === null));
});

test('Compo: 4 matches with a squad, one lineup per match right after its face-à-face', () => {
  for (const [name, build, parts] of BUILDERS) {
    const tl = build(four(SQUAD), { compo: true });
    assert.ok(tl.total > build(four(SQUAD)).total, `${name}: ${tl.total}`);
    // Affiche laisse le temps de lire la compo (4 s) : 4 rencontres passent en 2 stories.
    const expected = name === 'affiche' ? 2 : 1;
    if (expected === 1) assert.ok(tl.total <= 30, `${name}: ${tl.total}`);
    assert.equal(parts(four(SQUAD), 30, { compo: true }).length, expected, `${name} ${expected} part(s)`);
  }
  const a = buildAfficheTimeline(four(SQUAD), { compo: true });
  assert.equal(a.lineups.length, 4);
  a.lineups.forEach((l, i) => {
    assert.equal(l.s, a.screens[i].e);
    assert.equal(l.m.players.length, 6);
    assert.ok(l.e > l.s);
    if (i < 3) assert.equal(l.e, a.screens[i + 1].s);
  });
  for (const c of a.cuts) assert.equal((c * 2) % 1, 0, `affiche cut ${c} on the beat`);
  assert.equal(a.cuts.length, 1 + 8);
  const b = buildBroadcastTimeline(four(SQUAD), { compo: true });
  assert.deepEqual(b.segs.map((s) => s.kind), ['intro', 'match', 'lineup', 'match', 'lineup', 'match', 'lineup', 'match', 'lineup', 'recap', 'outro']);
  b.segs.slice(1).forEach((x, i) => {
    assert.equal(x.s, b.segs[i].e);
    assert.ok(x.from < x.s && x.from >= b.segs[i].s);
  });
  assert.ok(Math.abs(b.segs.at(-1).e - b.total) < 1e-9);
  const c = buildCourtTimeline(four(SQUAD), { compo: true });
  c.legs.forEach((leg, i) => {
    assert.ok(leg.lineup, `lineup ${i}`);
    assert.equal(leg.lineup.s, leg.e);
    assert.ok(leg.lineup.impact > leg.lineup.s && leg.lineup.e > leg.lineup.impact);
    const arc = c.arcs.find((x) => Math.abs(x.t1 - leg.lineup.impact) < 1e-9);
    assert.ok(arc, `ball arc for lineup ${i}`);
    assert.deepEqual(arc.p1, leg.lineup.spot);
    if (i < 3) assert.ok(Math.abs(c.legs[i + 1].s - leg.lineup.e) < 1e-9);
  });
  for (let i = 1; i < c.arcs.length; i++) assert.ok(c.arcs[i].t0 >= c.arcs[i - 1].t0 - 1e-9, `arc order ${i}`);
  for (let i = 1; i < c.cams.length; i++) assert.ok(c.cams[i].t >= c.cams[i - 1].t);
});

test('Compo not entered yet ("Compo à venir"): short placeholder screen, still one per match', () => {
  for (const [name, build] of BUILDERS) {
    const withSquad = build(four(SQUAD), { compo: true }), empty = build(four(), { compo: true }), off = build(four());
    assert.ok(empty.total < withSquad.total && empty.total > off.total, `${name} ${off.total} < ${empty.total} < ${withSquad.total}`);
  }
  assert.equal(buildAfficheTimeline(four(), { compo: true }).lineups.length, 4);
  assert.ok(buildBroadcastTimeline(four(), { compo: true }).segs.some((s) => s.kind === 'lineup'));
});

// Brief « visuels d'annonce » §4 (14/12/2026) : compo masquée pour une équipe jeune, rencontre par rencontre.
test('Hidden compo (youth team): no lineup screen for that match only, the others keep theirs', () => {
  const hide = (ms, k) => ms.map((m, i) => (i === k ? { ...m, compoHidden: true } : m));
  assert.equal(toTplRencontre({ ...four(SQUAD)[0], compoHidden: true }, true).players, null);
  for (const [name, build] of BUILDERS) {
    const all = build(four(SQUAD), { compo: true }), one = build(hide(four(SQUAD), 1), { compo: true }), off = build(four(SQUAD));
    assert.ok(one.total < all.total && one.total > off.total, `${name} ${off.total} < ${one.total} < ${all.total}`);
  }
  const a = buildAfficheTimeline(hide(four(SQUAD), 1), { compo: true });
  assert.deepEqual(a.lineups.map((l) => l.i), [0, 2, 3]);
  assert.equal(a.cuts.length, 1 + 7);
  for (let i = 1; i < a.cuts.length; i++) assert.ok(a.cuts[i] > a.cuts[i - 1]);
  const b = buildBroadcastTimeline(hide(four(SQUAD), 1), { compo: true });
  assert.deepEqual(b.segs.map((x) => x.kind), ['intro', 'match', 'lineup', 'match', 'match', 'lineup', 'match', 'lineup', 'recap', 'outro']);
  b.segs.slice(1).forEach((x, i) => assert.equal(x.s, b.segs[i].e));
  const c = buildCourtTimeline(hide(four(SQUAD), 1), { compo: true });
  assert.deepEqual(c.legs.map((l) => !!l.lineup), [true, false, true, true]);
  for (let i = 1; i < c.arcs.length; i++) assert.ok(c.arcs[i].t0 >= c.arcs[i - 1].t0 - 1e-9, `arc order ${i}`);
  // Classique : un écran par rencontre, sans joueurs (ni « Compo à venir ») pour celle qui est masquée.
  const k = buildRencontresTimeline(hide(four(SQUAD), 1), { compo: true });
  assert.equal(k.lineups.length, 4);
  assert.equal(k.lineups.filter((l) => l.m.players === undefined).length, 1);
  assert.equal(k.lineups.filter((l) => l.m.players?.length === 6).length, 3);
});

test('Compo with 8+ matches: every part ≤ 30 s, every match kept', () => {
  const many = Array.from({ length: 10 }, (_, i) => r(`${8 + (i % 8)}:00`, `CLUB ${i} TC 1`, i % 2 ? 'away' : 'home', i + 1, SQUAD.slice(0, 2 + (i % 5))));
  for (const [name, , parts] of BUILDERS) {
    const ps = parts(many, 30, { compo: true });
    assert.ok(ps.length > 1, name);
    for (const p of ps) assert.ok(p.total <= 30, `${name}: ${p.total}`);
    assert.equal(ps.reduce((a, p) => a + p.n, 0), 10, name);
  }
});

test('Compo with 2 to 6 players, then 1 match alone: no recap, timelines stay finite', () => {
  for (let n = 1; n <= 6; n++) {
    for (const [name, build] of BUILDERS) {
      const tl = build([r('10:00', 'AUCH TENNIS CLUB 1', 'home', 1, SQUAD.slice(0, n))], { compo: true });
      assert.equal(tl.recap, null, name);
      assert.ok(Number.isFinite(tl.total) && tl.total < 30, `${name} ${n}: ${tl.total}`);
    }
  }
});

/* ---------- Travelling lent (Ken Burns) ---------- */
const FRAMES = [[512, 512, 475, 268], [512, 512, 900, 600], [4032, 3024, 475, 268], [640, 1138, 268, 268], [1920, 1080, 310, 268], [512, 512, 300, 300]];
const CROPS = [FACE_CROP, { x: 50, y: 40, zoom: 1 }, { x: 0, y: 0, zoom: 1 }, { x: 100, y: 100, zoom: 1 }, { x: 22, y: 71, zoom: 1.8 }, { x: 50, y: 50, zoom: 3 }];

test('Ken Burns: the rectangle never leaves the image, nor the base framing, whatever the crop', () => {
  for (const [iw, ih, fw, fh] of FRAMES) for (const crop of CROPS) for (let index = 0; index < 6; index++) for (const amount of [0.05, 0.09, 0.14]) {
    const base = kenBurnsRect(iw, ih, fw, fh, 0, { crop, index, amount });
    for (let k = 0; k <= 40; k++) {
      const q = kenBurnsRect(iw, ih, fw, fh, k / 40, { crop, index, amount });
      const eps = 1e-6;
      assert.ok(q.sx >= -eps && q.sy >= -eps && q.sx + q.sw <= iw + eps && q.sy + q.sh <= ih + eps, `inside image ${iw}x${ih} ${JSON.stringify(crop)} #${index} t=${k / 40}`);
      assert.ok(q.sx >= base.sx - eps && q.sy >= base.sy - eps && q.sx + q.sw <= base.sx + base.sw + eps && q.sy + q.sh <= base.sy + base.sh + eps, 'inside base framing');
      assert.ok(Math.abs(q.sw / q.sh - fw / fh) < 1e-6, 'same aspect as the frame');
    }
  }
});

test('Ken Burns: starts on the base framing, gentle zoom (≤ amount), monotonic, smooth, deterministic', () => {
  const [iw, ih, fw, fh] = [512, 512, 475, 268], o = { index: 1, amount: 0.09 };
  const first = kenBurnsRect(iw, ih, fw, fh, 0, o), last = kenBurnsRect(iw, ih, fw, fh, 1, o);
  assert.ok(Math.abs(first.sw / last.sw - 1.09) < 1e-9, 'zoom-in of exactly 9 %');
  assert.deepEqual(kenBurnsRect(iw, ih, fw, fh, -3, o), first, 'clamped before the start');
  assert.deepEqual(kenBurnsRect(iw, ih, fw, fh, 7, o), last, 'clamped after the end');
  assert.deepEqual(kenBurnsRect(iw, ih, fw, fh, 0.37, o), kenBurnsRect(iw, ih, fw, fh, 0.37, o));
  let prev = first, maxStep = 0;
  for (let k = 1; k <= 200; k++) {
    const q = kenBurnsRect(iw, ih, fw, fh, k / 200, o);
    assert.ok(q.sw <= prev.sw + 1e-9, 'zoom only goes in');
    // Dérive monotone : le centre ne rebrousse jamais chemin (pas de balancier)
    assert.ok((q.sx + q.sw / 2 - (prev.sx + prev.sw / 2)) * (o.index % 2 ? 1 : -1) >= -1e-9, 'x drift monotonic');
    maxStep = Math.max(maxStep, Math.abs(q.sw - prev.sw) / first.sw, Math.abs(q.sx - prev.sx) / first.sw, Math.abs(q.sy - prev.sy) / first.sh);
    prev = q;
  }
  assert.ok(maxStep < 0.01, `no jump between 1/200 steps: ${maxStep}`);
  // Part du cadrage de base : sans travelling (amount 0) l'image ne bouge pas
  assert.deepEqual(kenBurnsRect(iw, ih, fw, fh, 0, { amount: 0 }), kenBurnsRect(iw, ih, fw, fh, 1, { amount: 0 }));
});

test('Ken Burns: the base framing is the cover crop of the crop {x, y, zoom}', async () => {
  const { photoCrop } = await import('../shared/resultPoster.ts');
  const crop = { x: 30, y: 60, zoom: 1.4 };
  const b = photoCrop(1000, 800, 400, 300, crop.x, crop.y, crop.zoom), k = kenBurnsRect(1000, 800, 400, 300, 0, { crop });
  assert.deepEqual([k.sx, k.sy, k.sw, k.sh].map((v) => +v.toFixed(6)), [b.sx, b.sy, b.sw, b.sh].map((v) => +v.toFixed(6)));
});

test('Classique: photo URL reaches the player card, timeline duration identical with and without photos', () => {
  const withPhotos = four(SQUAD), without = four(SQUAD.map((p) => ({ ...p, photoUrl: undefined })));
  assert.equal(toAnimPlayers({ compo: SQUAD }).find((p) => p.last === 'Richard').photo, 'https://x.test/simon.jpg');
  assert.equal(toAnimPlayers({ compo: SQUAD }).find((p) => p.last === 'Barthe').photo, undefined);
  for (const opts of [{ compo: true }, { compo: false }]) {
    const a = buildRencontresTimeline(withPhotos, opts), b = buildRencontresTimeline(without, opts);
    assert.equal(a.total, b.total);
    assert.deepEqual(a.impacts, b.impacts);
  }
});

test('Youth match: garcons / filles, youth category (label or legacy code) or unknown category', async () => {
  const { isYouthMatch } = await import('../src/components/teamMatches/teamMatchLabels.ts');
  assert.equal(isYouthMatch({ gender: 'hommes', ageCategory: 'Seniors' }), false);
  assert.equal(isYouthMatch({ gender: 'femmes', ageCategory: '+45 ans' }), false);
  assert.equal(isYouthMatch({ gender: 'hommes', ageCategory: 'seniors' }), false);
  assert.equal(isYouthMatch({ gender: 'garcons', ageCategory: 'Seniors' }), true);
  assert.equal(isYouthMatch({ gender: 'mixte', ageCategory: '13/14 ans' }), true);
  assert.equal(isYouthMatch({ gender: 'hommes', ageCategory: '15_16' }), true);
  assert.equal(isYouthMatch({ gender: 'hommes', ageCategory: '' }), true);
});
