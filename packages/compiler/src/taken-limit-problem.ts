import { uncountableEntityIds } from '../../canonical-model/src/filtered-aggregates.js';
import {
  takenLimitSides,
  type BoundFormulaValidation,
} from '../../canonical-model/src/formula-validation-bindings.js';
import { keptByPeople } from '../../canonical-model/src/record-stays.js';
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

/** Numbers of a record that an engine writes past its actions: what a return
 * closes of its line (`line-stock-owed.ts`), and a credit limit of 0 that becomes
 * empty when the limit begins to be asked (0302). */
function engineWrittenFields(design: unknown): ReadonlySet<string> {
  const found = new Set<string>();
  const visit = (value: unknown): void => {
    if (typeof value !== 'object' || value === null) return;
    const { closed, limitFieldId, no, yes } = value as Record<string, unknown>;
    if (typeof limitFieldId === 'string') found.add(limitFieldId);
    if (typeof closed === 'string' && yes !== undefined && no !== undefined)
      found.add(closed);
    Object.values(value).forEach(visit);
  };
  visit(design);
  return found;
}

/** Which record types the totals of a type's records lead to: from the one
 * that is counted to the one that shows the total. */
function totalsLeadTo(
  revision: Revision,
): ReadonlyMap<string, ReadonlySet<string>> {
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
  return next;
}

const read = new WeakMap<
  Revision,
  {
    readonly written: ReadonlySet<string>;
    readonly engineWritten: ReadonlySet<string>;
    readonly next: ReadonlyMap<string, ReadonlySet<string>>;
  }
>();
/** What is the same for every limit of a design, read from it once: Customize
 * asks about each total with each field of its type. */
function readOnce(revision: Revision) {
  let found = read.get(revision);
  if (!found)
    read.set(
      revision,
      (found = {
        written: uncountableEntityIds(revision),
        engineWritten: engineWrittenFields(revision),
        next: totalsLeadTo(revision),
      }),
    );
  return found;
}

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
  const { engineWritten, next, written } = readOnce(revision);
  if (written.has(targetId))
    return 'The platform writes these records itself, so it could change what may be taken without asking the limit.';
  const sides = takenLimitSides(binding.rule);
  if (engineWritten.has(sides?.limit ?? ''))
    return 'The platform writes this number itself, so it could change what may be taken without asking the limit. Choose a number that people fill in.';
  const machines = revision.stateMachines.filter(
    ({ lifecycle }) => lifecycle !== 'retired',
  );
  for (const {
    aggregandFieldId,
    childEntityId,
    filter,
  } of binding.aggregates ?? []) {
    if (engineWritten.has(aggregandFieldId ?? ''))
      return 'The platform writes the number this total adds up itself, so the limit would not be asked there.';
    const asked = new Set(filter ? fieldsOf(filter.predicate) : []);
    // By people alone: no engine moves it, and no customer by a link.
    if (
      machines.some(
        (machine) =>
          machine.entity.targetId === childEntityId &&
          machine.stateField !== undefined &&
          asked.has(machine.stateField.fieldId),
      ) &&
      !keptByPeople(revision, childEntityId, guardable, written)
    )
      return 'This total counts by a stage that the platform or a customer moves, so the limit would not be asked there.';
  }
  // One order of locks: a record that takes is locked before what it takes
  // from, so no chain of totals may lead from the second back to the first.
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
