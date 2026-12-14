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
  // Le programme (14/12/2026) : récap s'il y a plusieurs écrans, sinon l'écran des cartes tenu
  // (ou de la compo) ; l'écran final « Venez nous encourager ! » ne sert qu'à défaut de rencontre.
  posterTime: (tl) => tl.recap ? tl.recap.end - 1
    : tl.cards.length ? Math.min(...tl.cards.map((c) => c.out)) - 0.3
    : tl.lineups.length ? tl.lineups[tl.lineups.length - 1].end - 0.4
    : tl.end + 2.5,
  render: renderRencontresFrame,
};

export default rencontresClassique;
