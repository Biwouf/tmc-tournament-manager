import test from 'node:test';
import assert from 'node:assert/strict';
import { toTplRencontre, groupDays, dateHeadline, shortDate, dayTag, clock, opponentLogoUrls, opponentLogo } from '../shared/videoTemplates/_kit/rencontres.ts';
import { buildAfficheTimeline, buildAfficheStoryParts } from '../shared/videoTemplates/rencontres-affiche/timeline.ts';
import { buildCourtTimeline, buildCourtStoryParts } from '../shared/videoTemplates/rencontres-court/timeline.ts';
import { buildBroadcastTimeline, buildBroadcastParts } from '../shared/videoTemplates/rencontres-broadcast/timeline.ts';

let id = 0;
const r = (time, opponent, location, gender = 'hommes', teamNumber = 1, date = '2026-11-29') => ({
  id: String(++id), competitionName: "Challenge d'Hiver Codep", gender, ageCategory: 'seniors', teamNumber, opponent, location, date, time,
});
const CASTEL = [
  r('08:00', 'MONTBARTIER TENNIS CLUB 1', 'home', 'hommes', 3),
  r('09:00', "VALENCE D'AGEN TENNIS CLUB 4", 'away', 'hommes', 4),
  r('09:00', 'MONTBARTIER TENNIS CLUB 1', 'away', 'femmes', 1),
  r('09:30', 'THÉOPOLITAIN LAGARDAIS TENNIS 4', 'home', 'femmes', 2),
];

test('Card data: short category once, full opponent name kept', () => {
  const m = toTplRencontre(CASTEL[3]);
  assert.equal(m.cat, 'Seniors F');
  assert.equal(m.time, '9h30');
  assert.equal(m.oppFull, 'THÉOPOLITAIN LAGARDAIS TENNIS 4');
  assert.deepEqual(m.opp, { name: 'THÉOPOLITAIN LAGARDAIS', sub: 'TENNIS 4' });
  assert.equal(toTplRencontre(CASTEL[0]).cat, 'Seniors H');
  const d = groupDays(CASTEL);
  assert.equal(d.length, 1);
  assert.equal(d[0].hours, '8h · 9h · 9h30');
  assert.equal(dateHeadline(d).long, 'DIMANCHE 29 NOVEMBRE');
});

test('Each template lasts 15–20 s for the 4 Castelsarrasin matches, 1080 × 1920', () => {
  for (const [name, build] of [['affiche', buildAfficheTimeline], ['court', buildCourtTimeline], ['broadcast', buildBroadcastTimeline]]) {
    const tl = build(CASTEL);
    assert.deepEqual([tl.W, tl.H], [1080, 1920], name);
    assert.ok(tl.total >= 15 && tl.total <= 20, `${name}: ${tl.total}`);
    assert.deepEqual([tl.nHome, tl.nAway], [2, 2], name);
  }
});

test('Pacing is varied, not one fixed duration per screen', () => {
  const durs = (xs) => new Set(xs.map((x) => +(x.e - x.s).toFixed(2)));
  assert.ok(durs(buildAfficheTimeline(CASTEL).screens).size > 1);
  assert.ok(durs(buildCourtTimeline(CASTEL).legs).size > 1);
  assert.ok(durs(buildBroadcastTimeline(CASTEL).screens).size > 1);
});

test('Affiche: cuts land on the 0.5 s beat', () => {
  for (const c of buildAfficheTimeline(CASTEL).cuts) assert.equal((c * 2) % 1, 0, String(c));
});

test('Court: the ball lands on each spot exactly when its card does', () => {
  const tl = buildCourtTimeline(CASTEL);
  for (const leg of tl.legs) {
    const arc = tl.arcs.find((a) => Math.abs(a.t1 - leg.impact) < 1e-9);
    assert.ok(arc, `arc for match ${leg.i}`);
    assert.deepEqual(arc.p1, leg.spot);
  }
  for (let i = 1; i < tl.cams.length; i++) assert.ok(tl.cams[i].t >= tl.cams[i - 1].t);
});

test('Facebook stories: parts of 30 s at most, every match kept', () => {
  const many = Array.from({ length: 12 }, (_, i) => r(`${8 + (i % 8)}:00`, `CLUB ${i} TC 1`, i % 2 ? 'away' : 'home', 'hommes', i + 1));
  for (const [name, parts] of [['affiche', buildAfficheStoryParts], ['court', buildCourtStoryParts], ['broadcast', buildBroadcastParts]]) {
    const ps = parts(many);
    assert.ok(ps.length > 1, name);
    for (const p of ps) assert.ok(p.total <= 30, `${name}: ${p.total}`);
    assert.equal(ps.reduce((a, p) => a + p.n, 0), 12, name);
  }
});

test('A single match: no recap screen', () => {
  assert.equal(buildAfficheTimeline([CASTEL[0]]).recap, null);
  assert.equal(buildCourtTimeline([CASTEL[0]]).recap, null);
  assert.equal(buildBroadcastTimeline([CASTEL[0]]).recap, null);
});

