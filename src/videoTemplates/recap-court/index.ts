// Modèle « Court » du récap du week-end : famille « Court en caméra » (court couleur du club en
// perspective, caméra qui glisse lentement, carte blanche arrondie, typo Prompt).
import { recapTemplate } from '../_kit/recap';
import { renderRecapCourtFrame } from './renderFrame';

export default recapTemplate({
  id: 'recap-court',
  label: 'Court',
  description: 'Court du club en perspective, carte blanche des résultats',
  status: 'preview',
  render: renderRecapCourtFrame,
}, {
  head: { story: 318, feed: 290 },
  rowMax: { feed: 132, story: 152 }, rowMin: 84, gap: 0, margin: 56,
  pace: { intro: 1.2, stagger: 0.4, settle: 0.7, hold: 3.6, swap: 0.55, outro: 1.4 },
});
