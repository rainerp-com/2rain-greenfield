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
 * for what no bill has billed yet. The binder in the canonical model is the authority;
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
  const { quantityField, unitField } = patch;
  const billed = patch.billedQuantities ?? [];
  const units = patch.billedUnits ?? [];
  const named = [quantityField, unitField, billed[0], units[0]];
  const lineOf = (id: string) =>
    String(
      (
        ((authored.fields ?? []) as readonly Row[]).find(
          (field) => field.fieldId === id,
        )?.entity as Row | undefined
      )?.targetId ?? id,
    );
  const pairs = [...billed].sort().map((fieldId) => ({
    fieldId,
    unitFieldId: units.find((unit) => lineOf(unit) === lineOf(fieldId)),
  }));
  if (
    named.some(Boolean) &&
    (!named.every(Boolean) ||
      units.length !== billed.length ||
      new Set(billed.map(lineOf)).size !== billed.length ||
      pairs.some(({ unitFieldId }) => unitFieldId === undefined))
  )
    return refuse(
      'To go by quantity, choose the quantity and the unit of an ordered line, and one quantity with one unit for each bill or credit. Or leave all of them out to go by the amounts.',
    );
  const next: OrderedCost = {
    entityId: patch.entity,
    relationId: patch.link,
    amountFieldId: patch.amountField,
    stateIds: patch.stages,
    ...(quantityField &&
      unitField && {
        quantity: {
          fieldId: quantityField,
          unitFieldId: unitField,
          billed: pairs as { fieldId: string; unitFieldId: string }[],
        },
      }),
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
    JSON.stringify([a.stateIds, a.quantity, a.credits]) ===
      JSON.stringify([b.stateIds, b.quantity, b.credits]);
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
        const field = (id: string) =>
          `“${String(((to.fields ?? []) as readonly Row[]).find((f) => f.fieldId === id)?.label)}”`;
        const stages = either(one.stateIds.map((id) => stage(one, id)));
        const counted = [...one.bills, ...(one.credits ?? [])].flatMap(
          (paper) =>
            paper.quantity
              ? [
                  `${field(paper.quantity.fieldId)} in ${field(paper.quantity.unitFieldId)} of ${label(to, paper.entityId)}`,
                ]
              : [],
        );
        const byAmount =
          'the ordered amount less what is billed still counts, never below zero';
        const rest = one.quantity
          ? `Where the ordered line and every line that bills it say a quantity in the same unit (${field(one.quantity.fieldId)} in ${field(one.quantity.unitFieldId)} of ${orders}; ${counted.join('; ')}), the quantity not billed yet counts at the ordered price, and a credit gives back the quantity it says: none if it says none, as for a lower price; otherwise ${byAmount}.`
          : `${byAmount[0]!.toUpperCase()}${byAmount.slice(1)}.`;
        const giving = (one.credits ?? [])
          .filter(({ billRelations }) => billRelations.length)
          .map(({ entityId }) => label(to, entityId));
        const credits = giving.length
          ? `A line of an issued ${either(giving)} that names the line of the bill and the record gives back what it credits; any other credit gives nothing back.`
          : 'No supplier’s credit gives anything back to what is ordered: none has lines with a link to the line of a bill and the record as their cost.';
        return `A page of ${record} shows, beside the posted cost, what is ordered for the record and not billed: ${field(one.amountFieldId)} of every line of ${orders} whose “${relationLabels(to)(one.relationId)}” names it, while the order is ${stages}. An issued ${either([...new Set(one.bills.map((bill) => label(to, bill.entityId)))])} whose line names the ordered line and the record takes the place of what it bills; when that is void, it bills nothing. ${rest} ${credits} What is left counts until a person takes the order out of ${stages}: nobody else knows that nothing more comes. Goods kept in stock are left out: they cost the record when they are taken. It is shown under its own name, is never posted and changes no margin. Only who may read the orders, the bills${one.credits ? ', the credits' : ''} and the posted cost sees it.`;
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
