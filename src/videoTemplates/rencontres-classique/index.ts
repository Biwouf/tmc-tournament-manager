// Modèle « Classique » des prochaines rencontres par équipes : la story d'origine (07/11/2026),
// portage de la skill Claude `rencontres-equipes-animation`. Story uniquement, avec ou sans compo.
import type { VideoTemplate } from '../types';
import { renderRencontresFrame } from './renderFrame';
import { buildRencontresStoryParts, buildRencontresTimeline, type RencontresTimeline } from './timeline';

const rencontresClassique: VideoTemplate<'rencontres', RencontresTimeline> = {
  id: 'rencontres-classique',
  domain: 'rencontres',
  label: 'Classique',
  description: 'Cartes de match et récap',
  status: 'live',
  formats: ['story'],
  compo: true,
  buildTimeline: ({ matches }, { compo, partners }) => buildRencontresTimeline(matches, { compo, partners }),
  buildStoryParts: ({ matches }, maxSeconds, { compo, partners }) => buildRencontresStoryParts(matches, maxSeconds, { compo, partners }),
  // Écran final (logo, « Venez nous encourager ! »), avant le fondu de sortie.
  posterTime: (tl) => tl.end + 2.5,
  render: renderRencontresFrame,
};

export default rencontresClassique;
