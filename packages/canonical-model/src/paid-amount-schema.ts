/**
 * OUTSIDE-1-A7: the shape of "so much is paid" on the condition `billsPaid`: an
 * amount the company names, or a money field of the record. Apart from what
 * works it out, for the language's schemas import it.
 */
import { z } from 'zod';

const id = z
  .string()
  .min(5)
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
const code = z.string().regex(/^[A-Z]{3}$/u);
/** Whole cents, more than nothing, written in one way only. */
export const FIXED_AMOUNT = /^(?!0\.00$)(?:0|[1-9]\d{0,11})\.\d{2}$/u;
const fixed = z.strictObject({
  value: z.string().regex(FIXED_AMOUNT),
  currency: code,
});

export const PaidAmount = z.union([fixed, z.strictObject({ fieldId: id })]);
export type PaidAmount = z.infer<typeof PaidAmount>;

/** The record's own links that name its customer: the money of nobody else
 * counts. None: no link says who that is, and what is held for it counts. */
const customers = { customerRelationIds: z.array(id).max(64) };
export const CompiledPaidAmount = z.union([
  fixed.extend(customers),
  z.strictObject({
    ...customers,
    fieldId: id,
    label: z.string().min(1).max(200),
    currency: z.union([
      z.strictObject({ code }),
      z.strictObject({ fieldId: id }),
    ]),
    /** The get of the record: who may not read it is told no figure. */
    readQueryId: id,
  }),
]);
export type CompiledPaidAmount = z.infer<typeof CompiledPaidAmount>;

/** A lower runtime would refuse the catalogue as malformed. Provisional:
 * renumbered at merge. */
export const PAID_AMOUNT_OPERATION_READER = 312;
