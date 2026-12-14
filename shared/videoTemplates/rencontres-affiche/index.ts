// Modèle « Affiche matchday » des prochaines rencontres par équipes (story 1080 × 1920, avec ou sans compo).
// Logo du club adverse posé sur une pastille claire s'il est connu, repli typographique sinon.
import type { VideoTemplate } from '../types';
import { renderAfficheFrame } from './renderFrame';
import { buildAfficheStoryParts, buildAfficheTimeline, type AfficheTimeline } from './timeline';

const rencontresAffiche: VideoTemplate<'rencontres', AfficheTimeline> = {
  id: 'rencontres-affiche',
  domain: 'rencontres',
  label: 'Affiche matchday',
  description: 'Une rencontre par écran, typo géante, coupes rythmées',
  status: 'live',
  formats: ['story'],
  compo: true,
  buildTimeline: ({ matches }, { compo }) => buildAfficheTimeline(matches, { compo }),
  buildStoryParts: ({ matches }, maxSeconds, { compo }) => buildAfficheStoryParts(matches, maxSeconds, { compo }),
  // Le programme : récap de toutes les rencontres ; une seule rencontre : son écran (14/12/2026).
  posterTime: (tl) => (tl.recap ? tl.recap.e - 0.4 : tl.screens.length ? tl.screens[0].e - 0.4 : (tl.outro.s + tl.outro.e) / 2),
  render: renderAfficheFrame,
};

export default rencontresAffiche;
