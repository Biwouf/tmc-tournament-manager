// Modèle « Classique » du programme de tournoi : l'animation d'origine (31/10/2026), portage de la
// skill Claude `tournoi-animation-facebook`. Story ou carré.
import type { VideoTemplate } from '../types';
import { renderFrame } from './renderFrame';
import { MAX_RECAP_ROWS, buildStoryParts, buildTimeline, type Timeline } from './timeline';

const tournoiClassique: VideoTemplate<'tournoi', Timeline> = {
  id: 'tournoi-classique',
  domain: 'tournoi',
  label: 'Classique',
  status: 'live',
  formats: ['story', 'carre'],
  compo: false,
  buildTimeline: ({ matches, homeClub }, { format, partners }) => buildTimeline(matches, homeClub, format === 'feed' ? 'story' : format, partners),
  // Story uniquement : le découpage ignore le format.
  buildStoryParts: ({ matches, homeClub }, maxSeconds, { partners }) => buildStoryParts(matches, homeClub, maxSeconds, partners),
  // Récap complet, avant le fondu de sortie.
  posterTime: (tl) => tl.cues.Outro - 0.2,
  warnings: (tl) => (tl.nRows > MAX_RECAP_ROWS[tl.format]
    ? [`${tl.nRows} matchs : le récapitulatif final n’en affiche correctement que ${MAX_RECAP_ROWS[tl.format]} au plus, la fin de la vidéo débordera.`]
    : []),
  render: renderFrame,
};

export default tournoiClassique;
