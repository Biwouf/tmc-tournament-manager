// « Récap du week-end » de /medias : toutes les rencontres terminées d'un week-end (ou d'une période
// libre), avec leur score, en image (publication 4:5 ou story, carrousel au-delà de 6 / 8 rencontres)
// et en vidéo, dans un modèle du catalogue `recap` (spec VIDEO_TEMPLATES.md §9). L'image est la
// dernière image de la vidéo, dessinée par la même fonction. Modèles en aperçu : super-admin seul.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useClub } from '../../../contexts/ClubContext';
import { useClubConfig } from '../../../hooks/useClubConfig';
import { supabase } from '../../../lib/supabase';
import { STORAGE_BUCKETS } from '../../../lib/storage';
import { drawPosterPartners, newPartnerSeed } from '../../../lib/posterPartners';
import { DEFAULT_TEMPLATE } from '../../../../shared/videoTemplates/registry';
import { summaryLabel, countResults } from '../../../../shared/videoTemplates/_kit/recap';
import type { RecapInput, RecapTexts } from '../../../../shared/videoTemplates/types';
import { ExportCancelled } from '../../videoExport/exportMp4';
import { confirmStories, describeParts, partSuffix, publishLabel, sendStories, useCanPublishStory, type StoryResult } from '../../videoExport/storyPublish';
import { downloadBlobs, drawStill, stillPng } from '../../../../shared/videoTemplates/stillImage';
import { useTemplateChoice } from '../../videoExport/useTemplateChoice';
import { useVideoExport } from '../../videoExport/useVideoExport';
import VideoTemplatePicker from '../../videoExport/VideoTemplatePicker';
import type { RencontreEntry } from '../gridTypes';
import { customRange, defaultRecapRange, recapDateLabel, recapFileDate, recapWeekends, selectWeekendRecap } from './weekendRecap';

const contentImageUrl = (path: string) => supabase.storage.from(STORAGE_BUCKETS.contentImages).getPublicUrl(path).data.publicUrl;
const PREVIEW_H = 520;
const FORMATS = [
  { key: 'feed', label: 'Publication 4:5' },
  { key: 'story', label: 'Story 9:16' },
] as const;
const CUSTOM = 'custom';
const pad = (n: number) => String(n).padStart(2, '0');
const dayInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

