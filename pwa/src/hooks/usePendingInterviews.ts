import { useQuery } from '@tanstack/react-query';
import { readMyPendingInterviews } from '../lib/interviews';

/**
 * Interviews d'après-match en attente du joueur connecté. Une seule requête en cache pour la
 * carte de l'onglet Live, celle de la page du live et la pastille de l'en-tête.
 */
export function usePendingInterviews(clubId: string | null, userId: string | null, enabled = true) {
  return useQuery({
    queryKey: ['interviews-pending', clubId, userId],
    queryFn: () => readMyPendingInterviews(clubId!),
    enabled: enabled && !!clubId && !!userId,
  });
}
