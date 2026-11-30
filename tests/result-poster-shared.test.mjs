import test from 'node:test';
import assert from 'node:assert/strict';
import { finalResult, orderedResultLines, resultPosterTitles } from '../shared/resultPoster.ts';
import { competitionLabel, etapeLabel, FORMAT_SPECS } from '../src/components/teamMatches/teamMatchLabels.ts';

test('Poster stage keeps the BO round labels', () => {
  const etapes = [
    { phase: 'poule', numero_journee: 3, stade_finale: null },
    ...['1/16', '1/8', '1/4', '1/2', 'finale', null].map(stade_finale => ({ phase: 'finale', numero_journee: null, stade_finale })),
  ];
  for (const etape of etapes) assert.equal(resultPosterTitles({ nom: 'X', genre: 'hommes', categorie: 'seniors' }, 2, etape).stage, `Équipe 2 · ${etapeLabel(etape)}`);
});

test('Poster heading never repeats the gender or category already in the competition name', () => {
  const etape = { phase: 'poule', numero_journee: 1, stade_finale: null };
  const heading = (nom, genre, categorie) => resultPosterTitles({ nom, genre, categorie }, 1, etape).heading;
  assert.equal(heading("Challenge d'Hiver Codep - Seniors Dames", 'femmes', 'seniors'), "Challenge d'Hiver Codep - Seniors Dames");
  assert.equal(heading("Challenge d'Hiver Codep - Seniors Messieurs", 'hommes', 'seniors'), "Challenge d'Hiver Codep - Seniors Messieurs");
  assert.equal(heading('Championnat +35 ans', 'hommes', '35_ans'), 'Championnat +35 ans — Hommes');
  assert.equal(heading('Coupe 15-16', 'filles', '15_16'), 'Coupe 15-16 — Filles');
  assert.equal(heading('Interclubs', 'mixte', '+70 ans'), 'Interclubs — Mixte +70 ans');
  // Sans redondance, le libellé reste celui du BO (`competitionLabel`).
  assert.equal(heading('Interclubs', 'hommes', 'seniors'), competitionLabel({ nom: 'Interclubs', genre: 'hommes', categorie: 'seniors' }));
});

test('PWA lines (slot only, no ordre) list singles first, by slot', () => {
  const lines = [{ match_type: 'double', slot: 1 }, { match_type: 'simple', slot: 2 }, { match_type: 'simple', slot: 1 }];
  assert.deepEqual(orderedResultLines(lines).map(l => `${l.match_type}${l.slot}`), ['simple1', 'simple2', 'double1']);
});

test('Shared final result uses the format spec handed by each app', () => {
  const line = (type, winner) => ({ match_type: type, gagnant: winner });
  const lines = [line('simple', 'club'), line('simple', 'adverse'), line('double', 'club')];
  assert.deepEqual(finalResult({ score_club: null, score_adverse: null, wo: false }, lines, FORMAT_SPECS['2S1D2']), { club: 3, adverse: 1 });
  assert.equal(finalResult({ score_club: 2, score_adverse: 1, wo: false }, lines.slice(0, 2), FORMAT_SPECS['2S1D']), null);
});

test('Players hidden by Ten’Up or without a name never print a technical label', async () => {
  const { posterPlayerLabel } = await import('../shared/resultPoster.ts');
  assert.equal(posterPlayerLabel({ prenom: 'Joueur', nom: 'ANONYME', classement: '30' }), '');
  assert.equal(posterPlayerLabel({ prenom: '', nom: null, classement: 'NC' }), '');
  assert.equal(posterPlayerLabel({ prenom: 'Anne', nom: 'MARTIN', classement: '15/2' }), 'Anne MARTIN (15/2)');
});

test('The competition heading is never ellipsized: one line, else two balanced lines', async () => {
  const { fitPosterHeading } = await import('../shared/resultPoster.ts');
  const measure = (text, size) => text.length * size * 0.6;
  const short = fitPosterHeading(measure, 'INTERCLUBS — HOMMES SENIORS', 840);
  assert.deepEqual(short.lines, ['INTERCLUBS — HOMMES SENIORS']);
  assert.ok(short.size >= 22);
  const long = 'CHALLENGE D’HIVER CODEP - SENIORS DAMES — FEMMES SENIORS ET UN PEU PLUS';
  const fit = fitPosterHeading(measure, long, 840);
  assert.equal(fit.lines.length, 2);
  assert.equal(fit.lines.join(' '), long);
  assert.ok(fit.lines.every(line => measure(line, fit.size) <= 840 && !line.includes('…')));
});
