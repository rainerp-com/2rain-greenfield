import { z } from 'zod';

import { canShowChanges } from './change-history.js';
import { active, rows, target, type Json } from './record-fact.js';
import { recordReadQuery } from './record-read-query.js';
import { numberedParts, type NumberedPart } from './numbered-parts.js';

/**
 * SCAN-1: the record types whose records can have codes: a barcode or a tag a
 * thing came with, or a code made here. What a code belongs to is data of the
 * company (`platform.record_codes`); the design says only which types take
 * them. A type that is not named here compiles to the bytes it had.
 */

/** A lower runtime does not know the key and would find nothing by a code. */
export const RECORD_CODE_OPERATION_READER = 277;
export const MAX_RECORD_CODE_TYPES = 128;
/** The codes a record has now, one a row: what an act on a code stands on. It
 * stands here, not beside its declaration, so that the catalogue of acts names
 * it without a cycle. */
export const LIVE_CODES_SOURCE = 'northstar.codes:source.live';

export const recordCodeSchemas = (id: z.ZodType<string>) => ({
  recordCodes: z
    .array(
      z.strictObject({
        entityId: id,
        /** Whether a code can also be made here, beside those things came with. */
        makes: z.boolean(),
        /** The camera of a phone may read codes, on a page of its own. */
        camera: z.literal(true).optional(),
      }),
    )
    .min(1)
    .max(MAX_RECORD_CODE_TYPES)
    .refine(
      (all) => new Set(all.map((one) => one.entityId)).size === all.length,
      'recordCodes: one entry per record type',
    )
    .optional(),
});

export interface RecordCodeType {
  readonly entityId: string;
  readonly makes: boolean;
  readonly camera?: true;
}
export const recordCodesOf = (def: unknown): readonly RecordCodeType[] =>
  rows(def, 'recordCodes').map((row) => ({
    entityId: String(row.entityId),
    makes: row.makes === true,
    ...(row.camera === true && { camera: true as const }),
  }));
export const declaresRecordCodes = (def: unknown): boolean =>
  recordCodesOf(def).length > 0;

/** The ordinary edit of a type: who may change its record may change its
 * codes. More than one right to edit a type gives no single answer. */
function editOf(def: unknown, entityId: string): Json | undefined {
  const edits = rows(def, 'operations')
    .filter(
      (op) =>
        active(op) &&
        (op.effect as Json | undefined)?.kind === 'updateRecordEffect' &&
        target((op.effect as Json).entity) === entityId,
    )
    .sort((a, b) => (String(a.operationId) < String(b.operationId) ? -1 : 1));
  return new Set(edits.map((op) => target(op.permission))).size === 1
    ? edits[0]
    : undefined;
}

/** Null: records of the type can have codes. Otherwise why not, as part of a
 * sentence ("..., because it has no page of its own"). */
export function recordCodeRefusal(
  def: unknown,
  entityId: string,
): string | null {
  if (!active(rows(def, 'entities').find((e) => e.entityId === entityId)))
    return 'it is not in use';
  if (!canShowChanges(def, entityId))
    return 'it has no page of its own that a code could open';
  if (!editOf(def, entityId))
    return 'nobody can edit its records, so nobody could add a code';
  return null;
}

/** What does not hold together, in words, or null. */
export function recordCodeProblem(
  def: unknown,
): { readonly entityId: string; readonly message: string } | null {
  for (const { entityId } of recordCodesOf(def)) {
    const why = recordCodeRefusal(def, entityId);
    if (why)
      return {
        entityId,
        message: `Records of this type cannot have codes, because ${why}.`,
      };
  }
  return null;
}

export interface BoundRecordCodes extends RecordCodeType {
  /** The type's own read right: who may see the codes of a record. */
  readonly readPermissionId: string;
  /** The type's own edit: who may do it may add and take off codes. */
  readonly editOperationId: string;
  readonly editPermissionId: string;
  /** The types whose records name one batch or unit of a record of this one. */
  readonly parts?: readonly Omit<NumberedPart, 'ofEntityId'>[];
}

export const bindRecordCodes = (def: unknown): readonly BoundRecordCodes[] => {
  const numbered = numberedParts((key) => rows(def, key));
  return recordCodesOf(def).map((type) => {
    const parts = numbered.flatMap(({ ofEntityId, ...part }) =>
      ofEntityId === type.entityId ? [part] : [],
    );
    const read = recordReadQuery(
      { operations: rows(def, 'operations'), queries: rows(def, 'queries') },
      type.entityId,
    ) as Json | undefined;
    const edit = editOf(def, type.entityId);
    return {
      ...type,
      readPermissionId: target(read?.permission),
      editOperationId: String(edit?.operationId),
      editPermissionId: target(edit?.permission),
      ...(parts.length && { parts }),
    };
  });
};

/** Whether a company lets the camera of a phone read its codes. */
export const cameraReads = (surfacePayload: unknown): boolean =>
  pinnedRecordCodes(surfacePayload).some(({ camera }) => camera);

/** The types of a pinned surface payload whose records can have codes. */
export const pinnedRecordCodes = (
  surfacePayload: unknown,
): readonly BoundRecordCodes[] =>
  (
    surfacePayload as {
      readonly recordCodes?: readonly BoundRecordCodes[];
    } | null
  )?.recordCodes ?? [];
