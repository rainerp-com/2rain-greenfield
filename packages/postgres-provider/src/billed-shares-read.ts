/**
 * EVERY-LINKED-1: what the bills of a record's lines charge in shares, from
 * the figures stored with each bill line (0281), never worked out again.
 */
import type { PoolClient } from 'pg';

import {
  billedShares,
  NOTHING_BILLED,
  type BilledShares,
  type StoredShare,
} from '../../canonical-model/src/bill-share.js';
import { DOCGEN_CAPABILITY } from '../../canonical-model/src/document-generation.js';
import { decimalUnits } from '../../canonical-model/src/line-stock.js';

/** One line of a record billed in shares, as its page tells it. */
export interface LineShares {
  readonly name: string;
  readonly currency: string | null;
  readonly agreedMinor: bigint;
  readonly depositMinor: bigint | null;
  readonly issued: BilledShares;
  /** On a draft bill as it was drafted; the next press may change it. */
  readonly drafted: BilledShares;
}
export const NO_SHARES = { issued: NOTHING_BILLED, drafted: NOTHING_BILLED };

const CENT = decimalUnits('0.01');
/** A stored amount in cents; a blank one is nothing. */
export const minorOf = (amount: string | null) =>
  decimalUnits(amount ?? '0') / CENT;

/** By line: on issued bills, and on the drafts that stand as drafted. */
export async function sharesOf(
  client: PoolClient,
  company: string,
  keyPrefix: string,
  onDrafts: ReadonlySet<string>,
): Promise<ReadonlyMap<string, Pick<LineShares, 'issued' | 'drafted'>>> {
  const { rows } = await client.query<
    StoredShare & { source: string; line_id: string; issued: boolean }
  >(
    `SELECT s.line_id::text, s.sources#>>'{0,recordId}' AS source, s.issued,
            s.share_percent::text, s.share_agreed_minor::text, s.share_minor::text,
            s.share_deposit_agreed_minor::text, s.share_deposit_minor::text
       FROM platform.open_item_supplied_by_key_prefix($1,$2,$3) s
      WHERE NOT s.released AND s.share_percent IS NOT NULL`,
    [DOCGEN_CAPABILITY, company, keyPrefix],
  );
  return new Map(
    [...new Set(rows.map((row) => row.source))].map((source) => {
      const mine = rows.filter((row) => row.source === source);
      return [
        source,
        {
          issued: billedShares(mine.filter((row) => row.issued)),
          drafted: billedShares(
            mine.filter((row) => !row.issued && onDrafts.has(row.line_id)),
          ),
        },
      ] as const;
    }),
  );
}
