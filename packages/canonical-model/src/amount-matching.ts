import { z } from 'zod';

import { rows } from './record-fact.js';

/**
 * BANK-MATCH-1: what a company says about matching a line of an account with its
 * entries and open papers: how many days lie between them, which difference may be
 * booked, on which account, and what may be booked without asking a person. For all accounts, or for one by its number. A company that
 * says nothing compiles to the bytes it had, and no difference is booked for it. The
 * database reads it from the live release at each match (`bank_match_rule`).
 */
export const AMOUNT_MATCHING_OPERATION_READER = 313;
/** Where nothing is said; the database holds to the same (`bank_match_make`). */
export const MATCHING_DAYS_AFTER = 5;
export const MATCHING_DAYS_BEFORE = 5;
/** A paper nobody paid yet lies further back than a payment that is booked: where
 * nothing is said it is looked for over a quarter of a year. */
export const MATCHING_PAPER_DAYS_BEFORE = 90;
export const MATCHING_PAPER_DAYS_AFTER = 5;
export const MOST_MATCHING_PAPER_DAYS = 400;
export const MOST_MATCHING_DAYS = 60;
export const ACCOUNT_NUMBER = /^[A-Za-z0-9][A-Za-z0-9.-]{0,19}$/u;
export const MATCHING_AMOUNT = /^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/u;

export interface AmountMatching {
  /** The number of the account it is said of; null: every account without its own. */
  readonly account: string | null;
  readonly after: number;
  /** How many days before the bank it may be dated. */
  readonly before?: number;
  /** The same of a paper that no payment was made for yet. */
  readonly papers?: { readonly before: number; readonly after: number };
  /** What fits exactly may be booked without a person: up to an amount, and only
   * where it is said here also with a difference. Absent: a person is always asked. */
  readonly itself?: { readonly upTo?: string; readonly difference?: true };
  readonly difference?: {
    readonly most: string;
    /** The number of the income or cost account it is booked on. */
    readonly account: string;
  };
}

export const amountMatchingSchemas = {
  amountMatching: z
    .array(
      z.strictObject({
        account: z.string().regex(ACCOUNT_NUMBER).nullable(),
        after: z.int().min(0).max(MOST_MATCHING_DAYS),
        before: z.int().min(0).max(MOST_MATCHING_DAYS).optional(),
        papers: z
          .strictObject({
            before: z.int().min(0).max(MOST_MATCHING_PAPER_DAYS),
            after: z.int().min(0).max(MOST_MATCHING_PAPER_DAYS),
          })
          .optional(),
        itself: z
          .strictObject({
            upTo: z
              .string()
              .regex(MATCHING_AMOUNT)
              .refine((most) => Number(most) > 0)
              .optional(),
            difference: z.literal(true).optional(),
          })
          .optional(),
        difference: z
          .strictObject({
            most: z
              .string()
              .regex(MATCHING_AMOUNT)
              .refine((most) => Number(most) > 0),
            account: z.string().regex(ACCOUNT_NUMBER),
          })
          .optional(),
      }),
    )
    .min(1)
    .max(100)
    .refine(
      (all) => new Set(all.map((one) => one.account)).size === all.length,
      'amountMatching: one entry per account',
    )
    .optional(),
};

export const amountMatchingIn = (def: unknown): readonly AmountMatching[] =>
  rows(def, 'amountMatching') as unknown as readonly AmountMatching[];
export const declaresAmountMatching = (def: unknown): boolean =>
  amountMatchingIn(def).length > 0;
