import { recordReadAmong } from './record-read-query.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';

export const COST_OBJECT_OPERATION_READER = 29;
export const COST_OBJECT_QUERY_READER = 13;

export function declaresJournalCostObject(op: object): boolean {
  if (!('documentPosting' in op)) return false;
  const binding = op.documentPosting;
  // ME-3a: a v3 binding's dimensions take the same reviewed post.
  return (
    typeof binding === 'object' &&
    binding !== null &&
    ('costObject' in binding || 'dimensions' in binding)
  );
}

export function hasLedgerCostObjects(revision: unknown): boolean {
  return (
    typeof revision === 'object' &&
    revision !== null &&
    'costObjects' in revision &&
    Array.isArray(revision.costObjects) &&
    revision.costObjects.length > 0
  );
}

/** A definer may execute only the released, unfiltered company get. Its label
 * is a stored text field selected by that very query. */
export function ledgerCostObjectCatalog(
  revision: VersionedNormalizedApplicationPackage,
) {
  if (revision.languageVersion !== 'v6' || !revision.costObjects)
    return undefined;
  function read(entityId: string | undefined) {
    // READ-RIGHT-1: the query that reads the type, not the first that fits.
    const q = recordReadAmong(
      revision,
      entityId ?? '',
      revision.queries.filter(
        (q) =>
          q.lifecycle === 'active' &&
          q.queryType === 'get' &&
          q.tier === 'q0' &&
          !('readModel' in q && q.readModel) &&
          q.sourceEntity.targetId === entityId &&
          q.filter.kind === 'booleanPredicate' &&
          q.filter.value &&
          'legalEntityScope' in q &&
          q.legalEntityScope?.cardinality === 'exactlyOne',
      ),
    );
    const p =
      q &&
      revision.permissions.find(
        (p) =>
          p.permissionId === q.permission.targetId &&
          p.lifecycle === 'active' &&
          p.action === 'read' &&
          p.resource.targetId === entityId,
      );
    if (
      !q ||
      !('selections' in q) ||
      !p ||
      !revision.entities.some(
        (e) => e.entityId === entityId && e.lifecycle === 'active',
      )
    )
      return null;
    const label = q.selections.find((s) =>
      revision.fields.some(
        (f) =>
          f.fieldId === s.field.targetId &&
          f.lifecycle === 'active' &&
          f.entity.targetId === entityId &&
          f.fieldType.kind === 'textFieldType',
      ),
    );
    return {
      queryId: q.queryId,
      permissionId: p.permissionId,
      resourceId: p.resource.targetId,
      labelFieldId: label?.field.targetId ?? null,
    };
  }
  return {
    types: revision.costObjects.map(({ entityId }) => ({
      entityId,
      read: read(entityId),
    })),
    sources: revision.operations.flatMap((op) => {
      const b = op.documentPosting;
      if (!b || !('costObject' in b) || op.lifecycle !== 'active') return [];
      const link = revision.relations.find(
        (r) => r.relationId === b.costObject.relationId,
      );
      return [
        {
          operationId: op.operationId,
          read: read(link?.sourceEntity.targetId),
          headerRead: read(b.header.entity),
          lineRead: read(
            revision.relations.find((r) => r.relationId === b.lines.relation)
              ?.sourceEntity.targetId,
          ),
        },
      ];
    }),
  };
}