test('Broadcast: tabular clock, short date for the corner bug, each wipe starts before its scene', () => {
  assert.deepEqual(['8h', '9h30', '14h'].map(clock), ['08:00', '09:30', '14:00']);
  assert.equal(shortDate(groupDays(CASTEL)), 'DIM 29 NOV');
  assert.equal(shortDate(groupDays([...CASTEL, r('09:00', 'X TC 1', 'home', 'hommes', 1, '2026-12-05')])), '29 NOV – 5 DÉC');
  const tl = buildBroadcastTimeline(CASTEL);
  assert.deepEqual(tl.segs.map((x) => x.kind), ['intro', 'match', 'match', 'match', 'match', 'recap', 'outro']);
  tl.segs.slice(1).forEach((x, i) => {
    assert.ok(x.from < x.s && x.from >= tl.segs[i].s, `wipe ${i}`);
    assert.equal(x.s, tl.segs[i].e);
  });
  assert.ok(tl.recap && Math.abs(tl.segs.at(-1).e - tl.total) < 1e-9);
});

test('Opponent logo: absent → null (typographic fallback), present → trimmed URL, no initials anywhere', () => {
  assert.equal(toTplRencontre(CASTEL[0]).oppLogo, null);
  assert.equal(toTplRencontre({ ...CASTEL[0], opponentLogo: null }).oppLogo, null);
  assert.equal(toTplRencontre({ ...CASTEL[0], opponentLogo: '   ' }).oppLogo, null);
  assert.equal(toTplRencontre({ ...CASTEL[0], opponentLogo: ' https://x.test/montbartier.png ' }).oppLogo, 'https://x.test/montbartier.png');
});

test('Opponent logo: URLs deduplicated for loading; decoded bitmap looked up by URL, failed load → null', () => {
  const withLogos = [
    { ...CASTEL[0], opponentLogo: 'https://x.test/a.png' },
    CASTEL[1],
    { ...CASTEL[2], opponentLogo: 'https://x.test/a.png' },
    { ...CASTEL[3], opponentLogo: 'https://x.test/b.png' },
  ];
  assert.deepEqual(opponentLogoUrls(withLogos), ['https://x.test/a.png', 'https://x.test/b.png']);
  assert.deepEqual(opponentLogoUrls(CASTEL), []);
  const bitmaps = { 'https://x.test/a.png': { fake: 'bitmap' } };
  const [m0, m1, , m3] = withLogos.map(toTplRencontre);
  assert.deepEqual(opponentLogo(m0, bitmaps), { fake: 'bitmap' });
  assert.equal(opponentLogo(m1, bitmaps), null); // no logo
  assert.equal(opponentLogo(m3, bitmaps), null); // URL declared but decode failed
  assert.equal(opponentLogo(m0, undefined), null);
});

test('Opponent logo does not change any timeline (same durations with and without)', () => {
  const withLogos = CASTEL.map((m) => ({ ...m, opponentLogo: 'https://x.test/a.png' }));
  for (const build of [buildAfficheTimeline, buildCourtTimeline, buildBroadcastTimeline]) {
    assert.equal(build(withLogos).total, build(CASTEL).total);
  }
});

test('Final-phase stage reaches the three templates in upper case; pool matches carry none', () => {
  assert.equal(toTplRencontre({ ...CASTEL[0], stage: '1/4 de finale' }).stage, '1/4 DE FINALE');
  assert.equal(toTplRencontre({ ...CASTEL[0], stage: null }).stage, null);
  assert.equal(toTplRencontre(CASTEL[0]).stage, null);
});

test('Affiche matchday: each screen and lineup knows its day; dayTag gives « SAM. 12 DÉC. »', () => {
  const wk = [
    r('15:00', 'TENNIS QUERCY CAUSSADAIS 1', 'away', 'hommes', 2, '2026-12-12'),
    r('09:00', 'PORTET ETOILE PORTESIENNE TC 1', 'away', 'femmes', 1, '2026-12-12'),
    r('09:00', 'MONTECH TENNIS CLUB 2', 'home', 'hommes', 3, '2026-12-13'),
  ];
  const tl = buildAfficheTimeline(wk, { compo: true });
  assert.equal(tl.days.length, 2);
  assert.deepEqual(tl.screens.map((s) => dayTag(s.day)), ['SAM. 12 DÉC.', 'SAM. 12 DÉC.', 'DIM. 13 DÉC.']);
  assert.deepEqual(tl.lineups.map((s) => dayTag(s.day)), ['SAM. 12 DÉC.', 'SAM. 12 DÉC.', 'DIM. 13 DÉC.']);
  assert.equal(dayTag(groupDays([r('09:00', 'X TC 1', 'home', 'hommes', 1, '2026-12-01')])[0]), 'MAR. 1ER DÉC.');
  assert.equal(dayTag(groupDays([r('09:00', 'X TC 1', 'home', 'hommes', 1, '2027-05-08')])[0]), 'SAM. 8 MAI');
  // Un seul jour : la timeline n'a qu'un jour, le gabarit garde donc son rendu d'origine.
  assert.equal(buildAfficheTimeline(CASTEL).days.length, 1);
});
