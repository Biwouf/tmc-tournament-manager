// Découpage d'une vidéo en stories Facebook (30 s au plus), commun à tous les modèles.

/** Durée max d'une story Facebook : Meta Business Suite bloque à 30 s (l'API en accepte plus). */
export const STORY_MAX_SECONDS = 30;

/**
 * Coupe `n` écrans consécutifs en parties de `maxSeconds` au plus (`duration(i, j)` : durée de
 * la partie faite des écrans [i, j)) : aussi peu de parties que possible, puis la plus longue aussi
 * courte que possible. Rend les bornes [début, fin) de chaque partie, dans l'ordre. Un écran seul
 * qui ne tiendrait pas fait une partie à lui seul. Partagé par les stories tournoi et rencontres.
 */
export function splitStoryParts(n: number, duration: (i: number, j: number) => number, maxSeconds = STORY_MAX_SECONDS): [number, number][] {
  if (n === 0) return [];
  // best[j] : plus longue partie, au mieux, pour couvrir les écrans [0, j) en k parties ;
  // cut[k][j] : premier écran de la dernière de ces k parties.
  let best = Array.from({ length: n + 1 }, (_, j) => (j === 0 ? 0 : Infinity));
  const cut: number[][] = [];
  for (let k = 1; ; k++) {
    const next = Array<number>(n + 1).fill(Infinity);
    cut[k] = Array<number>(n + 1).fill(0);
    for (let j = 1; j <= n; j++) {
      for (let i = k - 1; i < j; i++) {
        const v = Math.max(best[i], duration(i, j));
        if (v < next[j]) [next[j], cut[k][j]] = [v, i];
      }
    }
    best = next;
    if (best[n] <= maxSeconds || k === n) {
      const bounds = [n];
      for (let kk = k, j = n; kk > 0; kk--) bounds.unshift((j = cut[kk][j]));
      return bounds.slice(1).map((e, p): [number, number] => [bounds[p], e]);
    }
  }
}

/**
 * Story partagée depuis les premiers pas (W1) : la vidéo entière sous 30 s, sinon seulement la
 * première de ses parties (les suivantes restent dans /medias). L'aperçu montre cette même
 * timeline : ce qu'on voit est ce qu'on publie. `whole` : la vidéo entière, pour sa durée.
 */
export function shareableStory<Tl extends { total: number }>(parts: Tl[], whole: () => Tl): { tl: Tl; parts: number; fullSeconds: number } {
  return { tl: parts[0], parts: parts.length, fullSeconds: parts.length > 1 ? whole().total : parts[0].total };
}
