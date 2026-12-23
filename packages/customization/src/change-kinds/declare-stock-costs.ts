import { z } from 'zod';
import {
  applyStockCosts,
  hasStockCosts,
  stockCostsHosts,
} from '../apply/declare-stock-costs.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A supplier bill the owner built that posts to an expense account. */
export interface StockCostsOffer {
  readonly entityId: string;
  readonly label: string;
}

/** The persisted member, and the drafter input (the model emits it as is). */
export const StockCostsPatch = z.strictObject({
  kind: z.literal('declareStockCosts'),
  entity: draftId,
});

export function stockCostsOffers(
  definition: Readonly<Record<string, unknown>>,
): StockCostsOffer[] {
  return stockCostsHosts(definition)
    .filter((entity) => !hasStockCosts(definition, String(entity.entityId)))
    .map((entity) => ({
      entityId: String(entity.entityId),
      label: String(entity.label),
    }))
    .sort((left, right) => left.label.localeCompare(right.label));
}

/** CHANGE-KIND-SCAFFOLD-1 descriptor: one schema for the form and the drafter. */
export const stockCostsKind = defineChangeKind({
  kind: 'declareStockCosts',
  upgrade: true,
  refusal: {
    code: 'CUSTOMIZE_STOCK_COSTS_INVALID',
    repairable: false,
    rules: [
      'Choose a supplier bill you built that posts to an expense account. It is refused when the record type is not listed, already adds its costs to stock, or its page already shows the most actions.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'stockCostsOffers', offers: stockCostsOffers },
  apply: (authored, patch) => applyStockCosts(authored, patch),
  drafter: {
    input: StockCostsPatch,
    guidance:
      'Use declareStockCosts when an owner wants freight, duty or another cost of getting goods in, billed by the supplier of the goods or by anybody else, to become part of what the received items cost. It adds "Add cost to stock" and "Undo cost added to stock" to the page of a listed supplier bill, and one permission for each, given by name only: no role with all permissions receives them; the owner holds them and a role holds them only when it names them. A person then chooses the amount and the received lines on an issued bill, spreads it by value, by quantity or by typed amounts, sees every cent and confirms. It changes nothing by itself, needs a company that keeps stock in the books, and refuses a bill with sales tax.',
    examples: [
      {
        kind: 'declareStockCosts',
        entity: 'northstar.app:entity.custom_example',
      },
    ],
  },
  builder: {
    reviewLabel: (label) => `Costs of “${label}” can be added to stock`,
    fields: [],
    offerInput: (offer) => ({ entity: (offer as StockCostsOffer).entityId }),
    offerLabel: (offer) => (offer as StockCostsOffer).label,
  },
});
