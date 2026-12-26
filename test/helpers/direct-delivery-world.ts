/**
 * DROP-SHIP-1: the steps a person takes in a business whose supplier can
 * deliver straight to the customer, over the world of PART-FOR-JOB-1.
 */
import assert from 'node:assert/strict';
import { Pool } from 'pg';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import { orderedForRead } from '../../packages/postgres-provider/src/ordered-for-read.js';
import { withReadSnapshot } from '../../packages/postgres-provider/src/request-context.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { DIRECT, SITE } from './direct-delivery-designs.js';
import { partForRecordBooks } from './part-for-record-books.js';
import {
  ARRIVAL,
  entity,
  field,
  JOB,
  ns,
  ORDER,
  SENT,
} from './part-for-record-designs.js';
import type { PartForRecordWorld } from './part-for-record-world.js';

export const RECEIVE = `${ns}operation.${ARRIVAL}_action_receive_stock`;
export const SEND_BACK = `${ns}operation.${SENT}_action_move_goods`;
export const STOCK = deriveLineStockIds(entity(`${JOB}_lines`));

/** The books of the company, with goods that can go back in them. */
export async function directBooks(w: PartForRecordWorld, pool: Pool) {
  const books = await partForRecordBooks(w, pool);
  await books.books.enable(STOCK.returnOperationId);
  await books.books.enable(SEND_BACK);
  return books;
}

/** The database's own comparison of goods, costs and books, to the cent. */
export async function stockDifference(w: PartForRecordWorld, pool: Pool) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query(
      "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
      w.scope.slice(0, 2),
    );
    const { rows } = await db.query<{ difference: string; first: unknown }>(
      'SELECT difference::text, first_movement AS first FROM north_star_internal.stock_books_reconcile($1)',
      [w.scope[2]],
    );
    return rows;
  } finally {
    await db.query('ROLLBACK');
    db.release();
  }
}

export function directSteps(
  w: PartForRecordWorld,
  pool: Pool,
  /** What the customer pays for each unit, where the design bills it. */
  price?: string,
) {
  /** A job whose lines (item, needed, delivered by the supplier) are open. */
  const job = async (
    name: string,
    parts: readonly (readonly [string, string, boolean])[],
    open = true,
  ) => {
    const made = await w.job(
      name,
      parts.map(([item, needed]) => [item, needed] as const),
      true,
      'Part',
      price,
    );
    await change(JOB, made.recordId, { [SITE]: '12 Sample Road' });
    for (const [k, [, , direct]] of parts.entries())
      if (direct)
        await change(`${JOB}_lines`, made.lines[k]!, { [DIRECT]: true });
    if (open) await w.move(JOB, made.recordId, 'open');
    return made;
  };
  const change = async (
    type: string,
    recordId: string,
    patch: Readonly<Record<string, ImmutableJsonValue>>,
  ) =>
    w.world.invoke(`${type}_update`, {
      recordId,
      expectedRevision: (await w.world.read(type, recordId)).revision,
      patch,
    });
  /** What the person reads before the yes, and the yes itself. */
  const review = (operationId: string, recordId: string) =>
    w.runtime.entry.run(w.manager, (view) =>
      w.runtime.operationGateway.prepareIssueConfirmation(
        view,
        operationId,
        recordId,
        COMPANY,
      ),
    );
  const confirm = (
    operationId: string,
    reviewed: Awaited<ReturnType<typeof review>>,
    idempotencyKey: string = crypto.randomUUID(),
  ) =>
    w.runtime.entry.run(w.manager, (view) =>
      w.runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: reviewed.review.input,
          confirmationGrant: reviewed.grant,
          idempotencyKey,
        },
        w.runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
  /** What an order's page says of its first line. */
  const purpose = async (order: string) => {
    // As the page reads it: without the rights of the test's own login.
    const reader = new Pool({
      ...pool.options,
      user: 'north_star_runtime',
      max: 4,
    });
    const orderedFor = orderedForRead(w.runtime.queryGateway, reader);
    const read = await w.runtime.entry
      .run(w.manager, (view) =>
        withReadSnapshot(reader, () =>
          orderedFor.forOrder(view, COMPANY, {
            entityId: entity(ORDER),
            recordId: order,
          }),
        ),
      )
      .finally(() => reader.end());
    assert.ok(read?.status === 'ready', JSON.stringify(read));
    return read.lines[0]!.says;
  };
  const movement = w.table(entity('inventory_movement'));
  const at = (name: string) =>
    movement.column(field(`inventory_movement_${name}`));
  /** Every movement of an item, in book order, and what then lies anywhere. */
  const moved = async (item: string) =>
    (
      await pool.query<{ delta: string; at: Date }>(
        `SELECT trim_scale(${at('quantity_delta')})::text AS delta, ${at('effective_at')} AS at
           FROM ${movement.name} WHERE ${at('item_id')}::text = $1
          ORDER BY ${at('effective_at')}, ${at('recorded_at')}`,
        [item],
      )
    ).rows;
  const onHand = async (item: string) =>
    (await moved(item)).reduce((sum, m) => sum + Number(m.delta), 0);
  /** Frozen cents of each movement of an item, in the order they were booked. */
  const cents = async (item: string) =>
    (
      await pool.query<{ minor: string }>(
        `SELECT k.minor_delta::text AS minor FROM platform.inventory_movement_facts m
           JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
          WHERE m.item_id = $1 ORDER BY m.recorded_at`,
        [item],
      )
    ).rows.map((r) => Number(r.minor) / 100);
  /** What the record cost, as its own page says it. */
  const cost = async (recordId: string) => {
    const pl = (await w.world.read(JOB, recordId)).costObjectProfitAndLoss;
    assert.equal(pl?.status, 'available', JSON.stringify(pl));
    return pl.totals?.[0]?.cost ?? '0.00';
  };
  /** The slips of a job, with their stage, oldest first. */
  const slipEntity = w.storage.entities.find(
    (e) => e.entityId === STOCK.slipEntityId,
  )!;
  const forJob = w.storage.relations.find(
    (r) =>
      r.sourceEntityId === STOCK.slipEntityId &&
      r.targetEntityId === entity(JOB),
  )!.relationColumn.physicalName;
  const stage = [
    ...slipEntity.columns.map((c) => [c.canonicalFieldId, c.physicalName]),
    ...slipEntity.derivedStateFields.map((c) => [c.fieldId, c.physicalName]),
  ].find(([id]) => id?.includes(':derived_state_field.'))?.[1];
  const slips = async (jobId: string) =>
    (
      await pool.query<{ id: string; state: string }>(
        `SELECT record_id::text AS id, regexp_replace(${stage}, '^.*_', '') AS state
           FROM north_star_module.${slipEntity.physicalTableName}
          WHERE ${forJob} = $1 ORDER BY 1`,
        [jobId],
      )
    ).rows;
  return {
    job,
    change,
    review,
    confirm,
    moved,
    onHand,
    cents,
    cost,
    slips,
    purpose,
  };
}

export const refusal = async (work: Promise<unknown>) => {
  try {
    return JSON.stringify(await work);
  } catch (error) {
    return String((error as Error).message);
  }
};
