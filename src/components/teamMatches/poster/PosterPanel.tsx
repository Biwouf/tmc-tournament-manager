import { useMemo, useRef, useState } from 'react';
import { useClubConfig } from '../../../hooks/useClubConfig';
import TeamMatchImagePreview from '../../TeamMatchImagePreview';
import PosterBackgroundPicker, { PosterBackgroundEmpty } from '../../PosterBackgroundPicker';
import { MAX_POSTER_PARTNERS, drawPosterPartners, newPartnerSeed } from '../../../lib/posterPartners';
import { DEFAULT_TEMPLATE } from '../../../../shared/videoTemplates/registry';
import { downloadBlobs, stillPng } from '../../../../shared/videoTemplates/stillImage';
import { useTemplateChoice } from '../../videoExport/useTemplateChoice';
import VideoTemplatePicker from '../../videoExport/VideoTemplatePicker';
import RencontresAnimationSection from '../../rencontresAnimation/RencontresAnimationSection';
import { useRencontresVideo } from '../../rencontresAnimation/useRencontresVideo';
import type { RencontreEntry } from '../gridTypes';
import { isYouthMatch } from '../teamMatchLabels';
import { weekendFileDate } from '../weekend';
import { MAX_POSTER_MATCHES, formatRencontreDate } from './posterHelpers';
import { exportPosterJpeg, posterFileName, usePosterSelection } from './posterSelection';

/** Échelle de l'aperçu A4 (1414 × 2000) : 311 × 440 px, visible sans défiler à 1440 × 900. */
const PREVIEW_SCALE = 0.22;

/**
 * « Annonce du week-end » de /medias : sélection à gauche, aperçu de l'affiche au milieu, export à
 * droite. Rien n'est calculé d'avance : le JPEG au clic « Télécharger l'affiche », l'image story au
 * clic « Image story », la vidéo seulement après « Préparer la vidéo ». `focusId` : la rencontre
 * d'où l'on vient (« Générer une affiche » de Rencontres), cochée avec sa semaine.
 */
