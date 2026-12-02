// Logos des clubs adverses (modèles vidéo « Prochaines rencontres », 02/12/2026) : contrôle de la
// lecture du worker (`kind: 'opponent-logos'`), liens rencontre → club adverse, et copie des logos
// dans Storage avec un cache de 30 jours par club. Utilisé par l'Edge `tenup-sync` ; les accès
// réseau et Storage sont injectés (tests sans service externe).
import { isTenupImageUrl } from './tenupSite.mjs';

export const LOGO_MAX_BYTES = 2 * 1024 * 1024;
export const LOGO_TTL_MS = 30 * 24 * 3600 * 1000;
export const LOGO_TIMEOUT_MS = 5_000;
/** Chemin stable par club dans le bucket public `content-images` (contrainte SQL identique). */
export const opponentLogoPath = (clubId) => `_tenup-clubs/${clubId}/logo`;

const digits = (v) => typeof v === 'string' && /^\d{1,12}$/.test(v);

/** Lecture du worker : rencontres de la poule et club de chaque équipe. Lève si hors contrat. */
export function validateTenupOpponentClubs(payload) {
  if (!payload || !Array.isArray(payload.rencontres) || !Array.isArray(payload.teams) ||
      !payload.rencontres.length || payload.rencontres.length > 400 || payload.teams.length > 60) throw new Error('Lecture des clubs adverses illisible.');
  for (const r of payload.rencontres) {
    if (!r || ![r.id, r.home_id, r.away_id].every(digits)) throw new Error('Rencontre illisible.');
  }
  for (const t of payload.teams) {
    if (!t || !digits(t.id) || !(t.club_id === null || digits(t.club_id)) ||
        typeof t.logo !== 'string' || t.logo.length > 500) throw new Error('Équipe illisible.');
  }
  return payload;
}

/** Rencontres de l'équipe `ownTeamId` → club Ten'Up de l'adversaire (équipes sans club ignorées). */
export function opponentLinks(payload, ownTeamId) {
  const clubOf = new Map(payload.teams.map((t) => [t.id, t.club_id]));
  return payload.rencontres
    .filter((r) => r.home_id === ownTeamId || r.away_id === ownTeamId)
    .map((r) => ({ rencontre: r.id, club: clubOf.get(r.home_id === ownTeamId ? r.away_id : r.home_id) ?? null }))
    .filter((l) => l.club);
}

/** Type d'image d'après la signature ; SVG accepté sans script ni gestionnaire d'événement. */
export function logoType(bytes) {
  const starts = (...sig) => sig.every((b, i) => bytes[i] === b);
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (starts(0x52, 0x49, 0x46, 0x46) && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return 'image/webp';
  const head = new TextDecoder().decode(bytes.slice(0, 1024)).trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)) {
    const text = new TextDecoder().decode(bytes);
    return /<script|<foreignObject|javascript:|\son[a-z]+\s*=/i.test(text) ? null : 'image/svg+xml';
  }
  return null;
}

export const isLogoFresh = (fetchedAt, now) => !!fetchedAt && now - Date.parse(fetchedAt) < LOGO_TTL_MS;

/** Télécharge un logo `cmsclub.fft.fr` : délai court, sans redirection, 2 Mo au plus, type reconnu. */
export async function downloadLogo(url, fetchImpl = fetch) {
  const response = await fetchImpl(url, { redirect: 'error', signal: AbortSignal.timeout(LOGO_TIMEOUT_MS), headers: { Accept: 'image/webp,image/png,image/jpeg,image/svg+xml' } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  if (Number(response.headers.get('content-length') ?? 0) > LOGO_MAX_BYTES) throw new Error('Logo trop lourd');
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.length || bytes.length > LOGO_MAX_BYTES) throw new Error('Logo vide ou trop lourd');
  const type = logoType(bytes);
  if (!type) throw new Error('Format de logo non reconnu');
  return { bytes, type };
}

/**
 * Rafraîchit le logo de chaque club adverse dont la dernière tentative date de plus de 30 jours.
 * `clubs` : `[{ club_id, logo }]` lus par le worker ; `current` : lignes `tenup_clubs` connues.
 * - pas de logo sur Ten'Up (champ absent) ou URL hors `cmsclub.fft.fr` (visuel générique) → `null` ;
 * - téléchargement ou dépôt en échec → l'ancien logo reste, tentative datée, journal, pas de relance.
 * Ne lève jamais : un club en échec n'empêche pas les autres.
 */
export async function refreshClubLogos({ clubs, current, now = Date.now(), fetchImpl = fetch, upload, save, log = console.warn }) {
  const outcome = { fetched: 0, none: 0, failed: 0, fresh: 0 };
  const unique = new Map(clubs.filter((c) => c.club_id).map((c) => [c.club_id, c.logo]));
  await Promise.all([...unique].map(async ([id, logo]) => {
    const row = current.get(id) ?? { logo_path: null, logo_fetched_at: null };
    if (isLogoFresh(row.logo_fetched_at, now)) { outcome.fresh++; return; }
    const fetchedAt = new Date(now).toISOString();
    let logoPath = row.logo_path;
    try {
      if (!logo || !isTenupImageUrl(logo)) {
        logoPath = null;
        outcome.none++;
      } else {
        const { bytes, type } = await downloadLogo(logo, fetchImpl);
        await upload(opponentLogoPath(id), bytes, type);
        logoPath = opponentLogoPath(id);
        outcome.fetched++;
      }
    } catch (error) {
      outcome.failed++;
      log('[tenup-sync] opponent logo failed', { club: id, error: error instanceof Error ? error.message.slice(0, 200) : 'Unknown' });
    }
    try { await save(id, { logo_path: logoPath, logo_fetched_at: fetchedAt }); }
    catch (error) { log('[tenup-sync] opponent logo not saved', { club: id, error: error instanceof Error ? error.message.slice(0, 200) : 'Unknown' }); }
  }));
  return outcome;
}
