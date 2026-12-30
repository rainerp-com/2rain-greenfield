import { randomUUID } from 'node:crypto';

import pg from 'pg';

import { BehaviorRefusal } from '../../packages/canonical-model/src/act-behavior.js';
import {
  correctStock,
  type CorrectStockPort,
  type StockAnswers,
  type StockCorrection,
} from '../../packages/postgres-provider/src/stock-correct-behavior.js';
import {
  fulfillmentColumn,
  fulfillmentTable,
} from '../../packages/postgres-provider/src/fulfillment.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { governedStorageTarget } from './governed-storage-target.js';
import type { withOrderEntryFixture } from './order-entry-fixture.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from './stock-tracking-owner.js';

const ns = 'northstar.app';
export type StockFixture = Parameters<
  Parameters<typeof withOrderEntryFixture>[0]
>[0];
export type Followed = 'none' | 'batch' | 'unit';
export const OTHER_PLACE = '71000000-0000-4000-8000-000000000023';

/** BEHAVE-1: one company of the shipped application, and "correct stock" on it
 * by today's doors and by the blocks, which end at the same doors. */
export async function stockBehaviorWorld(fixture: StockFixture) {
  const target = await governedStorageTarget();
  const { tenantId, environmentId } = fixture.app.runtime.identity;
  const scope = { tenantId, environmentId };
  const entity = (local: string) =>
    target.entities.find((e) => e.entityId === `${ns}:entity.${local}`)!;
  const movement = entity('inventory_movement');
  const balance = entity('posted_stock_balance');
  const location = entity('location');
  const of = (local: string) =>
    fulfillmentColumn(movement, `inventory_movement_${local}`);
  const runtime = new pg.Pool({
    ...fixture.pool.options,
    user: 'north_star_runtime',
    max: 6,
  });
  const owner = await seatStaffAccount(fixture.pool, scope, 'staff-owner');

  /** The document as its form saves it, then Post: what a person does today. */
  const today = async (c: Partial<StockCorrection>, company: string) => {
    const recordId = randomUUID();
    const now = new Date().toISOString();
    const header = await fixture.create(
      'inventory_transaction',
      {
        actor_id: 'behave-1',
        effective_at: c.effectiveAt ?? now,
        recorded_at: now,
        reason_code: c.reasonCode ?? null,
        reason_narrative: c.reasonNarrative ?? null,
        source_type: 'inventoryTransaction',
        source_id: recordId,
        state: `${ns}:option.inventory_transaction_state_draft`,
        type: `${ns}:option.inventory_transaction_type_adjustment`,
      },
      {},
      true,
      recordId,
      company,
    );
    await fixture.create(
      'inventory_transaction_line',
      {
        from_location_id: c.fromLocationId ?? null,
        to_location_id: c.toLocationId ?? null,
        ...(c.itemId !== undefined && { item_id: c.itemId }),
        line_number: '1',
        ...(c.quantity !== undefined && { quantity: c.quantity }),
        unit_id: c.unitId ?? 'EA',
        tracking_number: c.trackingNumber ?? null,
      },
      { transaction: recordId },
      true,
      randomUUID(),
      company,
    );
    const posted = await fixture.invoke(
      'inventory_transaction_post',
      { recordId, expectedRevision: header.revision },
      randomUUID(),
    );
    if (posted.outcome !== 'succeeded') throw new Error(posted.outcome);
    return recordId;
  };
  const portOf = (company: string): CorrectStockPort<string> => ({
    storage: target,
    now: () => new Date().toISOString(),
    read: (work) =>
      fixture.app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=buyer' } },
        (view) =>
          withTrustedRequestTransaction(
            runtime,
            trustedContextForRequestRuntimeView(view),
            work,
          ),
      ),
    post: (correction) => today(correction, company),
  });
  const blocks = (
    way: 'add' | 'takeOff',
    given: Readonly<Record<string, unknown>>,
    answers?: StockAnswers,
    company = fixture.scope,
  ) =>
    correctStock(portOf(company), {
      company,
      way,
      given,
      ...(answers && { answers }),
    });

  let sku = 0;
  const newItem = async (mode: Followed) =>
    (
      await fixture.create(
        'item',
        {
          sku: `BEHAVE-${String(++sku)}`,
          name: `Specimen ${String(sku)}`,
          base_unit: 'EA',
          tracking: `${ns}:option.item_tracking_${mode}`,
        },
        {},
        false,
      )
    ).recordId;
  /** What Post wrote about an item, without what is new by nature. */
  const written = async (itemId: string) => ({
    movements: (
      await fixture.pool.query(
        `SELECT ${of('quantity_delta')}::text AS quantity, ${of('location_id')}::text AS place, ${of('tracking_number')} AS number,
                ${of('stock_dimension_set_version')} AS version, ${of('unit_id')} AS unit, ${of('posting_role')} AS role,
                ${of('reason_code')} AS reason, ${of('reason_narrative')} AS narrative
           FROM ${fulfillmentTable(movement)} WHERE tenant_id=$1 AND ${of('item_id')}=$2 ORDER BY ${of('recorded_at')}`,
        [tenantId, itemId],
      )
    ).rows,
    balances: (
      await fixture.pool.query(
        `SELECT ${fulfillmentColumn(balance, 'posted_stock_balance_posted_quantity')}::text AS quantity
           FROM ${fulfillmentTable(balance)} WHERE tenant_id=$1 AND ${fulfillmentColumn(balance, 'posted_stock_balance_item_id')}::text=$2 ORDER BY 1`,
        [tenantId, itemId],
      )
    ).rows,
  });
  const settings = (values: {
    reason?: 'codeOnly' | 'codeAndNarrative';
    below?: 'reject' | 'allow';
  }) =>
    fixture.pool.query(
      `UPDATE platform.inventory_posting_configurations SET adjustment_reason_requirement=coalesce($4,adjustment_reason_requirement),
          negative_stock=coalesce($5,negative_stock),revision=revision+1 WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)`,
      [
        tenantId,
        environmentId,
        fixture.scope,
        values.reason ?? null,
        values.below ?? null,
      ],
    );
  const { archivedAtColumn } = location.archive;
  let away: string[] = [];
  /** One place, as in a small shop, or as many as there were. */
  const onePlace = async (one: boolean) => {
    if (one)
      away = (
        await fixture.pool.query<{ id: string }>(
          `UPDATE ${fulfillmentTable(location)} SET ${archivedAtColumn}=now() WHERE tenant_id=$1 AND ${archivedAtColumn} IS NULL
             AND ${location.recordIdentity.column}<>$2 RETURNING ${location.recordIdentity.column}::text AS id`,
          [tenantId, fixture.location],
        )
      ).rows.map((r) => r.id);
    else
      await fixture.pool.query(
        `UPDATE ${fulfillmentTable(location)} SET ${archivedAtColumn}=NULL WHERE tenant_id=$1 AND ${location.recordIdentity.column}=ANY($2::uuid[])`,
        [tenantId, away],
      );
  };
  /** How a refusal is called: by its code, or else by its sentence. */
  const called = (error: unknown): string => {
    if (error instanceof BehaviorRefusal) return error.code;
    const e = error as { code?: unknown; message?: string };
    return typeof e.code === 'string' ? e.code : String(e.message);
  };
  return {
    blocks,
    called,
    close: () => runtime.end(),
    newItem,
    numbersOn: (company: string) =>
      switchStockTracking(fixture.pool, scope, owner, company),
    onePlace,
    settings,
    today,
    written,
  };
}
/** So many at a time: each on an item of its own. */
export async function together<T>(
  all: readonly T[],
  width: number,
  work: (one: T) => Promise<void>,
) {
  const queue = [...all];
  await Promise.all(
    Array.from({ length: width }, async () => {
      for (let one = queue.shift(); one !== undefined; one = queue.shift())
        await work(one);
    }),
  );
}
