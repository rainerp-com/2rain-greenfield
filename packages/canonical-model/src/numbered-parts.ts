import { active, target, type Json } from './record-fact.js';

/**
 * SCAN-1: the record types whose every record names one lot or serial number of
 * another record: so many of it that came or went. The stock engine says it
 * here of its own movements; whoever needs "which batch or unit is this" reads
 * the two fields and knows no engine.
 */
export interface NumberedPart {
  readonly entityId: string;
  /** The record type it names a part of. */
  readonly ofEntityId: string;
  /** Holds the ID of that record. */
  readonly recordFieldId: string;
  /** Holds the lot or serial number, as stock knows it. */
  readonly numberFieldId: string;
}

export function numberedParts(
  part: (name: string) => readonly Json[],
): readonly NumberedPart[] {
  const live = (entityId: string) =>
    active(part('entities').find((one) => one.entityId === entityId));
  return part('fields').flatMap((field) => {
    const entityId = target(field.entity);
    const numberFieldId = String(field.fieldId);
    if (
      !active(field) ||
      !numberFieldId.endsWith(':field.inventory_movement_tracking_number') ||
      !live(entityId)
    )
      return [];
    const ofEntityId = `${entityId.split(':')[0]!}:entity.item`;
    return live(ofEntityId)
      ? [
          {
            entityId,
            ofEntityId,
            recordFieldId: numberFieldId.replace('tracking_number', 'item_id'),
            numberFieldId,
          },
        ]
      : [];
  });
}
