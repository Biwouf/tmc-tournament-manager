export type TenupCity = { label: string; city: string; postal_code: string; lat: number; lng: number };
export type TenupSearchClub = { tenup_club_id: string; name: string; city: string; distance_km: number | null };
export function validClubSearchUrl(value: unknown): boolean;
export function clubSearchUrl(position: unknown): string | null;
export function validateTenupClubSearch(payload: unknown): { clubs: TenupSearchClub[]; truncated: boolean };
export function cityQuery(value: unknown): string | null;
export function parseTenupCities(payload: unknown): TenupCity[];
