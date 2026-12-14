// Moteur commun des vidéos de /medias et des premiers pas, quel que soit le modèle : timeline et
// parties de story du modèle, polices, logos décodés, détection de l'encodeur, export MP4 avec
// progression et annulation. Le sujet (données, textes, compo) est préparé par l'appelant :
// `ProgrammeAnimationSection` pour le tournoi, `useRencontresVideo` pour les rencontres.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FrameAssets } from '../../../shared/videoTemplates/_kit/draw';
import { loadAnimationFonts } from '../../../shared/videoTemplates/_kit/fonts';
import { animationPalette } from '../../../shared/videoTemplates/_kit/palette';
import { STORY_MAX_SECONDS } from '../../../shared/videoTemplates/_kit/storyParts';
import type { BaseTimeline, BuildOptions, VideoDomain, VideoInput, VideoTemplate, VideoTexts } from '../../../shared/videoTemplates/types';
import { toBitmap } from '../../../shared/videoTemplates/bitmaps';
import { ExportCancelled, exportMp4, pickEncoderConfig } from './exportMp4';

export { ExportCancelled };

export type VideoExportInput<D extends VideoDomain> = {
  template: VideoTemplate<D>;
  input: VideoInput[D];
  options: BuildOptions;
  texts: VideoTexts[D];
  /** Logos déjà tirés pour l'affiche ; vide si les partenaires y sont masqués. */
  partnerLogos: string[];
  color: string;
  /** Secondaire du club (`brand.color_secondary`, à défaut `brand.color_accent`). */
  secondary?: string;
  logo: string;
  logoInverse: string;
  /** Images propres au sujet (logos adverses, photos des joueurs), décodées une fois par URL dans
   *  `assets.images`. Un échec de chargement laisse l'URL absente : le modèle passe en repli. */
  images?: string[];
};

export function useVideoExport<D extends VideoDomain>({ template, input, options, texts, partnerLogos, color, secondary = '', logo, logoInverse, images = [] }: VideoExportInput<D>) {
  const [assets, setAssets] = useState<FrameAssets | null>(null);
  // Images pour lesquelles `assets` a été décodé : on n'exporte pas avec celles d'avant (photos de
  // la compo arrivées après les logos).
  const [assetsKey, setAssetsKey] = useState<string | null>(null);
  const [fontsReady, setFontsReady] = useState(false);
  const [encoderOk, setEncoderOk] = useState<boolean | null>(null);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<{ frame: number; frames: number } | null>(null);
  const [exportError, setExportError] = useState('');
  const cancelRef = useRef(false);

  const { format, compo, partners } = options;
  const tl = useMemo(() => template.buildTimeline(input, { format, compo, partners }), [template, input, format, compo, partners]);
  // Story Facebook : 30 s au plus par story, au-delà la vidéo part en plusieurs parties.
  const storyParts = useMemo(
    () => (format === 'story' ? template.buildStoryParts(input, STORY_MAX_SECONDS, { format, compo, partners }) : []),
    [template, input, format, compo, partners],
  );
  const palette = useMemo(() => animationPalette(color, secondary), [color, secondary]);

  // Vignettes du sélecteur : chaque modèle du sujet, mêmes données et mêmes réglages (format et
  // compo ramenés à ce que le modèle propose), figé sur son `posterTime`.
  const timelineOf = useCallback(
    (t: VideoTemplate<D>) => t.buildTimeline(input, { format: t.formats.includes(format) ? format : t.formats[0], compo: compo && t.compo, partners }),
    [input, format, compo, partners],
  );

  useEffect(() => {
    // Polices en échec : on dessine quand même, en police de repli.
    loadAnimationFonts().finally(() => setFontsReady(true));
  }, []);

  const partnersKey = partnerLogos.join('\n');
  const imagesKey = [...new Set(images.filter(Boolean))].join('\n');
  useEffect(() => {
    let alive = true;
    (async () => {
      const urls = imagesKey.split('\n').filter(Boolean);
      const [l, li, decoded, ...bitmaps] = await Promise.all([
        toBitmap(logo), toBitmap(logoInverse), Promise.all(urls.map(toBitmap)), ...partnersKey.split('\n').filter(Boolean).map(toBitmap),
      ]);
      const byUrl: Record<string, ImageBitmap> = {};
      urls.forEach((u, i) => { if (decoded[i]) byUrl[u] = decoded[i]!; });
      if (!alive) return;
      setAssets({ logo: l, logoOnDark: li, partners: bitmaps.filter((p): p is ImageBitmap => !!p), images: byUrl });
      setAssetsKey(imagesKey);
    })();
    return () => {
      alive = false;
    };
  }, [logo, logoInverse, partnersKey, imagesKey]);

  useEffect(() => {
    let alive = true;
    pickEncoderConfig(tl.W, tl.H).then((c) => alive && setEncoderOk(!!c));
    return () => {
      alive = false;
    };
  }, [tl.W, tl.H]);

  /** Encode une timeline (la vidéo entière ou une partie de story) ; progression effacée à la fin.
   *  `bitrate` : 8 Mb/s par défaut (/medias), 4 Mb/s pour le partage des premiers pas. */
  function encode(timeline: BaseTimeline, frameTexts: VideoTexts[D] = texts, bitrate?: number): Promise<Blob> {
    setProgress({ frame: 0, frames: Math.round(timeline.total * 30) });
    return exportMp4(
      { templateId: template.id, tl: timeline, color: palette.red, secondary, texts: frameTexts, assets: assets!, bitrate },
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

  const drawPoster = useMemo(
    () => (assets && fontsReady
      ? (t: VideoTemplate<D>, g: CanvasRenderingContext2D, ttl: BaseTimeline) => t.render(g, ttl, t.posterTime(ttl), palette, texts, assets)
      : null),
    [assets, fontsReady, palette, texts],
  );

  return {
    template, tl, storyParts, palette, texts, assets, fontsReady, encoderOk, thumbs: { timelineOf, draw: drawPoster },
    exporting, progress, exportError, setExportError,
    /** Polices et images du sujet décodées : l'image fixe (`stillImage`) peut se dessiner. */
    stillReady: !!assets && assetsKey === imagesKey && fontsReady,
    canExport: !!assets && assetsKey === imagesKey && fontsReady && encoderOk === true && !exporting,
    encode, run, download,
    cancel: () => { cancelRef.current = true; },
  };
}
