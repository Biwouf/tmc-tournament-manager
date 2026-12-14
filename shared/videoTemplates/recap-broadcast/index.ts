// Modèle « Broadcast TV » du récap du week-end : habillage de retransmission (fond sombre à
// balayages de lumière, bandeaux de verre dépoli qui s'ouvrent, chiffres tabulaires).
import { recapTemplate } from '../_kit/recap';
import { renderRecapBroadcastFrame } from './renderFrame';

export default recapTemplate({
  id: 'recap-broadcast',
  label: 'Broadcast TV',
  description: 'Habillage télé : bandeaux de verre, chiffres tabulaires, liseré du résultat',
  status: 'preview',
  render: renderRecapBroadcastFrame,
}, {
  head: { story: 340, feed: 312 },
  rowMax: { feed: 140, story: 162 }, rowMin: 88, gap: 12, margin: 54,
  pace: { intro: 1.2, stagger: 0.38, settle: 0.75, hold: 3.6, swap: 0.55, outro: 1.4 },
});
