import type { Pool } from 'pg';
import { COMPANY } from '../agent/agent-world.js';
import { FINISHED, UNDONE, type FinishWorld } from './finish-world.js';
import { ns } from './part-for-record-designs.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from './stock-tracking-owner.js';

/** One line of a finish: its number, when it has one, and how many. */
export type Numbered = readonly [number: string | null, quantity: string];
export const pieces = (...numbers: readonly string[]): Numbered[] =>
  numbers.map((number) => [number, '1'] as const);

/** NUMBERS-MANY-1: finishes of several lines, on the ordinary finish world. */
export async function numbersManySteps<
  W extends Pick<
    FinishWorld,
    'scope' | 'world' | 'instant' | 'main' | 'move' | 'item' | 'linesOf'
  >,
>(w: W, pool: Pool) {
  const [tenantId, environmentId] = w.scope as [string, string];
  const scope = { tenantId, environmentId };
  await switchStockTracking(
    pool,
    scope,
    await seatStaffAccount(pool, scope, 'staff-owner'),
    COMPANY,
  );
  const followed = (sku: string, by: 'unit' | 'batch') =>
    w.item(sku, { tracking: `${ns}option.item_tracking_${by}` });
  /** One document that finishes all of `lines`, ready to go into stock. */
  const several = async (
    job: string,
    item: string,
    lines: readonly Numbered[],
    usedFor?: string,
  ) => {
    const { recordId } = await w.world.create(
      FINISHED,
      {
        name: 'Finish',
        finished_at: w.instant(),
        ...(usedFor && { cost_so_far_was_for_how_many: usedFor }),
      },
      { made_on: job },
    );
    for (const [at, [number, quantity]] of lines.entries())
      await w.world.create(
        `${FINISHED}_lines`,
        {
          line_number: String(at + 1),
          quantity,
          unit: 'EA',
          ...(number && { lot_or_serial_number: number }),
        },
        { parent: recordId, item, stock_location: w.main },
      );
    await w.move(FINISHED, recordId, 'mark_ready');
    return recordId;
  };
  /** The document that takes these lines of `finish` out again, ready. */
  const backOut = async (
    finish: string,
    lines: readonly (readonly [line: number, quantity: string])[],
  ) => {
    const from = await w.linesOf(FINISHED, finish);
    const { recordId } = await w.world.create(
      UNDONE,
      { name: 'Undo', taken_out_at: w.instant() },
      { finish },
    );
    for (const [at, [line, quantity]] of lines.entries())
      await w.world.create(
        `${UNDONE}_lines`,
        { line_number: String(at + 1), quantity, unit: 'EA' },
        { parent: recordId, finished_line: from[line]! },
      );
    await w.move(UNDONE, recordId, 'mark_ready');
    return recordId;
  };
  /** What stands on each received line of one document, by its number. */
  const costs = async (finish: string) =>
    Object.fromEntries(
      (
        await pool.query<{ number: string; minor: string }>(
          `SELECT coalesce(l->>'trackingNumber','') AS number,
                  (SELECT coalesce(sum(s.share_minor),0)::text FROM platform.stock_cost_shares s WHERE s.movement_id=m.movement_id) AS minor
             FROM platform.inventory_document_grants a CROSS JOIN LATERAL jsonb_array_elements(a.reviewed->'lines') l
             JOIN platform.inventory_movement_facts m ON (m.transaction_id,m.source_line_id::text)=(a.transaction_id,l->>'id')
            WHERE a.source_record_id=$1 AND a.consumed_at IS NOT NULL ORDER BY 1`,
          [finish],
        )
      ).rows.map(({ number, minor }) => [number, minor]),
    );
  /** How many entries the press of this document wrote. */
  const entries = async (document: string) =>
    Number(
      (
        await pool.query<{ n: string }>(
          'SELECT count(DISTINCT entry_id)::text AS n FROM platform.stock_cost_additions WHERE source_record_id=$1',
          [document],
        )
      ).rows[0]!.n,
    );
  return { ...w, followed, several, backOut, costs, entries };
}
