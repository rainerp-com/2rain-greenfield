// postgres-suite: postgres-603 (estimate 120 s)
/**
 * FIRST-STOCK-1 on PostgreSQL: parts came in by the only record type that brings
 * goods in from outside, and that type is rolled back. Goods that are made are
 * finished and taken out again by who could read it, and by nobody else. No change
 * of Customize leads to a design that finishes goods and has no arrival left, so
 * the arrival the jobs were made with is switched off in the design by hand. By
 * hand: 10 parts at 4.00 are 40.00, two frames of two parts each are 16.00.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import {
  deliveriesChange,
  DELIVERY,
  withoutOrders,
  withPurchases,
} from '../helpers/cost-home-designs.js';
import {
  deliver,
  PEOPLE,
  press,
  review,
  roleOf,
} from '../helpers/cost-home-world.js';
import { finishDesign, IDS } from '../helpers/finish-designs.js';
import { finishSteps } from '../helpers/finish-world.js';
import {
  ARRIVAL,
  entity,
  JOB,
  type Json,
  ns,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const RECEIVE = `${ns}operation.${ARRIVAL}_action_receive_stock`;
const TAKE = deriveLineStockIds(entity(`${JOB}_lines`)).issueOperationId;
const EVEN = [{ difference: '0', first: null }];

/** Jobs that take parts and finish goods, and nothing that receives any. */
function withoutArrivals(): Json {
  const design = JSON.parse(
    JSON.stringify(withPurchases(finishDesign(withoutOrders()))),
  ) as Json & {
    operations: Json[];
    openItemPostings: (Json & { counterRole: Json })[];
    surfaces: { list?: { figures?: { sums: Json[] } } }[];
  };
  design.operations = design.operations.filter(
    ({ operationId }) => operationId !== RECEIVE,
  );
  // The Buying list subtracts what that action received.
  for (const { list } of design.surfaces)
    for (const sum of list?.figures?.sums ?? [])
      if (sum.settledStock === RECEIVE) {
        delete sum.settledStock;
        sum.sum = 'rows';
      }
  // Nor is a supplier's bill compared with it.
  for (const posting of design.openItemPostings)
    if (posting.receiptComparison) {
      delete posting.receiptComparison;
      delete posting.counterRole.stockLines;
    }
  return design;
}

test(
  'FIRST-STOCK-1: goods are finished when the only type of arrival is rolled back',
  { timeout: 600_000 },
  async (t) => {
    const authored = withoutArrivals();
    await withEphemeralPostgres(
      'first-stock-finish',
      async ({ connection, pool }) => {
        const service = await partForRecordService(
          authored,
          deliveriesChange(authored),
          'first-stock-finish',
          connection,
          pool,
        );
        try {
          const w = await finishSteps(service, pool, [
            `${ns}operation.${DELIVERY}_action_receive_stock`,
            TAKE,
          ]);
          const bolt = await w.item('BOLT');
          const frame = await w.item('FRAME');
          await deliver(
            w,
            { item: bolt, quantity: '10', cost: '4' },
            w.now(120_000),
          );
          const frames = async (name: string) => {
            const { recordId } = await w.making(name, frame, '2', [
              [bolt, '4'],
            ]);
            await w.take(recordId);
            return w.finished(recordId, frame, '2');
          };
          const shelf = async () => [await w.held(frame), await w.held(bolt)];
          const role = await roleOf(w, pool);
          await role([`${DELIVERY}_read`]);
          const rolled = await w.service.rollback();
          assert.equal(rolled.status, 'rolledBack', JSON.stringify(rolled));
          const finish = await frames('Frames');

          await t.test('who could not read it is refused, whole', async () => {
            await assert.rejects(review(w, PEOPLE.BUYER, IDS.finish, finish), {
              code: 'INVENTORY_STOCK_ACCOUNTING_REFUSED',
            });
            const seen = await review(w, PEOPLE.MANAGER, IDS.finish, finish);
            await assert.rejects(press(w, PEOPLE.BUYER, IDS.finish, seen));
            assert.deepEqual(await shelf(), [
              ['0', '0.00'],
              ['6', '24.00'],
            ]);
          });
          await t.test('16.00 in, out again, and in once more', async () => {
            await w.putIn(finish);
            assert.deepEqual(await shelf(), [
              ['2', '16.00'],
              ['6', '24.00'],
            ]);
            assert.deepEqual(await w.reconciled(), EVEN);
            await w.takeOut(await w.undone(finish, '2'));
            assert.deepEqual((await shelf())[0], ['0', '0.00']);
            await w.putIn(await frames('More frames'));
            assert.deepEqual(await shelf(), [
              ['2', '16.00'],
              ['2', '8.00'],
            ]);
            assert.deepEqual(await w.reconciled(), EVEN);
          });
        } finally {
          await service.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
