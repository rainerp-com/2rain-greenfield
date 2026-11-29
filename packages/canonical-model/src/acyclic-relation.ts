import { CanonicalModelError, diagnostic } from './diagnostics.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';
import { uniqueScope } from './unique-scope.js';

export const ACYCLIC_RELATION_OPERATION_READER = 17;
export const MAXIMUM_RELATION_DEPTH = 128;

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function declaresRelationMove(model: unknown): boolean {
  return (
    object(model) &&
    Array.isArray(model.operations) &&
    model.operations.some(
      (op) =>
        object(op) &&
        object(op.effect) &&
        op.effect.kind === 'moveRelationEffect',
    )
  );
}

function usesRelation(value: unknown, id: string): boolean {
  if (value === id) return true;
  if (Array.isArray(value))
    return value.some((entry) => usesRelation(entry, id));
  return (
    object(value) &&
    Object.values(value).some((entry) => usesRelation(entry, id))
  );
}

/** The opt-in cannot change a dependency whose invariant the writer cannot recheck. */
export function validateAcyclicRelations(
  model: VersionedNormalizedApplicationPackage,
): void {
  const moves = new Set<string>();
  const refuse = (id: string, reason: string): never => {
    throw new CanonicalModelError([
      diagnostic(
        'CANON_SCHEMA_INVALID',
        '$.operations.effect',
        reason,
        'declare a move of an independent optional acyclic self-reference',
        id,
      ),
    ]);
  };
  for (const op of model.operations) {
    const effect = op.effect;
    if (effect.kind !== 'moveRelationEffect') continue;
    const id = effect.relationId;
    const relation = model.relations.find((r) => r.relationId === id);
    const entity = model.entities.find(
      (e) => e.entityId === effect.entity.targetId,
    );
    if (
      model.languageVersion !== 'v6' ||
      op.tier !== 'o0' ||
      op.lifecycle !== 'active' ||
      !entity ||
      entity.lifecycle !== 'active' ||
      !relation?.acyclic ||
      relation.lifecycle !== 'active' ||
      relation.sourceEntity.targetId !== entity.entityId ||
      relation.targetEntity.targetId !== entity.entityId ||
      relation.required ||
      relation.ownership !== 'reference' ||
      relation.archiveBehavior !== 'restrict' ||
      moves.has(id)
    )
      refuse(
        id,
        'A move requires one active, optional, acyclic self-reference.',
      );
    if (
      ('companyOwnership' in entity! &&
        entity.companyOwnership === 'entityOwned') ||
      model.fields.some(
        (f) =>
          f.entity.targetId === effect.entity.targetId &&
          uniqueScope(f.businessKey) === 'parent',
      ) ||
      model.relations.some(
        (r) =>
          r.sourceEntity.targetId === effect.entity.targetId &&
          r.ownership === 'parentScopedChild',
      ) ||
      (model.languageVersion === 'v6' &&
        [
          model.rollups,
          model.derivedDecimals,
          model.formulaRules,
          model.calculatedDisplayFields,
          model.surfaces.map((s) =>
            'documentEditor' in s
              ? s.documentEditor?.parentRelationId
              : undefined,
          ),
        ].some((declarations) => usesRelation(declarations, id)))
    )
      refuse(
        id,
        'A movable relation cannot carry ownership, parent uniqueness, a line parent or a derived dependency.',
      );
    moves.add(id);
  }
  for (const r of model.relations)
    if (r.acyclic && !moves.has(r.relationId))
      refuse(
        r.relationId,
        'An acyclic declaration requires its governed move.',
      );
}
