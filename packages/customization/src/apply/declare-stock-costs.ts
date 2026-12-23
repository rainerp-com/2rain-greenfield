import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  refusal,
} from './shared.js';

/**
 * declareStockCosts (scaffolded by scripts/new-change-kind.mjs). It refuses a record
 * type the owner did not build, so it can never write onto a first-party
 * record. TODO: write the declaration onto the authored package through an
 * existing engine (inventory, posting, booking, permission); until then the
 * change is accepted and changes nothing, and the descriptor wraps this
 * apply in unfinishedApply so the merge gate stays red.
 */
export function applyStockCosts(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareStockCosts' }>,
): Outcome | null {
  const entity = list(authored, 'entities').find(
    (candidate) => candidate.entityId === patch.entity,
  );
  if (
    !entity ||
    entity.lifecycle === 'retired' ||
    !isTenantId(String(entity.entityId))
  )
    return refusal(
      'CUSTOMIZE_STOCK_COSTS_INVALID',
      'Choose a record type you built (' + patch.entity + ').',
    );
  return null; // TODO: the real apply; then drop unfinishedApply.
}
