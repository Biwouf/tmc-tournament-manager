// Brief SITE_AUTO_TENUP (PR A) — la proposition Ten'Up d'un nouveau club self-serve est appliquée
// d'office, sans relecture : mêmes règles (`buildReview`), même écriture (`saveClubConfigGroup`) que
// « Enregistrer » de `TenupSiteImport`. Décisions du 02/12/2026 :
// - D1 : toute ligne « à vérifier » (prix manquant ou ≤ 1 €, réduction, produit, image illisible) est ignorée ;
// - D2 : le bureau et le président·e sont publiés ;
// - D4 : nouveaux clubs seulement (`TENUP_AUTO_SINCE`) ;
// - D5 : une valeur déjà saisie par le club n'est jamais remplacée (sa ligne porte un avertissement).
import type { Club } from '../contexts/ClubContext';
import type { ClubRole } from '../contexts/ClubRoleContext';
import { parseClubConfig, type ClubConfig, type OnboardingState } from './clubConfig';
import { saveClubConfigGroup, updateClubConfigKey } from './clubConfigWrite';
import { deleteConfigImage } from './configImages';
import { supabase } from './supabase';
import { consumeTenupSite, countSeasonTeams, loadTenupSite } from './tenupSiteClient';
import { applyReview, buildReview, unusedProposalImages, type ReviewItem, type TenupSiteProposal } from './tenupSiteImport';

/** Mise en service : un club créé avant garde la relecture (D4). */
export const TENUP_AUTO_SINCE = '2026-12-02T00:00:00Z';

/** Admin d'un club self-serve récent, hors support, proposition jamais appliquée. */
export function eligibleForTenupAuto(club: Club | null, role: ClubRole | null, isSupport: boolean, onboarding: OnboardingState): boolean {
  return !isSupport && role === 'admin' && club?.created_via === 'self_serve' && club.plan !== 'internal' &&
    Boolean(club.created_at && club.created_at >= TENUP_AUTO_SINCE) && !onboarding.tenup_applied_at;
}

/** Les lignes appliquées d'office : tout ce qui n'est ni signalé ni inutilisable, bureau compris. */
export function autoReview(proposal: TenupSiteProposal, config: ClubConfig, teams = 0): ReviewItem[] {
  return buildReview(proposal, config, teams)
    .filter((item) => !item.warning && !item.disabled)
    .map((item) => ({ ...item, checked: true }));
}

export type AutoApplyResult = { applied: false; reason: 'no_proposal' | 'already' } | { applied: false; reason: 'error'; errors: string[] } | { applied: true; filled: number };

/** Relit la config brute et la proposition, écrit, puis consomme la proposition et pose `tenup_applied_at`.
 * Un groupe refusé : rien n'est consommé ni marqué, la relecture de `/admin/site` reste le repli. */
export async function applyTenupSiteAuto(clubId: string): Promise<AutoApplyResult> {
  const { proposal } = await loadTenupSite(supabase, clubId);
  if (!proposal) return { applied: false, reason: 'no_proposal' };
  const { data, error } = await supabase.from('club_settings').select('config').eq('club_id', clubId).maybeSingle();
  if (error) return { applied: false, reason: 'error', errors: [error.message] };
  const config = parseClubConfig(data?.config);
  // Un autre onglet est passé avant : la proposition n'est plus `ready`, ou la date est posée.
  if (config.onboarding.tenup_applied_at) return { applied: false, reason: 'already' };

  const items = autoReview(proposal, config, await countSeasonTeams(supabase, clubId).catch(() => 0));
  const write = applyReview(config, items);
  const errors: string[] = [];
  for (const { group, value } of write.groups) {
    const result = await saveClubConfigGroup(clubId, group, value);
    if (!result.success) errors.push(...result.errors.map((e) => `${group.label} : ${e}`));
  }
  if (errors.length) return { applied: false, reason: 'error', errors };

  for (const image of [...write.replaced, ...unusedProposalImages(proposal, items)]) await deleteConfigImage(image);
  await consumeTenupSite(supabase, clubId).catch(() => {});
  await updateClubConfigKey(clubId, 'onboarding', (existing) => ({
    ...parseClubConfig({ onboarding: existing }).onboarding,
    tenup_applied_at: new Date().toISOString(),
  }));
  return { applied: true, filled: write.filled };
}
