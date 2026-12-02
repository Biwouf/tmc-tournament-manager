// Formats de date et d'heure des vidéos, identiques à ceux des affiches.

/** « 18:00 » → « 18h », « 19:30 » → « 19h30 » (même rendu que l'affiche). */
export function formatHeure(heure: string): string {
  const [h, m] = heure.split(':');
  return m === '00' || !m ? `${parseInt(h)}h` : `${parseInt(h)}h${m}`;
}

/** « 2026-10-13 » → « mardi 13 octobre » (même rendu que l'affiche). */
export function formatDateLabel(dateStr: string): string {
  const date = new Date(dateStr + 'T12:00:00'); // évite les décalages UTC
  const jours = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const mois = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  return `${jours[date.getDay()]} ${date.getDate()} ${mois[date.getMonth()]}`;
}
