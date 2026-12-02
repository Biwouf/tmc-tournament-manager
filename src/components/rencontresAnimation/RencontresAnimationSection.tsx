// Section « Animation vidéo » du type « Matches par équipe » de /medias : lecteur de la story
// « Prochaines rencontres » et export MP4 dans le navigateur, sur le modèle de la vidéo du
// programme de tournoi (`ProgrammeAnimationSection`, même worker d'export). La vidéo reprend
// EXACTEMENT l'affiche générée (rencontres, partenaires tirés) : le panneau ne la rend
// disponible qu'une fois l'affiche générée avec la sélection courante (`ready`).
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { useClub } from '../../contexts/ClubContext';
import { ExportCancelled } from '../videoExport/exportMp4';
import { DEFAULT_TEMPLATE } from '../../videoTemplates/registry';
import { confirmStories, describeParts, partSuffix, publishLabel, sendStories, useCanPublishStory, type StoryResult } from '../videoExport/storyPublish';
import { useTemplateChoice } from '../videoExport/useTemplateChoice';
import VideoTemplatePicker from '../videoExport/VideoTemplatePicker';
import { useRencontresVideo, type RencontresVideoInput } from './useRencontresVideo';

type Props = RencontresVideoInput & {
  ready: boolean;
  /** Nom du fichier téléchargé, sans extension. */
  fileName: string;
  /** Incrémenté par le panneau pour lancer l'export dès que la section est prête
   *  (case « Générer aussi la vidéo » du bouton de l'affiche). */
  exportRequest: number;
  /** Modèle par défaut du club (`config.videos.defaults.rencontres`). */
  defaultTemplateId?: string | null;
};

const PREVIEW_H = 560;

/** Les deux versions de la story, générées chacune à la demande. */
const VERSIONS = [
  { compo: false, label: 'Sans la compo' },
  { compo: true, label: 'Avec la compo' },
] as const;

