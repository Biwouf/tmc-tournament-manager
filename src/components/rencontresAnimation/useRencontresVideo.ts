// Moteur de la story « Prochaines rencontres » (MP4 1080 × 1920) : polices, logos, détection de
// l'encodeur, export avec progression et annulation. Partagé par la section de /medias
// (`RencontresAnimationSection`, avec lecteur et publication Facebook) et par l'étape « Vos
// affiches » des premiers pas (aperçu animé et partage à 4 Mb/s depuis W1) : une seule implémentation.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useClub } from '../../contexts/ClubContext';
import { fetchLineup } from '../../lib/teamLineup';
import type { TeamMatch, TeamMatchPlayer } from '../../types';
import { toBitmap } from '../videoExport/bitmaps';
import { ExportCancelled, exportMp4, pickEncoderConfig } from '../videoExport/exportMp4';
import { loadAnimationFonts } from '../../videoTemplates/_kit/fonts';
import { animationPalette } from '../../videoTemplates/_kit/palette';
import type { FrameAssets } from '../../videoTemplates/tournoi-classique/renderFrame';
import { buildRencontresStoryParts, buildRencontresTimeline, type RencontresTimeline } from '../../videoTemplates/rencontres-classique/timeline';

export type RencontresVideoInput = {
  /** Rencontres de l'affiche, par date croissante. */
  matches: TeamMatch[];
  /** Logos déjà tirés pour l'affiche ; vide si les partenaires y sont masqués. */
  partnerLogos: string[];
  color: string;
  logo: string;
  logoInverse: string;
  clubName: string;
  /** Nom posé dans le bloc du club sur chaque carte (la ville du club). */
  homeName: string;
  /** « Afficher la compo » : un écran par rencontre avec sa compo, chargée ici. */
  compo?: boolean;
};

// Réexporté pour l'étape « Vos affiches » : elle reconnaît une annulation sans charger le worker.
export { ExportCancelled };

const TITLE = 'Prochaines rencontres';

/** Compo de chaque rencontre (`TeamMatch.id` = id de la rencontre), un appel par rencontre
 *  (8 au plus sur l'affiche). Une compo qui ne se charge pas reste absente : « Compo à venir ». */
function useCompos(matches: TeamMatch[], enabled: boolean) {
  const { clubId } = useClub();
  const key = enabled && clubId ? `${clubId}|${matches.map((m) => m.id).join(',')}` : '';
  const [loaded, setLoaded] = useState<{ key: string; compos: Map<string, TeamMatchPlayer[]> } | null>(null);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    const [club, ids] = key.split('|');
    Promise.allSettled(ids.split(',').map((id) => fetchLineup(club, id))).then((res) => {
      if (!alive) return;
      const compos = new Map<string, TeamMatchPlayer[]>();
      res.forEach((r, i) => {
        if (r.status === 'rejected') return console.warn('Compo non chargée pour la story', ids.split(',')[i], r.reason);
        compos.set(ids.split(',')[i], r.value.players.map((p) => ({
          firstName: p.prenom, lastName: p.nom, ranking: p.classement, isCaptain: p.is_captain,
        })));
      });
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

export function useRencontresVideo({ matches: rawMatches, partnerLogos, color, logo, logoInverse, clubName, homeName, compo = false }: RencontresVideoInput) {
  const { matches, ready: compoReady } = useCompos(rawMatches, compo);
  const [assets, setAssets] = useState<FrameAssets | null>(null);
  const [fontsReady, setFontsReady] = useState(false);
  const [encoderOk, setEncoderOk] = useState<boolean | null>(null);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<{ frame: number; frames: number } | null>(null);
  const [exportError, setExportError] = useState('');
  const cancelRef = useRef(false);

  const nPartners = partnerLogos.length;
  const tl = useMemo(() => buildRencontresTimeline(matches, { compo, partners: nPartners }), [matches, compo, nPartners]);
  // Story Facebook : 30 s au plus par story, au-delà la vidéo part en plusieurs parties.
  const storyParts = useMemo(() => buildRencontresStoryParts(matches, undefined, { compo, partners: nPartners }), [matches, compo, nPartners]);
  const palette = useMemo(() => animationPalette(color), [color]);
  const texts = useMemo(
    () => ({ kicker: clubName.toLocaleUpperCase('fr-FR'), title: TITLE, homeName: homeName.toLocaleUpperCase('fr-FR') }),
    [clubName, homeName],
  );

  useEffect(() => {
    // Polices en échec : on dessine quand même, en police de repli.
    loadAnimationFonts().finally(() => setFontsReady(true));
  }, []);

  const partnersKey = partnerLogos.join('\n');
  useEffect(() => {
    let alive = true;
    (async () => {
      const [l, li, ...partners] = await Promise.all([toBitmap(logo), toBitmap(logoInverse), ...partnersKey.split('\n').filter(Boolean).map(toBitmap)]);
      if (alive) setAssets({ logo: l, logoOnDark: li, partners: partners.filter((p): p is ImageBitmap => !!p) });
    })();
    return () => {
      alive = false;
    };
  }, [logo, logoInverse, partnersKey]);

  useEffect(() => {
    let alive = true;
    pickEncoderConfig(tl.W, tl.H).then((c) => alive && setEncoderOk(!!c));
    return () => {
      alive = false;
    };
  }, [tl.W, tl.H]);

  /** Encode une timeline (la vidéo entière ou une partie de story) ; progression effacée à la fin.
   *  `bitrate` : 8 Mb/s par défaut (/medias), 4 Mb/s pour le partage des premiers pas. */
  function encode(timeline: RencontresTimeline, kickerSuffix = '', bitrate?: number): Promise<Blob> {
    setProgress({ frame: 0, frames: Math.round(timeline.total * 30) });
    return exportMp4(
      { kind: 'rencontres', tl: timeline, color: palette.red, texts: { ...texts, kicker: texts.kicker + kickerSuffix }, assets: assets!, bitrate },
      (frame, frames) => setProgress({ frame, frames }),
      () => cancelRef.current,
    ).finally(() => setProgress(null));
  }

  /** Encadre un export : état « en cours », annulation remise à zéro. */
  async function run(task: () => Promise<void>) {
    cancelRef.current = false;
    setExporting(true);
    try {
      await task();
    } finally {
      setExporting(false);
    }
  }

  /** Génère la vidéo entière et la télécharge sous `<fileName>.mp4`. */
  async function download(fileName: string) {
    if (!assets || !fontsReady) return;
    setExportError('');
    await run(async () => {
      try {
        const blob = await encode(tl);
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${fileName}.mp4`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } catch (e) {
        if (!(e instanceof ExportCancelled)) setExportError(e instanceof Error ? e.message : 'La génération de la vidéo a échoué.');
      }
    });
  }

  return {
    tl, storyParts, palette, texts, assets, fontsReady, encoderOk,
    exporting, progress, exportError, setExportError, compoLoading: !compoReady,
    // Avec la compo, on attend son chargement : la vidéo exportée est celle de l'aperçu.
    canExport: !!assets && fontsReady && encoderOk === true && !exporting && compoReady,
    encode, run, download,
    cancel: () => { cancelRef.current = true; },
  };
}
