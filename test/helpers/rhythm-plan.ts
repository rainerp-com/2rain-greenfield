/**
 * RHYTHM-CUSTOMER-1: a price rule whose rhythm the record or its customer may
 * say, bound as a design binds it. A test case only (rule 17).
 */
import type {
  RhythmFields,
  RhythmSay,
} from '../../packages/canonical-model/src/billing-rhythm.js';
import {
  BillingPlanSchema,
  withRhythm,
  type AuthoredBillingPlan,
} from '../../packages/canonical-model/src/billing.js';
import { SERVICE_USE_PROTOCOL } from '../../packages/canonical-model/src/service-evidence.js';
import { pricePlan } from '../../packages/customization/src/index.js';

const asked = (name: string, ahead: boolean): RhythmFields => ({
  name,
  entityId: name,
  daysFieldId: `${name}.days`,
  dayFieldId: `${name}.day`,
  doneFieldId: `${name}.done`,
  ...(ahead && { aheadFieldId: `${name}.ahead` }),
});
export function followingPlan(
  schedule: 'days28Reached' | 'days28' | 'calendarMonth' | 'end' = 'days28',
  { ahead = false, more = {} as object } = {},
): AuthoredBillingPlan {
  const plan = pricePlan({
    name: 'Time rates',
    unit: 'day',
    also: ['week', 'fourWeek'],
    schedule,
    currency: 'CAD',
  });
  return BillingPlanSchema.parse({
    ...plan,
    bindings: {
      quoteQueryId: 'quote',
      evidenceQueryId: 'source',
      agreedInterval: {
        customerFieldId: 'customer',
        currencyFieldId: 'currency',
        startFieldId: 'start',
        endFieldId: 'end',
        zone: 'America/Denver',
      },
      arrearsSource: {
        kind: 'evidenceQuery',
        queryId: 'usage',
        protocol: SERVICE_USE_PROTOCOL,
        subjectId: 'slot',
        earlyReturn: { bill: 'actualEnd' },
      },
      publishOperationId: 'publish',
      overrideOperationId: 'override',
      assignmentOperationId: 'assign',
      termsQueryId: 'terms',
      termsFieldId: 'termsField',
      rhythm: {
        records: [asked('Hire', ahead)],
        customer: asked('Customer', ahead),
      },
    },
    ...more,
  });
}
export const answered = (
  plan: AuthoredBillingPlan,
  answer: RhythmSay | null,
) => (answer ? withRhythm(plan, answer) : plan);
