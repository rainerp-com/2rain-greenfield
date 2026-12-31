/**
 * SEVERAL-UNITS-1: one order whose LINES each book a unit of stock, with dates,
 * a stage and a price of their own. Drafts only, by the functions of
 * Customize's forms; no database, so a unit test may use it. Orders and pumps
 * are a test case only (rule 17).
 */
import {
  bookableResourceTargets,
  bookingOwnerTargets,
  bookingStatesTargets,
  draftBookableResource,
  draftBookingSlot,
  draftBookingStates,
  draftPriceRule,
  draftRatePlanBinding,
  draftSettlement,
  ratePlanBindingTargets,
  draftSlotStock,
  pricePlan,
  slotStockTargets,
} from '../../packages/customization/src/index.js';
import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import { withUnusedTimeCredit } from '../../packages/customization/src/unused-time-draft.js';
import type { PriceRuleChoice } from '../../packages/customization/src/booked-record-draft.js';
import {
  bookingClassTargets,
  draftBookingClass,
} from '../../packages/customization/src/booking-class.js';
import {
  draftSlotExchange,
  slotExchangeTargets,
} from '../../packages/customization/src/booking-slot-exchange.js';
import {
  draftSlotCorrections,
  slotCorrectionsTargets,
} from '../../packages/customization/src/booking-slot-corrections.js';
import {
  draftSlotPeriod,
  slotPeriodTargets,
} from '../../packages/customization/src/booking-slot-period.js';
import { AHEAD_PLAN, aheadPlan } from './credit-ahead-plan.js';
import { ZONE, N, entity, field, relation, type Json } from './proof-names.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const PUMP = 'custom_pumps';
export const ORDER = 'custom_orders';
export const UNIT = `${ORDER}_lines`;
export const INVOICE = 'custom_order_invoice';
export const SLOT = `${N}slot.${UNIT}_pump`;
export const RULE = 'Unit rate';
const named = { label: 'Name', type: 'text', required: true };

