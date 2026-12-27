/**
 * LOST-UNIT-1B: the three-in-one company whose rental orders can report the
 * fleet unit lost, and take that back. Every change is one the Customize form
 * drafts; no code knows these words. The unit gets a replacement price and a
 * stage Lost; the order gets the day, a table of what was lost that takes stock
 * at cost and is billed, and two actions with their steps.
 */
import assert from 'node:assert/strict';

import {
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookingSlot,
  draftLineBilling,
  draftPriceRule,
  draftSlotExchange,
  slotExchangeTargets,
  draftSlotLosses,
  lineBillingKey,
  lineBillingTargets,
  slotLossesTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  draftLinkedStep,
  draftIssueDate,
  linkedStepTargets,
  listedSteps,
} from '../../packages/customization/src/linked-step.js';
import { documentTaxLineMakers } from '../../packages/customization/src/apply/document-tax.js';
import {
  bookingRuleTargets,
  draftResourceStatusChange,
} from '../../packages/customization/src/booking-rules.js';
import {
  composeSteps,
  entity,
  field,
  link,
  relation,
  set,
  STEPS,
  TYPES,
  type Step,
} from './three-in-one-setup.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
export const LOSSES = `${TYPES.rental}_lines`;
export const LOST_SLOT = `${NS}:slot.${TYPES.rental}_unit`;
const order = entity(TYPES.rental);
const unit = entity(TYPES.unit);

/** One step of an action, chosen from the form's own list by its words. */
export const doesOn =
  (type: string) =>
  (
    action: string,
    what: string,
    more: Row = {},
    /** The step whose record it posts, where several make one. */
    of?: string,
  ): Step => ({
    name: `${action}: ${what}`,
    draft: (authored) => {
      const targets = linkedStepTargets(authored);
      const target = targets.find((one) => one.entityId === type);
      assert.ok(target, 'the record takes steps');
      const found = listedSteps(target).filter(
        (one) =>
          (one.operationLabel === what || one.words === what) &&
          (!one.onlyAfter || one.onlyAfter.includes(action)) &&
          (!of || one.makerLabel === of),
      );
      assert.equal(
        found.length,
        1,
        `${what}; offered: ${listedSteps(target)
          .map((one) => one.words ?? one.operationLabel)
          .join(' | ')}`,
      );
      const step = found[0]!;
      const drafted = draftLinkedStep(targets, {
        kind: 'addLinkedStep',
        entity: type,
        action,
        ...(step.link ? { link: step.link } : {}),
        operation: step.operation,
        ...(step.madeBy ? { madeBy: step.madeBy } : {}),
        ...(step.press ? { press: step.press } : {}),
        ...more,
      });
      const dated = draftIssueDate(targets, drafted);
      return dated ? set([dated, drafted]) : drafted;
    },
  });

export const does = doesOn(order);

