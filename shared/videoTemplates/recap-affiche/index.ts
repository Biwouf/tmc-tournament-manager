// Modèle « Affiche » du récap du week-end : famille « Affiche matchday » (aplat couleur du club,
// typo condensée géante, plaques papier biseautées, cartouches de score noirs). Image 4:5 et story.
import { recapTemplate } from '../_kit/recap';
import { renderRecapAfficheFrame } from './renderFrame';

export default recapTemplate({
  id: 'recap-affiche',
  label: 'Affiche',
  description: 'Affiche de club : titre géant, plaques papier, scores en cartouches noirs',
  status: 'preview',
  render: renderRecapAfficheFrame,
}, {
  head: { story: 388, feed: 352 },
  rowMax: { feed: 150, story: 176 }, rowMin: 84, gap: 14, margin: 56,
  pace: { intro: 1.1, stagger: 0.42, settle: 0.7, hold: 3.6, swap: 0.6, outro: 1.4 },
});
