/**
 * BANK-RULES-1: whether a design can carry a rule for its rows: what it makes is
 * there, is of one company, and can be taken back after the rule's last step.
 * Apart from `row-rule.ts`, which the schemas read and this half reads them.
 */
import { inspectPredicateForExecution } from './predicate-kernel.js';
import { active, rows, target, type Json } from './record-fact.js';
import {
  archiveOf,
  createOf,
  neverAlone,
  ofOneCompany,
  rowActsIn,
  type RowField,
  type RowMake,
  type RowRule,
} from './row-rule.js';

/** Whether a condition can hold in this stage, whatever else it asks for:
 * nobody knows that before there is a record. */
const holdsIn = (when: unknown, fieldId: string, stage: string): boolean =>
  [true, false].some((rest) => {
    const told = inspectPredicateForExecution(when, {
      bindingPosition: 'operationPrecondition',
      resolveComparison: ({ field, operator, value: asked }) => {
        const same = (asked as { readonly value?: unknown }).value === stage;
        const ofStage = field.targetId === fieldId;
        return {
          presence: 'present',
          result:
            ofStage && operator === 'equals'
              ? same
              : ofStage && operator === 'notEquals'
                ? !same
                : rest,
        };
      },
    });
    // What the kernel does not read is no reason to refuse a rule.
    return told.outcome !== 'evaluated' || told.result === true;
  });
/** Whether what a rule makes can still be removed where its last step leaves it. */
function removedAfter(def: unknown, { entityId, then }: RowMake): boolean {
  const machine = rows(def, 'stateMachines').find(
    (one) => active(one) && target(one.entity) === entityId,
  );
  const operations = rows(def, 'operations');
  const remove = operations.find(
    (op) => op.operationId === archiveOf(operations, entityId),
  );
  if (!machine || !remove?.precondition) return true;
  const last = operations.find((op) => op.operationId === then.at(-1));
  const move = rows(machine, 'transitions').find(
    (one) => one.transitionId === target((last?.effect as Json)?.transition),
  );
  const stage = target(move ? move.toState : machine.initialState);
  // A design names the field of its stages itself, or it has the usual name.
  const [namespace, name] = String(machine.machineId).split(':');
  const fieldId =
    (machine.stateField as Json | undefined)?.fieldId ??
    `${namespace!}:derived_state_field.${name!}`;
  return holdsIn(remove.precondition, String(fieldId), stage);
}

/** Why the undo of a rule would not run in this design, or null. It is asked when
 * the rule is saved, and again when anything else of the design is. */
export function rowRuleUndoProblem(
  def: unknown,
  { make }: RowRule,
): string | null {
  const operations = rows(def, 'operations');
  const type = rows(def, 'entities').find(
    (one) => active(one) && one.entityId === make.entityId,
  );
  const label = String(type?.label ?? 'This type');
  const acts = new Map(
    rowActsIn(def, make.entityId).map((one) => [one.operationId, one]),
  );
  const unknown = make.then.find((one) => !acts.has(one));
  if (unknown !== undefined)
    return `“${String(
      operations.find((op) => op.operationId === unknown)?.label ?? unknown,
    )}” cannot be taken back by one press, so a rule does not do it.`;
  if (
    !make.then.some((one) => acts.get(one)!.undo === 'reverse') &&
    !archiveOf(operations, make.entityId)
  )
    return `${label} cannot be removed again, so the undo of a rule would not run. Give the type a Remove first.`;
  if (
    !make.then.some((one) => acts.get(one)!.undo === 'reverse') &&
    !removedAfter(def, make)
  )
    return `${label} cannot be removed any more in the stage where the last step leaves it, so the undo of a rule would not run. Leave that step out, or let Remove be used in that stage too.`;
  return null;
}

/** Why a rule cannot be made of this design, in the owner's words, or null. */
export function rowRuleProblem(
  def: unknown,
  rule: RowRule,
  signed: boolean,
): string | null {
  const operations = rows(def, 'operations');
  const { make } = rule;
  const type = rows(def, 'entities').find(
    (one) => active(one) && one.entityId === make.entityId,
  );
  if (!type) return 'What it makes is no record type of yours.';
  const label = String(type.label ?? 'This type');
  if (!createOf(operations, make.entityId))
    return `${label} cannot be made by anybody, so no rule makes one.`;
  if (!ofOneCompany(def, make.entityId))
    return `${label} is shared by all your companies, so no rule makes one.`;
  const undo = rowRuleUndoProblem(def, rule);
  if (undo) return undo;
  const known = new Map(
    rows(def, 'fields')
      .filter(active)
      .map((one) => [String(one.fieldId), target(one.entity)]),
  );
  for (const one of rows(def, 'relations').filter(active))
    known.set(String(one.relationId), target(one.sourceEntity));
  const strange = (of: string, all: readonly RowField[]) =>
    all.find(({ fieldId }) => known.get(fieldId) !== of);
  if (strange(make.entityId, make.fields)) return `${label} has no such field.`;
  const { lines } = make;
  if (lines) {
    const line = rows(def, 'relations').find(
      (one) =>
        active(one) &&
        one.relationId === lines.relationId &&
        target(one.targetEntity) === make.entityId,
    );
    const of = line && target(line.sourceEntity);
    if (!of || !createOf(operations, of)) return `${label} has no such lines.`;
    if (
      known.get(lines.amountFieldId) !== of ||
      [
        ...(lines.whole ? [lines.whole] : []),
        ...lines.parts.map((p) => p.fields),
      ].some((all) => strange(of, all))
    )
      return `The lines of ${label} have no such field.`;
    if (!signed) return 'Only a row with an amount can be split over lines.';
  }
  if (rule.alone) return neverAlone(rule, signed);
  return null;
}
