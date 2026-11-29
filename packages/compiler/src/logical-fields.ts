import {
  deriveLogicalFieldBindings,
  isCustomizableRecordType,
  type LogicalFieldBinding,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';

export interface LogicalFieldRefusal {
  readonly subjectId: string;
  readonly path: string;
  readonly message: string;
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
    if (entityId.split(':')[1]?.startsWith('entity.custom_')) continue;
    const field = def.fields.find((f) => f.fieldId === fieldId);
    const extension =
      isCustomizableRecordType(entityId) &&
      fieldId.startsWith(`${def.package.namespace}:field.custom_`) &&
      field?.presence === 'optional' &&
      logicalType !== 'text';
    if (!extension)
      return refuse(
        declaration.fieldId,
        `logical field ${declaration.fieldId}: a built-in record type must be customizable and the field must be an optional tenant extension.`,
      );
    if (logicalType === 'money' && field.lifecycle === 'active') {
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
          'Stored money on a built-in record requires a tenant currency field on that record.',
        );
    }
  }
  const outcome = deriveLogicalFieldBindings(
    def as unknown as Parameters<typeof deriveLogicalFieldBindings>[0],
  );
  if (outcome.status === 'refused')
    return refuse(outcome.fieldId, outcome.message);
  return { payload: outcome.bindings };
}
