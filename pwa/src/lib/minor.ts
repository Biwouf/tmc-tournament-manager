// Mineurs (brief compte/profil §B) : sans dépendance, pour la compo et le header comme pour la photo.
export const currentYear = () =>
  Number(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', year: 'numeric' }).format(new Date()));

/** Même règle que `is_minor` en base ; `null` : année inconnue, à demander avant la première photo. */
export function isMinor(birthYear: number | null | undefined): boolean | null {
  if (birthYear == null) return null;
  return currentYear() - birthYear <= 18;
}
