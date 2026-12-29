import { directlyWrittenEntityIds } from '../../canonical-model/src/filtered-aggregates.js';
import type { BoundFormulaValidation } from '../../canonical-model/src/formula-validation-bindings.js';
import type { ValidationPredicate } from '../../canonical-model/src/formula-validation.js';
import type { VersionedNormalizedApplicationPackage } from '../../canonical-model/src/schemas.js';

type Revision = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;

const fieldsOf = (predicate: ValidationPredicate): readonly string[] => {
  switch (predicate.kind) {
    case 'all':
    case 'any':
      return predicate.terms.flatMap(fieldsOf);
    case 'not':
      return fieldsOf(predicate.term);
    case 'required':
      return 'fieldId' in predicate.operand ? [predicate.operand.fieldId] : [];
    case 'comparison':
      return [predicate.left, predicate.right].flatMap((one) =>
        'fieldId' in one ? [one.fieldId] : [],
      );
  }
};

/**
 * TOTALS-RULE-1: why a limit on what is taken would not be asked of every
 * writer, or could make two people wait for each other; null when it holds.
 */
export function takenLimitProblem(
  revision: Revision,
  binding: Pick<BoundFormulaValidation, 'aggregates' | 'rule'>,
  guardable: ReadonlySet<string>,
): string | null {
  const { targetId } = binding.rule;
  if (directlyWrittenEntityIds(revision).has(targetId))
    return 'The platform writes these records itself, so it could change what may be taken without asking the limit.';
  const machines = revision.stateMachines.filter(
    ({ lifecycle }) => lifecycle !== 'retired',
  );
  // A customer's answer moves its record in the database itself.
  const answered = new Set(
    (revision.customerLinks ?? []).flatMap(({ purpose }) =>
      'approveOperationId' in purpose
        ? [
            String(purpose.approveOperationId),
            String(purpose.declineOperationId),
          ]
        : [],
    ),
  );
  for (const { childEntityId, filter } of binding.aggregates ?? []) {
    const asked = new Set(filter ? fieldsOf(filter.predicate) : []);
    if (
      machines.some(
        (machine) =>
          machine.entity.targetId === childEntityId &&
          machine.stateField !== undefined &&
          asked.has(machine.stateField.fieldId) &&
          (!guardable.has(machine.machineId) ||
            revision.operations.some(
              ({ effect, operationId }) =>
                effect.kind === 'transitionStateEffect' &&
                answered.has(operationId) &&
                machine.transitions.some(
                  ({ transitionId }) =>
                    transitionId === effect.transition.targetId,
                ),
            )),
      )
    )
      return 'This total counts by a stage that the platform or a customer moves, so the limit would not be asked there.';
  }
  // One order of locks: a record that takes is locked before what it takes
  // from, so no chain of totals may lead from the second back to the first.
  const relations = new Map<string, Revision['relations'][number]>(
    revision.relations.map((one) => [one.relationId, one]),
  );
  const next = new Map<string, Set<string>>();
  for (const { relationId } of revision.rollups ?? []) {
    const relation = relationId && relations.get(relationId);
    if (!relation) continue;
    const from = relation.sourceEntity.targetId;
    next.set(
      from,
      (next.get(from) ?? new Set()).add(relation.targetEntity.targetId),
    );
  }
  const reached = new Set<string>();
  const open = [targetId as string];
  for (let at = open.pop(); at !== undefined; at = open.pop())
    for (const one of next.get(at) ?? [])
      if (!reached.has(one)) {
        reached.add(one);
        open.push(one);
      }
  return (binding.aggregates ?? []).some(({ childEntityId }) =>
    reached.has(childEntityId),
  )
    ? 'What is taken would lead back to the records that take it: the totals of these record types add each other up.'
    : null;
}
