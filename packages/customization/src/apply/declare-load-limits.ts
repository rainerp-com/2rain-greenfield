import {
  MAX_PLAN_CARRIERS,
  MAX_PLAN_LIMITS,
  MOST_ASIDE_MINUTES,
  placePlanProblem,
  placePlansOf,
  type PlacePlan,
  type PlanNumber,
} from '../../../canonical-model/src/place-plan.js';
import { canonicalize } from '../../../canonical-model/src/canonicalize.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, list, refusal } from './shared.js';

type Patch = Extract<SingleCustomizationPatch, { kind: 'declareLoadLimits' }>;
const numberOf = (key: string): PlanNumber => {
  const ids = key.split(' ');
  return { path: ids.slice(0, -1), fieldId: ids.at(-1)! };
};
const same = (a: string, b: string) =>
  a.trim().toLocaleLowerCase('en') === b.trim().toLocaleLowerCase('en');

/** The choice an option belongs to, or null. */
const choiceOf = (authored: Json, entityId: string, optionId: string) =>
  list(authored, 'fields').find(
    (one) =>
      one.lifecycle !== 'retired' &&
      (one.entity as Json | undefined)?.targetId === entityId &&
      (((one.fieldType as Json | undefined)?.options ?? []) as Json[]).some(
        (option) => option.optionId === optionId,
      ),
  )?.fieldId as string | undefined;

/**
 * ROUTES-3A: one thing about what fits on a place plan: what brings and
 * collects, what a load stands on, or a limit; or one of them taken off. It
 * writes no permission, action, stored value or booking.
 */
export function applyLoadLimits(authored: Json, patch: Patch): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_LOAD_LIMITS_INVALID', sentence);
  const all = placePlansOf(authored);
  const plan = all.find((one) => one.entityId === patch.entity);
  if (!plan)
    return refuse(
      `Say first how the work is gone to: “Work plan: the work is at a place” (${patch.entity}).`,
    );
  const next = said(authored, plan, patch);
  if (typeof next === 'string') return refuse(next);
  if (canonicalize(next) === canonicalize(plan))
    return refuse('It says exactly that already.');
  authored.placePlans = all.map((one) => (one === plan ? next : one)) as never;
  const problem = placePlanProblem(authored);
  return problem ? refuse(problem.message) : null;
}

/** The plan with it, or why not, in words. */
function said(
  authored: Json,
  plan: PlacePlan,
  patch: Patch,
): PlacePlan | string {
  if (patch.say === 'does') {
    if (patch.remove) {
      if (!plan.does) return 'Nothing is said about it to take off.';
      if (plan.carriers.length) return 'Take off first what a load stands on.';
      const without = { ...plan };
      delete without.does;
      return without;
    }
    const [brings, collects, reloads] = [
      patch.brings ?? [],
      patch.collects ?? [],
      patch.reloads ?? [],
    ];
    const options = [...brings, ...collects, ...reloads];
    const fields = new Set(
      options.map((one) => choiceOf(authored, plan.entityId, one)),
    );
    const [fieldId] = fields;
    if (fields.size !== 1 || !fieldId || !(brings.length + collects.length))
      return 'Tick options of one choice, with at least one that brings or collects.';
    return { ...plan, does: { fieldId, brings, collects, reloads } };
  }
  if (patch.say === 'carrier') {
    const { carrier: relationId } = patch;
    if (!relationId) return 'Choose what the load stands on.';
    const at = plan.carriers.findIndex((one) => one.relationId === relationId);
    if (patch.remove) {
      if (at < 0) return 'Nothing is said about it to take off.';
      const over = plan.limits.find((one) => one.over.includes(relationId));
      if (over)
        return `The limit “${over.label}” is over it. Change or take off that limit first.`;
      return {
        ...plan,
        carriers: plan.carriers.filter((one) => one.relationId !== relationId),
      };
    }
    if (!patch.reach) return 'Say how what stands there is reached.';
    if (Number(patch.aside ?? 0) > MOST_ASIDE_MINUTES)
      return `Type ${String(MOST_ASIDE_MINUTES)} minutes at most.`;
    if (at < 0 && plan.carriers.length >= MAX_PLAN_CARRIERS)
      return `A plan has ${String(MAX_PLAN_CARRIERS)} of them at most.`;
    const option = patch.when && choiceOf(authored, plan.entityId, patch.when);
    const one: PlacePlan['carriers'][number] = {
      relationId,
      ...(patch.when && {
        when: option
          ? { fieldId: option, optionId: patch.when }
          : { fieldId: patch.when },
      }),
      reach: patch.reach,
      ...(patch.aside !== undefined && { asideMinutes: Number(patch.aside) }),
    };
    return {
      ...plan,
      carriers: at < 0 ? [...plan.carriers, one] : plan.carriers.with(at, one),
    };
  }
  const label = patch.limit?.trim();
  if (!label) return 'Give the limit a name.';
  const at = plan.limits.findIndex((one) => same(one.label, label));
  if (patch.remove)
    return at < 0
      ? `There is no limit “${label}” to take off.`
      : { ...plan, limits: plan.limits.filter((_, n) => n !== at) };
  if (!patch.amount?.length || !patch.over?.length || !patch.most?.length)
    return 'Choose how much one takes, over what it stands on, and where the most is filled in.';
  if (at < 0 && plan.limits.length >= MAX_PLAN_LIMITS)
    return `A plan has ${String(MAX_PLAN_LIMITS)} limits at most.`;
  const one: PlacePlan['limits'][number] = {
    label,
    kind: patch.each === 'piece' ? 'piece' : 'sum',
    amount: patch.amount.map(numberOf),
    over: patch.over,
    counts: (patch.counts ?? []).map(numberOf),
    most: patch.most.map(numberOf),
    passing: patch.passing ?? 'refuse',
    ungiven: patch.ungiven ?? 'refuse',
  };
  return {
    ...plan,
    limits: at < 0 ? [...plan.limits, one] : plan.limits.with(at, one),
  };
}
