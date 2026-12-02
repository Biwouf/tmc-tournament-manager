// Sélecteur de modèle de vidéo (/medias) : une vignette par modèle, l'image `posterTime` dessinée
// avec les données réelles du club (aucune image à maintenir), le nom et un badge « Aperçu » pour
// un modèle `preview` (super-admin seul). Masqué par l'appelant quand le sujet n'a qu'un modèle.
import { useLayoutEffect, useMemo, useRef } from 'react';
import type { BaseTimeline, VideoDomain, VideoTemplate } from '../../videoTemplates/types';

const THUMB_W = 90;

type Props<D extends VideoDomain> = {
  templates: VideoTemplate<D>[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  /** Timeline du modèle pour les données courantes, et son dessin ; `null` tant que les polices
   *  et les images ne sont pas prêtes (la vignette reste vide). */
  draw: ((t: VideoTemplate<D>, g: CanvasRenderingContext2D, tl: BaseTimeline) => void) | null;
  timelineOf: (t: VideoTemplate<D>) => BaseTimeline;
};

function Thumb<D extends VideoDomain>({ template, draw, timelineOf }: { template: VideoTemplate<D> } & Pick<Props<D>, 'draw' | 'timelineOf'>) {
  const ref = useRef<HTMLCanvasElement>(null);
  // `draw` et `timelineOf` sont mémoïsés par l'appelant : la vignette ne se redessine pas à chaque
  // image du lecteur, seulement quand les données, la palette ou les images changent.
  const tl = useMemo(() => timelineOf(template), [timelineOf, template]);
  const h = Math.round((THUMB_W * tl.H) / tl.W);
  useLayoutEffect(() => {
    const c = ref.current;
    if (!c || !draw) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(THUMB_W * dpr), hh = Math.round(h * dpr);
    if (c.width !== w || c.height !== hh) Object.assign(c, { width: w, height: hh });
    const g = c.getContext('2d');
    if (!g) return;
    g.setTransform(w / tl.W, 0, 0, hh / tl.H, 0, 0);
    draw(template, g, tl);
  }, [template, draw, tl, h]);
  return <canvas ref={ref} aria-hidden="true" className="block rounded-md bg-muted" style={{ width: THUMB_W, height: h }} />;
}

export default function VideoTemplatePicker<D extends VideoDomain>({ templates, value, onChange, disabled, draw, timelineOf }: Props<D>) {
  return (
    <div role="radiogroup" aria-label="Modèle de la vidéo" className="flex flex-wrap gap-3">
      {templates.map((t) => {
        const on = t.id === value;
        return (
          <button key={t.id} type="button" role="radio" aria-checked={on} disabled={disabled} title={t.description}
            onClick={() => onChange(t.id)}
            className={`flex w-[110px] flex-col items-center gap-1.5 rounded-lg border p-2 text-xs font-medium transition disabled:opacity-40 ${on ? 'border-primary-ink ring-2 ring-primary-ink/40' : 'border-border hover:bg-muted'}`}>
            <Thumb template={t} draw={draw} timelineOf={timelineOf} />
            <span className="text-center leading-tight">{t.label}</span>
            {t.status === 'preview' && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">Aperçu</span>}
          </button>
        );
      })}
    </div>
  );
}
