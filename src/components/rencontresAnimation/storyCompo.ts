// Compo d'une rencontre → joueurs de la story « Prochaines rencontres ». Calcul pur, sans appel
// réseau (testé sous Node par `npm run test:rencontres-animation`).
import type { LineupPlayer } from '../../lib/teamLineup';
import type { TeamMatchPlayer } from '../../types';

/** Chemins des photos à signer, sans doublon (un joueur peut figurer dans plusieurs rencontres). */
export function lineupAvatarPaths(lineups: LineupPlayer[][]): string[] {
  return [...new Set(lineups.flat().flatMap((p) => (p.avatar_path ? [p.avatar_path] : [])))];
}

/**
 * Joueurs de la story. `photoUrl` n'est posé que si la base a donné le chemin (`avatar_readable`)
 * et que Storage a signé l'URL (`signed`, chemin → URL) : sinon, la silhouette d'origine.
 */
export function toStoryPlayers(players: LineupPlayer[], signed: Map<string, string>): TeamMatchPlayer[] {
  return players.map((p) => {
    const photoUrl = p.avatar_path ? signed.get(p.avatar_path) : undefined;
    return { firstName: p.prenom, lastName: p.nom, ranking: p.classement, isCaptain: p.is_captain, ...(photoUrl ? { photoUrl } : {}) };
  });
}

/** URLs des photos de la story, sans doublon, à décoder avec les logos adverses. */
export function playerPhotoUrls(matches: { compo?: TeamMatchPlayer[] }[]): string[] {
  return [...new Set(matches.flatMap((m) => (m.compo ?? []).flatMap((p) => (p.photoUrl ? [p.photoUrl] : []))))];
}
