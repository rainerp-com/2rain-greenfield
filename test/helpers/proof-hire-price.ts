/**
 * PROOF-1, SCENARIOS-HIRE.md: hires with one price rule each, as the price
 * scenarios need them. A pump here is a record without stock; stock is in
 * `proof-hire-stock`. Drafts only, by the functions of Customize's forms.
 */
import assert from 'node:assert/strict';

import {
  bookingStatesTargets,
  draftBookedRecord,
  draftBookingStates,
  draftPriceRule,
  draftRatePlanBinding,
  pricePlan,
  ratePlanBindingTargets,
  type PriceRuleChoice,
} from '../../packages/customization/src/index.js';
import {
  DAY,
  N,
  ZONE,
  at,
  entity,
  field,
  relation,
  when,
  type Booked,
  type Json,
  type ProofWorld,
} from './proof-world.js';
import type { Step } from './three-in-one-setup.js';

export const INVOICE = 'custom_hire_invoice';
const PUMP = 'custom_pumps';
export type Plan = Json;
export interface HireType {
  readonly label: string;
  readonly local: string;
  /** The plan's name, which is its rule's. */
  readonly rule: string;
  readonly schedule?: PriceRuleChoice['schedule'];
  /** Another plan than the price form makes, as the rate plan form takes it. */
  readonly plan?: Plan;
}
export const hireType = (
  label: string,
  more: Omit<Partial<HireType>, 'label' | 'local'> = {},
): HireType => ({
  label,
  local: `custom_${label.toLowerCase().replaceAll(' ', '_')}`,
  rule: `${label} rate`,
  ...more,
});

/** The price rule "Hire" of the company, with a schedule of its own. */
export const standardPlan = (rule: string, more: Json = {}): Plan => ({
  ...pricePlan({
    name: rule,
    unit: 'day',
    also: ['week', 'fourWeek'],
    schedule: 'end',
    currency: 'CAD',
  }),
  ...more,
});
const money = (id: string) => ({
  kind: 'money',
  id,
  currency: 'CAD',
  scale: 2,
});
const percent = (id: string) => ({ kind: 'percentage', id, scale: 2 });
const RATES = { day: 'day', week: 'week', fourWeek: 'fourWeek' };
const THREE = [money('day'), money('week'), money('fourWeek')];
const time = (more: Json) => ({
  id: 'rent',
  kind: 'time',
  base: 'serviceInterval',
  stage: 'beforeMinimum',
  taxClassification: 'standard',
  ...more,
});
const arrears = { timing: { when: 'arrears' } };
/** A percentage of the rent, on a line of its own. */
const share = (id: string) => ({
  id,
  kind: 'percentage',
  stage: 'afterCapBeforeTax',
  taxClassification: 'standard',
  rate: id,
  base: { componentId: 'rent', stage: 'net' },
});
/** Billed at each month end of the calendar, cut at midnight. */
export const CALENDAR = { kind: 'calendarMonth', boundaryMinutes: 0 };
/** Plans the price form does not make; the rate plan form takes them. */
export const PLANS = {
  /** Week and 28 days, a part week by the time used, one week at least. */
  parts: {
    slots: [money('week'), money('fourWeek'), money('least')],
    components: [
      time({
        rates: { week: 'week', fourWeek: 'fourWeek' },
        combination: { rule: 'ladder', capAtNextTier: false },
        partial: { week: 'prorate' },
        minimumMoney: 'least',
      }),
    ],
  },
  /** One monthly amount, its first and last month by calendar days. */
  monthly: {
    pricingWindow: undefined,
    schedule: CALENDAR,
    slots: [money('month')],
    components: [
      {
        id: 'rent',
        kind: 'fixed',
        base: 'enrollment',
        stage: 'afterCapBeforeTax',
        taxClassification: 'standard',
        amount: 'month',
        ...arrears,
        occurrence: {
          kind: 'recurring',
          cadence: CALENDAR,
          feeProration: 'activeCoverage',
          fixedFeeDuringPause: 'suspend',
        },
      },
    ],
  },
  /** A monthly TIME price for the days used, billed by calendar month. */
  monthTime: {
    pricingWindow: 'month',
    schedule: CALENDAR,
    slots: [money('month')],
    components: [
      time({ rates: { month: 'month' }, combination: { rule: 'prorate' } }),
    ],
  },
  /** The rent with two percentages of it. */
  shares: {
    slots: [...THREE, percent('protection'), percent('environment')],
    components: [
      time({ rates: RATES, ...arrears }),
      share('protection'),
      share('environment'),
    ],
  },
  /** The rent less a percentage. */
  discount: {
    slots: [...THREE, percent('off')],
    components: [
      time({
        rates: RATES,
        ...arrears,
        discount: { kind: 'percent', rate: 'off', reason: 'Agreed' },
      }),
    ],
  },
} satisfies Record<string, Json>;
/** A hire type priced by one of these plans. */
export const planned = (label: string, plan: Json) =>
  hireType(label, {
    plan: JSON.parse(
      JSON.stringify(standardPlan(`${label} rate`, plan)),
    ) as Plan,
  });
