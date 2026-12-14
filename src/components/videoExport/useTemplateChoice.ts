// Choix du modèle de vidéo d'un sujet dans /medias : modèles proposés à ce visiteur, présélection
// sur le défaut du club (`config.videos.defaults`), et mémorisation de ce défaut quand un admin
// exporte ou publie avec un autre modèle (spec VIDEO_TEMPLATES.md §6). Le choix d'un autre rôle
// vaut pour la session : la RLS de `club_settings` refuserait l'écriture, on ne la tente pas.
import { useRef, useState } from 'react';
import { useClub } from '../../contexts/ClubContext';
import { useClubRole } from '../../contexts/ClubRoleContext';
import { updateClubConfigKey } from '../../lib/clubConfigWrite';
import { defaultTemplateFor, getTemplate, listTemplates } from '../../../shared/videoTemplates/registry';
import type { VideoDomain } from '../../../shared/videoTemplates/types';

export function useTemplateChoice<D extends VideoDomain>(domain: D, saved: string | null | undefined) {
  const { clubId } = useClub();
  const { role, isSuperAdmin } = useClubRole();
  const templates = listTemplates(domain, { superAdmin: isSuperAdmin });
  // Tant que rien n'est choisi, on suit le défaut du club (la config arrive après le premier rendu).
  const [picked, setPicked] = useState<string | null>(null);
  const templateId = picked ?? defaultTemplateFor(domain, saved, { superAdmin: isSuperAdmin });
  const template = getTemplate(domain, templateId);
  /** Dernier défaut écrit par cette page : évite de réécrire le même à chaque export. */
  const written = useRef<string | null>(null);

  /** À appeler au lancement d'un export ou d'une publication. */
  function remember() {
    const current = written.current ?? saved ?? null;
    const unchanged = template.id === (current ?? defaultTemplateFor(domain, null));
    // Un modèle `preview` ne devient jamais le défaut du club : les admins ne le verraient pas.
    if (!clubId || !(isSuperAdmin || role === 'admin') || unchanged || template.status !== 'live') return;
    written.current = template.id;
    void updateClubConfigKey(clubId, 'videos', (existing) => {
      const prev = existing && typeof existing === 'object' && !Array.isArray(existing) ? (existing as Record<string, unknown>) : {};
      const defaults = prev.defaults && typeof prev.defaults === 'object' && !Array.isArray(prev.defaults) ? (prev.defaults as Record<string, unknown>) : {};
      return { ...prev, defaults: { ...defaults, [domain]: template.id } };
    }).then((r) => {
      if (!r.success) {
        written.current = null;
        console.warn('[vidéo] modèle par défaut non enregistré', r.errors);
      }
    });
  }

  return { templates, template, setTemplateId: setPicked, remember };
}
