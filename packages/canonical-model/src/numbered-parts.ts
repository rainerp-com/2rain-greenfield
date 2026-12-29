import { isItemEntity, isMovementEntity } from './item-costs.js';
import { active, type Json } from './record-fact.js';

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
  const live = (id: string) => (one: Json) =>
    active(one) ? [String(one[id])] : [];
  const types = part('entities').flatMap(live('entityId'));
  const fields = new Set(part('fields').flatMap(live('fieldId')));
  return types.filter(isMovementEntity).flatMap((entityId) => {
    const [namespace, local] = entityId.split(':entity.');
    const ofEntityId = types.find(
      (one) => isItemEntity(one) && one.startsWith(`${namespace!}:`),
    );
    const own = `${namespace!}:field.${local!}`;
    const numberFieldId = `${own}_tracking_number`;
    return ofEntityId && fields.has(numberFieldId)
      ? [
          {
            entityId,
            ofEntityId,
            recordFieldId: `${own}_item_id`,
            numberFieldId,
          },
        ]
      : [];
  });
}
