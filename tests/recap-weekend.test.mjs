// Récap du week-end (spec VIDEO_TEMPLATES.md §9) : sélection des rencontres terminées d'une période,
// bornes du week-end, libellés, pages du carrousel, timelines des modèles (durée, image fixe, stories).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isRencontreFinished, recapRow, selectWeekendRecap, recapWeekends, defaultRecapRange, customRange, recapDateLabel, recapFileDate,
} from '../src/components/teamMatches/recap/weekendRecap.ts';
import { lastWeekendRange } from '../src/components/teamMatches/weekend.ts';
import {
  ROWS_PER_PAGE, paginate, countResults, summaryLabel, recapLayout, rowTop, buildRecapTimeline, buildRecapStills, buildRecapStoryParts,
  recapPosterTime, countsAt, rowState, pageAt,
} from '../shared/videoTemplates/_kit/recap.ts';

let k = 0;
/** Rencontre au jour local (y, m, d, h), format 4S2D (6 points) sauf mention. */
function entry({ day = [2026, 11, 5, 9], sc = 4, so = 2, format = '4S2D', numero = 1, opp = 'MONTBARTIER TENNIS CLUB 1', home = true, logo = null, confirmed = null, exempt = false, division = 'Pré-nationale', stage = null } = {}) {
  const id = String(++k);
  return {
    competition: { nom: 'Championnat', genre: 'hommes', categorie: 'seniors', format },
    equipe: { numero, division },
    etape: { phase: stage ? 'finale' : 'poule', numero_journee: stage ? null : 2, stade_finale: stage, exempt },
    rencontre: { id, club_adverse: opp, date_heure: new Date(...[day[0], day[1], day[2], day[3]]).toISOString(), domicile: home, score_club: sc, score_adverse: so, wo: false, opponent_club: logo ? { logo_path: logo } : null, confirmed_at: confirmed },
  };
}
const NOW = new Date(2026, 11, 7, 10); // lundi 7 décembre 2026
const WE = lastWeekendRange(NOW); // vendredi 4 18:00 → dimanche 6

test('Finished = every point of the format awarded, or confirmed; partial scores are not a result', () => {
  assert.equal(isRencontreFinished(entry({ sc: 4, so: 2 })), true);
  assert.equal(isRencontreFinished(entry({ sc: 2, so: 1 })), false, 'partial 4S2D');
  assert.equal(isRencontreFinished(entry({ sc: 3, so: 0, format: '3S1D', confirmed: '2026-12-05T18:00:00Z' })), true, 'unplayed dead double, confirmed');
  assert.equal(isRencontreFinished(entry({ sc: null, so: null })), false);
  assert.equal(isRencontreFinished(entry({ sc: 3, so: 3 })), true, 'draw');
});

test('Row: club-side score, W/L/N, category and division, opponent split, logo URL through publicUrl', () => {
  const r = recapRow(entry({ sc: 1, so: 3, format: '3S1D', numero: 2, opp: 'THÉOPOLITAIN LAGARDAIS TENNIS 4', home: false, logo: 'logos/t.png' }), (p) => `https://cdn.test/${p}`);
  assert.equal(r.result, 'D');
  assert.deepEqual([r.scoreClub, r.scoreOpp], [1, 3]);
  assert.equal(r.team, 'ÉQUIPE 2');
  assert.equal(r.cat, 'Seniors H');
  assert.equal(r.division, 'Pré-nationale');
  assert.equal(r.oppFull, 'THÉOPOLITAIN LAGARDAIS TENNIS 4');
  assert.equal(r.oppLogo, 'https://cdn.test/logos/t.png');
  assert.equal(r.home, false);
  assert.equal(r.date, '2026-12-05');
  assert.equal(recapRow(entry({ sc: 3, so: 3 })).result, 'N');
  assert.equal(recapRow(entry({ stage: '1/2' })).stage, 'DEMI-FINALE');
  assert.equal(recapRow(entry()).oppLogo, null, 'no logo: typographic fallback');
});

