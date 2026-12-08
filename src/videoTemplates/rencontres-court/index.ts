// Modèle « Court en caméra » des prochaines rencontres par équipes (story 1080 × 1920, avec ou sans compo).
// Logo du club adverse posé sur une pastille claire s'il est connu, repli typographique sinon.
import type { VideoTemplate } from '../types';
import { renderCourtFrame } from './renderFrame';
import { buildCourtStoryParts, buildCourtTimeline, type CourtTimeline } from './timeline';

const rencontresCourt: VideoTemplate<'rencontres', CourtTimeline> = {
  id: 'rencontres-court',
  domain: 'rencontres',
  label: 'Court en caméra',
  description: 'La caméra survole le court, chaque match atterrit dessus',
  status: 'live',
  formats: ['story'],
  compo: true,
  buildTimeline: ({ matches }, { compo }) => buildCourtTimeline(matches, { compo }),
  buildStoryParts: ({ matches }, maxSeconds, { compo }) => buildCourtStoryParts(matches, maxSeconds, { compo }),
  // Récap de toutes les rencontres ; une seule rencontre : l'écran de fin.
  posterTime: (tl) => (tl.recap ? tl.recap.e - 0.4 : (tl.outro.s + tl.outro.e) / 2),
  render: renderCourtFrame,
};

export default rencontresCourt;
