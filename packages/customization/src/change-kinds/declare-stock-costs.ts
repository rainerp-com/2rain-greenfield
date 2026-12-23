import { z } from 'zod';
import { applyStockCosts } from '../apply/declare-stock-costs.js';
import { isTenantId } from '../apply/shared.js';
import { defineChangeKind, unfinishedApply } from './descriptor.js';
import { draftId, draftName } from './draft-ids.js';

/** A record type the owner built, which declareStockCosts can be declared on. */
export interface StockCostsOffer {
  readonly entityId: string;
  readonly label: string;
}

/** The persisted member (and the drafter input: the model emits it as is). */
export const StockCostsPatch = z.strictObject({
  kind: z.literal('declareStockCosts'),
  entity: draftId,
  label: draftName,
});

export function stockCostsOffers(
  definition: Readonly<Record<string, unknown>>,
): StockCostsOffer[] {
  const entities = (definition.entities ?? []) as readonly Record<
    string,
    unknown
  >[];
  return entities
    .filter((entity) => isTenantId(String(entity.entityId)))
    .map((entity) => ({
      entityId: String(entity.entityId),
      label: String(entity.label),
    }))
    .sort((left, right) => left.label.localeCompare(right.label));
}

/**
 * Scaffolded by scripts/new-change-kind.mjs. Unfinished on purpose: the
 * descriptor gate (change-kind-descriptors.test.ts) is red until each TODO is
 * replaced and apply is the real apply, no longer wrapped in unfinishedApply.
 * Decide `repairable` yourself (may the AI drafter retry after this
 * refusal?) and add the same answer to EXPECTED_REPAIRABLE by hand.
 */
export const stockCostsKind = defineChangeKind({
  kind: 'declareStockCosts',
  upgrade: true,
  refusal: {
    code: 'CUSTOMIZE_STOCK_COSTS_INVALID',
    repairable: false,
    rules: [
      'A bill costs into stock names a record type you built. TODO: state every refusal apply produces.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'stockCostsOffers', offers: stockCostsOffers },
  apply: unfinishedApply(applyStockCosts),
  drafter: {
    input: StockCostsPatch,
    guidance:
      'TODO: when to use declareStockCosts, in plain words, and what it does not do. Choose a record type you built by entity ID. Publishing adds no permissions.',
    examples: [
      {
        kind: 'declareStockCosts',
        entity: 'northstar.app:entity.custom_example',
        label: 'Example',
      },
    ],
  },
  builder: {
    reviewLabel: (label) => `Bill costs into stock “${label}”`,
    fields: [
      {
        name: 'label',
        label: 'Name',
        control: 'text',
        required: true,
        maxLength: 80,
      },
    ],
    offerInput: (offer) => ({ entity: (offer as StockCostsOffer).entityId }),
    offerLabel: (offer) => (offer as StockCostsOffer).label,
  },
});