const pumps: Step = {
  name: 'Pumps',
  draft: () =>
    set([
      recordType('Pumps', [named]),
      link(entity(PUMP), 'Stock item', entity('item')),
      link(entity(PUMP), 'Kept at', entity('location')),
      link(entity(PUMP), 'Out at', entity('location')),
    ]),
};
const orders: Step = {
  name: 'Orders, with a line for each unit',
  draft: () =>
    set([
      recordType('Orders', [
        named,
        { label: 'Currency', type: 'currency', required: true },
      ]),
      link(entity(ORDER), 'Customer', entity('party')),
      {
        kind: 'addLineTable',
        entity: entity(ORDER),
        label: 'Units',
        fields: [{ label: 'What', type: 'text', required: true }],
      },
    ]),
};
const dates: Step = {
  name: 'Each unit has its own dates',
  draft: () =>
    set(
      (['Starts at', 'Ends at'] as const).map((label) => ({
        kind: 'addDateTimeField',
        schemaVersion: 'northstar.date-time-field/v1',
        target: { kind: 'tenantRecordType', recordTypeId: entity(UNIT) },
        fieldId: field(`${UNIT}_${label.toLowerCase().replace(' ', '_')}`),
        label,
        required: true,
        zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
      })),
    ),
};
const stages = (type: string): Step => ({
  name: `Stages of ${type}`,
  draft: () => ({
    kind: 'declareLifecycle',
    entity: entity(type),
    initial: 'Draft',
    states: [
      { label: 'Draft' },
      { label: 'Agreed', role: 'inProgress' },
      { label: 'Closed', role: 'success' },
    ],
    transitions: [
      { label: 'Agree', from: 'Draft', to: 'Agreed' },
      { label: 'Close', from: 'Agreed', to: 'Closed' },
    ],
  }),
});
const booking: Step = {
  name: 'Each unit books one pump, handed over and returned',
  draft: (authored) => {
    const resources = bookableResourceTargets(authored as never);
    const resource = draftBookableResource(resources, {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId: entity(PUMP) },
    });
    return set([
      resource,
      draftBookingSlot(
        resources,
        bookingOwnerTargets(authored as never),
        {
          kind: 'declareBookingSlot',
          bookingSlot: {
            action: 'declare',
            ownerEntityId: entity(UNIT),
            resourceEntityId: entity(PUMP),
            role: 'pump',
            roleLabel: 'Pump',
            fulfilment: 'tracked',
            maxBackdateDays: 31,
          },
        },
        [resource],
      ),
    ]);
  },
};
const itsDates: Step = {
  name: 'Hold takes its hours from the dates of the unit',
  draft: (authored) =>
    draftSlotPeriod(slotPeriodTargets(authored), {
      action: 'takePeriod',
      slotId: SLOT,
      start: field(`${UNIT}_starts_at`),
      end: field(`${UNIT}_ends_at`),
    }),
};
const stock: Step = {
  name: 'Hand over, Return and Exchange move the pump in stock',
  draft: (authored) =>
    draftSlotStock(slotStockTargets(authored), {
      action: 'linkStock',
      slotId: SLOT,
      item: relation(`${PUMP}_stock_item`),
      location: relation(`${PUMP}_kept_at`),
      outLocation: relation(`${PUMP}_out_at`),
    })[0],
};
const exchange: Step = {
  name: 'The pump of a unit can be exchanged',
  draft: (authored) =>
    draftSlotExchange(slotExchangeTargets(authored), {
      action: 'allowExchange',
      slotId: SLOT,
    }),
};
const onlyAgreed: Step = {
  name: 'Only an agreed unit books',
  draft: (authored) =>
    draftBookingStates(bookingStatesTargets(authored), {
      kind: 'limitBookingStates',
      bookingStates: {
        action: 'limit',
        slotId: SLOT,
        states: ['Agreed'],
        release: true,
      },
    })[0],
};
/** The price of a unit: customer and currency are its order's. */
export const priceOf = (
  more: Partial<PriceRuleChoice> = {},
): PriceRuleChoice => ({
  record: entity(UNIT),
  name: RULE,
  unit: 'day',
  also: ['week', 'fourWeek'],
  schedule: 'end',
  currency: 'CAD',
  customer: relation(`${ORDER}_customer`),
  currencyField: field(`${ORDER}_currency`),
  start: field(`${UNIT}_starts_at`),
  end: field(`${UNIT}_ends_at`),
  zone: ZONE,
  slot: SLOT,
  early: 'actualEnd',
  invoice: { newLabel: 'Order invoice', prefix: 'OI' },
  ...more,
});
export const price: Step = {
  name: 'The price rule of a unit',
  draft: (authored) => draftPriceRule(authored, priceOf()),
};
/** The same prices as a rate plan and its binding, without a form. */
export const plan: Step = {
  name: 'A rate plan',
  draft: () => ({
    kind: 'addRatePlanVersion',
    schemaVersion: 'v6',
    ratePlan: JSON.parse(
      JSON.stringify(
        pricePlan({
          name: RULE,
          unit: 'day',
          also: ['week', 'fourWeek'],
          schedule: 'end',
          currency: 'CAD',
        }),
      ),
    ) as Json,
  }),
};
export const bound: Step = {
  name: 'The rate plan bills a unit',
  draft: () => ({
    kind: 'bindRatePlan',
    schemaVersion: 'v6',
    plan: { id: RULE, version: '1' },
    billedType: entity(UNIT),
    within: { record: entity(ORDER), relation: relation(`${UNIT}_parent`) },
    roles: {
      customer: relation(`${ORDER}_customer`),
      currency: field(`${ORDER}_currency`),
      start: field(`${UNIT}_starts_at`),
      end: field(`${UNIT}_ends_at`),
      zone: ZONE,
    },
    source: {
      kind: 'bookingPossession',
      slotId: SLOT,
      earlyReturn: { bill: 'actualEnd' },
    },
  }),
};
/** All that works today: the units of one order in stock and booked. */
export const UNIT_STEPS: readonly Step[] = [
  pumps,
  orders,
  dates,
  stages(ORDER),
  stages(UNIT),
  booking,
  itsDates,
  stock,
  exchange,
  onlyAgreed,
];
const corrections: Step = {
  name: 'A hand-over or a return can be put right',
  draft: (authored) =>
    draftSlotCorrections(slotCorrectionsTargets(authored), {
      action: 'allowCorrections',
      slotId: SLOT,
    }),
};
export const orderDates: Step = {
  name: 'The order has dates of its own',
  draft: () =>
    set(
      (['From', 'Until'] as const).map((label) => ({
        kind: 'addDateTimeField',
        schemaVersion: 'northstar.date-time-field/v1',
        target: { kind: 'tenantRecordType', recordTypeId: entity(ORDER) },
        fieldId: field(`${ORDER}_${label.toLowerCase()}`),
        label,
        required: false,
        zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
      })),
    ),
};
/** The same order without stages, so that it can still be changed: billed as
 * soon as 28 days cost what they cost, prepared by the daily run. */
export const OPEN_STEPS: readonly Step[] = [
  pumps,
  orders,
  orderDates,
  dates,
  booking,
  itsDates,
  stock,
  exchange,
  corrections,
  {
    name: 'Each unit has an amount',
    draft: () => ({
      kind: 'addField',
      entity: entity(UNIT),
      field: {
        label: 'Amount',
        type: 'money',
        currency: { kind: 'fixed', code: 'CAD' },
        required: true,
      },
    }),
  },
  {
    name: 'The order adds them up, so whoever edits a unit locks both',
    draft: () => ({
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: entity(ORDER),
      value: {
        kind: 'total',
        label: 'Amounts',
        relationId: relation(`${UNIT}_parent`),
        operator: 'sum',
        aggregandFieldId: field(`${UNIT}_amount`),
      },
    }),
  },
  {
    name: 'The price rule of a unit, every 28 days',
    draft: (authored) =>
      draftPriceRule(authored, priceOf({ schedule: 'days28', prepared: true })),
  },
];
/** A deposit of the order itself, charged once, at its start. */
export const DEPOSIT = 'Deposit';
const depositChoice: PriceRuleChoice = {
  record: entity(ORDER),
  name: DEPOSIT,
  unit: 'atStart',
  schedule: 'days28',
  currency: 'CAD',
  customer: relation(`${ORDER}_customer`),
  currencyField: field(`${ORDER}_currency`),
  start: field(`${ORDER}_from`),
  end: field(`${ORDER}_until`),
  zone: ZONE,
  invoice: { target: entity(INVOICE) },
};
export const deposit: Step = {
  name: 'A deposit of the order',
  draft: (authored) => draftPriceRule(authored, depositChoice),
};
/** Units billed 28 days ahead, whose unused time a button gives back. No stock:
 * that takes no return written down later by a clock that is set forward. */