export const lossSetup: readonly Step[] = [
  {
    name: 'A unit has a replacement price and can be lost',
    draft: () =>
      set([
        {
          kind: 'addField',
          entity: unit,
          field: {
            label: 'Replacement price',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
          },
        },
        {
          kind: 'extendLifecycle',
          entity: unit,
          states: [{ label: 'Lost', role: 'blocked' }],
          transitions: [
            { label: 'Write off', from: 'Available', to: 'Lost' },
            { label: 'Found', from: 'Lost', to: 'Available' },
          ],
        },
      ]),
  },
  {
    name: 'A lost unit cannot be booked',
    draft: (authored) => {
      const offers = bookingRuleTargets(authored as never);
      const block = offers.blocks.find((one) => one.resourceEntity === unit)!;
      return set(
        draftResourceStatusChange(
          offers,
          unit,
          {
            fieldId: block.current!.predicate!.fieldId,
            values: [
              `${NS}:state.${TYPES.unit}_in_repair`,
              `${NS}:state.${TYPES.unit}_lost`,
            ],
          },
          [],
        ) as unknown as readonly unknown[],
      );
    },
  },
  {
    name: 'The order says when it was lost and what',
    draft: () =>
      set([
        {
          kind: 'addField',
          entity: order,
          field: { label: 'Lost on', type: 'date' },
        },
        {
          kind: 'addLineTable',
          entity: order,
          label: 'Losses',
          fields: [
            { label: 'What', type: 'text', required: true },
            {
              label: 'Quantity',
              type: 'exactDecimal',
              precision: 20,
              scale: 2,
              required: true,
            },
            { label: 'Unit', type: 'text', required: true },
            {
              label: 'Charge',
              type: 'money',
              currency: { kind: 'stored', fieldLabel: 'Currency' },
              required: true,
            },
          ],
        },
        link(entity(LOSSES), 'Product', entity('item'), false),
        link(entity(LOSSES), 'Location', entity('location'), false),
      ]),
  },
  {
    name: 'What a role books can be reported lost',
    draft: (authored) =>
      draftSlotLosses(slotLossesTargets(authored), {
        action: 'allowLosses',
        slotId: LOST_SLOT,
      }),
  },
  {
    name: 'Report lost, and back',
    draft: (authored) => {
      const back = (authored.operations as Row[]).find(
        (op) =>
          op.operationId === `${NS}:operation.${TYPES.rental}_unit_return`,
      )!;
      const right = (back.permission as Row).targetId;
      return {
        kind: 'extendLifecycle',
        entity: order,
        states: [{ label: 'Lost', role: 'attention' }],
        transitions: [
          {
            label: 'Report lost',
            from: 'Agreed',
            to: 'Lost',
            asks: [field(`${TYPES.rental}_lost_on`)],
            right,
          },
          { label: 'Undo report lost', from: 'Lost', to: 'Agreed', right },
        ],
      };
    },
  },
  {
    name: 'Losses leave stock at cost',
    draft: () => ({
      kind: 'declareLineStock',
      schemaVersion: 'v6',
      recordType: order,
      lines: relation(`${LOSSES}_parent`),
      item: relation(`${LOSSES}_product`),
      quantity: field(`${LOSSES}_quantity`),
      unit: field(`${LOSSES}_unit`),
      location: { on: 'line', link: relation(`${LOSSES}_location`) },
      take: {
        when: 'button',
        inStates: [
          `${NS}:state.${TYPES.rental}_lost`,
          `${NS}:state.${TYPES.rental}_agreed`,
        ],
      },
      costing: 'withCost',
    }),
  },
  {
    name: 'Losses are billed onto the customer invoice',
    draft: (authored) => {
      const offers = lineBillingTargets(authored).filter(
        (t) => t.source === order && t.document === entity(TYPES.invoice),
      );
      assert.equal(offers.length, 1, 'one way to bill a loss');
      return draftLineBilling(offers, lineBillingKey(offers[0]!), 'Bill losses')
        .member;
    },
  },
];
const ADD_LOSS = 'Add a line to Losses, charged at Replacement price';
export const reportLost: readonly Step[] = [
  does('Report lost', 'End the booking: the Fleet units is lost, on Lost on'),
  does('Report lost', 'Write off on the booked Fleet units'),
  does('Report lost', ADD_LOSS),
  does('Report lost', 'Take losses from stock', { whenNothing: 'goOn' }),
  does('Report lost', 'Take from stock'),
  does('Report lost', 'Generate charges', { whenNothing: 'goOn' }),
  does('Report lost', 'Bill losses', { whenNothing: 'goOn' }),
  does('Report lost', 'Issue', {}, 'Bill losses'),
  does('Undo report lost', 'Take back Report lost'),
];
/** The approver roles and the roles of other trades are not what this is about. */
export const LOST_BASE: readonly Step[] = STEPS.filter(
  ({ name }) =>
    !name.startsWith('Staff role') &&
    !name.startsWith('The named role') &&
    !['Billing rates per person', 'Jobs bill their clocked time'].includes(
      name,
    ),
);
export const LOST_STEPS: readonly Step[] = [
  ...LOST_BASE,
  ...lossSetup,
  ...reportLost,
];
const weekly = {
  record: order,
  name: 'Time rates',
  unit: 'day',
  also: ['week'],
  schedule: 'days7',
  currency: 'CAD',
  customer: relation(`${TYPES.rental}_customer`),
  currencyField: field(`${TYPES.rental}_currency`),
  start: field(`${TYPES.rental}_starts_at`),
  end: field(`${TYPES.rental}_ends_at`),
  zone: 'America/Edmonton',
  invoice: { target: entity(TYPES.invoice) },
} as const;
/** And at least fourteen days of it, whenever it comes back. */
const atLeast = (patch: CustomizationPatch): CustomizationPatch => {
  const rule = structuredClone(patch) as unknown as Row;
  const bind = (rule.patches as Row[]).find((p) => p.kind === 'bindRatePlan')!;
  const { earlyReturn } = bind.source as { earlyReturn: Row };
  earlyReturn.minimumTerm = { period: 'day', count: 14 };
  return rule as unknown as CustomizationPatch;
};
/**
 * The same company where hand-overs move no stock, the time is billed every
 * seven days and charged until the agreed end and for fourteen days at least,
 * and a unit can be exchanged.
 */
