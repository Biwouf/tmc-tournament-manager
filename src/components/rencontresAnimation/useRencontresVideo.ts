// Story « Prochaines rencontres » : le sujet « rencontres » du moteur commun (`useVideoExport`) —
// textes, compo de chaque rencontre chargée à la demande, modèle de la bibliothèque. Partagé par la
// section de /medias (`RencontresAnimationSection`, avec lecteur et publication Facebook) et par
// l'étape « Vos affiches » des premiers pas (aperçu animé et partage à 4 Mb/s depuis W1).
import { useEffect, useMemo, useState } from 'react';
import { useClub } from '../../contexts/ClubContext';
import { signMemberAvatars } from '../../lib/memberAccount';
import { fetchLineup, type LineupPlayer } from '../../lib/teamLineup';
import type { TeamMatch, TeamMatchPlayer } from '../../types';
import { opponentLogoUrls } from '../../../shared/videoTemplates/_kit/rencontres';
import { getTemplate } from '../../../shared/videoTemplates/registry';
import type { BaseTimeline } from '../../../shared/videoTemplates/types';
import { ExportCancelled, useVideoExport } from '../videoExport/useVideoExport';
import { lineupAvatarPaths, playerPhotoUrls, toStoryPlayers } from './storyCompo';

export type RencontresVideoInput = {
  /** Rencontres de l'affiche, par date croissante. */
  matches: TeamMatch[];
  /** Logos déjà tirés pour l'affiche ; vide si les partenaires y sont masqués. */
  partnerLogos: string[];
  color: string;
  /** Secondaire du club (`brand.color_secondary`, à défaut `brand.color_accent`). */
  secondary?: string;
  logo: string;
  logoInverse: string;
  clubName: string;
  /** Nom posé dans le bloc du club sur chaque carte (la ville du club). */
  homeName: string;
  /** « Afficher la compo » : un écran par rencontre avec sa compo, chargée ici. Ignoré si le
   *  modèle ne sait pas la montrer. */
  compo?: boolean;
  /** Modèle de la bibliothèque ; le modèle par défaut du sujet s'il est absent ou inconnu. */
  templateId?: string | null;
};

// Réexporté pour l'étape « Vos affiches » : elle reconnaît une annulation sans charger le worker.
export { ExportCancelled };

const TITLE = 'Prochaines rencontres';

/** Compo de chaque rencontre (`TeamMatch.id` = id de la rencontre), un appel par rencontre
 *  (8 au plus sur l'affiche). Une compo qui ne se charge pas reste absente : « Compo à venir ».
 *  Photos : celles que `team_compo_get` donne (`avatar_readable`), signées en un appel (512 px) ;
 *  une signature refusée ou en échec laisse la silhouette. */
function useCompos(matches: TeamMatch[], enabled: boolean) {
  const { clubId } = useClub();
  // Compo masquée (`compoHidden`, équipe jeune sans accord) : ni chargée ni photos signées.
  const ids = matches.filter((m) => !m.compoHidden).map((m) => m.id);
  const key = enabled && clubId && ids.length ? `${clubId}|${ids.join(',')}` : '';
  const [loaded, setLoaded] = useState<{ key: string; compos: Map<string, TeamMatchPlayer[]> } | null>(null);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    const [club, ids] = key.split('|');
    Promise.allSettled(ids.split(',').map((id) => fetchLineup(club, id))).then(async (res) => {
      const lineups = new Map<string, LineupPlayer[]>();
      res.forEach((r, i) => {
        if (r.status === 'rejected') return console.warn('Compo non chargée pour la story', ids.split(',')[i], r.reason);
        lineups.set(ids.split(',')[i], r.value.players);
      });
      const signed = await signMemberAvatars(lineupAvatarPaths([...lineups.values()]), 512).catch(() => new Map<string, string>());
      if (!alive) return;
      const compos = new Map<string, TeamMatchPlayer[]>();
      lineups.forEach((players, id) => compos.set(id, toStoryPlayers(players, signed)));
      setLoaded({ key, compos });
    });
    return () => {
      alive = false;
    };
  }, [key]);
  const ready = !key || loaded?.key === key;
  const withCompo = useMemo(
    () => (key && loaded?.key === key ? matches.map((m) => ({ ...m, compo: loaded.compos.get(m.id) })) : matches),
    [matches, key, loaded],
  );
  return { matches: withCompo, ready };
}

export function useRencontresVideo({ matches: rawMatches, partnerLogos, color, secondary, logo, logoInverse, clubName, homeName, compo: compoWanted = false, templateId }: RencontresVideoInput) {
  const template = getTemplate('rencontres', templateId);
  const compo = compoWanted && template.compo;
  const { matches, ready: compoReady } = useCompos(rawMatches, compo);
  const input = useMemo(() => ({ matches }), [matches]);
  const texts = useMemo(
    () => ({ kicker: clubName.toLocaleUpperCase('fr-FR'), title: TITLE, homeName: homeName.toLocaleUpperCase('fr-FR') }),
    [clubName, homeName],
  );
  // Logos des clubs adverses (`TeamMatch.opponentLogo`), un décodage par club, et photos des joueurs
  // de la compo (vides sans l'option `compo`).
  const images = useMemo(() => [...opponentLogoUrls(rawMatches), ...playerPhotoUrls(matches)], [rawMatches, matches]);
  const video = useVideoExport({
    template, input, texts, partnerLogos, color, secondary, logo, logoInverse, images,
    options: { format: 'story', compo, partners: partnerLogos.length },
  });

  return {
    ...video,
    compoLoading: !compoReady,
    // Avec la compo, on attend son chargement : la vidéo exportée est celle de l'aperçu.
    canExport: video.canExport && compoReady,
    stillReady: video.stillReady && compoReady,
    /** Encode une timeline ; `kickerSuffix` (« · 1/2 ») numérote une partie de story. */
    encode: (timeline: BaseTimeline, kickerSuffix = '', bitrate?: number) =>
      video.encode(timeline, { ...texts, kicker: texts.kicker + kickerSuffix }, bitrate),
  };
}
