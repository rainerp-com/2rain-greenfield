import assert from 'node:assert/strict';

import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import { EXPECTED } from './buying-orders.js';
import type { madeSteps } from './made-plan-world.js';
import {
  companyDay,
  entity,
  field,
  JOB,
  ORDER,
} from './part-for-record-designs.js';
import type { partForRecordStepsOf } from './part-for-record-world.js';

type World = Awaited<ReturnType<typeof partForRecordStepsOf>>;
type Pool = Parameters<typeof partForRecordStepsOf>[2];

/** BUY-ENOUGH-1: what happened to an item before today, and what a company says
 * of it. Everything is really done; only its day is moved back. */
export function enoughSteps(
  w: World,
  pool: Pool,
  m: ReturnType<typeof madeSteps>,
) {
  const stock = deriveLineStockIds(entity(`${JOB}_lines`));
  const movements = w.table(entity('inventory_movement'));
  const moved = (local: string) =>
    movements.column(field(`inventory_movement_${local}`));
  /** What moved of an item, where `which` says so, happened so many days ago. */
  const ago = async (item: string, days: number, which: string) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL session_replication_role = replica');
      const { rowCount } = await client.query(
        `UPDATE ${movements.name} SET ${moved('effective_at')} = now() - make_interval(days => $2),
                business_period = north_star_internal.inventory_business_period(tenant_id, now() - make_interval(days => $2))
          WHERE ${moved('item_id')}::text = $1 AND ${which}`,
        [item, days],
      );
      assert.ok(rowCount, 'nothing of it moved');
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  };
  /** So many are taken for a job, today; the slip they are on. */
  const take = async (item: string, taken: string) => {
    const { recordId } = await w.world.create(
      JOB,
      { name: `Used ${item.slice(0, 8)}` },
      { location: w.main },
    );
    await w.world.create(
      `${JOB}_lines`,
      { line_number: '1', description: 'Part', needed: taken },
      { parent: recordId, product: item },
    );
    await w.move(JOB, recordId, 'open');
    const slip = w.succeeded(
      await w.press(stock.takeOperationId, { recordId }),
    ).recordId;
    await w.posted(stock.issueOperationId, slip);
    return slip;
  };
  /** So many came 40 days ago, and so many were taken 10 days ago. */
  const used = async (item: string, came: string, taken: string) => {
    await m.stock(item, came);
    await ago(item, 40, `${moved('quantity_delta')} > 0`);
    await take(item, taken);
    await ago(item, 10, `${moved('quantity_delta')} < 0`);
  };
  const setDay = async (
    type: string,
    id: string,
    column: string,
    day: number,
  ) =>
    pool.query(
      `UPDATE ${w.table(entity(type)).name} SET ${w.table(entity(type)).column(column)} = $2 WHERE record_id = $1`,
      [id, companyDay(day)],
    );
  /** Rows of a table once more for each of `more`, but for what `changes`. */
  const again = async (
    table: string,
    which: string,
    more: string,
    changes: string,
  ) => {
    const { rows } = await pool.query<{ name: string }>(
      `SELECT quote_ident(attname) AS name FROM pg_attribute
        WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped
          AND attgenerated = '' AND attidentity = ''`,
      [table],
    );
    const names = rows.map(({ name }) => name);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL session_replication_role = replica');
      const { rowCount } = await client.query(
        `INSERT INTO ${table} (${names.join(', ')})
           SELECT ${names.map((name) => `made.${name}`).join(', ')}
             FROM ${more} CROSS JOIN (SELECT * FROM ${table} WHERE ${which}) one
            CROSS JOIN LATERAL jsonb_populate_record(NULL::${table}, to_jsonb(one) || ${changes}) made`,
      );
      await client.query('COMMIT');
      return rowCount;
    } finally {
      client.release();
    }
  };
  /** These records were written so many days ago. */
  const writtenAgo = async (ids: readonly string[], days: number) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL session_replication_role = replica');
      const { rowCount } = await client.query(
        `UPDATE platform.trust_business_change_documents
            SET recorded_at = recorded_at - make_interval(days => $2)
          WHERE record_id = ANY($1::text[])`,
        [ids, days],
      );
      assert.ok(rowCount, 'nothing was written of it');
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  };
  return {
    again,
    writtenAgo,
    stock,
    movements,
    moved,
    ago,
    take,
    used,
    setDay,
    expectedOn: (order: string, days: number) =>
      setDay(ORDER, order, EXPECTED, days),
    /** What the company typed into the fields it added to its items. */
    set: async (item: string, values: Readonly<Record<string, string>>) => {
      const items = w.table(entity('item'));
      for (const [local, value] of Object.entries(values))
        await pool.query(
          `UPDATE ${items.name} SET ${items.column(field(`custom_item_${local}`))} = $2 WHERE record_id = $1`,
          [item, value],
        );
    },
  };
}
