/**
 * PROOF-1, SCENARIOS-HIRE.md: the hires of `proof-hire-price` as drafts, by
 * the functions of Customize's forms. No database.
 */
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
import { N, ZONE, entity, field, relation, type Json } from './proof-names.js';
import type { Step } from './three-in-one-setup.js';

export const INVOICE = 'custom_hire_invoice';
export const PUMP = 'custom_pumps';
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
  /** Week and 28 days, a part week by its started days, one week at least. */
  parts: {
    slots: [money('week'), money('fourWeek'), money('least')],
    components: [
      time({
        rates: { week: 'week', fourWeek: 'fourWeek' },
        combination: { rule: 'ladder', capAtNextTier: false },
        partial: { week: 'prorate' },
        partialBy: 'startedDays',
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
    pricingWindow: 'calendarMonth',
    schedule: CALENDAR,
    slots: [money('month')],
    components: [
      time({
        rates: { month: 'month' },
        partial: { month: 'prorate' },
        partialBy: 'startedDays',
      }),
    ],
  },
  /** The same two as rules were approved before 25 December 2026: a part by
   * the time used, a month from the day it began. */
  partsBefore: {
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
  monthTimeBefore: {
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
