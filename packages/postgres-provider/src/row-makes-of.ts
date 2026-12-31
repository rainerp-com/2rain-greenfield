/**
 * BANK-RULES-1: what was made of rows, asked for these rows alone, however many
 * were booked over the years.
 */
import type { Pool } from 'pg';

import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { withTrustedRequestTransaction } from './request-context.js';

export interface MadeOfRow {
  /** The types of what stands; null where this person may not read one. */
  readonly stands: readonly (string | null)[];
  /** A person took back something that was made of it. */
  readonly undone: boolean;
}
/** By the key of each row; one that nothing was ever made of is not in it. */
export async function madeOfRows(
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
  thing: string,
  keys: readonly string[],
): Promise<ReadonlyMap<string, MadeOfRow>> {
  const found = new Map<
    string,
    { stands: (string | null)[]; undone: boolean }
  >();
  if (!keys.length) return found;
  for (const { row, type, live } of await makesOf(
    pool,
    view,
    company,
    thing,
    keys,
  )) {
    const one = found.get(row) ?? { stands: [], undone: false };
    if (live) one.stands.push(type);
    else one.undone = true;
    found.set(row, one);
  }
  return found;
}
/** Without rows: what this person made in the last day, and stands. */
export const makesOf = async (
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
          live: boolean;
        }>(
          'SELECT make_id::text AS make, thing, row_key AS row, record_type_id AS type, live FROM platform.row_makes_of($1,$2,$3,$4)',
          [company, view.release.releaseId, thing, keys],
        ),
      'read committed',
    )
  ).rows;