test('Weekend selection: Friday 18:00 → Sunday night, finished only, pending counted, exempt and out-of-range ignored, sorted', () => {
  const entries = [
    entry({ day: [2026, 11, 6, 14], numero: 2 }),
    entry({ day: [2026, 11, 6, 9], numero: 3 }),
    entry({ day: [2026, 11, 6, 9], numero: 1 }),
    entry({ day: [2026, 11, 4, 20] }), // vendredi soir : dans le week-end
    entry({ day: [2026, 11, 4, 17] }), // vendredi 17h : hors week-end
    entry({ day: [2026, 11, 7, 9] }), // lundi : hors week-end
    entry({ day: [2026, 11, 5, 9], sc: 2, so: 1 }), // score partiel : en attente
    entry({ day: [2026, 11, 5, 16], sc: null, so: null }), // pas joué / pas saisi
    entry({ day: [2026, 11, 5, 9], exempt: true }),
  ];
  const { rows, pending } = selectWeekendRecap(entries, WE);
  assert.equal(rows.length, 4);
  assert.equal(pending.length, 2);
  assert.deepEqual(rows.map((r) => [r.date, r.teamNo]), [['2026-12-04', '1'], ['2026-12-06', '1'], ['2026-12-06', '3'], ['2026-12-06', '2']]);
});

test('Weekend list and default: last weekend with results, current one once it has results', () => {
  const entries = [entry({ day: [2026, 11, 5, 9] }), entry({ day: [2026, 10, 22, 9] }), entry({ day: [2026, 10, 22, 14] }), entry({ day: [2026, 10, 25, 9] })];
  const list = recapWeekends(entries);
  assert.deepEqual(list.map((w) => [recapFileDate(w.range), w.count]), [['2026-12-05', 1], ['2026-11-21', 2]], 'Wednesday match is in no weekend');
  assert.equal(recapFileDate(defaultRecapRange(entries, NOW)), '2026-12-05');
  // Rien le dernier week-end : le plus récent qui a des résultats
  assert.equal(recapFileDate(defaultRecapRange(entries.slice(1), NOW)), '2026-11-21');
  // Dimanche soir : le week-end en cours s'il a déjà des résultats
  assert.equal(recapFileDate(defaultRecapRange(entries, new Date(2026, 11, 6, 20))), '2026-12-05');
  // Rien du tout : le dernier week-end (vide)
  assert.equal(recapFileDate(defaultRecapRange([], NOW)), '2026-12-05');
});

test('Date labels: Saturday–Sunday, Friday included when played, month change, custom range', () => {
  assert.equal(recapDateLabel(WE), '5 – 6 décembre');
  assert.equal(recapDateLabel(WE, [{ date: '2026-12-04' }]), '4 – 6 décembre');
  const across = lastWeekendRange(new Date(2026, 10, 2, 10)); // samedi 31 octobre, dimanche 1er novembre
  assert.equal(recapDateLabel(across), '31 octobre – 1er novembre');
  assert.equal(recapDateLabel(customRange('2026-12-12', '2026-12-08')), '8 – 12 décembre', 'bounds swapped');
  assert.equal(recapDateLabel(customRange('2026-12-12', '2026-12-12')), '12 décembre');
  assert.equal(recapFileDate(customRange('2026-12-08', '2026-12-12')), '2026-12-08');
});

test('Summary and pages: counts, French label, balanced carousel pages', () => {
  const rows = ['V', 'V', 'N', 'D', 'V', 'D'].map((result) => ({ result }));
  assert.deepEqual(countResults(rows), { V: 3, N: 1, D: 2 });
  assert.equal(summaryLabel(countResults(rows)), '3 victoires · 1 nul · 2 défaites');
  assert.equal(summaryLabel({ V: 1, N: 0, D: 0 }), '1 victoire');
  assert.equal(summaryLabel({ V: 0, N: 2, D: 0 }), '2 nuls');
  assert.deepEqual(paginate([...Array(12).keys()], 8).map((p) => p.length), [6, 6]);
  assert.deepEqual(paginate([...Array(13).keys()], 6).map((p) => p.length), [5, 5, 3]);
  assert.deepEqual(paginate([...Array(8).keys()], 8).map((p) => p.length), [8]);
  assert.deepEqual(paginate([], 8), [[]]);
  assert.deepEqual(ROWS_PER_PAGE, { story: 8, feed: 6 });
});

