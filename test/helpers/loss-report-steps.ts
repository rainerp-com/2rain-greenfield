/**
 * LOST-UNIT-1A: the hire company of `proof-hire-stock-steps.ts` whose pumps
 * can be reported lost. What the operation needs is drafted by the functions of
 * Customize's own forms: lines that take stock at cost, a replacement price on
 * the pump, arrivals at a price, a payment and a credit note. Hires
 * and pumps are words of this test only.
 */
import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import {
  draftLinkedDocument,
  draftPriceRule,
  draftSettlement,
  type LinkedDocumentChoice,
  type PriceRuleChoice,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  draftSlotCorrections,
  slotCorrectionsTargets,
} from '../../packages/customization/src/booking-slot-corrections.js';
import { draftCustomerCreditRefund } from '../../packages/customization/src/customer-credit-refund.js';
import { N, ZONE, entity, field, relation } from './proof-names.js';
import {
  HIRE,
  INVOICE,
  PUMP,
  SLOT,
  STOCK_STEPS,
} from './proof-hire-stock-steps.js';
import { link, role, set, type Step } from './three-in-one-setup.js';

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
/** Pumps arrive at a price, so each has a cost: an order and its arrival. */
export const SUPPLY = 'custom_supply_orders';
export const ARRIVAL = 'custom_arrivals';
const arrivals: readonly Step[] = [
  {
    name: 'Supply orders',
    draft: (authored) => supplyChange(authored, 'Supply orders', {}),
  },
  {
    name: 'Arrivals at a price',
    draft: (authored) =>
      supplyChange(authored, 'Arrivals', {
        headerReference: { target: entity(SUPPLY), label: 'Source' },
      }),
  },
];
const supplyChange = (
  authored: Parameters<Step['draft']>[0],
  label: string,
  receipt: Partial<LinkedDocumentChoice>,
): CustomizationPatch => {
  const drafted = draftLinkedDocument(
    authored as never,
    entity('location'),
    label,
    'exactDecimal',
    {
      linesLabel: 'Lines',
      valueLabel: receipt.headerReference ? 'Arrived' : 'Requested',
      reference: { target: entity('item'), label: 'Product' },
      columns: receipt.headerReference
        ? []
        : [{ label: 'Unit', format: 'shortCode' }],
      stock: receipt.headerReference
        ? 'receiveAgainstSupplyWithCost'
        : 'supply',
      ...receipt,
    },
  );
  if (!drafted) throw new Error(`not drafted: ${label}`);
  return drafted as unknown as CustomizationPatch;
};
/** Everything the operation needs, and nothing of the operation itself. */
export const FIT_STEPS: readonly Step[] = [
  ...STOCK_STEPS,
  ...arrivals,
  price,
  extras,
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

/** The same with another price rule: billed on another schedule, or until the
 * agreed end however early the pump comes back. */
const otherRule = (
  schedule: PriceRuleChoice['schedule'],
  /** Null: it bills the agreed dates, whatever booked role there is. */
  early: PriceRuleChoice['early'] | null,
  earlyStart?: PriceRuleChoice['earlyStart'],
): Step => ({
  name: 'The price rule',
  draft: (authored) =>
    draftPriceRule(authored, {
      record: entity(HIRE),
      name: 'Hire rate',
      unit: 'day',
      also: ['week', 'fourWeek'],
      schedule,
      currency: 'CAD',
      customer: relation(`${HIRE}_customer`),
      currencyField: field(`${HIRE}_currency`),
      start: field(`${HIRE}_starts_at`),
      end: field(`${HIRE}_ends_at`),
      zone: ZONE,
      ...(early && { slot: SLOT, early, ...(earlyStart && { earlyStart }) }),
      invoice: { newLabel: 'Hire invoice', prefix: 'HI' },
    }),
});
const ruled = (steps: readonly Step[], rule: Step) =>
  steps.map((step) => (step.name === rule.name ? rule : step));
/** Rent that carries a tax code on each of its lines. */
export const TAX = 'TEST-GST';
const taxedRule: Step = {
  name: 'The price rule',
  draft: (authored) => {
    const plain = otherRule('end', 'actualEnd').draft(authored) as unknown as {
      patches: { kind: string; drafts?: object }[];
    };
    return {
      ...plain,
      patches: plain.patches.flatMap((patch) =>
        patch.kind === 'bindRatePlan'
          ? [
              {
                kind: 'declareDocumentTax',
                schemaVersion: 'v6',
                entity: entity(INVOICE),
              },
              {
                ...patch,
                drafts: {
                  ...patch.drafts,
                  lines: [{ componentId: 'hire_rate', taxCode: { code: TAX } }],
                },
              },
            ]
          : [patch],
      ),
    };
  },
};
/** Without credit notes, whose lines would need a tax point of their own. */
export const TAXED_STEPS = ruled(
  LOSS_STEPS.filter((step) => step.name !== 'Hire credit'),
  taxedRule,
);
/** A hand-over or a return can be put right, and a payment can be held against a
 * hire: neither may stand in the way of a loss report. */
const besides: readonly Step[] = [
  {
    name: 'A hand-over or return can be put right',
    draft: (authored) =>
      draftSlotCorrections(slotCorrectionsTargets(authored), {
        action: 'allowCorrections',
        slotId: SLOT,
      }),
  },
  {
    name: 'Deposits held',
    draft: (authored) => {
      const drafted = draftCustomerCreditRefund(authored, 'Deposits held', {
        credit: entity(PAYMENT),
        applicationLabel: 'Deposit uses',
        prefix: 'DEP',
        heldFor: entity(HIRE),
      });
      if (drafted.status !== 'drafted')
        throw new Error(JSON.stringify(drafted));
      return drafted.change;
    },
  },
];
/** Pumps whose hand-over moves nothing in stock: an item, where one is kept and
 * no more. */
const still = [
  ...FIT_STEPS.filter(
    (step) =>
      step.name !== 'Hand over, Return and Exchange move the pump in stock',
  ),
  ...besides,
  lossReported,
].map((step) =>
  step.name === 'Pumps, with their stages' ? withoutOutAt(step) : step,
);
/** Billed every seven days while the pump is out. */
export const WEEKLY_STEPS = ruled(still, otherRule('days7', 'actualEnd'));
/** ... and for at least five days, however early the pump comes back. */
const atLeastFiveDays = (step: Step): Step => ({
  ...step,
  draft: (authored) => {
    const drafted = step.draft(authored) as unknown as {
      patches: { kind: string; source?: { earlyReturn?: object } }[];
    };
    return {
      ...drafted,
      patches: drafted.patches.map((patch) =>
        patch.kind === 'bindRatePlan'
          ? {
              ...patch,
              source: {
                ...patch.source,
                earlyReturn: {
                  ...patch.source?.earlyReturn,
                  minimumTerm: { period: 'day', count: 5 },
                },
              },
            }
          : patch,
      ),
    };
  },
});
/** A price rule whose one time price is changed. */
const timePrice = (step: Step, change: object): Step => ({
  ...step,
  draft: (authored) => {
    const drafted = structuredClone(step.draft(authored));
    let found = 0;
    const visit = (value: unknown): void => {
      if (!value || typeof value !== 'object') return;
      const one = value as { kind?: string; rates?: object };
      if (one.kind === 'time' && one.rates) {
        found++;
        Object.assign(one, change);
      }
      Object.values(value).forEach(visit);
    };
    visit(drafted);
    if (found !== 1) throw new Error(`${String(found)} time prices`);
    return drafted;
  },
});
/** Billed by the dates agreed on the hire and nothing of its booked role, for at
 * least the price of five days. */
export const DATES_STEPS = ruled(
  still,
  timePrice(otherRule('end', null), {
    minimumDuration: { period: 'day', count: 5 },
  }),
);
/** Billed every seven days while the pump is out, for at least the price of
 * fourteen days, which the first bill holds whole. */
export const WEEKLY_LEAST_STEPS = ruled(
  still,
  timePrice(otherRule('days7', 'actualEnd'), {
    minimumDuration: { period: 'day', count: 14 },
  }),
);
/** Billed for the time it was out from the agreed start on, for at least the
 * price of five days. */
export const USE_LEAST_STEPS = ruled(
  still,
  timePrice(otherRule('end', 'actualEnd', 'agreedStart'), {
    minimumDuration: { period: 'day', count: 5 },
  }),
);
/** Billed for every seven days in advance. */
const sevenDays = otherRule('days7', 'actualEnd');
export const AHEAD_STEPS = ruled(still, {
  ...sevenDays,
  draft: (authored) => {
    const drafted = sevenDays.draft(authored) as unknown as {
      patches: { kind: string }[];
    };
    return {
      ...drafted,
      patches: drafted.patches.map((patch) =>
        patch.kind === 'bindRatePlan'
          ? { ...patch, timing: { hire_rate: { when: 'advance' } } }
          : patch,
      ),
    };
  },
});
/** Charged until the agreed end; only the people in one role report a loss. */
export const DESK = 'Loss desk';
export const deskKey = (authored: unknown): string =>
  (
    authored as { staffRoles: { roleKey: string; label: string }[] }
  ).staffRoles.find(({ label }) => label === DESK)!.roleKey;
export const PLAIN_STEPS = [
  ...ruled(still, atLeastFiveDays(otherRule('end', 'agreedEnd'))).filter(
    (step) => step !== lossReported,
  ),
  role({ name: DESK, permissions: ['legal_entity read', 'party read'] }),
  {
    ...lossReported,
    draft: (authored) => ({
      ...(lossReported.draft(authored) as object),
      who: deskKey(authored),
    }),
  } satisfies Step,
];
function withoutOutAt(step: Step): Step {
  return {
    ...step,
    draft: (authored) => {
      const drafted = step.draft(authored) as { patches: { label?: string }[] };
      return {
        ...drafted,
        patches: drafted.patches.filter(({ label }) => label !== 'Out at'),
      };
    },
  };
}
export const op = (local: string) => `${N}operation.${local}`;
