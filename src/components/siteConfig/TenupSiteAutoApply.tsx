// Brief SITE_AUTO_TENUP (PR A) — monté une fois pour toute l'app (`GuardedRoutes`), y compris pendant
// les premiers pas : la lecture Ten'Up en tâche de fond part à la fin de l'import des équipes, et sa
// proposition est appliquée dès qu'elle est prête, sans rien afficher. Règles : `lib/tenupSiteAuto.ts`.
import { useEffect, useRef, useState } from 'react';
import { useClub } from '../../contexts/ClubContext';
import { useClubRole } from '../../contexts/ClubRoleContext';
import { useClubConfig } from '../../hooks/useClubConfig';
import { supabase } from '../../lib/supabase';
import { TENUP_SITE_STARTED, loadTenupSite } from '../../lib/tenupSiteClient';
import { applyTenupSiteAuto, eligibleForTenupAuto } from '../../lib/tenupSiteAuto';

const POLL_MS = 8_000;

export default function TenupSiteAutoApply() {
  const { club, clubId, isSupport } = useClub();
  const { role } = useClubRole();
  const { config, loading } = useClubConfig();
  const eligible = !loading && eligibleForTenupAuto(club, role, isSupport, config.onboarding);
  /** Relance de la veille : chaque lecture en tâche de fond lancée depuis cet onglet. */
  const [started, setStarted] = useState(0);
  const done = useRef(false);

  useEffect(() => {
    const onStart = () => setStarted((n) => n + 1);
    window.addEventListener(TENUP_SITE_STARTED, onStart);
    return () => window.removeEventListener(TENUP_SITE_STARTED, onStart);
  }, []);

  useEffect(() => {
    if (!eligible || !clubId || done.current) return;
    let cancelled = false;
    let timer: number | undefined;
    const check = async () => {
      try {
        const { state, proposal } = await loadTenupSite(supabase, clubId);
        if (cancelled || done.current) return;
        if (proposal) {
          // Une seule tentative par onglet : un échec laisse la relecture de `/admin/site` en repli.
          done.current = true;
          const result = await applyTenupSiteAuto(clubId);
          if (!result.applied && result.reason === 'error') console.error('[TenupSiteAutoApply]', result.errors);
          return;
        }
        // Lecture en cours : `tenup-site` la marque `running` avant de répondre 202, donc dès l'événement.
        if (state.running) timer = window.setTimeout(check, POLL_MS);
      } catch { /* état illisible : rien, la relecture manuelle reste */ }
    };
    void check();
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [eligible, clubId, started]);

  return null;
}