export const AHEAD_STEPS: readonly Step[] = [
  pumps,
  orders,
  orderDates,
  dates,
  booking,
  itsDates,
  {
    name: 'A deposit of the order, on a new invoice',
    draft: (authored) =>
      draftPriceRule(authored, {
        ...depositChoice,
        invoice: { newLabel: 'Order invoice', prefix: 'OI' },
      }),
  },
  {
    name: 'A credit note that takes invoice lines back',
    draft: (authored) =>
      draftSettlement(authored, 'Order credit', {
        target: entity(INVOICE),
        applicationLabel: 'Use order credit',
        prefix: 'OC',
        creditRole: CREDIT_INVOICE_LINES,
      }),
  },
  {
    name: 'A rate plan for 28 days ahead',
    draft: () => ({
      kind: 'addRatePlanVersion',
      schemaVersion: 'v6',
      ratePlan: aheadPlan({ bound: false }),
    }),
  },
  {
    name: 'It bills a unit, and gives back what was not used',
    draft: (authored) => {
      const targets = ratePlanBindingTargets(authored);
      const invoice = targets.invoices.find(
        (one) => one.entityId === entity(INVOICE),
      )!;
      return set(
        withUnusedTimeCredit(
          targets,
          draftRatePlanBinding(targets, {
            kind: 'bindRatePlan',
            plan: { id: AHEAD_PLAN, version: '1' },
            billedType: entity(UNIT),
            roles: {
              customer: relation(`${ORDER}_customer`),
              currency: field(`${ORDER}_currency`),
              start: field(`${UNIT}_starts_at`),
              end: field(`${UNIT}_ends_at`),
              zone: ZONE,
            },
            source: {
              kind: 'bookingPossession',
              slotId: SLOT,
              earlyReturn: { bill: 'actualEnd' },
            },
            timing: {
              time: { when: 'advance', earlyEnd: 'prorateAndRefund' },
            },
            drafts: {
              documentType: entity(INVOICE),
              wordsField: invoice.lineTexts![0]!.id,
            },
          }),
        ),
      );
    },
  },
];
/** A kind of pump, reserved by number on a unit's line; pumps are its members. */
export const KIND = 'custom_kinds';
export const kinds: readonly Step[] = [
  {
    name: 'Kinds',
    draft: () => recordType('Kinds', [named]),
  },
  {
    name: 'A unit may ask for a kind',
    draft: (authored) =>
      draftBookingClass(bookingClassTargets(authored as never), {
        kind: 'declareBookingClass',
        bookingClass: {
          action: 'declare',
          resource: { entityId: entity(KIND) },
          member: { entityId: entity(PUMP) },
          owner: { entityId: entity(UNIT) },
        },
      }),
  },
];
/** The same units, whose pumps are not stock. */
export const NO_STOCK_STEPS = UNIT_STEPS.filter((step) => step !== stock);
/** Agreed parts of the same order beside its units, billed in shares onto the
 * same kind of invoice (BATCH-273). */
export const PART = `${ORDER}_parts`;
export const sections: readonly Step[] = [
  {
    name: 'Agreed parts of the order',
    draft: () => ({
      kind: 'addLineTable',
      entity: entity(ORDER),
      label: 'Parts',
      fields: [
        { label: 'Part', type: 'text', required: true },
        ...(['Agreed', 'Paid ahead'] as const).map((label) => ({
          label,
          type: 'money',
          currency: { kind: 'fixed', code: 'CAD' },
        })),
      ],
    }),
  },
  {
    name: 'They are billed in shares',
    draft: () => ({
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Bill parts',
      source: entity(ORDER),
      target: {
        kind: 'bill',
        document: entity(INVOICE),
        counterparty: relation(`${ORDER}_customer`),
        currency: { code: 'CAD' },
        lines: {
          kind: 'relation',
          relation: relation(`${PART}_parent`),
          amount: field(`${PART}_agreed`),
          share: {
            deposit: field(`${PART}_paid_ahead`),
            describe: field(`${INVOICE}_lines_item`),
          },
        },
        earned: { kind: 'pressDay' },
      },
    }),
  },
];
