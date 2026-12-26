/**
 * CREDIT-AHEAD-1: 28 days billed ahead at the cheapest of a day, a week and a
 * 28-day price, with a percentage beside it. `keeps`: the same rule keeping
 * the paid period, as before the packet.
 */
import { SERVICE_USE_PROTOCOL } from '../../packages/canonical-model/src/service-evidence.js';
import type { AuthoredBillingPlan } from '../../packages/canonical-model/src/billing.js';
import type { HireRule } from './hire-design.js';

export const AHEAD_PLAN = 'Ahead rates';
export const AHEAD_RATES = {
  day: '100',
  week: '400',
  fourWeek: '1000',
  waiver: '12',
};
export function aheadPlan({
  keeps,
  minimumDays,
  bound = true,
  version = '1',
  parts = ['time', 'waiver'],
}: {
  readonly keeps?: true | undefined;
  readonly minimumDays?: number | undefined;
  /** Unbound it bills in arrears, until a binding says otherwise. */
  readonly bound?: boolean;
  readonly version?: string | undefined;
  /** What the version calls its time and its percentage. */
  readonly parts?: readonly [time: string, waiver: string] | undefined;
}): AuthoredBillingPlan {
  return {
    schemaVersion: 'v6',
    id: AHEAD_PLAN,
    version,
    currency: 'CAD',
    serviceUnit: 'each',
    schedule: { kind: 'fixedDays', days: 28 },
    pricingWindow: 'serviceTerm',
    ...(bound && {
      bindings: {
        quoteQueryId: 'quote',
        evidenceQueryId: 'source',
        agreedInterval: {
          customerFieldId: 'customer',
          currencyFieldId: 'currency',
          startFieldId: 'start',
          endFieldId: 'end',
          zone: 'America/Edmonton',
        },
        arrearsSource: {
          kind: 'evidenceQuery' as const,
          queryId: 'usage',
          protocol: SERVICE_USE_PROTOCOL,
          subjectId: 'slot',
          earlyReturn: { bill: 'actualEnd' as const },
        },
        publishOperationId: 'publish',
        overrideOperationId: 'override',
        assignmentOperationId: 'assign',
        termsQueryId: 'terms',
        termsFieldId: 'termsField',
      },
    }),
    slots: [
      ...(['day', 'week', 'fourWeek'] as const).map((id) => ({
        id,
        kind: 'money' as const,
        currency: 'CAD' as const,
        scale: 2,
      })),
      { id: 'waiver', kind: 'percentage', scale: 2 },
    ],
    components: [
      {
        id: parts[0],
        taxClassification: 'time',
        kind: 'time',
        base: 'serviceInterval',
        stage: 'beforeMinimum',
        rates: { day: 'day', week: 'week', fourWeek: 'fourWeek' },
        partialTime: 'wholeStarted',
        ...(minimumDays && {
          minimumDuration: { period: 'day' as const, count: minimumDays },
          minimumScope: 'perEnrollment' as const,
        }),
        // A percentage asks every rule for its timing; a binding then sets it.
        timing: bound
          ? {
              when: 'advance',
              earlyEnd: keeps ? 'keepPaidPeriod' : 'prorateAndRefund',
            }
          : { when: 'arrears' },
      },
      {
        id: parts[1],
        taxClassification: 'waiver',
        kind: 'percentage',
        stage: 'afterCapBeforeTax',
        rate: 'waiver',
        base: { componentId: parts[0], stage: 'net' },
      },
    ],
  };
}
/** Its price rule only brings the invoice type. */
export const BRINGS_INVOICE = {
  local: 'custom_loans',
  label: 'Loans',
  tools: 'Saws',
  schedule: 'end',
  rule: 'Loan rates',
  units: ['day'],
  prices: ['100'],
} as const satisfies HireRule;
export const AHEAD = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'days28',
  rule: AHEAD_PLAN,
  units: ['day', 'week', 'fourWeek'],
  prices: [],
  ahead: {},
} as const satisfies HireRule;
