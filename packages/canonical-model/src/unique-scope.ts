import { z } from 'zod';
import type {
  V6NormalizedApplicationPackage,
  VersionedNormalizedApplicationPackage,
} from './schemas.js';
import { CanonicalModelError, diagnostic } from './diagnostics.js';

export const UNIQUE_SCOPE_SURFACE_READER = 69;
export const UniqueScopeSchema = z.enum(['everywhere', 'company', 'parent']);
export type UniqueScope = z.infer<typeof UniqueScopeSchema>;

type Field = V6NormalizedApplicationPackage['fields'][number];

export function uniqueScope(
  key: Field['businessKey'],
): UniqueScope | undefined {
  return typeof key === 'object' ? key.scope : undefined;
}

export function foldsUniqueText(
  field: Pick<Field, 'businessKey' | 'fieldType'>,
): boolean {
  return (
    field.businessKey === 'tenantEnvironmentCaseInsensitiveUnique' ||
    (uniqueScope(field.businessKey) !== undefined &&
      field.fieldType.kind === 'textFieldType')
  );
}

export function validateUniqueScopes(
  model: VersionedNormalizedApplicationPackage,
): void {
  for (const field of model.fields) {
    const scope = uniqueScope(field.businessKey);
    if (!scope) continue;
    const fail = (reason: string): never => {
      throw new CanonicalModelError([
        diagnostic(
          'CANON_SCHEMA_INVALID',
          '$.fields.businessKey',
          reason,
          'choose a unique scope supported by this field and record type',
          field.fieldId,
        ),
      ]);
    };
    if (
      field.fieldType.kind !== 'integerFieldType' &&
      !(
        field.fieldType.kind === 'textFieldType' &&
        field.collation === 'unicodeCaseInsensitive'
      )
    )
      fail(
        'A scoped unique field holds case-insensitive text or a whole number.',
      );
    if (
      scope === 'company' &&
      !model.entities.some(
        (e) =>
          e.entityId === field.entity.targetId &&
          'companyOwnership' in e &&
          e.companyOwnership === 'entityOwned',
      )
    )
      fail('Company uniqueness requires a company-owned record type.');
    if (scope === 'parent') {
      const parents = model.relations.filter(
        (r) =>
          r.sourceEntity.targetId === field.entity.targetId &&
          r.ownership === 'parentScopedChild' &&
          r.lifecycle === 'active',
      );
      if (parents.length !== 1 || !parents[0]?.required)
        fail('Parent uniqueness requires one mandatory parent relation.');
    }
  }
}
