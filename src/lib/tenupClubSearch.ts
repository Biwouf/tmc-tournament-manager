// Onboarding — retrouver son club Ten'Up par ville / code postal (07/12/2026). Appels à l'Edge
// publique `tenup-lookup` (modes `cities` et `search`) ; le club choisi est ensuite lu comme un
// lien collé (`/club/<id>`). Utilisé par le tunnel (`TenupSteps`) et les premiers pas (`ClubImport`).
import { cityQuery, type TenupCity, type TenupSearchClub } from '../../shared/tenupClubSearch.mjs';

export type { TenupCity, TenupSearchClub };

export const tenupClubUrl = (id: string) => `https://tenup.fft.fr/club/${id}`;

const finite = (value: unknown, max: number) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= max;

/** Villes proposées pendant la frappe ; `[]` au moindre doute (la saisie continue). */
export async function fetchTenupCities(fetcher: typeof fetch, endpoint: string, value: string, signal?: AbortSignal): Promise<TenupCity[]> {
  const q = cityQuery(value);
  if (!q) return [];
  try {
    const response = await fetcher(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cities: q }),
      signal: signal ?? AbortSignal.timeout(8_000),
    });
    if (!response.ok) return [];
    const body = await response.json();
    if (!Array.isArray(body?.cities)) return [];
    return (body.cities as Record<string, unknown>[]).filter((c) =>
      typeof c?.label === 'string' && typeof c.city === 'string' && finite(c.lat, 90) && finite(c.lng, 180),
    ).slice(0, 8) as TenupCity[];
  } catch { return []; }
}

export type ClubSearchOutcome =
  | { kind: 'ok'; clubs: TenupSearchClub[]; truncated: boolean }
  | { kind: 'unavailable' | 'throttled' | 'turnstile' | 'offline' | 'error'; message: string };

export const CLUB_SEARCH_MESSAGES = {
  unavailable: 'Ten’Up ne répond pas pour le moment. Réessayez dans un instant, ou utilisez le lien de votre club.',
  throttled: 'Trop de recherches depuis votre connexion. Réessayez dans quelques minutes.',
  turnstile: 'La vérification anti-robot a échoué. Rechargez la page : votre saisie est conservée.',
  offline: 'Pas de connexion internet. Vérifiez votre réseau puis réessayez.',
  error: 'La recherche est momentanément indisponible. Réessayez, ou utilisez le lien de votre club.',
} as const;

/** Un code de `tenup-lookup` (mode `search`) → la suite de la recherche. */
export function clubSearchOutcome(status: number | 'offline' | 'network', body?: Record<string, unknown>): ClubSearchOutcome {
  if (status === 'offline') return { kind: 'offline', message: CLUB_SEARCH_MESSAGES.offline };
  if (status === 200 && Array.isArray(body?.clubs)) {
    const clubs = (body.clubs as Record<string, unknown>[]).filter((c) =>
      typeof c?.tenup_club_id === 'string' && /^\d{1,12}$/.test(c.tenup_club_id) && typeof c.name === 'string' && c.name.trim(),
    ).map((c) => ({
      tenup_club_id: c.tenup_club_id as string, name: (c.name as string).trim(),
      city: typeof c.city === 'string' ? c.city : '', distance_km: finite(c.distance_km, 1000) ? c.distance_km as number : null,
    }));
    return { kind: 'ok', clubs, truncated: body.truncated === true };
  }
  switch (status) {
    case 403: return { kind: 'turnstile', message: CLUB_SEARCH_MESSAGES.turnstile };
    case 429: return { kind: 'throttled', message: CLUB_SEARCH_MESSAGES.throttled };
    case 'network': case 502: case 504: return { kind: 'unavailable', message: CLUB_SEARCH_MESSAGES.unavailable };
    default: return { kind: 'error', message: CLUB_SEARCH_MESSAGES.error };
  }
}

/** Même plafond que la lecture d'un club : le worker a 18 s côté Edge. */
const SEARCH_TIMEOUT_MS = 30_000;

export async function searchTenupClubs(
  fetcher: typeof fetch, endpoint: string, city: Pick<TenupCity, 'lat' | 'lng'>, turnstileToken: string, online = true,
): Promise<ClubSearchOutcome> {
  if (!online) return clubSearchOutcome('offline');
  let response: Response;
  try {
    response = await fetcher(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ search: { lat: city.lat, lng: city.lng }, turnstile_token: turnstileToken }),
      signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
    });
  } catch { return clubSearchOutcome('network'); }
  const body = await response.json().catch(() => undefined);
  return clubSearchOutcome(response.status, body);
}

const fold = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Filtre de la liste par nom ou ville, sans accents ni ponctuation (« t.c metropole » → « tc metropole »). */
export function filterClubs(clubs: TenupSearchClub[], filter: string): TenupSearchClub[] {
  const words = fold(filter.replace(/\./g, '')).split(' ').filter(Boolean);
  if (!words.length) return clubs;
  return clubs.filter((club) => {
    const hay = fold(`${club.name.replace(/\./g, '')} ${club.city}`);
    return words.every((word) => hay.includes(word));
  });
}

/** « 2,2 km » */
export const distanceLabel = (km: number | null) => (km === null ? '' : `${km.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km`);