export default function PosterPanel({ entries, focusId }: { entries: RencontreEntry[]; focusId?: string | null }) {
  // Le fond d'affiche du club (PR7) est lu ICI et passé en prop : `TeamMatchImagePreview` est
  // monté deux fois plus bas (aperçu réduit + nœud d'export hors viewport).
  // `loading` n'est pas décoratif : le hook rend les DÉFAUTS avant sa requête, donc une liste
  // vide. Sans cette garde, « aucun fond configuré » clignoterait à chaque ouverture.
  const { config, loading: configLoading } = useClubConfig();
  const backgrounds = config.posters.team_match_backgrounds;
  /** Choix propre à la génération en cours, non enregistré ; le premier fond par défaut. */
  const [backgroundIndex, setBackgroundIndex] = useState(0);
  const background = backgrounds[backgroundIndex] ?? backgrounds[0];
  // Partenaires : même règle que l'affiche de programmation (case cochée par défaut, 10 au
  // plus, tirage en state pour que l'aperçu soit l'export). Le même tirage sert à la story.
  const partnerLogos = useMemo(() => config.partners.map((p) => p.logo).filter(Boolean), [config.partners]);
  const [showPartners, setShowPartners] = useState(true);
  const [partnerSeed, setPartnerSeed] = useState(newPartnerSeed);
  const posterPartnerLogos = useMemo(
    () => (showPartners ? drawPosterPartners(partnerLogos, partnerSeed) : []),
    [showPartners, partnerLogos, partnerSeed]
  );
  // Regroupement par semaine, présélection et coches : partagés avec les premiers pas (S7).
  const { groupes, weekend, selectedIds, selected, atMax, toggle, takeAll, selectedMatches } =
    usePosterSelection(entries, focusId);

  // Secondaire du club : accents de la story et case « Déplacement » de l'affiche.
  const secondary = config.brand.color_secondary || config.brand.color_accent || '';
  // Story : modèle du club (ou celui choisi ici) et compo, partagés par l'image et la vidéo.
  const choice = useTemplateChoice('rencontres', config.videos.defaults.rencontres);
  const [compoWanted, setCompo] = useState(true);
  const compo = compoWanted && choice.template.compo;
  // Équipes jeunes : compo (noms et photos) masquée pour elles seules, sauf accord coché ici —
  // jamais mémorisé, à redonner à chaque visite.
  const [youthConsent, setYouthConsent] = useState(false);
  const youthCount = useMemo(() => selectedMatches.filter(isYouthMatch).length, [selectedMatches]);
  const storyMatches = useMemo(
    () => (youthConsent ? selectedMatches : selectedMatches.map((m) => (isYouthMatch(m) ? { ...m, compoHidden: true } : m))),
    [selectedMatches, youthConsent]
  );
  const video = useRencontresVideo({
    matches: storyMatches,
    partnerLogos: posterPartnerLogos,
    color: config.brand.color ?? '',
    secondary,
    logo: config.brand.logo ?? '',
    logoInverse: config.brand.logo_inverse ?? '',
    clubName: config.brand.name,
    homeName: config.brand.city || config.brand.short_name || config.brand.name,
    compo,
    templateId: choice.template.id,
  });
  const [videoOpen, setVideoOpen] = useState(false);

  const posterRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<'poster' | 'story' | null>(null);
  const [exportError, setExportError] = useState('');

  // Fichiers : « story-rencontres-2026-12-12[-matchday][-compo] » — modèle s'il n'est pas le défaut.
  const templateSuffix = choice.template.id === DEFAULT_TEMPLATE.rencontres ? '' : `-${choice.template.id.replace(/^rencontres-/, '')}`;
  const storyFileName = `story-rencontres-${weekendFileDate(weekend)}${templateSuffix}${compo ? '-compo' : ''}`;

  // toJpeg reste déclenché par le clic : à pixelRatio 2 sur une A4, le lancer à chaque coche
  // ferait ramer l'écran.
  const handlePoster = async () => {
    const node = posterRef.current;
    if (!background || !node) return;
    setBusy('poster');
    setExportError('');
    try {
      const link = document.createElement('a');
      link.href = await exportPosterJpeg(node);
      link.download = posterFileName(weekend);
      link.click();
    } catch (err) {
      console.error(err);
      setExportError('L’affiche n’a pas pu être générée. Réessayez.');
    } finally {
      setBusy(null);
    }
  };

  // Image story : la vignette du modèle (`posterTime`), dessinée par la même fonction que la vidéo.
  const handleStoryImage = async () => {
    if (!video.assets) return;
    choice.remember();
    setBusy('story');
    setExportError('');
    try {
      const blob = await stillPng(video.template, video.tl, video.palette, video.texts, video.assets);
      await downloadBlobs([{ blob, name: `${storyFileName}.png` }]);
    } catch (err) {
      console.error(err);
      setExportError('L’image story n’a pas pu être générée. Réessayez.');
    } finally {
      setBusy(null);
    }
  };

  const none = selectedMatches.length === 0;

  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        {/* Sélection */}
        <section className="rounded-xl border border-border bg-card p-4">
          <h2 className="font-semibold">
            Rencontres à annoncer{' '}
            <span className="tabular text-xs font-normal text-muted-foreground">
              · {selectedIds.length} sur {MAX_POSTER_MATCHES} max.
            </span>
          </h2>
          {atMax && (
            <p className="mt-1 text-xs text-muted-foreground">
              {MAX_POSTER_MATCHES} rencontres au plus sur l’affiche : décochez-en une pour en ajouter une autre.
            </p>
          )}

          {groupes.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
              Aucune rencontre à venir.
            </p>
          ) : (
            <div className="mt-3 space-y-4">
              {groupes.map((groupe) => (
                <div key={groupe.key}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-2">
                    <h3 className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                      {groupe.label}
                    </h3>
                    <button
                      type="button"
                      onClick={() => takeAll(groupe)}
                      className="text-[11px] font-semibold text-primary-ink hover:underline"
                    >
                      Tout prendre
                    </button>
                  </div>
                  <div className="space-y-1">
                    {groupe.entries.map((e) => {
                      const checked = selected.has(e.rencontre.id);
                      const disabled = !checked && atMax;
                      return (
                        <label
                          key={e.rencontre.id}
                          className={`flex cursor-pointer items-start gap-2.5 rounded-lg border border-border px-2.5 py-2 text-xs transition ${
                            disabled ? 'opacity-50' : 'hover:bg-muted/50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabled}
                            onChange={() => toggle(e.rencontre.id)}
                            className="mt-0.5 accent-[var(--color-primary)]"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-bold">{e.rencontre.club_adverse}</span>
                            <span className="block truncate text-[10px] uppercase tracking-wide text-muted-foreground">
                              {e.competition.nom} · Éq. {e.equipe.numero}
                            </span>
                            <span className="block text-[10px] text-muted-foreground">
                              {formatRencontreDate(e.rencontre.date_heure)} ·{' '}
                              {e.rencontre.domicile ? 'Au club' : 'Déplacement'}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Aperçu A4 (le rendu exporté est le nœud hors viewport plus bas) */}
        <section
          className="mx-auto overflow-hidden rounded-xl border border-border bg-muted"
          style={{ width: Math.round(1414 * PREVIEW_SCALE), height: Math.round(2000 * PREVIEW_SCALE) }}
          aria-label="Aperçu de l'affiche"
        >
          {none ? (
            <p className="flex h-full items-center justify-center p-6 text-center text-xs text-muted-foreground">
              Cochez une rencontre pour voir l’affiche.
            </p>
          ) : (
            <div style={{ width: 1414, transform: `scale(${PREVIEW_SCALE})`, transformOrigin: 'top left' }}>
              <TeamMatchImagePreview matches={selectedMatches} background={background?.image} color={config.brand.color} secondary={secondary} partnerLogos={posterPartnerLogos} />
            </div>
          )}
        </section>

        {/* Export */}
        <section className="space-y-3 rounded-xl border border-border bg-card p-4">
          <h2 className="font-semibold">Exporter</h2>
          <button
            type="button"
            onClick={handlePoster}
            disabled={none || !background || busy !== null}
            className="w-full rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition hover:brightness-95 disabled:opacity-50"
          >
            {busy === 'poster' ? 'Génération de l’affiche…' : 'Télécharger l’affiche JPEG'}
          </button>
          <button
            type="button"
            onClick={handleStoryImage}
            disabled={none || !video.stillReady || busy !== null}
            className="w-full rounded-lg border border-primary-ink px-5 py-2.5 text-sm font-semibold text-primary-ink transition hover:bg-primary/10 disabled:opacity-50"
          >
            {busy === 'story' ? 'Génération de l’image…' : 'Image story 1080 × 1920'}
          </button>
          <button
            type="button"
            onClick={() => setVideoOpen(true)}
            disabled={none || videoOpen}
            className="w-full rounded-lg border border-primary-ink px-5 py-2.5 text-sm font-semibold text-primary-ink transition hover:bg-primary/10 disabled:opacity-50"
          >
            {videoOpen ? 'Vidéo prête ci-dessous' : 'Préparer la vidéo (MP4)'}
          </button>
          {exportError && <p className="text-sm text-destructive">{exportError}</p>}
          {video.compoLoading && <p className="text-xs text-muted-foreground">Chargement des compos…</p>}

          <div className="space-y-2 border-t border-border pt-3 text-sm">
            <h3 className="font-semibold">Modèle de la story</h3>
            {choice.templates.length > 1 && (
              <VideoTemplatePicker templates={choice.templates} value={choice.template.id} disabled={video.exporting}
                onChange={choice.setTemplateId} draw={video.thumbs.draw} timelineOf={video.thumbs.timelineOf} thumbWidth={52} />
            )}
            {choice.template.compo && (
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={compoWanted} disabled={video.exporting} onChange={(e) => setCompo(e.target.checked)} />
                Avec la compo
              </label>
            )}
            {compo && youthCount > 0 && (
              <div className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                <p>
                  {youthCount > 1 ? `${youthCount} rencontres d’équipes jeunes` : '1 rencontre d’équipe jeune'} : leur compo
                  (noms et photos) n’apparaît pas. Les autres rencontres gardent la leur.
                </p>
                <label className="flex items-start gap-2">
                  <input type="checkbox" className="mt-0.5" checked={youthConsent} disabled={video.exporting} onChange={(e) => setYouthConsent(e.target.checked)} />
                  J’ai l’accord des personnes concernées et de leurs représentants légaux
                </label>
              </div>
            )}
          </div>

          <div className="space-y-2 border-t border-border pt-3 text-sm">
            <h3 className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Affiche</h3>
            {background ? (
              <PosterBackgroundPicker
                backgrounds={backgrounds}
                selectedIndex={backgroundIndex}
                onSelect={setBackgroundIndex}
                label="Fond"
              />
            ) : (
              !configLoading && <PosterBackgroundEmpty poster="les rencontres par équipes" />
            )}
          </div>

          {partnerLogos.length > 0 && (
            <div className="space-y-1 border-t border-border pt-3 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={showPartners} onChange={(e) => setShowPartners(e.target.checked)} />
                Partenaires (affiche et story)
              </label>
              {showPartners && partnerLogos.length > 1 && (
                <p className="text-xs text-muted-foreground">
                  {partnerLogos.length > MAX_POSTER_PARTNERS
                    ? `${partnerLogos.length} partenaires configurés : ${MAX_POSTER_PARTNERS} sont tirés au hasard, dans un ordre aléatoire.`
                    : 'Partenaires affichés dans un ordre aléatoire.'}{' '}
                  <button type="button" className="underline" onClick={() => setPartnerSeed(newPartnerSeed())}>
                    Autre tirage
                  </button>
                </p>
              )}
            </div>
          )}
        </section>
      </div>

      {videoOpen && !none && (
        <RencontresAnimationSection video={video} compo={compo} fileName={storyFileName} remember={choice.remember} />
      )}

      {/* Affiche hors viewport — requise pour html-to-image */}
      <div style={{ position: 'fixed', left: -99999, top: 0, pointerEvents: 'none' }} aria-hidden>
        <div ref={posterRef}>
          <TeamMatchImagePreview matches={selectedMatches} background={background?.image} color={config.brand.color} secondary={secondary} partnerLogos={posterPartnerLogos} />
        </div>
      </div>
    </div>
  );
}
