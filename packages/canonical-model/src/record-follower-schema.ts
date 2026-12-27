import { z } from 'zod';

/**
 * RECORD-FOLLOWS-1: one optional block of an application definition. An entry
 * says that records of one type each have one record of another type that
 * follows them: a button makes it when the first record gets a date or
 * reaches a stage, its date moves along, and it is called off when the first
 * one no longer needs it. All of it happens inside the press of a person and
 * nothing is stored here: the link back is the relation between the two.
 */
export function recordFollowerSchemas(id: z.ZodType<string>) {
  const stages = z.array(id).min(1).max(12);
  const follower = z.strictObject({
    /** The button that makes it; it names both types, copies and link back. */
    operationId: id,
    /** The first record's date, and the follower's date that goes with it. */
    date: z
      .strictObject({
        from: id.optional(),
        to: id,
        /** RENT-STOPS-1: the booking role of the first record whose stop of the
         * charge gives the day; while there is none, `from` does, if named. */
        stopOf: id.optional(),
      })
      .refine((date) => date.from !== undefined || date.stopOf !== undefined)
      .optional(),
    /** The stages of the first record in which it is needed. */
    stateIds: stages.optional(),
    /** The stages of a record the first one links to, needed as well. */
    above: z.strictObject({ relationId: id, stateIds: stages }).optional(),
    /** The follower's stages in which it still follows; in any other it is
     * started, and left alone. None for a type without stages. */
    followStateIds: stages.optional(),
    /** The follower's own actions: one that calls it off for each stage in
     * which it follows, and the one that takes it up again. */
    callOffOperationIds: z.array(id).min(1).max(12).optional(),
    takeUpOperationId: id.optional(),
    /** A person without the right: stop the press, or go on and say so. */
    withoutRight: z.enum(['stop', 'goOn']),
  });
  return { recordFollowers: z.array(follower).min(1).max(64).optional() };
}
export type RecordFollower = NonNullable<
  z.infer<ReturnType<typeof recordFollowerSchemas>['recordFollowers']>
>[number];
