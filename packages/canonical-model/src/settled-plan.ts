/**
 * CHARGE-FAST-1: rate plans that can never change again, each with what was
 * worked out of it. A page of charges rates one plan for every record, several
 * times each; its compilation and its fingerprint depend on nothing but the
 * plan. Only a plan frozen through and through is kept, by itself and not by
 * its ID: another release's plan is another object.
 */
import type { BillingPlan } from './billing.js';

export interface CompiledRatePlan {
  readonly plan: BillingPlan;
  readonly digest: string;
}
interface WorkedOut {
  compiled?: CompiledRatePlan;
  pricing?: string;
}
const settled = new WeakMap<object, WorkedOut>();

function freezeAll(value: unknown): void {
  if (typeof value !== 'object' || value === null) return;
  Object.freeze(value);
  Object.values(value).forEach(freezeAll);
}

/** From now on this plan never changes, so what comes of it may be kept. */
export function settledPlan<T extends object>(plan: T): T {
  if (!settled.has(plan)) {
    freezeAll(plan);
    settled.set(plan, {});
  }
  return plan;
}

/** What is kept of a settled plan; nothing of one that may still change. */
export const workedOutOf = (plan: unknown): WorkedOut | undefined =>
  typeof plan === 'object' && plan !== null ? settled.get(plan) : undefined;
