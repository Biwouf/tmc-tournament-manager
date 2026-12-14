// Section « Animation vidéo » de /medias : lecteur de l'animation du programme du
// jour (story ou carré) et export MP4 dans le navigateur. La vidéo reprend EXACTEMENT les
// réglages de l'affiche générée (matchs, club mis en valeur, partenaires tirés) : la page ne la
// rend disponible qu'une fois l'affiche téléchargée avec les réglages courants (`ready`).
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useClub } from '../../contexts/ClubContext';
import { formatDateLabel } from '../../../shared/videoTemplates/_kit/format';
import { DEFAULT_TEMPLATE } from '../../../shared/videoTemplates/registry';
import type { ProgrammeMatch, VideoFormat } from '../../../shared/videoTemplates/types';
import { confirmStories, describeParts, partSuffix, publishLabel, sendStories, useCanPublishStory, type StoryResult } from '../videoExport/storyPublish';
import { useTemplateChoice } from '../videoExport/useTemplateChoice';
import { ExportCancelled, useVideoExport } from '../videoExport/useVideoExport';
import VideoTemplatePicker from '../videoExport/VideoTemplatePicker';

type Props = {
  ready: boolean;
  /** Matchs affichés sur l'affiche, dans son ordre (WO exclus). */
  matches: ProgrammeMatch[];
  date: string;
  highlightedClub: string | null;
  /** Logos déjà tirés pour l'affiche ; vide si les partenaires y sont masqués. */
  partnerLogos: string[];
  color: string;
  /** Secondaire du club (`brand.color_secondary`, à défaut `brand.color_accent`). */
  secondary?: string;
  logo: string;
  logoInverse: string;
  clubName: string;
  clubSlug: string;
  defaultTitle: string;
  /** Incrémenté par la page pour lancer l'export dès que la section est prête
   *  (case « Générer aussi la vidéo » du bouton de l'affiche). */
  exportRequest: number;
  /** Modèle par défaut du club (`config.videos.defaults.tournoi`). */
  defaultTemplateId?: string | null;
};

const FORMATS: { value: VideoFormat; label: string }[] = [
  { value: 'story', label: 'Story (1080 × 1920)' },
  { value: 'carre', label: 'Carré (1080 × 1080)' },
];
const PREVIEW_H = 560;