export const LOST_BARE_STEPS: readonly Step[] = LOST_STEPS.flatMap(
  (step): readonly Step[] => {
    if (step.name === 'Hand over and Return move the unit in stock') return [];
    if (step.name === 'Time rates')
      return [
        {
          name: step.name,
          draft: (authored) =>
            atLeast(
              draftPriceRule(authored, {
                ...weekly,
                slot: LOST_SLOT,
                early: 'agreedEnd',
              }),
            ),
        },
      ];
    if (step.name === 'What a role books can be reported lost')
      return [
        {
          name: 'A unit can be exchanged',
          draft: (authored) =>
            draftSlotExchange(slotExchangeTargets(authored), {
              action: 'allowExchange',
              slotId: LOST_SLOT,
            }),
        },
        step,
      ];
    if (step.name.endsWith(ADD_LOSS))
      return [does('Report lost', `${ADD_LOSS}, in stock at Kept at`)];
    return [step];
  },
);
/** As that one, billed by the order's own dates, and an order may book a spare
 * unit beside the first. */
export const LOST_DATES_STEPS: readonly Step[] = [
  ...LOST_BARE_STEPS.map((step) =>
    step.name === 'Time rates'
      ? {
          name: step.name,
          draft: (authored: Parameters<Step['draft']>[0]) =>
            draftPriceRule(authored, { ...weekly, also: [] }),
        }
      : step,
  ),
  {
    name: 'A rental order may book a spare unit',
    draft: (authored) =>
      draftBookingSlot(
        bookableResourceTargets(authored as never),
        bookingOwnerTargets(authored as never),
        {
          kind: 'declareBookingSlot',
          bookingSlot: {
            action: 'declare',
            ownerEntityId: order,
            resourceEntityId: unit,
            role: 'spare',
            roleLabel: 'Spare unit',
            fulfilment: 'tracked',
            maxBackdateDays: 31,
          },
        },
      ),
  },
  // LOST-UNIT-2: one that nobody hands over, as an operator or a place is.
  {
    name: 'A rental order may plan a helper',
    draft: (authored) =>
      draftBookingSlot(
        bookableResourceTargets(authored as never),
        bookingOwnerTargets(authored as never),
        {
          kind: 'declareBookingSlot',
          bookingSlot: {
            action: 'declare',
            ownerEntityId: order,
            resourceEntityId: unit,
            role: 'helper',
            roleLabel: 'Helper',
            fulfilment: 'scheduled',
          },
        },
      ),
  },
  // LOST-UNIT-2: a shorter action of the owner's: no rent is billed by it.
  {
    name: 'Bill the loss alone',
    draft: (authored) => {
      const back = (authored.operations as Row[]).find(
        (op) =>
          op.operationId === `${NS}:operation.${TYPES.rental}_unit_return`,
      )!;
      return {
        kind: 'extendLifecycle',
        entity: order,
        states: [],
        transitions: [
          {
            label: 'Bill the loss alone',
            from: 'Agreed',
            to: 'Lost',
            asks: [field(`${TYPES.rental}_lost_on`)],
            right: (back.permission as Row).targetId,
          },
        ],
      };
    },
  },
  does(
    'Bill the loss alone',
    'End the booking: the Fleet units is lost, on Lost on',
  ),
  does('Bill the loss alone', `${ADD_LOSS}, in stock at Kept at`),
  does('Bill the loss alone', 'Bill losses', { whenNothing: 'goOn' }),
  does('Bill the loss alone', 'Issue', {}, 'Bill losses'),
];
/** As the bare one, with a rent of 900.00 for thirty days, billed in advance by
 * the hand-over; one that comes back keeps the time that was paid. */
