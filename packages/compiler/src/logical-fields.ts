import { mustBeGiven } from '../../canonical-model/src/older-may-lack.js';
import {
  deriveLogicalFieldBindings,
  isCustomizableRecordType,
  type LogicalFieldBinding,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';

/**
 * CUSTOMIZE-6. Admits each `logicalFields` declaration against its one field
 * (the same derivation a serving loader repeats from the pinned revision) and
 * refuses a platform-owned field by name. EXT-FIELDS-1: a built-in record type
 * Customize may extend holds the same kinds, only on optional fields the owner
 * added, so no built-in field changes meaning. A tenant line table (slice 2)
 * holds the same kinds as its tenant header (Customize adds a line table only
 * to a tenant record type, so its ID is a tenant one); its money may read the
 * header's currency.
 */
export interface LogicalFieldRefusal {
  readonly subjectId: string;
  readonly path: string;
  readonly message: string;
}

function isTenantRecordType(entityId: string): boolean {
  return (entityId.split(':')[1] ?? '').startsWith('entity.custom_');
}

export function compileLogicalFields(
  def: VersionedNormalizedApplicationPackage,
): { payload: LogicalFieldBinding[] } | LogicalFieldRefusal | null {
  if (def.languageVersion !== 'v6' || !def.logicalFields) return null;
  const refuse = (subjectId: string, message: string) => ({
    subjectId,
    path: '$.logicalFields',
    message,
  });
  for (const declaration of def.logicalFields) {
    const { entityId, fieldId, logicalType } = declaration;
    if (isTenantRecordType(entityId)) continue;
    const field = def.fields.find((f) => f.fieldId === fieldId);
    if (
      !isCustomizableRecordType(entityId) ||
      !fieldId.startsWith(`${def.package.namespace}:field.custom_`) ||
      field?.presence !== 'optional' ||
      mustBeGiven(field)
    )
      return refuse(
        fieldId,
        `logical field ${fieldId}: a built-in record type holds a ${logicalType} field only when Customize may extend it and the field is an optional one the owner added.`,
      );
    if (logicalType !== 'money' || field.lifecycle !== 'active') continue;
    const currency = def.entities
      .find((e) => e.entityId === entityId)
      ?.reportSource?.amounts?.find((a) => a.fieldId === fieldId)?.currency;
    if (
      currency?.kind === 'stored' &&
      !def.logicalFields.some(
        (d) =>
          d.entityId === entityId &&
          d.logicalType === 'currencyCode' &&
          d.fieldId === currency.fieldId,
      )
    )
      return refuse(
        fieldId,
        `logical field ${fieldId}: stored money on a built-in record type reads a currency field the owner added to that record.`,
      );
  }
  const outcome = deriveLogicalFieldBindings(
    def as unknown as Parameters<typeof deriveLogicalFieldBindings>[0],
  );
  if (outcome.status === 'refused')
    return refuse(outcome.fieldId, outcome.message);
  return { payload: outcome.bindings };
}
