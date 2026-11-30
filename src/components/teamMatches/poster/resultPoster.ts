import type { TeamFormat, TeamMatchLine, TeamRencontre } from '../../../types';
import { FORMAT_SPECS } from '../teamMatchLabels.ts';
import { finalResult as sharedFinalResult } from '../../../../shared/resultPoster.ts';

// Helpers partagés avec la PWA : cf. `shared/resultPoster.ts`.
export { photoCrop, orderedResultLines, posterPlayerLabel } from '../../../../shared/resultPoster.ts';

export function finalResult(rencontre: TeamRencontre, lines: TeamMatchLine[], format: TeamFormat) {
  return sharedFinalResult(rencontre, lines, FORMAT_SPECS[format]);
}