export const STANDARD = { day: '90', week: '330', fourWeek: '840' };

/** A booked record type, booked only while Agreed, and its price rule. */
export function hireSteps(types: readonly HireType[]): Step[] {
  return types.flatMap((type, index): Step[] => {
    const slotId = `${N}slot.${type.local}_pumps`;
    const roles = {
      customer: relation(`${type.local}_customer`),
      currency: field(`${type.local}_currency`),
      start: field(`${type.local}_starts_at`),
      end: field(`${type.local}_ends_at`),
      zone: ZONE,
    };
    return [
      {
        name: type.label,
        draft: (authored) =>
          draftBookedRecord(authored, {
            label: type.label,
            customer: { target: entity('party'), label: 'Customer' },
            booked: index ? { target: entity(PUMP) } : { newLabel: 'Pumps' },
            exchange: true,
          }),
      },
      {
        name: `${type.label}: stages`,
        draft: () => ({
          kind: 'declareLifecycle',
          entity: entity(type.local),
          initial: 'Draft',
          states: [
            { label: 'Draft' },
            { label: 'Agreed', role: 'inProgress' },
            { label: 'Closed', role: 'success' },
            { label: 'Called off', role: 'blocked' },
          ],
          transitions: [
            { label: 'Agree', from: 'Draft', to: 'Agreed' },
            { label: 'Close', from: 'Agreed', to: 'Closed' },
            {
              label: 'Call off',
              from: 'Draft',
              to: 'Called off',
              cancels: true,
            },
          ],
        }),
      },
      {
        name: `${type.label}: booked only while Agreed`,
        draft: (authored) =>
          draftBookingStates(bookingStatesTargets(authored), {
            kind: 'limitBookingStates',
            bookingStates: {
              action: 'limit',
              slotId,
              states: ['Agreed'],
              release: true,
            },
          })[0],
      },
      ...(type.plan
        ? [
            {
              name: `${type.label}: plan`,
              draft: () => ({
                kind: 'addRatePlanVersion',
                schemaVersion: 'v6',
                ratePlan: type.plan,
              }),
            },
            {
              name: `${type.label}: bound`,
              draft: (authored: Json) => {
                const targets = ratePlanBindingTargets(authored);
                const invoice = targets.invoices.find(
                  (i) => i.entityId === entity(INVOICE),
                )!;
                return draftRatePlanBinding(targets, {
                  kind: 'bindRatePlan',
                  plan: { id: type.rule, version: '1' },
                  billedType: entity(type.local),
                  roles,
                  source: {
                    kind: 'bookingPossession',
                    slotId,
                    earlyReturn: { bill: 'actualEnd' },
                  },
                  drafts: {
                    documentType: entity(INVOICE),
                    ...(invoice.lineTexts?.length && {
                      wordsField: invoice.lineTexts[0]!.id,
                    }),
                  },
                });
              },
            },
          ]
        : [
            {
              name: `${type.label}: price rule`,
              draft: (authored: Json) =>
                draftPriceRule(authored, {
                  record: entity(type.local),
                  name: type.rule,
                  unit: 'day',
                  also: ['week', 'fourWeek'],
                  schedule: type.schedule ?? 'end',
                  currency: 'CAD',
                  customer: roles.customer,
                  currencyField: roles.currency,
                  start: roles.start,
                  end: roles.end,
                  zone: ZONE,
                  slot: slotId,
                  early: 'actualEnd',
                  invoice: index
                    ? { target: entity(INVOICE) }
                    : { newLabel: 'Hire invoice', prefix: 'HI' },
                }),
            },
          ]),
    ];
  });
}

