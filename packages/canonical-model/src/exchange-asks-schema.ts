import { z } from 'zod';

/**
 * EXCHANGE-ASKS-1: what a company wants to know of an exchange, on the
 * `swap` of a booking role. Each part is there only when the company chose it;
 * a role without any keeps its bytes.
 */

/** A lower runtime would exchange without asking and write nothing down.
 * Provisional; renumbered at integration. */
export const EXCHANGE_ASKS_OPERATION_READER = 252;

// The language schemas import this file, so it declares its own ID shape.
const id = z
  .string()
  .min(5)
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );

/** The record one exchange is written down as, once the first was out. */
export const ExchangeRecord = z.strictObject({
  entityId: id,
  /** Its links: to the record that booked, and to the one that comes back. */
  ownerRelationId: id,
  backRelationId: id,
  /** and to the one that goes out. */
  outRelationId: id.optional(),
  /** Fields and links of the record that booked, or of the one that comes
   * back, copied onto it. */
  header: z
    .array(z.strictObject({ to: id, from: id }))
    .min(1)
    .max(24)
    .optional(),
  /** Its date that is the day of the exchange, */
  dayFieldId: id.optional(),
  /** and its text that is the reason. */
  reasonFieldId: id.optional(),
  /** The action that calls it off when the exchange is undone. */
  undoOperationId: id.optional(),
});
export type ExchangeRecord = z.infer<typeof ExchangeRecord>;

export const ExchangeAsks = z.strictObject({
  /** Only for one with the same record in this link of the booked type. */
  sameRelationId: id.optional(),
  /** A reason must be typed. */
  reason: z.literal(true).optional(),
  record: ExchangeRecord.optional(),
});
export type ExchangeAsks = z.infer<typeof ExchangeAsks>;
