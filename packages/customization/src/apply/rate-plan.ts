/**
 * Customize patch application, rate-plan (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, list, refusal } from './shared.js';

export function addRatePlanVersion(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addRatePlanVersion' }>,
): Outcome | null {
  const plans =
    authored.billingPlans === undefined ? [] : list(authored, 'billingPlans');
  const plan = patch.ratePlan;
  if (plans.some((p) => p.id === plan.id && p.version === plan.version))
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `Rate plan ${plan.id} version ${plan.version} already exists.`,
    );
  authored.billingPlans = [...plans, plan];
  return null;
}
