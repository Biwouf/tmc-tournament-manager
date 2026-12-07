import { supabase } from './supabase';

// Audience de la PWA (migration 2026120801_pwa_daily_visits) : une visite par jour, par
// appareil et par état de session. L'identifiant d'appareil est aléatoire et renouvelé après
// 13 mois (durée maximale admise par la CNIL pour une mesure d'audience sans consentement).

const DEVICE_KEY = 'pwa-device';
const SENT_KEY = 'pwa-visit-sent';
const DEVICE_MAX_AGE_MS = 13 * 30 * 24 * 3600 * 1000;

function deviceId(now: number): string {
  try {
    const stored = JSON.parse(localStorage.getItem(DEVICE_KEY) ?? 'null') as { id?: string; at?: number } | null;
    if (stored?.id && typeof stored.at === 'number' && now - stored.at < DEVICE_MAX_AGE_MS) return stored.id;
  } catch { /* valeur illisible : on en recrée une */ }
  const id = crypto.randomUUID();
  localStorage.setItem(DEVICE_KEY, JSON.stringify({ id, at: now }));
  return id;
}

/** Enregistre la visite du jour si elle ne l'est pas déjà pour cet état de session. */
export function recordVisit(clubId: string, userId: string | null): void {
  try {
    const now = Date.now();
    // Jour civil du téléphone : le serveur tranche le sien (Paris), ceci n'évite que les doublons.
    const marker = `${clubId}|${new Date(now).toLocaleDateString('fr-CA')}|${userId ?? ''}`;
    if (localStorage.getItem(SENT_KEY) === marker) return;
    const device = deviceId(now);
    void supabase.rpc('pwa_visit_record', { p_club: clubId, p_device: device }).then(({ error }) => {
      if (!error) localStorage.setItem(SENT_KEY, marker);
    });
  } catch { /* stockage indisponible (navigation privée) : visite non comptée */ }
}