const STYLE = { head: { story: 380, feed: 350 }, rowMax: { feed: 150, story: 176 }, rowMin: 88, gap: 12, margin: 56, pace: { intro: 1.1, stagger: 0.4, settle: 0.7, hold: 3.6, swap: 0.6, outro: 1.4 } };
const ROWS = (n) => Array.from({ length: n }, (_, i) => ({ ...recapRow(entry({ sc: i % 3 === 0 ? 2 : 4, so: i % 3 === 0 ? 4 : 2, numero: i + 1 })) }));

test('Layout: 1 to 12 rows stay inside the safe zones, rows never shrink below the minimum', () => {
  for (const format of ['feed', 'story']) {
    for (let n = 1; n <= 12; n++) {
      const tl = buildRecapTimeline({ rows: ROWS(n) }, { format, partners: 4 }, STYLE);
      assert.equal(tl.H, format === 'feed' ? 1350 : 1920);
      for (const p of tl.pages) {
        const L = p.layout, m = p.rows.length;
        assert.ok(m <= ROWS_PER_PAGE[format], `${format} ${n}: ${m} rows on a page`);
        assert.ok(L.rowH >= STYLE.rowMin, `${format} ${n}: row ${L.rowH}`);
        const bottom = rowTop(L, m - 1, m) + L.rowH;
        assert.ok(rowTop(L, 0, m) >= L.listTop - 0.5, `${format} ${n}: list starts below the header`);
        assert.ok(bottom <= L.partnersTop, `${format} ${n}: list ends at ${bottom} above partners ${L.partnersTop}`);
        assert.ok(L.partnersTop + L.partnersH <= (format === 'story' ? 1540 : 1286), 'partners in the safe zone');
      }
    }
  }
  // Peu de rencontres : lignes plus hautes
  assert.ok(recapLayout('story', 1, 0, STYLE).rowH > recapLayout('story', 6, 0, STYLE).rowH);
});

test('Timeline: under 30 s up to 12 rows, still frame is the last frame with everything shown', () => {
  for (const n of [1, 6, 12]) {
    const tl = buildRecapTimeline({ rows: ROWS(n) }, { format: 'story', partners: 3 }, STYLE);
    assert.ok(tl.total > 5 && tl.total <= 30, `${n} rows: ${tl.total}`);
    const T = recapPosterTime(tl);
    assert.deepEqual(countsAt(tl, T), countResults(ROWS(n)));
    const last = pageAt(tl, T);
    last.rows.forEach((r, i) => {
      const st = rowState(tl, last, i, T);
      assert.deepEqual([st.enter, st.exit, st.club, st.opp], [1, 0, r.scoreClub, r.scoreOpp]);
    });
    assert.deepEqual(countsAt(tl, 0), { V: 0, N: 0, D: 0 }, 'tally counts up from zero');
  }
});

test('Stills: one per page, full tally on each; story parts ≤ 30 s cut between pages', () => {
  const stills = buildRecapStills({ rows: ROWS(12) }, { format: 'feed', partners: 0 }, STYLE);
  assert.equal(stills.length, 2);
  for (const s of stills) {
    assert.equal(s.still, true);
    assert.equal(s.pages.length, 1);
    assert.deepEqual(countsAt(s, 0), countResults(ROWS(12)));
  }
  assert.deepEqual(stills.map((s) => s.pages[0].first), [0, 6]);
  const parts = buildRecapStoryParts({ rows: ROWS(40) }, 30, { format: 'story', partners: 0 }, STYLE);
  assert.ok(parts.length > 1 && parts.every((p) => p.total <= 30), parts.map((p) => p.total).join(', '));
  assert.equal(parts.flatMap((p) => p.pages.flatMap((pg) => pg.rows)).length, 40);
  assert.deepEqual(parts.at(-1).counts, countResults(ROWS(40)));
});
