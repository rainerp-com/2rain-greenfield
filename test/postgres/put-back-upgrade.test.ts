// postgres-suite: postgres-282 (estimate 150 s)
/**
 * RETURN-PART-2 on PostgreSQL: a design published before this packet asks
 * nothing and puts a slip back whole. Its owner's own change adds part returns;
 * what was confirmed before stays what it was, and what is still out can then
 * come back in part. (A repair order is a test case only.)
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { LineStockFigures } from '../../packages/canonical-model/src/line-stock.js';
import {
  lineStockPositionRead,
  slipStockPositionRead,
} from '../../packages/postgres-provider/src/line-stock-position-read.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { ent, lineStockMember, op } from '../helpers/line-stock-fixture.js';
import {
  MANAGER,
  NS,
  SLIP,
  prepareLineStockWorld,
} from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const HOST = ent('repair_order');
const PUT_BACK = 'custom_repair_order_lines_stock_draft_put_back';
const RETURN = `${NS}operation.custom_repair_order_lines_stock_return_put_back`;
const rejected = async (promise: Promise<unknown>) => {
  try {
    const r = (await promise) as { outcome?: string };
    return `not refused: ${String(r.outcome)}`;
  } catch (error) {
    const e = error as { code?: string; message?: string };
    return `${String(e.code)}: ${String(e.message)}`;
  }
};

test('RETURN-PART-2: a published design puts back parts only once its owner chose it', async (t) => {
  await withEphemeralPostgres(
    'put-back-upgrade',
    async ({ connection, pool }) => {
      const w = await prepareLineStockWorld(
        connection,
        pool,
        'put-back-upgrade',
        {
          hold: {
            on: [op('repair_order_action_parts_used')],
            releaseOn: [
              op('repair_order_action_cancel'),
              op('repair_order_action_invoice'),
              op('repair_order_action_reopen'),
            ],
          },
        },
      );
      try {
        const kit = await w.stockItem('KIT-1', '40');
        const gateway = () => w.app.runtime.queryGateway;
        const figures = (recordId: string) =>
          w.app.runtime.entry.run(MANAGER, (view) =>
            lineStockPositionRead(gateway())(view, COMPANY, {
              entityId: HOST,
              recordId,
            }),
          );
        const slipFigures = (recordId: string) =>
          w.app.runtime.entry.run(MANAGER, (view) =>
            slipStockPositionRead(gateway())(view, COMPANY, {
              entityId: SLIP,
              recordId,
            }),
          );
        const row = (all: readonly LineStockFigures[], lineId: string) => {
          const [table] = all;
          assert.ok(table?.status === 'ready', JSON.stringify(all));
          const l = table.lines.find((line) => line.lineId === lineId)!;
          return [l.ordered, l.taken, l.putBack, l.notAgain ?? '0', l.owed];
        };
        const slipRow = async (slipId: string) => {
          const slip = await slipFigures(slipId);
          assert.ok(slip?.status === 'ready', JSON.stringify(slip));
          return slip.lines.map((l) => [l.taken, l.putBack, l.stillOut]);
        };
        const slipLineIds = async (slipId: string) => {
          const slip = await slipFigures(slipId);
          assert.ok(slip?.status === 'ready');
          return slip.lines.map((l) => l.lineId);
        };
        const takeAll = async (recordId: string) => {
          w.succeeded(await w.take(recordId));
          const slip = (await w.slips(recordId)).find((s) =>
            s.state.endsWith('_ready'),
          )!;
          w.succeeded(await w.post(await w.review(slip.id)));
          return slip.id;
        };
        const draftBack = (
          recordId: string,
          input: Record<string, unknown> = {},
          idempotencyKey: string = randomUUID(),
        ) =>
          w.world.invoke(
            PUT_BACK,
            { recordId, ...input } as Record<string, ImmutableJsonValue>,
            { idempotencyKey },
          );
        const confirmBack = async (returnId: string) => {
          const reviewed = await w.review(returnId, RETURN);
          w.succeeded(await w.post(reviewed, RETURN));
          return reviewed.review.summary;
        };
        // ---- a design published before this packet
        const old = await w.order('OLD-1', [
          { description: 'Kits', qty: '4', item: kit },
        ]);
        const oldSlip = await takeAll(old.recordId);
        const older = await w.order('OLD-2', [
          { description: 'Kits', qty: '5', item: kit },
        ]);
        const openSlip = await takeAll(older.recordId);

        await t.test(
          'a published design puts a slip back whole until its owner changes it',
          async () => {
            const [line] = await slipLineIds(oldSlip);
            for (const input of [
              { quantities: [{ lineId: line!, quantity: '1' }] },
              { sendAgain: false },
              { place: w.van },
            ])
              assert.match(
                await rejected(draftBack(oldSlip, input)),
                /key outside its compiled contract/u,
                'a design changed without its owner',
              );
            const back = w.succeeded(await draftBack(oldSlip));
            await confirmBack(back.recordId);
            assert.deepEqual(
              row(await figures(old.recordId), old.lineIds[0]!),
              ['4', '4', '4', '0', '4'],
            );
          },
        );

        await w.ship(lineStockMember({ noun: 'parts' }, { partReturns: true }));
        await w.reloadPlan();

        await t.test(
          'after the change, what came back whole stays back and what was out comes back in part',
          async () => {
            assert.deepEqual(await slipRow(oldSlip), [['4', '4', '0']]);
            assert.match(
              await rejected(draftBack(oldSlip, { sendAgain: true })),
              /already been put back/u,
            );
            assert.deepEqual(await slipRow(openSlip), [['5', '0', '5']]);
            const [line] = await slipLineIds(openSlip);
            const back = w.succeeded(
              await draftBack(openSlip, {
                quantities: [{ lineId: line!, quantity: '2' }],
                sendAgain: true,
              }),
            );
            await confirmBack(back.recordId);
            assert.deepEqual(await slipRow(openSlip), [['5', '2', '3']]);
            assert.deepEqual(
              row(await figures(older.recordId), older.lineIds[0]!),
              ['5', '5', '2', '0', '2'],
            );
          },
        );

        await t.test(
          'the hold is as it was: what comes back to the shelf is held for the order again, what is set aside never is',
          async () => {
            const held = await w.order('HOLD-1', [
              { description: 'Kits', qty: '6', item: kit },
            ]);
            w.succeeded(
              await w.world.invoke('custom_repair_order_action_parts_used', {
                recordId: held.recordId,
                expectedRevision: 1,
              }),
            );
            const RESERVATION = `${NS}entity.reservation`;
            const field = (name: string) =>
              w.column(RESERVATION, `${NS}field.reservation_${name}`);
            const live = async () =>
              (
                await pool.query<{ quantity: string; location: string }>(
                  `SELECT trim_scale(sum(${field('quantity')}))::text AS quantity, ${field('location_id')} AS location
                     FROM ${w.table(RESERVATION)}
                    WHERE ${field('held_for_record')} = $1 AND ${field('state')} = $2
                    GROUP BY 2`,
                  [held.recordId, `${NS}option.reservation_state_active`],
                )
              ).rows;
            assert.deepEqual(await live(), [
              { quantity: '6', location: w.van },
            ]);
            const slip = await takeAll(held.recordId);
            assert.deepEqual(await live(), []);
            const bay = randomUUID();
            w.succeeded(
              await w.world.invoke('location_create', {
                recordId: bay,
                values: {
                  [`${NS}field.location_code`]: 'BAY',
                  [`${NS}field.location_name`]: 'Damaged bay',
                  [`${NS}field.location_type`]: `${NS}option.warehouse`,
                  [`${NS}field.location_status`]: `${NS}option.location_status_damaged`,
                },
                relations: {},
              }),
            );
            const [line] = await slipLineIds(slip);
            const back = async (
              quantity: string,
              more: Record<string, unknown>,
            ) => {
              const drafted = w.succeeded(
                await draftBack(slip, {
                  quantities: [{ lineId: line!, quantity }],
                  ...more,
                }),
              );
              await confirmBack(drafted.recordId);
            };
            await back('1', { sendAgain: true, place: bay });
            assert.deepEqual(
              await live(),
              [],
              'goods set aside were held for the order',
            );
            await back('2', { sendAgain: false });
            assert.deepEqual(
              await live(),
              [{ quantity: '1', location: w.van }],
              'only what the order still needs is held again',
            );
          },
        );
        const size = await pool.query<{ mb: string }>(
          'SELECT (sum(pg_database_size(oid)) / 1048576)::int::text AS mb FROM pg_database',
        );
        t.diagnostic(`databases at the end: ${size.rows[0]!.mb} MB`);
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
