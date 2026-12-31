/**
 * EXPLAIN-1: what a company chooses for "say what changed", on any report with
 * two columns: from which change on a line is over its limit, and by what it is
 * taken apart. It names no source, type or account.
 */
import { z } from 'zod';

/** A lower runtime does not know the choice and could not run the report. */
export const EXPLAIN_SURFACE_READER = 321;

export const MOST_CAUSES = 10;
export const MOST_TRIED = 8;

const amount = z
  .string()
  .regex(/^\d{1,15}(?:\.\d{1,6})?$/u)
  .describe('A number such as 500.00; 0 for every change');
export function explainSchema<Id extends z.ZodType<string>>(columnId: Id) {
  return z.strictObject({
    /** For each figure of the report that is explained, its own limit. */
    limits: z
      .array(
        z
          .strictObject({
            columnId,
            show: z.enum(['net', 'in', 'out']),
            /** By currency or unit; empty for a figure without one. */
            more: z
              .array(z.strictObject({ per: z.string().max(40), amount }))
              .min(1)
              .max(6)
              .optional(),
            /** Of the size of the column compared with. */
            percent: amount.optional(),
            over: z.enum(['both', 'either']),
          })
          .refine(
            ({ more, percent }) => more !== undefined || percent !== undefined,
            'A limit is an amount, a percent, or both.',
          ),
      )
      .min(1)
      .max(6),
    /** Columns that together make one cause. */
    by: z.array(columnId).min(1).max(3).optional(),
    /** Columns to try, the first that says enough counts. */
    try: z.array(columnId).min(1).max(MOST_TRIED).optional(),
    /** Beside a second list: the column of it that each of them meets. */
    on: z
      .array(
        z.strictObject({
          columnId,
          by: z.enum(['month', 'name', 'code']).optional(),
          loose: z.literal(true).optional(),
        }),
      )
      .min(1)
      .max(MOST_TRIED)
      .optional(),
    most: z.int().min(1).max(MOST_CAUSES),
  });
}
export type SourceExplain = z.infer<
  ReturnType<typeof explainSchema<z.ZodType<string>>>
>;
export type ExplainLimit = SourceExplain['limits'][number];

/** The columns a line may be taken apart by, in their order. */
export const causeColumns = ({
  by,
  try: tried,
}: SourceExplain): readonly string[] => by ?? tried ?? [];

/** Whether a stored report says what changed. */
export const saysWhatChanged = (body: unknown): boolean =>
  (body as { engine?: { explain?: unknown } } | undefined)?.engine?.explain !==
  undefined;
