import { z } from 'zod';
import { applyHeldMoney, heldMoneyTypes } from '../apply/declare-held-money.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A kind of held money, and whether it is said to be a part of the price. */
export interface HeldMoneyOffer {
  readonly entityId: string;
  readonly label: string;
  readonly partOfPrice: boolean;
}

/** The persisted member (and the drafter input: the model emits it as is). */
export const HeldMoneyPatch = z.strictObject({
  kind: z.literal('declareHeldMoney'),
  entity: draftId,
  partOfPrice: z.boolean(),
});

type Row = Record<string, unknown>;
export const heldMoneyOffers = (definition: Readonly<Row>): HeldMoneyOffer[] =>
  heldMoneyTypes(definition)
    .map(({ entityId, label, item }) => ({
      entityId,
      label,
      partOfPrice: item.heldAs !== undefined,
    }))
    .sort((left, right) => left.label.localeCompare(right.label));

/** What the approver reads for each kind that is marked, or no longer. */
export function heldMoneySentences(
  from: Readonly<Row>,
  to: Readonly<Row>,
): string[] {
  const marked = (definition: Readonly<Row>) =>
    heldMoneyOffers(definition).filter((one) => one.partOfPrice);
  const has = (all: readonly HeldMoneyOffer[], id: string) =>
    all.some((one) => one.entityId === id);
  const [before, after] = [marked(from), marked(to)];
  return [
    ...after
      .filter((one) => !has(before, one.entityId))
      .map(
        ({ label }) =>
          `“${label}” is a part of the price of the record it is held for: more than that record bills is refused, together with what is held for it already. What is held now stays. Where the price is not known yet, or the invoice adds sales tax, nothing is refused and the review says so.`,
      ),
    ...before
      .filter((one) => !has(after, one.entityId))
      .map(
        ({ label }) =>
          `“${label}” is no longer said to be a part of the price: before a person says yes the review shows what is held and what the record bills, and nothing is refused.`,
      ),
  ];
}

/** MONEY-ASKS-1 descriptor: one schema for the form and the drafter. */
export const heldMoneyKind = defineChangeKind({
  kind: 'declareHeldMoney',
  upgrade: true,
  takenOff: { holds: ['check', 'money'] },
  refusal: {
    code: 'CUSTOMIZE_HELD_MONEY_INVALID',
    repairable: true,
    rules: [
      'declareHeldMoney names a listed record type that holds a customer’s money for a record; partOfPrice true says that this money is a part of the price, false takes that off again. It is refused when it changes nothing.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'heldMoneyOffers', offers: heldMoneyOffers },
  apply: (authored, patch) => applyHeldMoney(authored, patch),
  drafter: {
    input: HeldMoneyPatch,
    guidance:
      'Refuse a deposit, or other held money, above the price of its record. Use declareHeldMoney when an owner asks for that ("refuse a deposit above the order total"). Choose the listed kind of held money. partOfPrice true refuses more than the record bills, together with what is held already; false only shows both figures before a person says yes, which is how it is without this. Leave it alone for a security that comes back, such as a damage deposit. Publishing adds no permissions and changes no record.',
    examples: [
      {
        kind: 'declareHeldMoney',
        entity: 'northstar.app:entity.custom_example',
        partOfPrice: true,
      },
    ],
  },
  builder: {
    reviewLabel: (label) =>
      label
        ? `Held money and the price: “${label}”`
        : 'Held money and the price',
    fields: [],
    offerInput: (offer) => ({
      entity: (offer as HeldMoneyOffer).entityId,
      partOfPrice: !(offer as HeldMoneyOffer).partOfPrice,
    }),
    offerLabel: (offer) =>
      (offer as HeldMoneyOffer).partOfPrice
        ? `${(offer as HeldMoneyOffer).label}: no longer a part of the price`
        : `${(offer as HeldMoneyOffer).label}: a part of the price, never more than it`,
    listed: true,
  },
});
