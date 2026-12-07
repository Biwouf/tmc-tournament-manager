// Onboarding — retrouver son club Ten'Up par ville / code postal (07/12/2026). Partagé par le
// worker (`club-search`), l'Edge `tenup-lookup` et le front.

const SEARCH_URL = /^https:\/\/tenup\.fft\.fr\/recherche\/clubs\/resultats\?lat=-?\d{1,2}(?:\.\d{1,6})?&lng=-?\d{1,3}(?:\.\d{1,6})?&distance=15&pratique=TENNIS$/;

/** Seule URL de recherche acceptée par le worker : rayon de 15 km, tennis. */
export const validClubSearchUrl = (value) => typeof value === 'string' && SEARCH_URL.test(value);

const coordinate = (value, max) => (typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= max ? Number(value.toFixed(6)) : null);

/** `{ lat, lng }` venus du navigateur → URL de la page de résultats, ou `null`. */
export function clubSearchUrl(position) {
  const lat = coordinate(position?.lat, 90), lng = coordinate(position?.lng, 180);
  if (lat === null || lng === null) return null;
  const url = `https://tenup.fft.fr/recherche/clubs/resultats?lat=${lat}&lng=${lng}&distance=15&pratique=TENNIS`;
  return validClubSearchUrl(url) ? url : null;
}

const text = (value, max) => (typeof value === 'string' && value.trim() ? value.replace(/\s+/g, ' ').trim().slice(0, max) : null);

/** Réponse du worker → liste propre (120 clubs au plus) ; lève si hors contrat. */
export function validateTenupClubSearch(payload) {
  if (!payload || !Array.isArray(payload.clubs)) throw new Error('Invalid club search');
  const clubs = payload.clubs.slice(0, 120).flatMap((club) => {
    const id = typeof club?.tenup_club_id === 'string' && /^\d{1,12}$/.test(club.tenup_club_id) ? club.tenup_club_id : null;
    const name = text(club?.name, 160);
    if (!id || !name) return [];
    const distance = typeof club.distance_km === 'number' && Number.isFinite(club.distance_km) && club.distance_km >= 0 && club.distance_km < 1000 ? club.distance_km : null;
    return [{ tenup_club_id: id, name, city: text(club.city, 80) ?? '', distance_km: distance }];
  });
  return { clubs, truncated: payload.truncated === true };
}

/** Saisie de la ville : 2 à 60 caractères utiles, sinon `null` (aucun appel). */
export function cityQuery(value) {
  const q = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  return q.length >= 2 && q.length <= 60 ? q : null;
}

/** Réponse de l'autocomplétion Ten'Up → 8 villes au plus. */
export function parseTenupCities(payload) {
  if (!Array.isArray(payload)) return [];
  return payload.flatMap((row) => {
    const label = text(row?.libelle, 120), city = text(row?.ville, 80);
    const lat = coordinate(row?.latitude, 90), lng = coordinate(row?.longitude, 180);
    if (!label || !city || lat === null || lng === null) return [];
    return [{ label, city, postal_code: text(row?.codePostal, 10) ?? '', lat, lng }];
  }).slice(0, 8);
}
