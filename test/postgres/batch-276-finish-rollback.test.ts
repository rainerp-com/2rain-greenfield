// postgres-suite: postgres-660 (estimate 200 s)
/**
 * BATCH-276, MADE-UNIT-1 beside COST-HOME-1: parts came in by two types of
 * arrival, a unit was made of them, and the later type is taken out by a
 * rollback. The undo of the finish takes the goods, their value and the record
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
import { deliver } from '../helpers/cost-home-world.js';
import { finishSteps } from '../helpers/finish-world.js';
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
  'with a type of arrival rolled back, the undo of a finish takes record and goods together or neither',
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

          // What a rollback stops is said before it is pressed.
          assert.match(
            String((await w.service.status()).rollbackHides),
            /Until then finished goods cannot be put into stock, and a finish cannot be undone\./u,
          );
          const rolled = await w.service.rollback();
          assert.equal(rolled.status, 'rolledBack', JSON.stringify(rolled));

          // Nobody is told a cost while the type is out (COST-HOME-1), and the
          // undo of a finish asks for it. It is refused whole: the record and
          // its goods stay together. That it cannot be done meanwhile is a known
          // limit, in the record of BUILT-IN-OUT-1.
          let waiting = '';
          await t.test(
            'rolled back: SN-1 and its 60.00 stay together, neither goes alone',
            async () => {
              waiting = await w.undone(first, '1');
              await assert.rejects(w.takeOut(waiting), {
                code: 'INVENTORY_STOCK_ACCOUNTING_REFUSED',
                // The true reason, never a right that is missing.
                message: STOCK_FINISH_GONE,
              });
              assert.deepEqual(await stands(), {
                units: ['SN-1', 'SN-2'],
                carts: ['2', '120.00'],
                parts: ['78', '4680.00'],
              });
              assert.deepEqual(await w.reconciled(), EVEN);
            },
          );
          await t.test(
            'with the type back SN-1 and its 60.00 go together, once',
            async () => {
              await w.publish(deliveriesChange(authored));
              await w.takeOut(waiting);
              assert.deepEqual(await stands(), {
                units: ['SN-2'],
                carts: ['1', '60.00'],
                parts: ['78', '4680.00'],
              });
              assert.deepEqual(await w.reconciled(), EVEN);
            },
          );
          await t.test('and then the other', async () => {
            await w.takeOut(await w.undone(second, '1'));
            const { units, carts } = await stands();
            assert.ok(!units.includes('SN-2'));
            assert.equal(Number(carts[0]), units.length);
            assert.equal(Number(carts[1]), units.length * 60);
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
