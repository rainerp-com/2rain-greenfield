import {
  bindOrderedCosts,
  type BoundOrderedCost,
  type OrderedCost,
  orderedCostProblem,
  orderedCostsOf,
} from '../../../canonical-model/src/ordered-cost.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { relationLabels } from '../relation-labels.js';
import { type Json, type Outcome, isTenantId, refusal } from './shared.js';

/**
 * SMALL-GAPS-271: what is ordered for a record counts beside its posted cost
 * until the bill comes. The binder in the canonical model is the authority;
 * naming a link again changes what it says, `remove` takes it off.
 */
export function applyOrderedCost(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareOrderedCost' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_ORDERED_COST_INVALID', sentence);
  if (!isTenantId(patch.entity))
    return refuse(`Choose a record type you built (${patch.entity}).`);
  const declared = orderedCostsOf(authored);
  const others = declared.filter(({ relationId }) => relationId !== patch.link);
  const write = (costs: readonly OrderedCost[]) => {
    if (costs.length) authored.orderedCosts = [...costs];
    else delete authored.orderedCosts;
  };
  if (patch.remove === 'yes') {
    if (others.length === declared.length)
      return refuse(
        'Nothing ordered counts by this link, so there is nothing to take off.',
      );
    write(others);
    return null;
  }
  if (!patch.amountField || !patch.stages?.length)
    return refuse(
      'Choose the amount of an ordered line and the stages of the order at which it counts.',
    );
  const next: OrderedCost = {
    entityId: patch.entity,
    relationId: patch.link,
    amountFieldId: patch.amountField,
    stateIds: patch.stages,
  };
  const was = declared.find(({ relationId }) => relationId === patch.link);
  if (was && JSON.stringify(was) === JSON.stringify(next))
    return refuse('What is ordered counts in this way already.');
  write([...others, next]);
  const problem = orderedCostProblem(authored);
  return problem ? refuse(problem.message) : null;
}

type Row = Readonly<Json>;
const bound = (def: Row): readonly BoundOrderedCost[] => {
  try {
    return bindOrderedCosts(def);
  } catch {
    return [];
  }
};

/** What the approver reads when it is added, changed or taken off. */
export function orderedCostSentences(from: Row, to: Row): string[] {
  const label = (def: Row, id: string) =>
    String(
      ((def.entities ?? []) as readonly Row[]).find((e) => e.entityId === id)
        ?.label ?? id,
    );
  const before = bound(from);
  const after = bound(to);
  const same = (a: BoundOrderedCost, b: BoundOrderedCost) =>
    a.relationId === b.relationId &&
    a.amountFieldId === b.amountFieldId &&
    JSON.stringify(a.stateIds) === JSON.stringify(b.stateIds);
  const stage = (one: BoundOrderedCost, id: string) =>
    String(
      ((to.stateMachines ?? []) as readonly Row[])
        .flatMap((machine) => machine.states as readonly Row[])
        .find((state) => state.stateId === id)?.label ?? id,
    );
  const either = (names: readonly string[]) =>
    names.length < 2
      ? names.join('')
      : `${names.slice(0, -1).join(', ')} or ${names.at(-1)!}`;
  return [
    ...after
      .filter((one) => !before.some((old) => same(old, one)))
      .map((one) => {
        const record = label(to, one.entityId);
        const orders = label(to, one.orderEntityId);
        const amount = ((to.fields ?? []) as readonly Row[]).find(
          (field) => field.fieldId === one.amountFieldId,
        )?.label;
        return `A page of ${record} shows, beside the posted cost, what is ordered for the record and not billed: “${String(amount)}” of every line of ${orders} whose “${relationLabels(to)(one.relationId)}” names it, while the order is ${either(one.stateIds.map((id) => stage(one, id)))}. An issued ${either([...new Set(one.bills.map((bill) => label(to, bill.entityId)))])} whose line names the ordered line and the record takes its place whole, whatever it comes to, also when it bills a part; when that is void, the ordered line counts again. Goods kept in stock are left out: they cost the record when they are taken. It is shown under its own name, is never posted and changes no margin. Only who may read the orders, the bills and the posted cost sees it.`;
      }),
    ...before
      .filter(
        (old) => !after.some(({ relationId }) => relationId === old.relationId),
      )
      .map(
        (old) =>
          `A page of ${label(from, old.entityId)} no longer shows what is ordered on ${label(from, old.orderEntityId)} and not billed. No posted cost changes.`,
      ),
  ];
}
