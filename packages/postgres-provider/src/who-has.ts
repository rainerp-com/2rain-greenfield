/**
 * HAS-NOW-1: the one answer to "who has this now?" and "what does this record
 * still have?", as a value. It is read from the stored holds
 * (`platform.record_holds`, migrations 0264 and 0269): what a linked step
 * took, what a booking handed over, and whose clock runs. Pages, refusals and
 * rules take it from here and make their own sentence; nobody parses words.
 *
 * It names records by ID only. Whether a person may be told a holder's name is
 * decided where the sentence is made, by that person's own read of it.
 */
import type { PoolClient } from 'pg';
import { z } from 'zod';

import { asRuntime } from './record-holds.js';

const RecordRef = z.strictObject({
  entityId: z.string().min(1),
  recordId: z.string().min(1),
});
/** One thing one record has now. */
export const Has = z.strictObject({
  /** Which block handed it over: a linked step (also of a record opened about
   * it, or passed on by an exchange), a booking, or a person's clock. */
  source: z.enum(['step', 'exchange', 'opened', 'booking', 'clock']),
  /** The action that took it; of a booking its role, of a clock its block. */
  by: z.string().min(1),
  /** The link it was taken over; only of a step. */
  relationId: z.string().optional(),
  holder: RecordRef,
  held: RecordRef,
  since: z.string().min(1),
  /** What a booking agreed. Past it, the thing is still out. */
  until: z.string().optional(),
  /** One unit of a booked set or class, named by its booking already. */
  part: z.boolean(),
  /** False where nobody can end it any more: a clock whose person can no
   * longer sign in, a thing a step took that is archived since. */
  canEnd: z.boolean(),
  /** A clock open longer than the business's own "flag open after" hours. */
  forgotten: z.boolean(),
  /** The stage the thing stands in now; not of a clock's person. */
  stands: z.string().optional(),
  /** The clock of the person who asks: a step of their own can stop it. */
  mine: z.literal(true).optional(),
  /** The number of the line somebody is clocked in on; not of a record. */
  line: z.string().optional(),
});
export type Has = z.infer<typeof Has>;
export const HasNow = z.strictObject({
  /** Who has this record. Free means nobody, whichever block handed it over. */
  who: z.array(Has),
  /** What this record has, itself or through its lines. */
  has: z.array(Has),
  /** How many other records hold or confirmed a booking of this one. */
  waiting: z.number().int().nonnegative(),
  /** Where the records stand that this one's own steps move, by link; without
   * an entry where the link is empty or its record is archived. */
  links: z.record(z.string(), z.string()).optional(),
  /** The business's own time zone, in which a page writes the times. */
  zone: z.string().nullable(),
});
export type HasNow = z.infer<typeof HasNow>;

/** Read-only, in the caller's transaction; a writer has the record's row
 * locked, and whoever takes or gives back locks that row too. */
export async function hasNow(
  client: PoolClient,
  releaseId: string,
  record: { readonly entityId: string; readonly recordId: string },
): Promise<HasNow> {
  const { rows } = await asRuntime(client, () =>
    client.query<{ now: unknown }>(
      'SELECT north_star_internal.record_holds_of($1,$2,$3,NULL,NULL,NULL,NULL) AS now',
      [releaseId, record.entityId, record.recordId],
    ),
  );
  return HasNow.parse(rows[0]!.now);
}