export default function RencontresAnimationSection({ ready, fileName, exportRequest, defaultTemplateId, ...input }: Props) {
  const choice = useTemplateChoice('rencontres', defaultTemplateId);
  /** Version affichée, téléchargée et publiée ; avec la compo par défaut (modèles qui la montrent). */
  const [compoWanted, setCompo] = useState(true);
  const compo = compoWanted && choice.template.compo;
  const video = useRencontresVideo({ ...input, compo, templateId: choice.template.id });
  const { template, tl, storyParts, palette, texts, assets, fontsReady, encoderOk, exporting, progress, exportError, canExport, compoLoading } = video;
  const [T, setT] = useState(0);
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  /** Étape de la publication en story, affichée sous le bouton. */
  const [storyStep, setStoryStep] = useState('');
  const [storyResult, setStoryResult] = useState<StoryResult | null>(null);
  const { clubId } = useClub();
  const canPublishStory = useCanPublishStory();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  /** Dernière demande d'export traitée : celle présente au montage ne déclenche rien. */
  const handledRequest = useRef(exportRequest);

  // Lecteur : `T` avance en temps réel et boucle ; en pause pendant un export.
  useEffect(() => {
    if (!playing || exporting) return;
    let raf = 0, last = performance.now();
    const tick = (now: number) => {
      setT((t) => (t + (now - last) / 1000) % tl.total);
      last = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, exporting, tl.total]);

  // Une nouvelle sélection peut raccourcir la vidéo : on ne laisse pas le curseur au-delà.
  useEffect(() => setT((t) => (t > tl.total ? 0 : t)), [tl.total]);

  // Lecteur : la même fonction de rendu que l'export, dans un canvas à la résolution de l'écran.
  const previewW = Math.round((tl.W * PREVIEW_H) / tl.H);
  useLayoutEffect(() => {
    const c = canvasRef.current;
    if (!c || !assets || !fontsReady) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(previewW * dpr), h = Math.round(PREVIEW_H * dpr);
    if (c.width !== w || c.height !== h) Object.assign(c, { width: w, height: h });
    const g = c.getContext('2d')!;
    g.setTransform(w / tl.W, 0, 0, h / tl.H, 0, 0);
    template.render(g, tl, T, palette, texts, assets);
  }, [T, template, tl, palette, texts, assets, fontsReady, previewW, ready]);

  // Nom du fichier : le modèle s'il n'est pas celui par défaut, puis la compo.
  const templateSuffix = template.id === DEFAULT_TEMPLATE.rencontres ? '' : `-${template.id.replace(/^rencontres-/, '')}`;
  const handleExport = () => {
    choice.remember();
    void video.download(`${fileName}${templateSuffix}${compo ? '-compo' : ''}`);
  };

  async function handlePublishStory() {
    if (!assets || !fontsReady || !clubId) return;
    const n = storyParts.length;
    if (!confirmStories(n)) return;
    choice.remember();
    video.setExportError('');
    setStoryResult(null);
    await video.run(async () => {
      try {
        // Toutes les parties sont générées avant le premier envoi (cf. storyPublish.ts).
        const videos: Blob[] = [];
        for (let p = 0; p < n; p++) {
          setStoryStep(n > 1 ? `Génération de la partie ${p + 1} / ${n}…` : 'Génération de la vidéo…');
          videos.push(await video.encode(storyParts[p], partSuffix(p, n)));
        }
        setStoryResult(await sendStories(clubId, videos, setStoryStep));
      } catch (e) {
        if (!(e instanceof ExportCancelled)) setStoryResult({ ok: false, message: e instanceof Error ? e.message : 'La publication de la story a échoué.' });
      } finally {
        setStoryStep('');
      }
    });
  }

  // Export demandé par le panneau : on attend l'affiche, les polices, les images et la détection de
  // l'encodeur, puis on le lance une fois (ou le message « navigateur non compatible » s'affiche).
  const settled = ready && !!assets && fontsReady && encoderOk !== null && !exporting && !compoLoading;
  const runRequestedExport = useEffectEvent(() => {
    handledRequest.current = exportRequest;
    if (!encoderOk) return;
    rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    void handleExport();
  });
  useEffect(() => {
    if (settled && exportRequest !== handledRequest.current) runRequestedExport();
  }, [settled, exportRequest]);

  if (!ready) {
    return (
      <div className="rounded-xl border border-border bg-card p-5 space-y-2">
        <h2 className="text-lg leading-7 font-semibold tracking-tight text-foreground">Animation vidéo</h2>
        <p className="text-sm text-muted-foreground">
          Générez d’abord l’affiche : la story reprend exactement ses rencontres et ses partenaires.
          Si vous modifiez la sélection, il faut régénérer l’affiche.
        </p>
      </div>
    );
  }

  const partsNote = describeParts(tl.total, storyParts.map((p) => p.total));

  return (
    <div ref={rootRef} className="rounded-xl border border-border bg-card p-5 space-y-4">
      <div>
        <h2 className="text-lg leading-7 font-semibold tracking-tight text-foreground">Animation vidéo</h2>
        <p className="text-sm text-muted-foreground">
          {!template.compo
            ? `Story 1080 × 1920 : ${template.description ?? template.label}.`
            : compo
              ? 'Story 1080 × 1920 : une date par jour, puis un écran par rencontre avec sa compo, récap s’il y a plusieurs rencontres.'
              : 'Story 1080 × 1920 : une date par jour, 3 rencontres au plus par écran, récap si elles en occupent plusieurs.'}
        </p>
      </div>

      {choice.templates.length > 1 && (
        <VideoTemplatePicker templates={choice.templates} value={template.id} disabled={exporting}
          onChange={(id) => { choice.setTemplateId(id); setT(0); }} draw={video.thumbs.draw} timelineOf={video.thumbs.timelineOf} />
      )}

      <div className="flex flex-col items-start gap-3">
        {template.compo && (
          <div role="group" aria-label="Version de la vidéo" className="inline-flex rounded-lg border border-border p-0.5 text-sm">
            {VERSIONS.map((v) => (
              <button key={v.label} type="button" aria-pressed={compo === v.compo} disabled={exporting} onClick={() => setCompo(v.compo)}
                className={`rounded-md px-3 py-1.5 font-medium transition disabled:opacity-40 ${compo === v.compo ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
                {v.label}
              </button>
            ))}
          </div>
        )}
        <canvas ref={canvasRef} className="rounded-lg shadow-xl" style={{ width: previewW, height: PREVIEW_H, background: palette.dark }}
          role="img" aria-label="Aperçu de la story des rencontres" />
        <div className="flex w-full max-w-xl items-center gap-3 text-sm">
          <button type="button" onClick={() => setPlaying((p) => !p)} disabled={exporting}
            className="rounded-lg border border-border px-3 py-1.5 font-medium disabled:opacity-40">
            {playing ? 'Pause' : 'Lecture'}
          </button>
          <input type="range" aria-label="Position dans l’animation" min={0} max={tl.total} step={0.01} value={T} disabled={exporting}
            onChange={(e) => { setPlaying(false); setT(+e.target.value); }} className="min-w-0 flex-1" />
          <span className="w-24 text-right tabular-nums text-muted-foreground">{T.toFixed(1)} / {tl.total.toFixed(1)} s</span>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={handleExport} disabled={!canExport}
            className="rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-40">
            {exporting && !storyStep ? 'Génération de la vidéo…' : (template.compo ? `Télécharger la vidéo ${compo ? 'avec' : 'sans'} la compo (MP4)` : 'Télécharger la vidéo (MP4)')}
          </button>
          {canPublishStory && (
            <button type="button" onClick={handlePublishStory} disabled={!canExport}
              className="rounded-lg border border-primary-ink px-5 py-2 text-sm font-semibold text-primary-ink transition hover:bg-primary/10 disabled:opacity-40">
              {storyStep ? 'Publication en cours…' : publishLabel(storyParts.length)}
            </button>
          )}
          {exporting && progress && (
            <button type="button" onClick={video.cancel} className="text-sm underline">Annuler</button>
          )}
        </div>
        {partsNote && canPublishStory && !exporting && <p className="text-xs text-muted-foreground">{partsNote}</p>}
        {compoLoading && <p className="text-xs text-muted-foreground">Chargement des compos…</p>}
        {storyStep && <p className="text-sm font-medium">{storyStep}</p>}
        {progress && (
          <div className="max-w-xl space-y-1">
            <progress className="w-full" value={progress.frame} max={progress.frames} />
            <p className="text-xs text-muted-foreground">
              Image {progress.frame} / {progress.frames}. Vous pouvez changer d’onglet, la génération continue ; ne fermez pas cette page.
            </p>
          </div>
        )}
        {!exporting && encoderOk === false && (
          <p className="text-sm text-destructive">Ce navigateur ne sait pas générer de vidéo. Utilisez une version récente de Chrome, Edge ou Safari.</p>
        )}
        {!exporting && encoderOk && (
          <p className="text-xs text-muted-foreground">La vidéo est générée dans votre navigateur : comptez de quelques secondes à une minute selon l’ordinateur.</p>
        )}
        {exportError && <p className="text-sm text-destructive">{exportError}</p>}
        {storyResult && <p className={`text-sm ${storyResult.ok ? 'text-emerald-700' : 'text-destructive'}`}>{storyResult.message}</p>}
      </div>
    </div>
  );
}
