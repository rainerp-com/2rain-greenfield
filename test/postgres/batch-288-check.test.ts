// postgres-suite: postgres-776 (estimate 150 s)
/**
 * BATCH-288: TAX-IN-COST-1 and MADE-COST-1 each state the check of stock against
 * the books in full. The one that stands holds both clauses, and here both are
 * asked in one company, by hand:
 *
 * | what happened                                   | stock  | equipment |
 * | 1 at 10.00 and 3 at 10.01 came and are billed   |  40.03 |           |
 * | one is used at 10.01                            |  30.02 |           |
 * | the 3 at 10.01 go back: 30.02, a cent less      |   0.00 |           |
 * | a cart made for 450.00 becomes own equipment    |   0.00 |    450.00 |
 * | and goes back into stock                        | 450.00 |      0.00 |
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { ownEquipmentWorld, UNIT } from '../helpers/own-equipment-world.js';
import { BILL } from '../helpers/part-for-record-bills.js';
import {
  ARRIVAL,
  companyDay,
  ns,
  SENT,
  withGoodsBack,
} from '../helpers/part-for-record-designs.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { instantOf } from '../helpers/supplier-credit-world.js';

test(
  'BATCH-288: the check of the books knows the last cent of a return and a piece kept as equipment',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'batch-288-check',
      async ({ connection, pool }) => {
        const w = await ownEquipmentWorld(
          'batch-288-check',
          connection,
          pool,
          withGoodsBack,
        );
        try {
          const sendBack = `${ns}operation.${SENT}_action_move_goods`;
          await w.books.enable(sendBack);
          const quiet = async () =>
            assert.deepEqual(
              await w.reconciled(),
              [{ difference: '0', first: null }],
              'right books are called wrong',
            );

          const filter = await w.item('FILTER');
          await t.test(
            'the last goods go back at what stock holds, a cent less than their bill',
            async () => {
              const lines = [
                { item: filter, quantity: '1', cost: '10' },
                { item: filter, quantity: '3', cost: '10.01' },
              ];
              const order = await w.order(
                'Filters',
                lines.map(({ item, quantity, cost }) => ({
                  item,
                  quantity,
                  rate: cost,
                })),
              );
              const truck = await w.arrival(
                'Truck',
                order.recordId,
                lines.map((one, k) => ({ ...one, origin: order.lines[k]! })),
              );
              await w.receive(truck);
              const came = await w.linesOf(ARRIVAL, truck);
              const { recordId: bill } = await w.world.create(
                BILL,
                {
                  name: 'Bill',
                  currency: 'CAD',
                  document_date: companyDay(),
                },
                { supplier: w.supplier },
              );
              for (const [k, { quantity, cost }] of lines.entries())
                await w.world.create(
                  `${BILL}_lines`,
                  {
                    line_number: String(k + 1),
                    billed: quantity,
                    unit: 'EA',
                    price: cost,
                    amount: k ? '30.03' : '10',
                  },
                  {
                    parent: bill,
                    delivery: came[k]!,
                    request: order.lines[k]!,
                    product: filter,
                  },
                );
              await w.posted(`${ns}operation.${BILL}_action_issue`, bill);
              await w.take((await w.job('Uses one', [[filter, '1']])).recordId);
              assert.deepEqual(await w.held(filter), ['3', '30.02']);
              const back = await w.sendBack(
                truck,
                order.lines,
                [null, '3'],
                // After the piece that was taken a moment ago.
                instantOf(new Date()) as ReturnType<typeof w.now>,
              );
              await w.posted(sendBack, back);
              assert.deepEqual(await w.held(filter), ['0', '0.00']);
              await quiet();
            },
          );

          await t.test(
            'a piece becomes equipment beside it, and comes back',
            async () => {
              const cart = await w.item('CART', {
                tracking: `${ns}option.item_tracking_unit`,
              });
              const { recordId: job } = await w.making('Cart', cart, '1', []);
              await w.outside(job, '450');
              await w.putIn(
                await w.finished(job, cart, '1', { serial: 'C-1' }),
              );
              const { recordId: unit } = await w.world.create(
                UNIT,
                { name: 'C-1' },
                {
                  stock_item: cart,
                  available_at: w.main,
                  out_at: await w.place('OUT'),
                },
              );
              const { rows } = await pool.query<{ id: string }>(
                "SELECT account_id::text AS id FROM platform.ledger_accounts WHERE account_code='1500'",
              );
              await w.agreed('becomeEquipment', unit, {
                months: '45',
                ready: companyDay(),
                account: rows[0]!.id,
              });
              assert.equal((await w.ledger())['1500'], '450.00');
              await quiet();
              await w.agreed('backToStock', unit, {});
              assert.deepEqual(await w.held(cart), ['1', '450.00']);
              await quiet();
            },
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
