/**
 * LOST-UNIT-1A: the hire company of `proof-hire-stock-steps.ts` whose pumps
 * can be reported lost. What the operation needs is drafted by the functions of
 * Customize's own forms: lines that take stock at cost, a replacement price on
 * the pump, corrections of the booked role, a payment and a credit note. Hires
 * and pumps are words of this test only.
 */
import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import {
  draftSlotCorrections,
  slotCorrectionsTargets,
} from '../../packages/customization/src/booking-slot-corrections.js';
import {
  draftSettlement,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { N, entity, field, relation } from './proof-names.js';
import {
  HIRE,
  INVOICE,
  PUMP,
  SLOT,
  STOCK_STEPS,
} from './proof-hire-stock-steps.js';
import { link, set, type Step } from './three-in-one-setup.js';

export * from './proof-hire-stock-steps.js';
export const LINES = `${HIRE}_lines`;
export const PRICE = field(`${PUMP}_replacement_price`);
export const PAYMENT = 'custom_hire_payment';
export const CREDIT = 'custom_hire_credit';

const price: Step = {
  name: 'A pump has a replacement price',
  draft: () => ({
    kind: 'addField',
    entity: entity(PUMP),
    field: {
      label: 'Replacement price',
      type: 'money',
      currency: { kind: 'fixed', code: 'CAD' },
    },
  }),
};
const extras: Step = {
  name: 'Lines of a hire take stock at cost',
  draft: () =>
    set([
      {
        kind: 'addLineTable',
        entity: entity(HIRE),
        label: 'Lines',
        fields: [
          { label: 'Description', type: 'text' },
          { label: 'Quantity', type: 'decimal', scale: 2 },
        ],
      },
      link(entity(LINES), 'Item', entity('item'), false),
      link(entity(LINES), 'Place', entity('location'), false),
      {
        kind: 'declareJournalCostObject',
        entityId: entity(HIRE),
      },
      {
        kind: 'declareLineStock',
        schemaVersion: 'v6',
        recordType: entity(HIRE),
        lines: relation(`${LINES}_parent`),
        item: relation(`${LINES}_item`),
        quantity: field(`${LINES}_quantity`),
        location: { on: 'line', link: relation(`${LINES}_place`) },
        take: { when: 'button' },
        costing: 'withCost',
        costObjectLink: 'record',
      },
    ]),
};
const corrections: Step = {
  name: 'A hand-over or return can be put right',
  draft: (authored) =>
    draftSlotCorrections(slotCorrectionsTargets(authored), {
      action: 'allowCorrections',
      slotId: SLOT,
    }),
};
const settlement = (label: string, prefix: string, credits = false): Step => ({
  name: label,
  draft: (authored) =>
    draftSettlement(authored, label, {
      target: entity(INVOICE),
      applicationLabel: `Use ${label.toLowerCase()}`,
      prefix,
      ...(credits && { creditRole: CREDIT_INVOICE_LINES }),
    }) as CustomizationPatch,
});
/** Everything the operation needs, and nothing of the operation itself. */
export const FIT_STEPS: readonly Step[] = [
  ...STOCK_STEPS,
  price,
  extras,
  corrections,
  settlement('Hire payment', 'HP'),
  settlement('Hire credit', 'HC', true),
];
export const REPORT = {
  entityId: entity(HIRE),
  slotId: SLOT,
  customerRelationId: relation(`${HIRE}_customer`),
  priceFieldId: PRICE,
} as const;
export const lossReported: Step = {
  name: 'A pump that is out can be reported lost',
  draft: () => ({
    kind: 'declareLossReport',
    entity: REPORT.entityId,
    slot: REPORT.slotId,
    customer: REPORT.customerRelationId,
    price: REPORT.priceFieldId,
    who: '*',
  }),
};
export const LOSS_STEPS: readonly Step[] = [...FIT_STEPS, lossReported];
export const op = (local: string) => `${N}operation.${local}`;
