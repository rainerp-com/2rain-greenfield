import { z } from 'zod';
import {
  applyBuyingOrders,
  buyingOrderHosts,
  type BuyingOrderChoice,
} from '../apply/declare-buying-orders.js';
import { MOST_USED_DAYS } from '../../../canonical-model/src/enough.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A record type the Buying worklist's items can be ordered into. */
export interface BuyingOrdersOffer {
  readonly entityId: string;
  readonly label: string;
  readonly ordering: boolean;
  readonly suppliers: readonly BuyingOrderChoice[];
  readonly prices: readonly BuyingOrderChoice[];
  readonly amounts: readonly BuyingOrderChoice[];
  readonly dates: readonly BuyingOrderChoice[];
  readonly numbers: readonly BuyingOrderChoice[];
  readonly supplierNumbers: readonly BuyingOrderChoice[];
  readonly needed: readonly BuyingOrderChoice[];
}

/** The persisted member, and the drafter input (the model emits it as is). */
export const BuyingOrdersPatch = z.strictObject({
  kind: z.literal('declareBuyingOrders'),
  entity: draftId,
  ordering: z.enum(['fromList', 'no']),
  supplier: draftId.optional(),
  price: draftId.optional(),
  // Not `amount`: in an approval that is an object, and a key that is an ID
  // here and an object there invites the assistant to send text for it.
  lineAmount: draftId.optional(),
  expected: draftId.optional(),
  // BUY-ENOUGH-1: fields that say what is enough of an item.
  smallest: draftId.optional(),
  pack: draftId.optional(),
  supplierSmallest: draftId.optional(),
  supplierPack: draftId.optional(),
  spare: draftId.optional(),
  usedDays: z
    .string()
    .regex(/^[1-9]\d{0,2}$/u)
    .refine((days) => Number(days) <= MOST_USED_DAYS)
    .optional(),
  neededOn: draftId.optional(),
});

export function buyingOrdersOffers(
  definition: Readonly<Record<string, unknown>>,
): BuyingOrdersOffer[] {
  const hosts = buyingOrderHosts(definition);
  const taken = hosts.some((h) => h.ordering);
  return hosts
    .filter((h) => h.suppliers.length > 0 && (h.ordering || !taken))
    .map(
      ({
        entityId,
        label,
        ordering,
        suppliers,
        prices,
        amounts,
        dates,
        numbers,
        supplierNumbers,
        needed,
      }) => ({
        entityId,
        label,
        ordering,
        suppliers,
        prices,
        amounts,
        dates,
        numbers,
        supplierNumbers,
        needed,
      }),
    )
    .sort((left, right) => left.label.localeCompare(right.label));
}
const pick =
  (
    key:
      | 'suppliers'
      | 'prices'
      | 'amounts'
      | 'dates'
      | 'numbers'
      | 'supplierNumbers'
      | 'needed',
  ) =>
  (offer: unknown) =>
    (offer as BuyingOrdersOffer)[key];
const some =
  (key: 'numbers' | 'supplierNumbers' | 'needed') => (offer: unknown) =>
    (offer as BuyingOrdersOffer)[key].length > 0;

