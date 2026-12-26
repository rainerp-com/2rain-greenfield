/**
 * CREDIT-FREES-1: orders billed by the day, whose price rule goes live again as
 * a newer version, or on the lines of the order. Drafts only, by the functions
 * of Customize's forms. Orders are a test case only (rule 17).
 */
import {
  draftPriceRule,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import type { PriceRuleChoice } from '../../packages/customization/src/booked-record-draft.js';
import { entity, field, relation, ZONE, type Json } from './proof-names.js';
import { AHEAD_STEPS, INVOICE, ORDER, UNIT } from './several-units-steps.js';
import { set, type Step } from './three-in-one-setup.js';

export { INVOICE, ORDER, UNIT };
export const CREDIT = 'custom_order_credit';
export const RULE = 'Daily rate';

const choice = (
  type: string,
  invoice: PriceRuleChoice['invoice'],
): PriceRuleChoice => ({
  record: entity(type),
  name: RULE,
  unit: 'day',
  schedule: 'end',
  currency: 'CAD',
  customer: relation(`${ORDER}_customer`),
  currencyField: field(`${ORDER}_currency`),
  start: field(type === UNIT ? `${UNIT}_starts_at` : `${ORDER}_from`),
  end: field(type === UNIT ? `${UNIT}_ends_at` : `${ORDER}_until`),
  zone: ZONE,
  invoice,
});
const members = (change: CustomizationPatch) =>
  (change as { patches: readonly Json[] }).patches;
const own = (name: string) => AHEAD_STEPS.find((step) => step.name === name)!;

export const ORDER_STEPS: readonly Step[] = [
  own('Orders, with a line for each unit'),
  own('The order has dates of its own'),
  own('Each unit has its own dates'),
  {
    name: 'An invoice',
    draft: (authored) =>
      set(
        members(
          draftPriceRule(
            authored,
            choice(ORDER, { newLabel: 'Order invoice', prefix: 'OI' }),
          ),
        ).filter(
          ({ kind }) =>
            !['addRatePlanVersion', 'bindRatePlan'].includes(`${kind}`),
        ),
      ),
  },
  own('A credit note that takes invoice lines back'),
];

/** A price on the other type that only quotes: every change below then stores
 * the same fields, as a rolled back one must. */
const quoteOnly = (authored: Json, type: string) =>
  members(
    draftPriceRule(authored, {
      ...choice(type, { target: entity(INVOICE) }),
      unit: 'atStart',
    }),
  ).map((member) => {
    const id = 'Only quoted';
    if (member.kind === 'addRatePlanVersion')
      return { ...member, ratePlan: { ...(member.ratePlan as Json), id } };
    const { drafts, ...bind } = member;
    void drafts;
    return { ...bind, plan: { id, version: '1' } };
  });

/** The rule of this type in this version: its part for the days has this name,
 * and `fee` is a second part, charged once a week. */
export const rule = (
  type: string,
  version: string,
  part: string,
  fee = false,
): Step => ({
  name: `${RULE} of ${type}, version ${version}`,
  draft: (authored) =>
    set([
      ...members(
        draftPriceRule(authored, choice(type, { target: entity(INVOICE) })),
      ).map((member) => {
        if (member.kind === 'bindRatePlan')
          return { ...member, plan: { id: RULE, version } };
        if (member.kind !== 'addRatePlanVersion') return member;
        const plan = member.ratePlan as {
          readonly components: readonly Json[];
          readonly slots: readonly Json[];
        };
        return {
          ...member,
          ratePlan: {
            ...plan,
            version,
            slots: [
              ...plan.slots,
              ...(fee ? [{ ...plan.slots[0], id: 'desk' }] : []),
            ],
            components: [
              { ...plan.components[0], id: part },
              ...(fee
                ? [
                    {
                      id: 'desk',
                      kind: 'fixed',
                      base: 'enrollment',
                      stage: 'afterCapBeforeTax',
                      taxClassification: 'standard',
                      amount: 'desk',
                      occurrence: {
                        kind: 'recurring',
                        cadence: { kind: 'fixedDays', days: 7 },
                        feeProration: 'none',
                      },
                    },
                  ]
                : []),
            ],
          },
        };
      }),
      ...quoteOnly(authored, type === UNIT ? ORDER : UNIT),
    ]),
});