/** The wall clock of the company at an instant. */
export const wall = (ms: number) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: ZONE,
    dateStyle: 'short',
    timeStyle: 'short',
  })
    .format(new Date(ms))
    .replace(' ', 'T');
/** A wall-clock time some days (and hours) after another. */
export const later = (civil: string, days: number) =>
  wall(at(civil) + days * DAY);

/** What a price scenario does with one hire. */
export function hires(w: ProofWorld) {
  const pump = (name = 'P-1') => w.create(PUMP, { name });
  const hire = async (
    type: HireType,
    customer: string,
    starts: string,
    ends: string,
    unit?: string,
  ) => {
    const id = await w.create(
      type.local,
      {
        name: `Hire from ${starts}`,
        currency: 'CAD',
        starts_at: when(starts),
        ends_at: when(ends),
      },
      { customer },
    );
    await w.move(type.local, id, 'agree');
    let booking: Booked | undefined;
    const step = async (verb: string, args: Json) => {
      const done = await w.press(
        `${type.local}_pumps_${verb}`,
        await w.onRecord(type.local, id, args),
      );
      booking = done.capabilityResult as unknown as Booked;
    };
    const now = () => ({
      bookingId: booking!.bookingId,
      bookingRevision: booking!.revision,
    });
    return {
      id,
      type,
      book: async () => {
        const resourceId = unit ?? (await pump());
        await w.clock(at(starts) - DAY);
        await step('hold', {
          resourceId,
          quantity: '1',
          interval: { kind: 'time', start: starts, end: ends },
        });
        await step('confirm', now());
      },
      out: async (civil = starts) => {
        await w.clock(civil);
        await step('start', { ...now(), reason: null });
      },
      back: async (civil: string) => {
        await w.clock(civil);
        await step('return', { ...now(), reason: null });
      },
      exchange: async (civil: string, other: string) => {
        await w.clock(civil);
        await step('exchange', {
          ...now(),
          replacementResourceId: other,
          reason: 'It broke',
        });
      },
      generate: () => w.generate(type.local, id),
      amounts: () => w.amounts(id),
      /** The one invoice the last charge stands on. */
      invoice: async () => (await w.charges(id)).at(-1)!.invoice,
      /** Dates and issues that invoice; which one it was. */
      issue: async (day: string) => {
        const invoice = (await w.charges(id)).at(-1)!.invoice;
        assert.equal(await w.issue(INVOICE, invoice, day), 'succeeded');
        return invoice;
      },
      page: () => w.page(type.local, id),
    };
  };
  /** Agreed, booked, out and back, in one go. */
  const whole = async (
    type: HireType,
    customer: string,
    from: string,
    to: string,
    agreed = to,
  ) => {
    const one = await hire(type, customer, from, agreed);
    await one.book();
    await one.out();
    await one.back(to);
    return one;
  };
  /** Prices published from a hire of their own, kept to publish more. */
  const priced = async (
    type: HireType,
    customer: string,
    values: Record<string, string>,
  ) => {
    const holder = await hire(
      type,
      customer,
      '2026-05-01T09:00',
      '2026-05-02T09:00',
    );
    const publish = (
      more: Record<string, string>,
      options?: Parameters<ProofWorld['publish']>[4],
    ) =>
      w.publish(
        type.local,
        holder.id,
        type.rule,
        { ...values, ...more },
        options,
      );
    await publish({});
    return publish;
  };
  const billed = async (
    one: Awaited<ReturnType<typeof hire>>,
    expected: readonly string[],
    message?: string,
  ) => {
    assert.equal(await one.generate(), 'succeeded');
    assert.deepEqual(await one.amounts(), expected, message);
  };
  return { pump, hire, whole, priced, billed };
}
