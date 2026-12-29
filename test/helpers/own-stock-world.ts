/**
 * BUILT-IN-OUT-1: the shipped application of a company that made its own
 * orders, arrivals (goods come in at a cost) and jobs (goods go out), with lots
 * and serial numbers followed. For tests of engines that need stock and must
 * not stand on the retired orders. Served over HTTP too (`origin`).
 */
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { booksChain } from './monthly-books-designs.js';
import assert from 'node:assert/strict';
import {
  ARRIVAL,
  entity,
  JOB,
  withoutOrderingFor,
  type Json,
} from './part-for-record-designs.js';
import {
  partForRecordService,
  type PartForRecordWorld,
} from './part-for-record-world.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from './stock-tracking-owner.js';
import type { Pool } from 'pg';

const STOCK = deriveLineStockIds(entity(`${JOB}_lines`));

/** That company's design with `more` of its own changes. */
export function ownStockDesign(more: readonly Json[] = []): Json {
  const applied = booksChain(more, withoutOrderingFor());
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return applied.authored as Json;
}

/** What a person of that company does with its goods. */
export function ownStockSteps(w: PartForRecordWorld) {
  /** Ordered and received at a cost: [number or null, quantity, unit cost]. */
  const arrives = async (
    item: string,
    lines: readonly (readonly [string | null, string, string])[],
    at = w.now(),
  ) => {
    const order = await w.order(
      'Order',
      lines.map(([, quantity]) => ({ item, quantity })),
    );
    const { recordId } = await w.world.create(
      ARRIVAL,
      { name: 'Arrival', currency: 'CAD', received_at: at },
      { source: order.recordId, location: w.main },
    );
    for (const [k, [number, quantity, cost]] of lines.entries())
      await w.world.create(
        `${ARRIVAL}_lines`,
        {
          line_number: String(k + 1),
          description: 'Entry',
          arrived: quantity,
          unit: 'EA',
          unit_cost: cost,
          ...(number !== null && { lot_or_serial: number }),
        },
        {
          parent: recordId,
          product: item,
          origin: order.lines[k]!,
          stock_location: w.main,
        },
      );
    await w.move(ARRIVAL, recordId, 'mark_ready');
    await w.receive(recordId);
    return recordId;
  };
  /** Taken from stock on a job of its own, by number. */
  const takes = async (
    item: string,
    quantity: string,
    trackingNumber?: string,
  ) => {
    const job = await w.job('Job', [[item, quantity]]);
    const slip = w.succeeded(
      await w.press(STOCK.takeOperationId, {
        recordId: job.recordId,
        quantities: [
          {
            lineId: job.lines[0]!,
            quantity,
            ...(trackingNumber !== undefined && { trackingNumber }),
          },
        ],
      }),
    ).recordId;
    await w.confirmTake(slip);
    return job;
  };
  return { arrives, takes };
}

export async function withOwnStock(
  slug: string,
  design: Json,
  run: (
    w: Awaited<ReturnType<typeof partForRecordService>> &
      ReturnType<typeof ownStockSteps> & { readonly pool: Pool },
  ) => Promise<void>,
): Promise<void> {
  await withEphemeralPostgres(
    slug,
    async ({ connection, pool }) => {
      const w = await partForRecordService(
        design,
        undefined,
        slug,
        connection,
        pool,
      );
      try {
        const scope = {
          tenantId: w.runtime.identity.tenantId,
          environmentId: w.runtime.identity.environmentId,
        };
        await switchStockTracking(
          pool,
          scope,
          await seatStaffAccount(pool, scope, 'staff-owner'),
          COMPANY,
        );
        await run({ ...w, ...ownStockSteps(w), pool });
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}
