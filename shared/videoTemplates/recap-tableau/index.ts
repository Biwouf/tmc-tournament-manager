// Modèle « Tableau » du récap du week-end : tableau d'affichage à palettes (split-flap) plein cadre,
// lettres qui défilent avant de se fixer, voyant du résultat. Style nouveau, cousin du tableau posé
// au filet du modèle « Court en caméra ».
import { recapTemplate } from '../_kit/recap';
import { renderRecapTableauFrame } from './renderFrame';

export default recapTemplate({
  id: 'recap-tableau',
  label: 'Tableau d’affichage',
  description: 'Tableau à palettes : lettres qui défilent, scores en tuiles, voyant du résultat',
  status: 'preview',
  render: renderRecapTableauFrame,
}, {
  head: { story: 330, feed: 300 },
  rowMax: { feed: 132, story: 150 }, rowMin: 84, gap: 10, margin: 50,
  pace: { intro: 1.2, stagger: 0.36, settle: 0.8, hold: 3.6, swap: 0.5, outro: 1.4 },
});
