import { recordReadAmong } from './record-read-query.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';

/** ME-3a: a release declaring ledger dimension kinds or a v3 journal binding. */
export const LEDGER_DIMENSION_OPERATION_READER = 111;
export const LEDGER_DIMENSION_QUERY_READER = 20;

/** The cost-object kind plus the declared kinds: at most four per release. */
export const LEDGER_DIMENSION_KIND_LIMIT = 4;

export function hasLedgerDimensions(revision: unknown): boolean {
  return (
    typeof revision === 'object' &&
    revision !== null &&
    'ledgerDimensions' in revision &&
    Array.isArray(revision.ledgerDimensions) &&
    revision.ledgerDimensions.length > 0
  );
}

/** The SQL writer reads this catalog: each declared kind with its target's
 * released get (company-scoped for a company-owned type, unscoped for a
 * tenant-shared one), and each journal source's link, header and line reads. */
export function ledgerDimensionCatalog(
  revision: VersionedNormalizedApplicationPackage,
  classify: (entityId: string) => 'entityOwned' | 'tenantShared' | null,
) {
  if (revision.languageVersion !== 'v6' || !revision.ledgerDimensions)
    return undefined;
  const shared = (entityId: string | undefined) => {
    const classification = entityId === undefined ? null : classify(entityId);
    return classification === null ? null : classification === 'tenantShared';
  };
  function read(entityId: string | undefined) {
    const isShared = shared(entityId);
    if (isShared === null) return null;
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
          (isShared
            ? !('legalEntityScope' in q && q.legalEntityScope)
            : 'legalEntityScope' in q &&
              q.legalEntityScope?.cardinality === 'exactlyOne'),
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
    kinds: revision.ledgerDimensions.map(({ dimensionId, entityId }) => ({
      dimensionId,
      entityId,
      shared: shared(entityId) === true,
      read: read(entityId),
    })),
    sources: revision.operations.flatMap((op) => {
      const b = op.documentPosting;
      if (!b || !('dimensions' in b) || op.lifecycle !== 'active') return [];
      return b.dimensions.map((d) => {
        const link = revision.relations.find(
          (r) => r.relationId === d.relationId,
        );
        return {
          operationId: op.operationId,
          dimensionId: d.dimensionId,
          read: read(link?.sourceEntity.targetId),
          headerRead: read(b.header.entity),
          lineRead: read(
            revision.relations.find((r) => r.relationId === b.lines.relation)
              ?.sourceEntity.targetId,
          ),
        };
      });
    }),
  };
}
