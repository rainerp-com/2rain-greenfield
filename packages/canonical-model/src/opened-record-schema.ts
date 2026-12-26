import { z } from 'zod';

/**
 * GREEN-TAG-1: a confirmed step also opens one record of another type, in the
 * same transaction and under the same confirmation. The step is a lifecycle
 * move a person confirms, or the Confirm or Return of a unit booking. The new record is
 * made by its own type's ordinary create, line create and move, as the person
 * who confirmed and with that person's own permissions: nothing here grants
 * anything, and if any part is refused the step itself is refused.
 */

/** A lower runtime would make the step and open nothing. Operation family;
 * next above the base's top, renumbered at merge. */
export const OPENED_RECORD_OPERATION_READER = 188;
/** MADE-UNIT-1: a lower runtime would put a finished piece into stock without
 * its record. */
export const FINISHED_PIECE_OPERATION_READER = 248;
/** OPENED-FILLS-1: a lower runtime cannot ask for the unit a Confirm booked. */
export const OPENING_CONFIRM_OPERATION_READER = 249;
/** Most lines one opened record is given. */
export const OPENED_RECORD_LINE_CAP = 100;

// The language schemas import this file, so it declares its own ID shape.
const id = z
  .string()
  .min(5)
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
/** `record`: the record of the step. `booked`: what the booking holds, or the
 * returned one held. */
const start = z.enum(['record', 'booked']);
const copy = z.strictObject({ to: id, from: id });

export const OpenedRecordDefinition = z.strictObject({
  /** The record type one record of is opened. */
  entityId: id,
  /** Links of the new record to the record of the step and to what was booked. */
  links: z
    .array(z.strictObject({ relationId: id, to: start }))
    .min(1)
    .max(2),
  /** Fields and links of the record of the step, or of what was booked,
   * copied onto the new one; an ID names the type it belongs to. */
  header: z.array(copy).min(1).max(24).optional(),
  lines: z
    .strictObject({
      /** The new record's line table: its link to the new record. */
      toRelationId: id,
      /** The line table copied: its link to the record that holds it. */
      fromRelationId: id,
      /** Which record holds it, */
      of: start,
      /** or the record that one links to. */
      through: id.optional(),
      map: z.array(copy).min(1).max(24),
      /** Only the lines whose field has one of these values. */
      where: z
        .strictObject({ fieldId: id, values: z.array(id).min(1).max(12) })
        .optional(),
    })
    .optional(),
  /** Moves of the new record from its first stage; the first that can be made
   * now is made, with its own linked step. */
  moves: z.array(id).min(1).max(4).optional(),
});
export type OpenedRecordDefinition = z.infer<typeof OpenedRecordDefinition>;
