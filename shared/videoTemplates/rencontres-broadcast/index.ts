// Modèle « Broadcast TV » des prochaines rencontres par équipes (story 1080 × 1920, avec ou sans compo).
// Logo du club adverse posé sur une pastille claire s'il est connu, repli typographique sinon.
import type { VideoTemplate } from '../types';
import { renderBroadcastFrame } from './renderFrame';
import { buildBroadcastParts, buildBroadcastTimeline, type BroadcastTimeline } from './timeline';

const rencontresBroadcast: VideoTemplate<'rencontres', BroadcastTimeline> = {
  id: 'rencontres-broadcast',
  domain: 'rencontres',
  label: 'Broadcast TV',
  description: 'Habillage télé : face-à-face, bandeaux, tableau des matchs',
  status: 'live',
  formats: ['story'],
  compo: true,
  buildTimeline: ({ matches }, { compo }) => buildBroadcastTimeline(matches, { compo }),
  buildStoryParts: ({ matches }, maxSeconds, { compo }) => buildBroadcastParts(matches, maxSeconds, { compo }),
  // Le programme : récap de toutes les rencontres ; une seule rencontre : son écran (14/12/2026).
  posterTime: (tl) => (tl.recap ? tl.recap.e - 0.4 : tl.screens.length ? tl.screens[0].e - 0.4 : (tl.outro.s + tl.outro.e) / 2),
  render: renderBroadcastFrame,
};

export default rencontresBroadcast;
