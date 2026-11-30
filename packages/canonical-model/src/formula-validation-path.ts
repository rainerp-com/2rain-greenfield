import type { ValidationOperand } from './formula-validation.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';

type Revision = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;

export function resolveValidationPath(
  operand: Extract<ValidationOperand, { kind: 'path' }>,
  sourceEntityId: string,
  revision: Pick<Revision, 'relations' | 'fields' | 'entities' | 'queries'>,
) {
  const [relationId] = operand.relationIds;
  if (!relationId || operand.relationIds.length !== 1) return null;
  const relation = revision.relations.find(
    (entry) =>
      entry.relationId === relationId &&
      entry.lifecycle === 'active' &&
      entry.cardinality === 'manyToOne' &&
      entry.sourceEntity.targetId === sourceEntityId,
  );
  if (!relation) return null;
  const targetEntityId = relation.targetEntity.targetId;
  const target = revision.entities.find(
    (entity) =>
      entity.entityId === targetEntityId && entity.lifecycle === 'active',
  );
  if (!target) return null;
  // G16: a company-owned target is read through its company-scoped get, and
  // only from a company-owned source, so the link's foreign key carries the
  // company (compiler `sameEntity`) and the runtime reads in the source's
  // company. Every other target must be readable without a company scope.
  const companyScoped =
    target.companyOwnership === 'entityOwned' &&
    revision.entities.some(
      (entity) =>
        entity.entityId === sourceEntityId &&
        entity.companyOwnership === 'entityOwned',
    );
  const field = revision.fields.find(
    (entry) =>
      entry.fieldId === operand.fieldId &&
      entry.lifecycle === 'active' &&
      entry.entity.targetId === targetEntityId &&
      (entry.classification === 'public' ||
        entry.classification === 'internal'),
  );
  if (!field) return null;
  const reader = revision.queries.find(
    (query) =>
      query.lifecycle === 'active' &&
      query.tier === 'q0' &&
      query.queryType === 'get' &&
      query.filter?.kind === 'booleanPredicate' &&
      query.filter.value &&
      (companyScoped
        ? query.legalEntityScope?.cardinality === 'exactlyOne'
        : query.legalEntityScope === undefined) &&
      query.sourceEntity.targetId === targetEntityId &&
      query.selections.some(
        ({ field: selection }) => selection.targetId === operand.fieldId,
      ),
  );
  return reader ? { field, reader, relation } : null;
}
