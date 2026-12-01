// Rendu et encodage de la vidéo, image par image : `renderFrame` dessine dans un OffscreenCanvas,
// `VideoEncoder` (WebCodecs) encode en H.264 et `mp4-muxer` assemble le fichier. Sans DOM :
// tourne dans le worker d'export (`exportWorker.ts`) comme sur le thread principal (repli).
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { animationPalette } from '../../videoTemplates/_kit/palette';
import type { Ctx2D, FrameAssets } from '../../videoTemplates/_kit/draw';
import { renderFrame, type AnimationTexts } from '../../videoTemplates/tournoi-classique/renderFrame';
import type { Timeline } from '../../videoTemplates/tournoi-classique/timeline';
import { renderRencontresFrame, type RencontresTexts } from '../../videoTemplates/rencontres-classique/renderFrame';
import type { RencontresTimeline } from '../../videoTemplates/rencontres-classique/timeline';

export const FPS = 30;
/** Débit de /medias (téléchargement, story Facebook). */
export const DEFAULT_BITRATE = 8_000_000;
/** Débit du partage depuis les premiers pas (W1) : ~7 Mo pour 14 s au lieu de 14. */
export const SHARE_BITRATE = 4_000_000;

/** Première configuration H.264 acceptée par le navigateur, ou `null` s'il ne sait pas encoder. */
export async function pickEncoderConfig(width: number, height: number, bitrate = DEFAULT_BITRATE): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined') return null;
  // High 5.0 d'abord (1080 × 1920 dépasse le niveau 4.0 de certains encodeurs), puis Main et Baseline.
  for (const codec of ['avc1.640032', 'avc1.640028', 'avc1.4d0032', 'avc1.42e032']) {
    for (const hardwareAcceleration of ['prefer-hardware', 'no-preference'] as const) {
      const config: VideoEncoderConfig = { codec, width, height, bitrate, framerate: FPS, hardwareAcceleration, avc: { format: 'avc' } };
      try {
        if ((await VideoEncoder.isConfigSupported(config)).supported) return config;
      } catch {
        // configuration refusée : on essaie la suivante
      }
    }
  }
  return null;
}

export class ExportCancelled extends Error {}

/** Tout ce qu'il faut pour rendre la vidéo ; clonable vers un worker (la palette est recalculée).
 *  `kind` choisit la scène : programme d'un tournoi ou story des rencontres par équipes.
 *  `bitrate` : `DEFAULT_BITRATE` s'il est absent. */
export type ExportJob = (
  | { kind: 'programme'; tl: Timeline; color: string; texts: AnimationTexts; assets: FrameAssets }
  | { kind: 'rencontres'; tl: RencontresTimeline; color: string; texts: RencontresTexts; assets: FrameAssets }
) & { bitrate?: number };
type Progress = (frame: number, frames: number) => void;

// Rend la main à la boucle d'événements par un message (un `setTimeout` est bridé à 1 s
// onglet caché) : la page peut afficher la progression et traiter « Annuler ».
const yieldTask = () => new Promise<void>((resolve) => {
  const ch = new MessageChannel();
  ch.port1.onmessage = () => resolve();
  ch.port2.postMessage(0);
});

/** Rend et encode toutes les images sur le thread courant (worker ou page). */
export async function encodeAnimation(job: ExportJob, onProgress: Progress, isCancelled: () => boolean = () => false): Promise<ArrayBuffer> {
  const { tl, color } = job;
  const { W, H } = tl;
  const config = await pickEncoderConfig(W, H, job.bitrate);
  if (!config) throw new Error('Ce navigateur ne sait pas encoder de vidéo H.264.');
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H });
  const g = canvas.getContext('2d', { alpha: false }) as Ctx2D;
  const pal = animationPalette(color);

  // Vidéo muette. Une musique viendra peut-être (décision du 19/11/2026) : le conteneur MP4 et
  // `mp4-muxer` acceptent une piste `audio: { codec: 'aac', … }` à côté de `video`, alimentée par
  // un `AudioEncoder` ; rien ici ne fige un format sans son.
  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width: W, height: H, frameRate: FPS }, fastStart: 'in-memory' });
  let encoderError: unknown = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => {
      encoderError = e;
    },
  });
  encoder.configure(config);

  const frames = Math.round(tl.total * FPS);
  try {
    for (let i = 0; i < frames; i++) {
      if (isCancelled()) throw new ExportCancelled();
      if (job.kind === 'rencontres') renderRencontresFrame(g, job.tl, i / FPS, pal, job.texts, job.assets);
      else renderFrame(g, job.tl, i / FPS, pal, job.texts, job.assets);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      encoder.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
      frame.close();
      while (encoder.encodeQueueSize > 4 && !encoderError) await yieldTask();
      if (encoderError) throw encoderError;
      if (i % 5 === 4) await yieldTask();
      onProgress(i + 1, frames);
    }
    await encoder.flush();
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  muxer.finalize();
  return muxer.target.buffer;
}

/** Messages du worker d'export vers la page. */
export type WorkerReply =
  | { type: 'progress'; frame: number; frames: number }
  | { type: 'done'; buffer: ArrayBuffer }
  | { type: 'unsupported'; reason: string }
  | { type: 'error'; message: string };