export default function ProgrammeAnimationSection({
  ready, matches, date, highlightedClub, partnerLogos, color, secondary, logo, logoInverse, clubName, clubSlug, defaultTitle, exportRequest, defaultTemplateId,
}: Props) {
  const choice = useTemplateChoice('tournoi', defaultTemplateId);
  const { template } = choice;
  const [wantedFormat, setFormat] = useState<VideoFormat>('story');
  // Un format que le modèle ne propose pas retombe sur son premier format.
  const format = template.formats.includes(wantedFormat) ? wantedFormat : template.formats[0];
  // Titre prérempli par l'événement choisi sur la page, tant que l'admin ne l'a pas modifié.
  const [editedTitle, setTitle] = useState<string | null>(null);
  const title = editedTitle ?? defaultTitle;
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

  const input = useMemo(() => ({ matches, homeClub: highlightedClub }), [matches, highlightedClub]);
  const texts = useMemo(
    () => ({ title: title.trim(), kicker: clubName.toUpperCase(), datePrefix: 'Programme du ', dateLabel: date ? formatDateLabel(date) : '' }),
    [title, clubName, date],
  );
  const options = { format, compo: false, partners: partnerLogos.length };
  const video = useVideoExport({ template, input, options, texts, partnerLogos, color, secondary, logo, logoInverse });
  const { tl, storyParts, palette, assets, fontsReady, encoderOk, exporting, progress, exportError } = video;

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
  }, [T, template, tl, palette, texts, assets, fontsReady, previewW]);

  const handleExport = () => {
    choice.remember();
    const suffix = template.id === DEFAULT_TEMPLATE.tournoi ? '' : `-${template.id.replace(/^tournoi-/, '')}`;
    void video.download(`programme-${clubSlug}-${date}-${format}${suffix}`);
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
          videos.push(await video.encode(storyParts[p], { ...texts, dateLabel: texts.dateLabel + partSuffix(p, n) }));
        }
        setStoryResult(await sendStories(clubId, videos, setStoryStep));
      } catch (e) {
        if (!(e instanceof ExportCancelled)) setStoryResult({ ok: false, message: e instanceof Error ? e.message : 'La publication de la story a échoué.' });
      } finally {
        setStoryStep('');
      }
    });
  }

  // Export demandé par la page : on attend que l'affiche, les polices, les images et la détection
  // de l'encodeur soient prêtes, puis on le lance une fois (ou on explique pourquoi on ne peut pas).
  const settled = ready && !!assets && fontsReady && encoderOk !== null && !exporting;
  const runRequestedExport = useEffectEvent(() => {
    handledRequest.current = exportRequest;
    if (!encoderOk) return; // le message « navigateur non compatible » est déjà affiché
    if (!title.trim()) {
      video.setExportError('Ajoutez un titre, puis cliquez sur « Télécharger la vidéo ».');
      return;
    }
    rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    void handleExport();
  });
  useEffect(() => {
    if (settled && exportRequest !== handledRequest.current) runRequestedExport();
  }, [settled, exportRequest]);

  if (!ready) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 space-y-2">
        <h2 className="text-lg leading-7 font-semibold tracking-tight text-foreground">Animation vidéo</h2>
        <p className="text-sm text-muted-foreground">
          Téléchargez d’abord l’affiche : la vidéo reprend exactement ses réglages (matchs, club mis en valeur, partenaires).
          Si vous modifiez un réglage, il faut régénérer l’affiche.
        </p>
      </div>
    );
  }

  const warnings = template.warnings?.(tl, options) ?? [];
  const canExport = video.canExport && !!title.trim();
  const partsNote = describeParts(tl.total, storyParts.map((p) => p.total));

  return (
    <div ref={rootRef} className="rounded-xl border border-border bg-card p-6 space-y-4">
      <h2 className="text-lg leading-7 font-semibold tracking-tight text-foreground">Animation vidéo</h2>

      {choice.templates.length > 1 && (
        <VideoTemplatePicker templates={choice.templates} value={template.id} disabled={exporting}
          onChange={(id) => { choice.setTemplateId(id); setT(0); }} draw={video.thumbs.draw} timelineOf={video.thumbs.timelineOf} />
      )}

      <div className="flex flex-wrap gap-6">
        {template.formats.length > 1 && (
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">Format</legend>
          {FORMATS.filter((f) => template.formats.includes(f.value)).map((f) => (
            <label key={f.value} className="flex items-center gap-2 text-sm">
              <input type="radio" name="animation-format" value={f.value} checked={format === f.value} disabled={exporting}
                onChange={() => { setFormat(f.value); setT(0); }} />
              {f.label}
            </label>
          ))}
        </fieldset>
        )}
        <label className="block min-w-64 flex-1 text-sm font-medium">
          Titre
          <input value={title} onChange={(e) => setTitle(e.target.value)} disabled={exporting} maxLength={40} placeholder="Ex. Tournoi d’automne"
            className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-normal" />
          <span className="mt-1 block text-xs font-normal text-muted-foreground">Une vingtaine de caractères au plus pour qu’il tienne sur une ligne.</span>
        </label>
      </div>

      {!highlightedClub && (
        <p className="text-sm text-muted-foreground">Aucun club mis en valeur sur l’affiche : la vidéo n’aura ni bandeau « joueur du club » ni derby.</p>
      )}
      {warnings.map((w) => <p key={w} className="text-sm text-destructive">{w}</p>)}

      <div className="flex flex-col items-start gap-3">
        <canvas ref={canvasRef} className="rounded-lg shadow-xl" style={{ width: previewW, height: PREVIEW_H, background: palette.dark }}
          role="img" aria-label="Aperçu de l’animation" />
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
            {exporting && !storyStep ? 'Génération de la vidéo…' : 'Télécharger la vidéo (MP4)'}
          </button>
          {format === 'story' && canPublishStory && (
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
