/**
 * BANK-RULES-1: what stands made of rows, asked for these rows alone, however many
 * were booked over the years.
 */
import type { Pool } from 'pg';

import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { withTrustedRequestTransaction } from './request-context.js';

/** What stands made of these rows, by the key of each: the types of it, null where
 * this person may not read one. */
export async function madeOfRows(
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
  thing: string,
  keys: readonly string[],
): Promise<ReadonlyMap<string, readonly (string | null)[]>> {
  const found = new Map<string, (string | null)[]>();
  if (!keys.length) return found;
  for (const { row, type } of await livesOf(pool, view, company, thing, keys)) {
    const types = found.get(row) ?? [];
    types.push(type);
    found.set(row, types);
  }
  return found;
}
/** Without rows: what this person made in the last day. */
export const livesOf = async (
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
  thing: string | null,
  keys: readonly string[] | null,
) =>
  (
    await withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        client.query<{
          make: string;
          thing: string;
          row: string;
          type: string | null;
        }>(
          'SELECT make_id::text AS make, thing, row_key AS row, record_type_id AS type FROM platform.row_makes_live($1,$2,$3,$4)',
          [company, view.release.releaseId, thing, keys],
        ),
      'read committed',
    )
  ).rows;
