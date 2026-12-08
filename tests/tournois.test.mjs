// Section Tournois (brief TOURNOIS) : calculs de dates de `src/lib/tournois.ts`.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  jourDuProgramme, sortTournois, todayIso, tournoiJours, tournoiStatut,
} from '../src/lib/tournois.ts';

const t = { date_debut: '2027-06-12', date_fin: '2027-06-15' };

test('statut selon le jour', () => {
  assert.equal(tournoiStatut(t, '2027-06-11'), 'a_venir');
  assert.equal(tournoiStatut(t, '2027-06-12'), 'en_cours');
  assert.equal(tournoiStatut(t, '2027-06-15'), 'en_cours');
  assert.equal(tournoiStatut(t, '2027-06-16'), 'passe');
});

test('jours du tournoi, bornes incluses, à cheval sur un mois', () => {
  assert.deepEqual(tournoiJours(t), ['2027-06-12', '2027-06-13', '2027-06-14', '2027-06-15']);
  assert.deepEqual(tournoiJours({ date_debut: '2027-03-30', date_fin: '2027-04-01' }), ['2027-03-30', '2027-03-31', '2027-04-01']);
  assert.deepEqual(tournoiJours({ date_debut: '2027-06-12', date_fin: '2027-06-12' }), ['2027-06-12']);
});

test('tri : en cours, puis à venir (proche en tête), puis passés (récent en tête)', () => {
  const list = [
    { id: 'passe-ancien', date_debut: '2025-06-01', date_fin: '2025-06-03' },
    { id: 'a-venir-loin', date_debut: '2028-01-01', date_fin: '2028-01-02' },
    { id: 'en-cours', date_debut: '2027-06-10', date_fin: '2027-06-20' },
    { id: 'passe-recent', date_debut: '2026-06-01', date_fin: '2026-06-03' },
    { id: 'a-venir-proche', date_debut: '2027-07-01', date_fin: '2027-07-02' },
  ];
  assert.deepEqual(sortTournois(list, '2027-06-14').map((x) => x.id),
    ['en-cours', 'a-venir-proche', 'a-venir-loin', 'passe-recent', 'passe-ancien']);
});

test('jour du programme : date de la feuille, sinon jour affiché ; hors dates signalé', () => {
  assert.deepEqual(jourDuProgramme(t, '2027-06-13', '2027-06-12'), { jour: '2027-06-13', horsDates: false });
  assert.deepEqual(jourDuProgramme(t, '', '2027-06-14'), { jour: '2027-06-14', horsDates: false });
  assert.deepEqual(jourDuProgramme(t, '2026-06-13', '2027-06-12'), { jour: '2026-06-13', horsDates: true });
});

test('aujourd’hui en date locale', () => {
  assert.equal(todayIso(new Date(2027, 0, 5, 23, 59)), '2027-01-05');
});
