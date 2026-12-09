import {
  compiledLinkedSteps,
  type LinkedStepProblem,
} from '../../canonical-model/src/linked-step.js';
import type { StorageTargetPayloadV1 } from './storage.js';

/**
 * LINKED-STEP S1 admission (note §2 "Which links qualify", rules 1-7). The
 * definition-level rules are `compiledLinkedSteps`; this adds the two the
 * storage plan decides:
 *
 * 3. Company match: the move's record type and the linked type are both
 *    company-owned, and the link's foreign key carries the company (as
 *    `companyScopedTargetColumn` reads it at run time). A shared type on
 *    either side is refused in S1.
 * 1. (second sentence) The move's own arguments may not write the link
 *    column (nor the company it carries): the step is found by the stored
 *    link, and a move that rewrote it would review one record and step on
 *    another.
 * 5. No shared ownership tree with the linked type or the booked resource
 *    type: `booking_apply` locks the union of the owner's and the resource's
 *    ownership trees FOR UPDATE (0056), and the move holds its own record's
 *    owning ancestors FOR SHARE, so the trees must be disjoint.
 */
export function linkedStepProblem(
  revision: Parameters<typeof compiledLinkedSteps>[0],
  storage: StorageTargetPayloadV1 | undefined,
): LinkedStepProblem {
  const compiled = compiledLinkedSteps(revision);
  if (compiled.problem) return compiled.problem;
  if (compiled.endpoints.size === 0) return null;
  if (!storage)
    return {
      subject: [...compiled.endpoints.keys()][0]!,
      rule: 'A linked step needs stored record types.',
    };
  const entities = new Map(storage.entities.map((e) => [e.entityId, e]));
  const owners = new Map<string, string[]>();
  for (const relation of storage.relations)
    if (relation.ownership === 'parentScopedChild')
      owners.set(relation.sourceEntityId, [
        ...(owners.get(relation.sourceEntityId) ?? []),
        relation.targetEntityId,
      ]);
  const tree = (entityId: string): Set<string> => {
    const seen = new Set<string>();
    const walk = (id: string) => {
      if (seen.has(id)) return;
      seen.add(id);
      for (const parent of owners.get(id) ?? []) walk(parent);
    };
    walk(entityId);
    return seen;
  };
  for (const [operationId, ends] of compiled.endpoints) {
    const source = entities.get(ends.sourceEntityId);
    const target = entities.get(ends.targetEntityId);
    const relation = storage.relations.find(
      (r) => r.relationId === ends.relationId,
    );
    const sourceCompany = source?.legalEntity?.column;
    const targetCompany = target?.legalEntity?.column;
    if (
      !source ||
      !target ||
      !relation ||
      !sourceCompany ||
      !targetCompany ||
      !relation.foreignKey.sourceColumns.includes(sourceCompany) ||
      !relation.foreignKey.targetColumns.includes(targetCompany)
    )
      return {
        subject: operationId,
        rule: 'A linked step joins two record types that belong to one company, through a link that carries the company.',
      };
    const linkColumns = new Set(relation.foreignKey.sourceColumns);
    if (
      ends.argumentFieldIds.some((fieldId) =>
        source.columns.some(
          (column) =>
            column.canonicalFieldId === fieldId &&
            linkColumns.has(column.physicalName),
        ),
      )
    )
      return {
        subject: operationId,
        rule: 'A move with a linked step cannot change the link the step follows.',
      };
    const own = tree(ends.sourceEntityId);
    const theirs = new Set([
      ...tree(ends.targetEntityId),
      ...tree(ends.resourceEntityId),
    ]);
    if ([...own].some((id) => theirs.has(id)))
      return {
        subject: operationId,
        rule: 'A linked step cannot reach a record type that shares an owner with the moved record type.',
      };
  }
  return null;
}
