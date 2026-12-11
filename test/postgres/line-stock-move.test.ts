// postgres-suite: postgres-64 (estimate 200 s)
/**
 * PARTS-FROM-STOCK-S2 on PostgreSQL (`docs/design-notes/PARTS-FROM-STOCK.md`
 * §4.4): a repair order whose "Parts used" move takes the parts from stock,
 * built through the Customize service a person uses (quantity only, a
 * company not enrolled in stock accounting, 10 of an item at the van).
 *
 * - The move commits only after its stock did (MFG read amendment 9): with a
 *   stocked line not taken, or a slip waiting, it refuses by name, moves
 *   nothing and leaves the record where it was.
 * - Once a person confirms the slip, the van moves by the lines' quantity
 *   exactly once and the move commits; a second confirmation refuses.
 * - A raised quantity after the take is not settled until the difference is
 *   taken; the total moved equals the line exactly.
 * - The stock lock refuses the confirmation by name; the move stays refused
 *   until the slip posts.
 * Each step makes its own repair order, so a control kills only its steps.
 * - Lines with no item or a non-stocked item never hold the move.
 *
 * A repair order is a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { fld } from '../helpers/line-stock-fixture.js';
import { STATE, prepareLineStockWorld } from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
const RO_STATE = `${NS}:derived_state_field.machine.custom_repair_order`;
const state = (local: string) => `${NS}:state.custom_repair_order_${local}`;

const rejected = async (promise: Promise<unknown>) => {
  try {
    const r = (await promise) as {
      outcome?: string;
      error?: { code?: string; message?: string };
    };
    return `${r.error?.code ?? r.outcome}: ${r.error?.message ?? ''}`;
  } catch (error) {
    const e = error as { code?: string; message?: string };
    return `${String(e.code)}: ${String(e.message)}`;
  }
};

test(
  'PARTS-FROM-STOCK-S2: "Parts used" takes the parts from stock and commits only after them',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'line-stock-move',
      async ({ connection, pool }) => {
        const w = await prepareLineStockWorld(
          connection,
          pool,
          'line-stock-move',
          {
            member: {
              take: {
                when: 'move',
                moves: [
                  `${NS}:operation.custom_repair_order_action_parts_used`,
                ],
              },
            },
          },
        );
        const where = async (recordId: string) =>
          (await w.world.read('custom_repair_order', recordId)).values[
            RO_STATE
          ];
        const revision = async (recordId: string) =>
          (await w.world.read('custom_repair_order', recordId)).revision;
        const partsUsed = async (recordId: string) =>
          w.world.invoke('custom_repair_order_action_parts_used', {
            recordId,
            expectedRevision: await revision(recordId),
          });
        const confirm = async (recordId: string) => {
          const slips = await w.slips(recordId);
          const slip = slips.find((s) => s.state === STATE.ready)!;
          return w.post(await w.review(slip.id));
        };
        try {
          // Each step has its own repair order, so each stands alone.
          const hose = (name: string, qty = '2') =>
            w.order(name, [
              { description: 'Hydraulic hose', qty, item: w.item, price: '85' },
              {
                description: 'Labour',
                qty: '1.5',
                item: w.labour,
                price: '135',
              },
              { description: 'Shop supplies', qty: '1' },
            ]);

          await t.test(
            'with a stocked line not taken, the move refuses by name and nothing moves',
            async () => {
              const before = await w.onHand();
              const rp = await hose('RP-M1');
              assert.match(
                await rejected(partsUsed(rp.recordId)),
                /LINE_STOCK_NOT_SETTLED: Take the parts from stock first: 1 line is not settled\./u,
              );
              assert.equal(await where(rp.recordId), state('open'));
              assert.equal(await w.onHand(), before);
            },
          );

          await t.test(
            'while the slip waits, the move refuses by name and nothing moves',
            async () => {
              const before = await w.onHand();
              const rp = await hose('RP-M2');
              w.succeeded(await w.take(rp.recordId));
              assert.match(
                await rejected(partsUsed(rp.recordId)),
                /LINE_STOCK_SLIP_WAITING: Parts slip RP-M2\/1 is waiting\. Take it from stock first\./u,
              );
              assert.equal(await where(rp.recordId), state('open'));
              assert.equal(await w.onHand(), before);
            },
          );

          await t.test(
            'a person confirms the slip: the van moves by 2 exactly once, then the move commits',
            async () => {
              const before = await w.onHand();
              const rp = await hose('RP-M3');
              w.succeeded(await w.take(rp.recordId));
              const [slip] = await w.slips(rp.recordId);
              const reviewed = await w.review(slip!.id);
              w.succeeded(await w.post(reviewed));
              assert.equal(await w.onHand(), before - 2);
              // The same confirmation again moves nothing more.
              await rejected(w.post(reviewed));
              assert.equal(await w.onHand(), before - 2);
              w.succeeded(await partsUsed(rp.recordId));
              assert.equal(await where(rp.recordId), state('parts_used'));
              assert.equal(await w.onHand(), before - 2);
            },
          );

          await t.test(
            'the stock lock refuses the confirmation by name; the move stays refused and nothing moves',
            async () => {
              const before = await w.onHand();
              const rp = await hose('RP-M4');
              w.succeeded(await w.take(rp.recordId));
              const [lock] = await w.world.list(
                `${NS}:query.inventory_period_lock_list`,
              );
              assert.ok(lock, 'the company has its stock lock');
              const closedThrough = `${NS}:field.inventory_period_lock_closed_through`;
              w.succeeded(
                await w.world.invoke('advance_period_lock', {
                  recordId: lock.recordId,
                  expectedRevision: lock.revision,
                  patch: {
                    [closedThrough]: new Date(
                      Date.now() + 3_600_000,
                    ).toISOString(),
                  },
                }),
              );
              try {
                assert.match(
                  await rejected(confirm(rp.recordId)),
                  /INVENTORY_PERIOD_CLOSED/u,
                );
                assert.match(
                  await rejected(partsUsed(rp.recordId)),
                  /LINE_STOCK_SLIP_WAITING/u,
                );
                assert.equal(await w.onHand(), before);
                assert.equal(await where(rp.recordId), state('open'));
              } finally {
                const current = await w.world.read(
                  'inventory_period_lock',
                  lock.recordId,
                );
                w.succeeded(
                  await w.world.invoke('reopen_period', {
                    recordId: lock.recordId,
                    expectedRevision: current.revision,
                    patch: { [closedThrough]: null },
                  }),
                );
              }
            },
          );

          await t.test(
            'a quantity raised after the take holds the move until the difference is taken; the total is exact',
            async () => {
              const before = await w.onHand();
              const rp = await hose('RP-M5', '1.25');
              w.succeeded(await w.take(rp.recordId));
              w.succeeded(await confirm(rp.recordId));
              w.succeeded(
                await w.world.invoke('custom_repair_order_lines_update', {
                  recordId: rp.lineIds[0]!,
                  expectedRevision: 1,
                  patch: { [fld('repair_order_lines_qty')]: '3' },
                }),
              );
              assert.match(
                await rejected(partsUsed(rp.recordId)),
                /LINE_STOCK_NOT_SETTLED: Take the parts from stock first: 1 line is not settled\./u,
              );
              assert.equal(await where(rp.recordId), state('open'));
              w.succeeded(await w.take(rp.recordId));
              const second = (await w.slips(rp.recordId)).find(
                (x) => x.state === STATE.ready,
              )!;
              assert.deepEqual(
                (await w.slipLines(second.id)).map((l) => l.quantity),
                ['1.75'],
              );
              w.succeeded(await confirm(rp.recordId));
              w.succeeded(await partsUsed(rp.recordId));
              assert.equal(await w.onHand(), before - 3);
            },
          );

          await t.test(
            'lines with no item or a non-stocked item never hold the move',
            async () => {
              const before = await w.onHand();
              const rp = await w.order('RP-M6', [
                { description: 'Labour', qty: '2', item: w.labour },
                { description: 'Rags', qty: '1' },
              ]);
              w.succeeded(await partsUsed(rp.recordId));
              assert.equal(await where(rp.recordId), state('parts_used'));
              assert.equal(await w.onHand(), before);
            },
          );
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