export default function WeekendRecapPanel({ entries }: { entries: RencontreEntry[] }) {
  const { config } = useClubConfig();
  const { clubId } = useClub();
  const canPublishStory = useCanPublishStory();
  const choice = useTemplateChoice('recap', config.videos.defaults.recap);
  const template = choice.template;

  // Période : un week-end qui a des résultats (le dernier par défaut), ou des dates libres.
  const weekends = useMemo(() => recapWeekends(entries), [entries]);
  const [initial] = useState(() => defaultRecapRange(entries));
  const [periodKey, setPeriodKey] = useState(() => String(initial.start.getTime()));
  const [from, setFrom] = useState(() => dayInput(initial.start));
  const [to, setTo] = useState(() => dayInput(initial.end));
  const range = useMemo(() => {
    if (periodKey === CUSTOM) return customRange(from, to);
    return weekends.find((w) => String(w.range.start.getTime()) === periodKey)?.range ?? initial;
  }, [periodKey, from, to, weekends, initial]);
  const { rows, pending } = useMemo(() => selectWeekendRecap(entries, range, contentImageUrl), [entries, range]);

  const [format, setFormat] = useState<'feed' | 'story'>('feed');
  const partnerLogos = useMemo(() => config.partners.map((p) => p.logo).filter(Boolean), [config.partners]);
  const [showPartners, setShowPartners] = useState(true);
  const [partnerSeed] = useState(newPartnerSeed);
  const posterPartnerLogos = useMemo(() => (showPartners ? drawPosterPartners(partnerLogos, partnerSeed) : []), [showPartners, partnerLogos, partnerSeed]);

  const dateLabel = recapDateLabel(range, rows);
  const input = useMemo<RecapInput>(() => ({ rows }), [rows]);
  const texts = useMemo<RecapTexts>(() => ({
    kicker: config.brand.name.toLocaleUpperCase('fr-FR'), title: 'RÉSULTATS DU WEEK-END', dateLabel: dateLabel.toLocaleUpperCase('fr-FR'),
  }), [config.brand.name, dateLabel]);
  const images = useMemo(() => [...new Set(rows.map((r) => r.oppLogo ?? '').filter(Boolean))], [rows]);
  const options = useMemo(() => ({ format, compo: false, partners: posterPartnerLogos.length }), [format, posterPartnerLogos.length]);
  const video = useVideoExport({
    template, input, options, texts, partnerLogos: posterPartnerLogos, images,
    color: config.brand.color ?? '', logo: config.brand.logo ?? '', logoInverse: config.brand.logo_inverse ?? '',
  });
  const { tl, storyParts, palette, assets, fontsReady, encoderOk, exporting, progress, exportError, canExport } = video;
  const stills = useMemo(() => template.buildStills?.(input, options) ?? [], [template, input, options]);
  const [page, setPage] = useState(0);
  useEffect(() => setPage((p) => Math.min(p, Math.max(0, stills.length - 1))), [stills.length]);

  // Aperçu de l'image : la page choisie du carrousel, réduite à l'écran.
  const stillRef = useRef<HTMLCanvasElement>(null);
  const still = stills[page];
  useLayoutEffect(() => {
    const c = stillRef.current;
    if (!c || !still || !assets || !fontsReady) return;
    drawStill(c, template, still, palette, texts, assets);
  }, [still, template, palette, texts, assets, fontsReady]);

  // Lecteur vidéo : même rendu que l'export, à la résolution de l'écran.
  const [T, setT] = useState(0);
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const canvasRef = useRef<HTMLCanvasElement>(null);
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
  useEffect(() => setT((t) => (t > tl.total ? 0 : t)), [tl.total]);
  const previewW = Math.round((tl.W * PREVIEW_H) / tl.H);
  useLayoutEffect(() => {
    const c = canvasRef.current;
    if (!c || !assets || !fontsReady) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(previewW * dpr), h = Math.round(PREVIEW_H * dpr);
    if (c.width !== w || c.height !== h) Object.assign(c, { width: w, height: h });
    const g = c.getContext('2d');
    if (!g) return;
    g.setTransform(w / tl.W, 0, 0, h / tl.H, 0, 0);
    template.render(g, tl, T, palette, texts, assets);
  }, [T, template, tl, palette, texts, assets, fontsReady, previewW]);

  // Fichiers : « recap-2026-12-05-feed[-court][-2].png » — modèle s'il n'est pas le défaut, page en carrousel.
  const templateSuffix = template.id === DEFAULT_TEMPLATE.recap ? '' : `-${template.id.replace(/^recap-/, '')}`;
  const baseName = `recap-${recapFileDate(range)}-${format}${templateSuffix}`;
  const [imageBusy, setImageBusy] = useState(false);
  async function handleImages() {
    if (!assets || !fontsReady) return;
    choice.remember();
    setImageBusy(true);
    try {
      const files = await Promise.all(stills.map(async (s, i) => ({ blob: await stillPng(template, s, palette, texts, assets), name: `${baseName}${stills.length > 1 ? `-${i + 1}` : ''}.png` })));
      await downloadBlobs(files);
    } finally {
      setImageBusy(false);
    }
  }
  function handleVideo() {
    choice.remember();
    void video.download(baseName);
  }
  const [storyStep, setStoryStep] = useState('');
  const [storyResult, setStoryResult] = useState<StoryResult | null>(null);
  async function handlePublishStory() {
    if (!assets || !fontsReady || !clubId) return;
    const n = storyParts.length;
    if (!confirmStories(n)) return;
    choice.remember();
    video.setExportError('');
    setStoryResult(null);
    await video.run(async () => {
      try {
        const videos: Blob[] = [];
        for (let p = 0; p < n; p++) {
          setStoryStep(n > 1 ? `Génération de la partie ${p + 1} / ${n}…` : 'Génération de la vidéo…');
          videos.push(await video.encode(storyParts[p], { ...texts, kicker: texts.kicker + partSuffix(p, n) }));
        }
        setStoryResult(await sendStories(clubId, videos, setStoryStep));
      } catch (e) {
        if (!(e instanceof ExportCancelled)) setStoryResult({ ok: false, message: e instanceof Error ? e.message : 'La publication de la story a échoué.' });
      } finally {
        setStoryStep('');
      }
    });
  }

  const ready = !!assets && fontsReady;
  const warnings = template.warnings?.(tl, options) ?? [];
  const partsNote = format === 'story' ? describeParts(tl.total, storyParts.map((p) => p.total)) : null;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-card p-5 space-y-4">
        <div>
          <h2 className="text-lg leading-7 font-semibold tracking-tight text-foreground">Récap du week-end</h2>
          <p className="text-sm text-muted-foreground">
            Toutes les rencontres terminées de la période, avec leur score, en image et en vidéo.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3 text-sm">
          <label className="flex flex-col gap-1 font-medium">
            Période
            <select value={periodKey} onChange={(e) => { setPeriodKey(e.target.value); setPage(0); }}
              className="rounded-lg border border-border bg-background px-3 py-2 font-normal">
              {!weekends.some((w) => String(w.range.start.getTime()) === String(initial.start.getTime())) && (
                <option value={String(initial.start.getTime())}>Week-end du {recapDateLabel(initial)} (aucun résultat)</option>
              )}
              {weekends.map((w) => (
                <option key={w.range.start.getTime()} value={String(w.range.start.getTime())}>
                  Week-end du {recapDateLabel(w.range)} · {plural(w.count, 'rencontre', 'rencontres')}
                </option>
              ))}
              <option value={CUSTOM}>Autre période…</option>
            </select>
          </label>
          {periodKey === CUSTOM && (
            <>
              <label className="flex flex-col gap-1 font-medium">
                Du
                <input type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} className="rounded-lg border border-border bg-background px-3 py-2 font-normal" />
              </label>
              <label className="flex flex-col gap-1 font-medium">
                Au
                <input type="date" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} className="rounded-lg border border-border bg-background px-3 py-2 font-normal" />
              </label>
            </>
          )}
          <label className="flex items-center gap-2 pb-2">
            <input type="checkbox" checked={showPartners} onChange={(e) => setShowPartners(e.target.checked)} />
            Partenaires
          </label>
        </div>
        {rows.length > 0 ? (
          <p className="text-sm font-medium">{plural(rows.length, 'rencontre', 'rencontres')} : {summaryLabel(countResults(rows))}.</p>
        ) : (
          <p className="text-sm text-muted-foreground">Aucune rencontre terminée sur cette période.</p>
        )}
        {pending.length > 0 && (
          <p className="text-sm text-muted-foreground">
            {pending.length > 1
              ? `${pending.length} rencontres de la période n’ont pas de résultat définitif : elles ne figurent pas dans le récap.`
              : '1 rencontre de la période n’a pas de résultat définitif : elle ne figure pas dans le récap.'}
          </p>
        )}
      </div>

      {rows.length > 0 && (
        <div className="rounded-xl border border-border bg-card p-5 space-y-4">
          {choice.templates.length > 1 && (
            <VideoTemplatePicker templates={choice.templates} value={template.id} disabled={exporting}
              onChange={(id) => { choice.setTemplateId(id); setT(0); }} draw={video.thumbs.draw} timelineOf={video.thumbs.timelineOf} />
          )}
          <div role="group" aria-label="Format" className="inline-flex rounded-lg border border-border p-0.5 text-sm">
            {FORMATS.map((f) => (
              <button key={f.key} type="button" aria-pressed={format === f.key} disabled={exporting} onClick={() => { setFormat(f.key); setPage(0); setT(0); }}
                className={`rounded-md px-3 py-1.5 font-medium transition disabled:opacity-40 ${format === f.key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
                {f.label}
              </button>
            ))}
          </div>
          {warnings.map((w) => <p key={w} className="text-xs text-muted-foreground">{w}</p>)}

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="space-y-3">
              <h3 className="font-semibold">Image</h3>
              {stills.length > 1 && (
                <div role="group" aria-label="Image du carrousel" className="flex gap-1 text-sm">
                  {stills.map((_, i) => (
                    <button key={i} type="button" aria-pressed={page === i} onClick={() => setPage(i)}
                      className={`rounded-md border px-2.5 py-1 ${page === i ? 'border-primary-ink font-semibold' : 'border-border text-muted-foreground'}`}>
                      {i + 1} / {stills.length}
                    </button>
                  ))}
                </div>
              )}
              <canvas ref={stillRef} className="rounded-lg shadow-xl" role="img" aria-label="Aperçu de l’image du récap"
                style={{ width: Math.round(((still?.W ?? 1080) * PREVIEW_H) / (still?.H ?? 1350)), height: PREVIEW_H, background: palette.dark }} />
              <button type="button" onClick={handleImages} disabled={!ready || imageBusy}
                className="rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-40">
                {imageBusy ? 'Génération…' : stills.length > 1 ? `Télécharger les ${stills.length} images (PNG)` : 'Télécharger l’image (PNG)'}
              </button>
            </section>

            <section className="space-y-3">
              <h3 className="font-semibold">Vidéo</h3>
              <canvas ref={canvasRef} className="rounded-lg shadow-xl" style={{ width: previewW, height: PREVIEW_H, background: palette.dark }}
                role="img" aria-label="Aperçu de la vidéo du récap" />
              <div className="flex max-w-md items-center gap-3 text-sm">
                <button type="button" onClick={() => setPlaying((p) => !p)} disabled={exporting}
                  className="rounded-lg border border-border px-3 py-1.5 font-medium disabled:opacity-40">
                  {playing ? 'Pause' : 'Lecture'}
                </button>
                <input type="range" aria-label="Position dans la vidéo" min={0} max={tl.total} step={0.01} value={T} disabled={exporting}
                  onChange={(e) => { setPlaying(false); setT(+e.target.value); }} className="min-w-0 flex-1" />
                <span className="w-24 text-right tabular-nums text-muted-foreground">{T.toFixed(1)} / {tl.total.toFixed(1)} s</span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={handleVideo} disabled={!canExport}
                  className="rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-40">
                  {exporting && !storyStep ? 'Génération de la vidéo…' : 'Télécharger la vidéo (MP4)'}
                </button>
                {format === 'story' && canPublishStory && (
                  <button type="button" onClick={handlePublishStory} disabled={!canExport}
                    className="rounded-lg border border-primary-ink px-5 py-2 text-sm font-semibold text-primary-ink transition hover:bg-primary/10 disabled:opacity-40">
                    {storyStep ? 'Publication en cours…' : publishLabel(storyParts.length)}
                  </button>
                )}
                {exporting && progress && <button type="button" onClick={video.cancel} className="text-sm underline">Annuler</button>}
              </div>
              {partsNote && canPublishStory && !exporting && <p className="text-xs text-muted-foreground">{partsNote}</p>}
              {storyStep && <p className="text-sm font-medium">{storyStep}</p>}
              {progress && (
                <div className="max-w-md space-y-1">
                  <progress className="w-full" value={progress.frame} max={progress.frames} />
                  <p className="text-xs text-muted-foreground">Image {progress.frame} / {progress.frames}. Vous pouvez changer d’onglet, la génération continue ; ne fermez pas cette page.</p>
                </div>
              )}
              {!exporting && encoderOk === false && (
                <p className="text-sm text-destructive">Ce navigateur ne sait pas générer de vidéo. Utilisez une version récente de Chrome, Edge ou Safari.</p>
              )}
              {exportError && <p className="text-sm text-destructive">{exportError}</p>}
              {storyResult && <p className={`text-sm ${storyResult.ok ? 'text-emerald-700' : 'text-destructive'}`}>{storyResult.message}</p>}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
