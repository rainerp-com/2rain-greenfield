/**
 * MONEY-ASKS-1: the one question "is this kept line on a void invoice", for
 * everything that turns a billed line into an amount to give back, to credit
 * or to bill by hand (`let-go.ts` of the canonical model says what a yes is).
 */
import type { Pool, PoolClient } from 'pg';

import type { LetGoLine } from '../../canonical-model/src/let-go.js';
import { pageSetRead } from './charge-page.js';
import { decimalUnits } from '../../canonical-model/src/line-stock.js';

export type LetGoLines = ReadonlyMap<string, LetGoLine>;

/** Of these billed lines, those a void left as not to be billed again. */
export async function letGoLines(
  client: Pick<Pool | PoolClient, 'query'>,
  lineIds: readonly string[],
): Promise<LetGoLines> {
  if (!lineIds.length) return new Map();
  const { rows } = await client.query<{
    line_id: string;
    item_id: string;
    recorded_on: string;
    recorded_by: string | null;
    share_minor: string | null;
  }>(
    `SELECT line_id::text, item_id::text, recorded_on, recorded_by, share_minor::text
       FROM north_star_internal.open_item_lines_let_go($1::uuid[])`,
    [[...new Set(lineIds)]],
  );
  return new Map(
    rows.map((row) => [
      row.line_id,
      {
        itemId: row.item_id,
        on: row.recorded_on,
        by: row.recorded_by,
        shareMinor: row.share_minor === null ? null : BigInt(row.share_minor),
      },
    ]),
  );
}

/** The same for the lines of one record, whose page asks for all its rows. */
export const letGoOnPage = (
  onClient: <T>(run: (client: PoolClient) => Promise<T>) => Promise<T>,
  lineIds: readonly string[],
): Promise<LetGoLines> =>
  pageSetRead('let-go', [...new Set(lineIds)], (ids) =>
    onClient((client) => letGoLines(client, ids)),
  );

/** What such a line still counts as billed of its slip: never more than is
 * out, for what came back of it is nobody's to credit. */
export const stillBilled = (quantity: string, out: string): string =>
  units(quantity) > units(out) ? out : quantity;
/** A stored decimal arrives at its column's scale. */
const units = (value: string) =>
  decimalUnits(value.includes('.') ? value.replace(/\.?0+$/u, '') : value);
