import type { PoolClient } from 'pg';
import { z } from 'zod';

/**
 * ACCT-DOC-COVERAGE: the provider reader of the one generic "no journal
 * entry" count (`platform.ledger_posting_coverage`, design ACCT-DOC-POSTING
 * section 4). Unmounted in this packet: statements, the tax summary and close
 * call it when they mount (design-read amendment 3). The caller runs it on a
 * trusted request read (tenant, environment and principal set), pinned to the
 * release and fence it decided under.
 */
export const POSTING_COVERAGE_MISSING_REASONS = [
  'noDisposition',
  'undeclared',
  'booksNotStarted',
  'voidNotReversed',
] as const;
const reason = z.enum([
  'posted',
  'zeroTotal',
  ...POSTING_COVERAGE_MISSING_REASONS,
]);
/** A stored value that is not three capital letters is counted under null. */
const currency = z
  .string()
  .regex(/^[A-Z]{3}$/u)
  .nullable();
const count = z.int().min(0);
/** (currency or '', sha256 of type:record): a cursor that names no document. */
const seek = z.tuple([
  z.union([z.string().regex(/^[A-Z]{3}$/u), z.literal('')]),
  z.string().regex(/^[0-9a-f]{64}$/u),
]);
const row = z.discriminatedUnion('withheld', [
  z.strictObject({
    currency_code: currency,
    reason: z.enum(POSTING_COVERAGE_MISSING_REASONS),
    withheld: z.literal(true),
    seek,
  }),
  z.strictObject({
    currency_code: currency,
    reason: z.enum(POSTING_COVERAGE_MISSING_REASONS),
    withheld: z.literal(false),
    source_type_id: z.string(),
    record_id: z.uuid(),
    number: z.string().nullable(),
    day: z.iso.date().nullable(),
    seek,
  }),
]);
const coverage = z.strictObject({
  kind: z.literal('coverage'),
  meta: z.strictObject({
    company: z.uuid(),
    from: z.iso.date(),
    to: z.iso.date(),
    booksStart: z.iso.date().nullable(),
    closedThrough: z.iso.date().nullable(),
    readInstant: z.string(),
  }),
  totals: z.array(z.strictObject({ currency_code: currency, reason, count })),
  missing: z.array(z.strictObject({ currency_code: currency, count })),
  rows: z.array(row).max(51),
});
const narrow = z.strictObject({ kind: z.literal('narrow') });

export type PostingCoverage = z.infer<typeof coverage>;
export type PostingCoverageAnswer =
  | (Omit<PostingCoverage, 'rows'> & {
      rows: PostingCoverage['rows'];
      next: z.infer<typeof seek> | null;
    })
  | { kind: 'narrow' }
  | { kind: 'unavailable' };

export interface PostingCoverageAsk {
  readonly company: string;
  readonly releaseId: string;
  readonly fence: string | number;
  readonly epoch: string;
  readonly from: string;
  readonly to: string;
  readonly after?: z.infer<typeof seek> | null;
  readonly pageSize?: number;
}

/** One page of the count. A malformed answer is unavailable, never a figure. */
export async function readPostingCoverage(
  client: PoolClient,
  ask: PostingCoverageAsk,
): Promise<PostingCoverageAnswer> {
  const pageSize = ask.pageSize ?? 50;
  if (ask.after != null && !seek.safeParse(ask.after).success)
    return { kind: 'unavailable' };
  const raw = (
    await client.query<{ answer: unknown }>(
      'SELECT platform.ledger_posting_coverage($1,$2,$3,$4,$5,$6,$7,$8) AS answer',
      [
        ask.company,
        ask.releaseId,
        ask.fence,
        ask.epoch,
        ask.from,
        ask.to,
        ask.after ? JSON.stringify(ask.after) : null,
        pageSize,
      ],
    )
  ).rows[0]?.answer;
  if (narrow.safeParse(raw).success) return { kind: 'narrow' };
  const parsed = coverage.safeParse(raw);
  if (!parsed.success) return { kind: 'unavailable' };
  const rows = parsed.data.rows.slice(0, pageSize);
  return {
    ...parsed.data,
    rows,
    next: parsed.data.rows.length > pageSize ? rows.at(-1)!.seek : null,
  };
}