/** BUY-FROM-LIST-1 descriptor: one schema for the form and the drafter. */
export const buyingOrdersKind = defineChangeKind({
  kind: 'declareBuyingOrders',
  upgrade: true,
  takenOff: { holds: ['stock'] },
  refusal: {
    code: 'CUSTOMIZE_BUYING_ORDERS_INVALID',
    repairable: false,
    rules: [
      'Choose a listed record type: one you built whose lines count as on order on the Buying worklist. Name the link to its supplier, and of its lines the price of one, the amount (two decimal places, with a price) and a date when they have them. What is enough of an item stands in listed numbers: smallest, pack and spare in numbers, supplierSmallest and supplierPack in supplierNumbers, neededOn in needed; usedDays is 1 to 730. Everything else that must be filled in on it refuses the change. Only one record type is ordered into at a time, and it is refused when nothing would change.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'buyingOrdersOffers', offers: buyingOrdersOffers },
  apply: applyBuyingOrders,
  drafter: {
    input: BuyingOrdersPatch,
    guidance:
      'Use declareBuyingOrders to make purchase orders from the list of what must be bought. A person ticks items, reads one draft order for each supplier, changes it and confirms. ordering fromList adds it for a listed record type; ordering no takes it off again. supplier is the link of the order to who sells; price is the price of one on the lines, lineAmount the line total in money, expected a date of the order or its lines: name them when the listed record type has them. What is on order or stands on a draft is never proposed again. It makes drafts only when a person confirms; it sends, receives and posts nothing and adds no permission. For “sold in packs of 10”, “at least 50 at a time”, “always keep 5 spare” and “order in time for what we use”: smallest, pack and spare name a number of the item or of a record type that links to it, supplierSmallest and supplierPack one that links to a supplier too, usedDays over how many past days use is counted, neededOn the date an order needs its goods. They hold for what is made as well. A missing field is added first (addField on the item, or a record type with both links). Naming the record type again replaces all choices, so name every one that stays. The lines of the record type must count as on order first (declareItemFlow, direction supply).',
    examples: [
      {
        kind: 'declareBuyingOrders',
        entity: 'northstar.app:entity.custom_example',
        ordering: 'fromList',
        supplier: 'northstar.app:relation.custom_example_supplier',
        price: 'northstar.app:field.custom_example_lines_price',
      },
    ],
  },
  builder: {
    reviewLabel: (label) => `“${label}” from the buying list`,
    fields: [
      {
        name: 'ordering',
        label: 'From the Buying worklist',
        control: 'select',
        required: true,
        options: (offer) => [
          { value: 'fromList', label: 'Ticked items become draft orders' },
          ...((offer as BuyingOrdersOffer).ordering
            ? [{ value: 'no', label: 'No longer make orders there' }]
            : []),
        ],
      },
      {
        name: 'supplier',
        label: 'Supplier',
        control: 'select',
        options: pick('suppliers'),
      },
      {
        name: 'price',
        label: 'Price of one, on the lines',
        control: 'select',
        options: pick('prices'),
      },
      {
        name: 'lineAmount',
        label: 'Amount of the line (quantity times price)',
        control: 'select',
        options: pick('amounts'),
      },
      {
        name: 'expected',
        label: 'Expected on',
        control: 'select',
        options: pick('dates'),
      },
      {
        name: 'supplierSmallest',
        label: 'Smallest order, for a supplier and an item',
        control: 'select',
        options: pick('supplierNumbers'),
        shown: some('supplierNumbers'),
      },
      {
        name: 'supplierPack',
        label: 'Pack size, for a supplier and an item',
        control: 'select',
        options: pick('supplierNumbers'),
        shown: some('supplierNumbers'),
      },
      {
        name: 'smallest',
        label: 'Smallest order, for an item',
        control: 'select',
        options: pick('numbers'),
        shown: some('numbers'),
      },
      {
        name: 'pack',
        label: 'Pack size, for an item',
        control: 'select',
        options: pick('numbers'),
        shown: some('numbers'),
      },
      {
        name: 'spare',
        label: 'Spare amount that is always kept',
        control: 'select',
        options: pick('numbers'),
        shown: some('numbers'),
      },
      {
        name: 'usedDays',
        label:
          'Count what is used until goods can be here, from this many past days',
        control: 'text',
        maxLength: 3,
      },
      {
        name: 'neededOn',
        label: 'The day an order needs its goods',
        control: 'select',
        options: pick('needed'),
        shown: some('needed'),
      },
    ],
    offerInput: (offer) => ({ entity: (offer as BuyingOrdersOffer).entityId }),
    offerLabel: (offer) => {
      const { label, ordering } = offer as BuyingOrdersOffer;
      return `${label}${ordering ? ' (now ordered into)' : ''}`;
    },
    listed: true,
  },
});
