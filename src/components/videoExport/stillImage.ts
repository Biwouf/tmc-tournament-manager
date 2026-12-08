// Images fixes du catalogue (sujet `recap`) : la même fonction `render` que la vidéo, figée sur le
// `posterTime` de chaque timeline de `buildStills`, en PNG pleine définition. Rien à maintenir à
// part : l'image téléchargée est exactement la dernière image de la vidéo (spec VIDEO_TEMPLATES.md §9).
import type { FrameAssets } from '../../videoTemplates/_kit/draw';
import type { AnimPalette } from '../../videoTemplates/_kit/palette';
import type { BaseTimeline, VideoDomain, VideoTemplate, VideoTexts } from '../../videoTemplates/types';

/** Dessine l'image fixe d'une timeline dans `canvas` (redimensionné à W × H). */
export function drawStill<D extends VideoDomain>(canvas: HTMLCanvasElement, template: VideoTemplate<D>, tl: BaseTimeline, pal: AnimPalette, texts: VideoTexts[D], assets: FrameAssets) {
  if (canvas.width !== tl.W || canvas.height !== tl.H) Object.assign(canvas, { width: tl.W, height: tl.H });
  const g = canvas.getContext('2d')!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  template.render(g, tl, template.posterTime(tl), pal, texts, assets);
}

/** PNG pleine définition de l'image fixe d'une timeline. */
export function stillPng<D extends VideoDomain>(template: VideoTemplate<D>, tl: BaseTimeline, pal: AnimPalette, texts: VideoTexts[D], assets: FrameAssets): Promise<Blob> {
  const canvas = document.createElement('canvas');
  drawStill(canvas, template, tl, pal, texts, assets);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image non générée.'))), 'image/png'));
}

/** Délai entre deux téléchargements : les navigateurs ignorent des clics trop rapprochés. */
const DOWNLOAD_INTERVAL_MS = 400;

/** Télécharge des fichiers l'un après l'autre (`name` avec son extension). */
export async function downloadBlobs(files: { blob: Blob; name: string }[]) {
  for (let i = 0; i < files.length; i++) {
    if (i) await new Promise((r) => setTimeout(r, DOWNLOAD_INTERVAL_MS));
    const url = URL.createObjectURL(files[i].blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = files[i].name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}
