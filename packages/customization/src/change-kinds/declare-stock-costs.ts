import { z } from 'zod';
import {
  applyStockCosts,
  hasBillPriceChoice,
  hasStockCosts,
  stockCostsHosts,
} from '../apply/declare-stock-costs.js';
import { refusedGoodsHosts } from '../apply/refused-goods.js';
import { comparedBillTypes } from '../../../canonical-model/src/stock-cost.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A supplier bill the owner built that posts to an expense account. */
export interface StockCostsOffer {
  readonly entityId: string;
  readonly label: string;
  /** BILL-PRICE-1: this choice also lets another price follow the goods. */
  readonly billPrice?: true;
  /** GOODS-ODD-1: an arrival, on whose lines refused goods can be said. */
  readonly refused?: true;
}

/** The persisted member, and the drafter input (the model emits it as is). */
export const StockCostsPatch = z.strictObject({
  kind: z.literal('declareStockCosts'),
  entity: draftId,
  /** BILL-PRICE-1: a bill at another price than its goods came in at is issued,
   * and the difference follows the goods. */
  billPrice: z.literal(true).optional(),
  /** GOODS-ODD-1: `entity` is an arrival. Its lines say how many arrived,
   * how many of them are refused and not paid, and how many the good ones bear;
   * what comes into stock and its cost follow from that. */
  refused: z.literal(true).optional(),
});

export function stockCostsOffers(
  definition: Readonly<Record<string, unknown>>,
): StockCostsOffer[] {
  const compared = comparedBillTypes(definition);
  return [
    ...refusedGoodsHosts(definition).map(({ entityId, label }) => ({
      entityId,
      label,
      refused: true as const,
    })),
    ...stockCostsHosts(definition).flatMap((entity): StockCostsOffer[] => {
      const offer = {
        entityId: String(entity.entityId),
        label: String(entity.label),
      };
      return [
        ...(hasStockCosts(definition, offer.entityId) ? [] : [offer]),
        // BILL-PRICE-1: only a bill compared with arrivals knows another price.
        ...(compared.includes(offer.entityId) &&
        !hasBillPriceChoice(definition, offer.entityId)
          ? [{ ...offer, billPrice: true as const }]
          : []),
      ];
    }),
  ].sort((left, right) => left.label.localeCompare(right.label));
}

/** CHANGE-KIND-SCAFFOLD-1 descriptor: one schema for the form and the drafter. */
export const stockCostsKind = defineChangeKind({
  kind: 'declareStockCosts',
  upgrade: true,
  takenOff: { holds: ['right', 'money', 'stock'] },
  refusal: {
    code: 'CUSTOMIZE_STOCK_COSTS_INVALID',
    repairable: false,
    rules: [
      'Choose a supplier bill you built that posts to an expense account. It is refused when the record type is not listed, already adds its costs to stock, or its page already shows the most actions. With billPrice, a listed bill whose lines are compared with what arrived; it can be added later to one that already adds its costs to stock. With refused, a listed arrival instead of a bill, and never together with billPrice.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'stockCostsOffers', offers: stockCostsOffers },
  apply: (authored, patch) => applyStockCosts(authored, patch),
  drafter: {
    input: StockCostsPatch,
    guidance:
      'Use declareStockCosts when an owner wants freight or duty to become part of what the received items cost. It is for any cost of getting goods in, billed by the supplier of the goods or by anybody else. It adds "Add cost to stock" and "Undo cost added to stock" to the page of a listed supplier bill, and one permission for each, given by name only: no role with all permissions receives them; the owner holds them and a role holds them only when it names them. A person then chooses the amount and the received lines on an issued bill, spreads it by value, by quantity or by typed amounts, sees every cent and confirms. It changes nothing by itself, needs a company that keeps stock in the books, and refuses a bill with sales tax. Set billPrice to true, only on an offer that lists it, when a bill may say another price than the goods came in at: issuing it then puts the difference on the goods, what is still in stock changes in value and the part of goods already gone goes to cost of sales; without it such a bill is refused. Only a person who holds the first of the two permissions can issue one. Set refused to true, only on an offer that lists it (an arrival, never a bill), when goods can arrive broken or wrong: its lines then say how many arrived, how many of them are refused and not paid, and how many are refused and borne by the good ones.',
    examples: [
      {
        kind: 'declareStockCosts',
        entity: 'northstar.app:entity.custom_example',
      },
      {
        kind: 'declareStockCosts',
        entity: 'northstar.app:entity.custom_example',
        billPrice: true,
      },
      {
        kind: 'declareStockCosts',
        entity: 'northstar.app:entity.custom_example',
        refused: true,
      },
    ],
  },
  builder: {
    // GOODS-ODD-1: of a bill, or of an arrival whose lines say what is refused.
    reviewLabel: (label) =>
      label
        ? `What goods cost: “${label}”`
        : 'What goods cost: later costs of a bill, and refused goods',
    listed: true,
    fields: [],
    offerInput: (offer) => {
      const { entityId, billPrice, refused } = offer as StockCostsOffer;
      return {
        entity: entityId,
        ...(billPrice && { billPrice }),
        ...(refused && { refused }),
      };
    },
    offerLabel: (offer) => {
      const { label, billPrice, refused } = offer as StockCostsOffer;
      if (refused)
        return `${label}: its lines say how many arrived, how many are refused, and whether those are paid`;
      return billPrice
        ? `${label}, also at another price than the goods came in at: the difference follows the goods`
        : label;
    },
  },
});
