// Visuels de fin de rencontre (admins) : même rendu que le BO (`shared/renderResultPoster.ts`),
// enregistrés sur le téléphone par la feuille de partage native (« Enregistrer N images »).
import { useQuery } from '@tanstack/react-query';
import { supabase } from './supabase';
import { useClub } from '../contexts/ClubContext';
import { useCourseAdminRole } from '../hooks/useCourses';
import { TEAM_FORMATS } from './teamMatches';
import type { TeamCompetition, TeamEquipe, TeamEtape, TeamRencontre } from '../types';
import { finalResult, resultPosterTitles, type PosterLine } from '../../../shared/resultPoster.ts';
import { renderResultPoster, type ResultPosterInput } from '../../../shared/renderResultPoster.ts';
import { drawPosterPartners, newPartnerSeed } from '../../../shared/posterPartners.ts';

export type PosterModel = ResultPosterInput['model'];
export type PosterFormat = NonNullable<ResultPosterInput['format']>;
export interface PosterBrand {
  clubName: string;
  config: ResultPosterInput['config'];
  partners: ResultPosterInput['partners'];
}
export interface PosterSource {
  rencontre: TeamRencontre;
  lines: PosterLine[];
  competition: TeamCompetition;
  equipe: TeamEquipe;
  etape: TeamEtape;
}

const str = (value: unknown) => (typeof value === 'string' && value ? value : undefined);

/** Nom, logo, couleur et partenaires du club (`club_settings`, lisible par ses membres et admins). */
export function usePosterBrand(enabled: boolean) {
  const { clubId, club } = useClub();
  return useQuery({
    queryKey: ['poster-brand', clubId],
    enabled: enabled && !!clubId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<PosterBrand> => {
      const { data, error } = await supabase.from('club_settings').select('config').eq('club_id', clubId!).maybeSingle();
      if (error) throw error;
      const config = (data?.config ?? {}) as { brand?: Record<string, unknown>; partners?: unknown };
      const brand = config.brand ?? {};
      const partners = (Array.isArray(config.partners) ? config.partners : [])
        .map(p => ({ logo: str(p?.logo), name: str(p?.name) }))
        .filter(p => p.logo || p.name);
      return {
        clubName: str(brand.name) || club?.name || 'Notre club',
        config: { brand: { logo: str(brand.logo), color: str(brand.color), color_secondary: str(brand.color_secondary), color_accent: str(brand.color_accent) } },
        partners,
      };
    },
  });
}

/** Seuls les admins du club (ou super-admins) génèrent les visuels. */
export const usePosterAdmin = () => useCourseAdminRole().data === true;

/** Score final, `null` tant qu'un résultat reste provisoire (même règle que le BO). */
export const posterResult = (source: Pick<PosterSource, 'rencontre' | 'lines' | 'competition'>) =>
  finalResult(source.rencontre, source.lines, TEAM_FORMATS[source.competition.format]);

/** « Esprit d'équipe » dès qu'il y a une photo, comme le BO. */
export const defaultPosterModel = (rencontre: TeamRencontre): PosterModel => rencontre.photo_urls.length ? 'photo' : 'details';

export function posterInput(source: PosterSource, brand: PosterBrand, model: PosterModel, photo: string, seed = newPartnerSeed(), format: PosterFormat = 'feed'): ResultPosterInput | null {
  const result = posterResult(source);
  if (!result) return null;
  const { rencontre } = source;
  return {
    rencontre, lines: source.lines, result, model, format,
    config: brand.config, clubName: brand.clubName,
    partners: drawPosterPartners(brand.partners, seed),
    ...resultPosterTitles(source.competition, source.equipe.numero, source.etape),
    photo: model === 'photo' ? photo : '',
    // Cadrage enregistré dans le BO pour cette photo, centré à défaut.
    crop: rencontre.photo_crops?.[photo] ?? { x: 50, y: 50, zoom: 1 },
  };
}

export interface PosterFile { file: File; url: string }

/** Rendu PNG prêt à partager ; `url` (objet) sert à l'aperçu et doit être révoqué. */
export async function renderPosterFile(input: ResultPosterInput, name: string): Promise<PosterFile> {
  const dataUrl = await renderResultPoster(input);
  const blob = await (await fetch(dataUrl)).blob();
  const file = new File([blob], name, { type: 'image/png' });
  return { file, url: URL.createObjectURL(file) };
}

export const posterFileName = (rencontre: TeamRencontre, model: PosterModel, format: PosterFormat = 'feed') => `resultat-${rencontre.id}-${model}-${format}.png`;

/**
 * Feuille de partage native (le téléphone propose « Enregistrer N images ») ; ailleurs,
 * téléchargement de chaque PNG. À appeler directement dans le clic : Safari exige un geste.
 */
export async function savePosters(files: File[]): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const nav = navigator as Partial<Pick<Navigator, 'share' | 'canShare'>>;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  if (coarse && typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files })) {
    try {
      await nav.share({ files });
      return 'shared';
    } catch (error) {
      if ((error as Error).name === 'AbortError') return 'cancelled';
      throw error;
    }
  }
  for (const [index, file] of files.entries()) {
    if (index) await new Promise(resolve => setTimeout(resolve, 400));
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url; link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return 'downloaded';
}

/**
 * Rencontre terminée d'après son score figé : tous les points du format attribués (WO compris),
 * ou rencontre confirmée (double sans enjeu non joué), comme le lot du BO.
 */
export function posterReady(rencontre: TeamRencontre, competition: TeamCompetition) {
  if (rencontre.score_club === null || rencontre.score_adverse === null) return false;
  const spec = TEAM_FORMATS[competition.format];
  return !!rencontre.confirmed_at || rencontre.score_club + rencontre.score_adverse === spec.simples + spec.doubles * spec.doublePoints;
}
