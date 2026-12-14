// Image story 1080 × 1920 de l'annonce, chargée à la demande (`import()`) : modèles vidéo, polices
// et décodage restent hors du bundle initial. C'est la vignette du modèle vidéo du club dans le BO
// (`stillPng` au `posterTime` : le programme, récap ou écran de la rencontre unique) : même code
// que la vidéo, rien à maintenir en double. Sans compo : l'image story ne la montre pas.
import type { TeamMatch } from '../../../src/types';
import { defaultTemplateFor, getTemplate } from '../../../shared/videoTemplates/registry';
import { loadAnimationFonts } from '../../../shared/videoTemplates/_kit/fonts';
import { animationPalette } from '../../../shared/videoTemplates/_kit/palette';
import { opponentLogoUrls } from '../../../shared/videoTemplates/_kit/rencontres';
import { toBitmap } from '../../../shared/videoTemplates/bitmaps';
import { stillPng } from '../../../shared/videoTemplates/stillImage';
import { drawPosterPartners, newPartnerSeed } from '../../../shared/posterPartners.ts';
import type { AnnounceBrand } from './announce';

export async function renderAnnounceStory(matches: TeamMatch[], brand: AnnounceBrand, fileName: string): Promise<File> {
  const template = getTemplate('rencontres', defaultTemplateFor('rencontres', brand.templateId));
  const partnerLogos = drawPosterPartners(brand.partnerLogos, newPartnerSeed());
  const urls = opponentLogoUrls(matches);
  // Police en échec : on dessine quand même, en police de repli (comme le BO).
  const [, logo, logoOnDark, decoded, partners] = await Promise.all([
    loadAnimationFonts().catch(() => undefined),
    toBitmap(brand.logo), toBitmap(brand.logoInverse),
    Promise.all(urls.map(toBitmap)), Promise.all(partnerLogos.map(toBitmap)),
  ]);
  const images: Record<string, ImageBitmap> = {};
  urls.forEach((url, i) => { if (decoded[i]) images[url] = decoded[i]!; });
  const assets = { logo, logoOnDark, partners: partners.filter((p): p is ImageBitmap => !!p), images };
  const tl = template.buildTimeline({ matches }, { format: 'story', compo: false, partners: assets.partners.length });
  const texts = {
    kicker: brand.clubName.toLocaleUpperCase('fr-FR'),
    title: 'Prochaines rencontres',
    homeName: brand.homeName.toLocaleUpperCase('fr-FR'),
  };
  const blob = await stillPng(template, tl, animationPalette(brand.color, brand.secondary), texts, assets);
  return new File([blob], fileName, { type: 'image/png' });
}
