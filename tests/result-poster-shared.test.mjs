import test from 'node:test';
import assert from 'node:assert/strict';
import { finalResult, orderedResultLines, resultPosterTitles } from '../shared/resultPoster.ts';
import { competitionLabel, etapeLabel, FORMAT_SPECS } from '../src/components/teamMatches/teamMatchLabels.ts';

test('PWA posters carry exactly the BO heading and stage', () => {
  const competitions = ['hommes', 'femmes', 'mixte', 'garcons', 'filles'].flatMap(genre =>
    ['seniors', '35_ans', '60_ans', '17_18', '15_16', '13_14', '11_12', '+70 ans'].map(categorie => ({ nom: 'Interclubs', genre, categorie })));
  const etapes = [
    { phase: 'poule', numero_journee: 3, stade_finale: null },
    ...['1/16', '1/8', '1/4', '1/2', 'finale', null].map(stade_finale => ({ phase: 'finale', numero_journee: null, stade_finale })),
  ];
  for (const competition of competitions) for (const etape of etapes) {
    assert.deepEqual(resultPosterTitles(competition, 2, etape), { heading: competitionLabel(competition), stage: `Équipe 2 · ${etapeLabel(etape)}` });
  }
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
