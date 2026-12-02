// Année de naissance et photo d'un membre, vues par un admin du club (brief compte/profil §B, P1-c).
import { supabase } from './supabase';
import { invokeEdgeFunction } from './functions';
import { AVATAR_REMOVAL_REASONS } from '../../shared/accountCopy.mjs';

/** Année en cours à Paris, comme la base (`is_minor`) et la PWA (`lib/minor.ts`). */
export const parisYear = (now = new Date()) =>
  Number(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', year: 'numeric' }).format(now));

/** Même règle que `is_minor` (et `isMinor` de la PWA) : année inconnue = mineur, par prudence. */
export function isMinorYear(birthYear: number | null, now = new Date()): boolean {
  return birthYear == null || parisYear(now) - birthYear <= 18;
}

/** `club_member_set_birth_year` : admin d'un club actif de la personne, jamais sa propre année. */
export async function setMemberBirthYear(clubId: string, userId: string, year: number): Promise<string | null> {
  const { error } = await supabase.rpc('club_member_set_birth_year', { p_club: clubId, p_user: userId, p_year: year });
  if (!error) return null;
  if (error.message.includes('VALIDATION_ERROR')) return `Saisissez une année entre 1900 et ${parisYear()}.`;
  if (error.message.includes('FORBIDDEN')) return 'Vous ne pouvez pas corriger cette année (votre propre année, ou une personne qui n’est plus membre).';
  return 'L’année n’a pas pu être enregistrée. Réessayez.';
}

// Liste fermée, partagée avec l'Edge Function et vérifiée en base (2026112910).
export { AVATAR_REMOVAL_REASONS };
export type AvatarRemovalReason = (typeof AVATAR_REMOVAL_REASONS)[number];

/** Retrait par l'admin : la base, puis les fichiers et l'e-mail (Edge Function `club-members`). */
export function removeMemberAvatar(clubId: string, userId: string, reason: AvatarRemovalReason) {
  return invokeEdgeFunction<{ email_sent: boolean }>(
    'club-members',
    { club_id: clubId, action: 'remove-avatar', user_id: userId, reason },
    'La photo n’a pas pu être retirée.',
  );
}

/**
 * URLs signées (1 h) des photos de la liste, en un seul appel, avec la session de l'admin : la
 * règle de lecture du bucket s'applique (photo d'un mineur : absente de la `Map`). `size` : fichier
 * de 128 px (listes) ou de 512 px (story vidéo des rencontres).
 */
export async function signMemberAvatars(paths: string[], size: 128 | 512 = 128): Promise<Map<string, string>> {
  if (!paths.length) return new Map();
  const { data, error } = await supabase.storage.from('avatars').createSignedUrls(paths.map(path => `${path}-${size}`), 3600);
  if (error || !data) return new Map();
  return new Map(data.flatMap(item => (item.signedUrl && !item.error && item.path ? [[item.path.slice(0, -4), item.signedUrl] as const] : [])));
}
