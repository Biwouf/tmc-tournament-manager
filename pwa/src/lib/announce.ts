// Annonce des rencontres à venir dans l'app (brief « visuels d'annonce » §3) : qui peut annoncer,
// quelles rencontres, avec quelles couleurs. L'image elle-même est faite par `announceStory.ts`,
// chargé à la demande (modèles vidéo et polices hors du bundle initial).
import { useQuery } from '@tanstack/react-query';
import { supabase } from './supabase';
import { useClub } from '../contexts/ClubContext';
import { useAuth } from '../hooks/useAuth';
import { useCourseAdminRole } from '../hooks/useCourses';
import type { TeamCompetition, TeamEquipe, TeamEtape, TeamRencontre } from '../types';
import type { TeamMatch } from '../../../src/types';
import { finalStageLabel } from '../../../shared/resultPoster.ts';
import { currentWeekendRange, formatWeekLabel, formatWeekendLabel, isInRange, weekRange } from '../../../src/components/teamMatches/weekend.ts';

/** Droits d'annonce : admin du club (toutes les équipes) ou capitaine (ses équipes). */
export interface AnnounceRights { admin: boolean; captainOf: ReadonlySet<string> }

export const canAnnounceEquipe = (rights: AnnounceRights | null | undefined, equipeId: string) =>
  !!rights && (rights.admin || rights.captainOf.has(equipeId));

/**
 * Droit d'annoncer, dédié : il ne reprend pas `team_can_reschedule`, pour qu'un changement des
 * droits de reprogrammation ne l'emporte pas en silence. `null` sans session ou pendant le
 * chargement : un membre ne voit rien, pas même un bouton grisé.
 */
export function useCanAnnounce(): AnnounceRights | null {
  const { clubId } = useClub();
  const { user } = useAuth();
  const admin = useCourseAdminRole();
  const captains = useQuery({
    queryKey: ['announce-captain-of', clubId, user?.id],
    enabled: !!clubId && !!user,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('team_equipe_captains').select('equipe_id')
        .eq('club_id', clubId!).eq('user_id', user!.id);
      if (error) throw error;
      return new Set((data ?? []).map((row) => row.equipe_id as string));
    },
  });
  if (!user || admin.data === undefined || !captains.data) return null;
  return { admin: admin.data, captainOf: captains.data };
}

interface Dated { rencontre: Pick<TeamRencontre, 'id' | 'date_heure'> }

/** Rencontres sur une story : 8 au plus, comme l'affiche du BO. */
export const MAX_ANNOUNCE = 8;

/**
 * Rencontres à annoncer : celles de la semaine (lundi → dimanche) de la première rencontre
 * annonçable, ou de `focusId`. Une rencontre est **passée à J+1** (0 h le lendemain de sa date),
 * même règle que le BO. Par date, 8 au plus.
 */
export function announceItems<T extends Dated>(items: T[], now: Date, focusId?: string): T[] {
  const time = (x: T) => +new Date(x.rencontre.date_heure);
  const open = items.filter((x) => {
    const d = new Date(x.rencontre.date_heure);
    return now < new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  }).sort((a, b) => time(a) - time(b));
  const first = (focusId && open.find((x) => x.rencontre.id === focusId)) || open[0];
  if (!first) return [];
  const week = weekRange(new Date(first.rencontre.date_heure));
  return open.filter((x) => isInRange(x.rencontre.date_heure, week)).slice(0, MAX_ANNOUNCE);
}

/** « Week-end du 19 – 20 décembre », ou « Semaine du … » si une rencontre tombe hors du week-end. */
export function announceLabel(items: Dated[]): string {
  if (!items.length) return '';
  const week = weekRange(new Date(items[0].rencontre.date_heure));
  const weekend = currentWeekendRange(week.start);
  return items.every((x) => isInRange(x.rencontre.date_heure, weekend))
    ? `Week-end du ${formatWeekendLabel(weekend)}`
    : `Semaine du ${formatWeekLabel(week)}`;
}

export interface AnnounceSource {
  rencontre: TeamRencontre & { opponent_club?: { logo_path: string | null } | null };
  etape: Pick<TeamEtape, 'phase' | 'stade_finale'>;
  equipe: Pick<TeamEquipe, 'numero'>;
  comp: Pick<TeamCompetition, 'nom' | 'genre' | 'categorie'>;
}

/** Même conversion que `rencontreToTeamMatch` du BO (date et heure locales, logo adverse public). */
export function toTeamMatch({ rencontre, etape, equipe, comp }: AnnounceSource, publicUrl: (path: string) => string): TeamMatch {
  const dt = new Date(rencontre.date_heure);
  const pad = (n: number) => String(n).padStart(2, '0');
  const logoPath = rencontre.opponent_club?.logo_path;
  return {
    id: rencontre.id,
    competitionName: comp.nom,
    gender: comp.genre,
    ageCategory: comp.categorie,
    teamNumber: equipe.numero,
    opponent: rencontre.club_adverse,
    opponentLogo: logoPath ? publicUrl(logoPath) || null : null,
    location: rencontre.domicile ? 'home' : 'away',
    date: `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`,
    time: `${pad(dt.getHours())}:${pad(dt.getMinutes())}`,
    stage: finalStageLabel(etape),
  };
}

export interface AnnounceBrand {
  clubName: string;
  /** Ville du club (à défaut son nom court) : le bloc « domicile » des cartes. */
  homeName: string;
  logo: string;
  logoInverse: string;
  color: string;
  secondary: string;
  partnerLogos: string[];
  /** Modèle de la story choisi par le club dans le BO (`videos.defaults.rencontres`). */
  templateId: string | null;
}

const str = (value: unknown) => (typeof value === 'string' ? value : '');

/** Marque du club pour la story (`club_settings`, lisible par ses membres). */
export function useAnnounceBrand(enabled: boolean) {
  const { clubId, club } = useClub();
  return useQuery({
    queryKey: ['announce-brand', clubId],
    enabled: enabled && !!clubId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<AnnounceBrand> => {
      const { data, error } = await supabase.from('club_settings').select('config').eq('club_id', clubId!).maybeSingle();
      if (error) throw error;
      const config = (data?.config ?? {}) as { brand?: Record<string, unknown>; partners?: unknown; videos?: { defaults?: Record<string, unknown> } };
      const brand = config.brand ?? {};
      const clubName = str(brand.name) || club?.name || 'Notre club';
      return {
        clubName,
        homeName: str(brand.city) || str(brand.short_name) || clubName,
        logo: str(brand.logo),
        logoInverse: str(brand.logo_inverse),
        color: str(brand.color) || '#e51828',
        secondary: str(brand.color_secondary) || str(brand.color_accent),
        partnerLogos: (Array.isArray(config.partners) ? config.partners : []).map((p) => str(p?.logo)).filter(Boolean),
        templateId: str(config.videos?.defaults?.rencontres) || null,
      };
    },
  });
}
