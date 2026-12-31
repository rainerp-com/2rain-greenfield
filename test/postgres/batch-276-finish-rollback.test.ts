// postgres-suite: postgres-660 (estimate 200 s)
/**
 * BATCH-276, MADE-UNIT-1 beside COST-HOME-1: parts came in by two types of
 * arrival, a unit was made of them, and the later type is taken out by a
 * rollback. Goods are finished and a finish is undone as before by who could read
 * that type (FINISH-COST-1): the undo takes the goods, their value and the record
 * of the unit out together, to the cent, or none of them. By hand: 40
 * parts at 80.00 and 40 at 40.00 are 60.00 each, and a cart takes one.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { stockFinishSentence } from '../../packages/canonical-model/src/stock-finish.js';
import {
  deliveriesChange,
  DELIVERY,
  withPurchases,
} from '../helpers/cost-home-designs.js';
import {
  deliver,
  PEOPLE,
  press,
  review,
  roleOf,
} from '../helpers/cost-home-world.js';
import { finishSteps, IDS } from '../helpers/finish-world.js';
import { unitsDesign, unitsSteps } from '../helpers/made-unit-world.js';
import { ns } from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const STOCK_FINISH_GONE = `INVENTORY_STOCK_ACCOUNTING_REFUSED: ${stockFinishSentence('stockFinish.sourceGone')!}`;
const EVEN = [{ difference: '0', first: null }];

test(
  'with a type of arrival rolled back, the goods are finished and taken out, record and cost together',
  { timeout: 900_000 },
  async (t) => {
    const authored = withPurchases(unitsDesign());
    await withEphemeralPostgres(
      'batch-276-finish-rollback',
      async ({ connection, pool }) => {
        const service = await partForRecordService(
          authored,
          deliveriesChange(authored),
          'batch-276-finish-rollback',
          connection,
          pool,
        );
        try {
          const w = await unitsSteps(await finishSteps(service, pool), pool);
          await w.books.enable(
            `${ns}operation.${DELIVERY}_action_receive_stock`,
          );
          await deliver(
            w,
            { item: w.set, quantity: '40', cost: '40' },
            w.now(120_000),
          );
          assert.deepEqual(await w.held(w.set), ['80', '4800.00']);
          const cart = await w.byUnit('CART');
          const made = async (serial: string) => {
            const job = await w.job(`Order ${serial}`, cart, '1');
            const finish = await w.piece(job, cart, serial);
            await w.putIn(finish);
            return finish;
          };
          const first = await made('SN-1');
          const second = await made('SN-2');
          /** The live units, the carts and the parts in the books. */
          const stands = async () => ({
            units: await w.names(),
            carts: await w.held(cart),
            parts: await w.held(w.set),
          });
          assert.deepEqual(await stands(), {
            units: ['SN-1', 'SN-2'],
            carts: ['2', '120.00'],
            parts: ['78', '4680.00'],
          });

          // Bolts come by the later type alone: 10 at 4.00 are 40.00, two frames
          // take four of them, 16.00.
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

          // What a rollback changes is said before it is pressed.
          assert.match(
            String((await w.service.status()).rollbackHides),
            /shown only to who may read them today: .* Who sees them can still put finished goods into stock and undo a finish; nobody else can\./u,
          );
          // Everything the owner has, but the read of the type that goes.
          const role = await roleOf(w, pool);
          await role([`${DELIVERY}_read`]);
          const rolled = await w.service.rollback();
          assert.equal(rolled.status, 'rolledBack', JSON.stringify(rolled));

          const waiting = await w.undone(first, '1');
          await t.test(
            'rolled back: who could not read the type is refused, whole, and told no figure',
            async () => {
              const { BUYER } = PEOPLE;
              const finish = await frames('Frames not theirs');
              for (const [operation, id] of [
                [IDS.undoFinish, waiting],
                [IDS.finish, finish],
              ] as const)
                await assert.rejects(review(w, BUYER, operation, id), {
                  code: 'INVENTORY_STOCK_ACCOUNTING_REFUSED',
                  message: STOCK_FINISH_GONE,
                });
              // A yes that was given to somebody who saw it is not theirs.
              const seen = await review(w, PEOPLE.MANAGER, IDS.finish, finish);
              await assert.rejects(press(w, BUYER, IDS.finish, seen));
              assert.deepEqual(await stands(), {
                units: ['SN-1', 'SN-2'],
                carts: ['2', '120.00'],
                parts: ['78', '4680.00'],
              });
              assert.deepEqual(await shelf(), [
                ['0', '0.00'],
                ['6', '24.00'],
              ]);
              // Who sees the cost does it: 16.00 for two, and out again.
              await w.putIn(finish);
              assert.deepEqual(await shelf(), [
                ['2', '16.00'],
                ['6', '24.00'],
              ]);
              await w.takeOut(await w.undone(finish, '2'));
              assert.deepEqual((await shelf())[0], ['0', '0.00']);
              assert.deepEqual(await w.reconciled(), EVEN);
            },
          );
          await t.test(
            'rolled back: SN-1 and its 60.00 go together, once, and SN-3 comes',
            async () => {
              await w.takeOut(waiting);
              assert.deepEqual(await stands(), {
                units: ['SN-2'],
                carts: ['1', '60.00'],
                parts: ['78', '4680.00'],
              });
              await made('SN-3');
              assert.deepEqual(await stands(), {
                units: ['SN-2', 'SN-3'],
                carts: ['2', '120.00'],
                parts: ['77', '4620.00'],
              });
              assert.deepEqual(await w.reconciled(), EVEN);
            },
          );
          await t.test('with the type back all of it goes on', async () => {
            await w.publish(deliveriesChange(authored));
            await w.takeOut(await w.undone(second, '1'));
            assert.deepEqual(await stands(), {
              units: ['SN-3'],
              carts: ['1', '60.00'],
              parts: ['77', '4620.00'],
            });
            await w.putIn(await frames('Frames after'));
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