export const LOST_AHEAD_STEPS: readonly Step[] = LOST_BARE_STEPS.map((step) =>
  step.name === 'Time rates'
    ? {
        name: step.name,
        draft: (authored: Parameters<Step['draft']>[0]) => {
          const rule = structuredClone(
            draftPriceRule(authored, {
              ...weekly,
              name: 'Rent ahead',
              unit: 'atStart',
              also: [],
              schedule: 'end',
              slot: LOST_SLOT,
              early: 'actualEnd',
            }),
          ) as unknown as { patches: Row[] };
          const part = (kind: string) =>
            rule.patches.find((one) => one.kind === kind)!;
          const ratePlan = part('addRatePlanVersion').ratePlan as {
            schedule: Row;
            components: Row[];
          };
          const thirty = { kind: 'fixedDays', days: 30 };
          ratePlan.schedule = thirty;
          const [rent] = ratePlan.components;
          rent!.occurrence = {
            kind: 'recurring',
            cadence: thirty,
            fixedFeeDuringPause: 'continue',
          };
          part('bindRatePlan').timing = {
            [String(rent!.id)]: { when: 'advance', earlyEnd: 'keepPaidPeriod' },
          };
          return rule as unknown as CustomizationPatch;
        },
      }
    : step,
);
/** LOST-UNIT-2: as the first one, where whoever reports a loss, or takes the
 * report back, also says why, and the order's page lists its changes. */
export const LOST_TOLD_STEPS: readonly Step[] = LOST_STEPS.flatMap((step) => {
  if (step.name !== 'Report lost, and back') return [step];
  return [
    {
      name: 'The order says why, and its page lists what changed',
      draft: () =>
        set([
          {
            kind: 'addField',
            entity: order,
            field: { label: 'Why', type: 'text' },
          },
          {
            kind: 'declareChangeHistory',
            entity: order,
            show: true,
          },
        ]),
    },
    {
      name: step.name,
      draft: (authored: Parameters<Step['draft']>[0]) => {
        const action = structuredClone(step.draft(authored)) as {
          transitions: { asks?: string[] }[];
        };
        for (const one of action.transitions)
          one.asks = [...(one.asks ?? []), field(`${TYPES.rental}_why`)];
        return action;
      },
    },
  ];
});
/** LOST-UNIT-2: as the first one, with sales tax on the invoice. The company's
 * own rules name the code of rent, of a delivery and of what is replaced. The
 * order says the place. Every code is invented. */
export const LOST_TAXED_STEPS: readonly Step[] = [
  ...LOST_STEPS.slice(0, LOST_BASE.length + lossSetup.length),
  {
    name: 'An order says where it is used',
    draft: () => ({
      kind: 'addField',
      entity: order,
      field: { label: 'Used at', type: 'text' },
    }),
  },
  {
    name: 'Sales tax on customer invoices and credit notes',
    draft: (authored) => {
      const makers = documentTaxLineMakers(authored, entity(TYPES.invoice));
      const of = (words: RegExp) => {
        const [found, ...more] = makers.filter(({ label }) =>
          words.test(label),
        );
        assert.ok(
          found && !more.length,
          `${String(words)}: ${makers.map(({ label }) => label).join(' | ')}`,
        );
        return found.maker;
      };
      return set([
        {
          kind: 'declareDocumentTax',
          schemaVersion: 'v6',
          entity: entity(TYPES.invoice),
          rules: {
            places: [
              { entity: order, field: field(`${TYPES.rental}_used_at`) },
            ],
          },
          lineCodes: [
            { maker: of(/Time rates/u), kind: 'Rent' },
            { maker: of(/Delivery/u), kind: 'Delivery' },
            { maker: of(/Bill losses/u), kind: 'Replacement' },
          ],
        },
        {
          kind: 'declareDocumentTax',
          schemaVersion: 'v6',
          entity: entity(TYPES.credit),
        },
      ]);
    },
  },
  ...reportLost,
];
export const composeLost = (steps = LOST_STEPS) => composeSteps(steps);
export type { CustomizationPatch };
