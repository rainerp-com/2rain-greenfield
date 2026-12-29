// postgres-suite: postgres-644 (estimate 170 s)
/**
 * COST-HOME-1, code review B1: stock is in the books and the built-in orders
 * are gone. A record type that brought goods in at a cost is taken out by a
 * rollback. Its cost is told to who could read it, and work goes on: goods of the other
 * type go back to the supplier and come in again, booked to the cent.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  deliveriesChange,
  DELIVERY,
  PURCHASE,
  withoutOrders,
  withPurchases,
} from '../helpers/cost-home-designs.js';
import {
  centsOf,
  deliver,
  PEOPLE,
  roleOf,
  valueOf,
} from '../helpers/cost-home-world.js';
import {
  countBooks,
  openStockDifferences,
} from '../helpers/count-books-world.js';
import { type Json, ns } from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { supplierCreditDesign } from '../helpers/supplier-credit-design.js';
import { prepare } from '../helpers/supplier-credit-world.js';

test(
  'COST-HOME-1: with a type rolled back goods still go back to the supplier, booked to the cent',
  { timeout: 900_000 },
  async (t) => {
    // Goods receipts, supplier bills and goods back, then Purchases.
    const authored = withPurchases(
      supplierCreditDesign(undefined, withoutOrders()).authored as Json,
    );
    await withEphemeralPostgres(
      'cost-home-books-rollback',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          authored,
          deliveriesChange(authored),
          'cost-home-books-rollback',
          connection,
          pool,
        );
        try {
          const c = await prepare(
            w.runtime,
            pool,
            `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            String(connection.database),
            'cost-home-books-rollback',
            true,
            false,
            w.main,
          );
          await c.setup!.enable(
            `${ns}operation.${DELIVERY}_action_receive_stock`,
          );
          const stock = async () => (await c.balances()).inventory_asset;
          const item = await c.item('PUMP');
          const hidden = async (value: string) => {
            const { BUYER, MANAGER } = PEOPLE;
            for (const [who, stated] of [
              [MANAGER, value],
              [BUYER, null],
            ] as const) {
              const told = await valueOf(w.runtime, who, item);
              assert.ok(typeof told === 'object', String(told));
              assert.equal(told.inventory_value, stated, 'the cost is told');
            }
          };
          const lot = await c.buy(await c.supplier('ACME'), item, [
            { quantity: '10', cost: '8' },
          ]);
          await deliver(
            w,
            { item, quantity: '10', cost: '12' },
            w.now(120_000),
          );
          assert.equal(await stock(), '20000');

          await t.test('the page says beforehand what is hidden', async () => {
            const { rollbackAvailable, rollbackHides } =
              await w.service.status();
            assert.equal(rollbackAvailable, true);
            assert.match(
              String(rollbackHides),
              /^This takes out “Deliveries” and “.+”\. If goods came in by them at a cost, average costs and stock values are then shown only to who may read them today:/u,
            );
          });
          // Everything the owner has, but the read of the type that goes.
          await (
            await roleOf(w, pool)
          )([`${DELIVERY}_read`]);
          const rolled = await w.service.rollback();
          assert.equal(rolled.status, 'rolledBack', JSON.stringify(rolled));
          assert.equal((await w.service.status()).rollbackHides, undefined);

          const sendBack = async () => {
            const back = await c.draftReturn(lot, [{ quantity: '1' }]);
            const done = await c.confirm(back.id, c.operation.sendBack).then(
              () => 'succeeded',
              (error: Error) => error.message,
            );
            assert.equal(done, 'succeeded', 'goods cannot go back');
            assert.equal(await centsOf(pool, back.id), '-800');
            return back;
          };
          await t.test('1 of the 8.00 goes back: 192.00 stays', async () => {
            await sendBack();
            assert.equal(await stock(), '19200');
            await hidden('CAD 192.00');
          });
          await t.test('a billed one too, and it comes in again', async () => {
            const bill = await c.draftBill(lot, [
              { quantity: '9', price: '8', amount: '72' },
            ]);
            await assert.doesNotReject(
              c.confirm(bill, c.operation.issueBill),
              'the bill of what stays is refused',
            );
            const back = await sendBack();
            assert.equal(await stock(), '18400');
            const again = await c.draftAgain(back, lot, '1');
            await c.confirm(again, c.operation.takeBack);
            assert.equal(await centsOf(pool, again), '800');
            assert.equal(await stock(), '19200');
            await c.agree('after goods came in again');
            await hidden('CAD 192.00');
          });
          await t.test(
            'opening stock: its cost is an average of every arrival',
            async () => {
              await pool.query(
                `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
                 VALUES ($1,$2,$3,gen_random_uuid(),'3900','northstar.ledger:role.opening_balance',true,'Opening')`,
                w.scope,
              );
              const books = await countBooks(
                {
                  world: w.world,
                  runtime: w.runtime,
                  manager: w.manager,
                  ns,
                  location: w.main,
                  pool,
                } as unknown as Parameters<typeof countBooks>[0],
                {} as Parameters<typeof countBooks>[1],
              );
              await openStockDifferences(pool, true, 'openingStock');
              const vice = await w.item('VICE');
              const count = await books.counting([
                { item: vice, physical: '2' },
              ]);
              await books.post(await books.review(count), {
                [count.lines[0]!]: 'CAD 3.00',
              });
              const value = async (who: typeof PEOPLE.BUYER) => {
                const told = await valueOf(w.runtime, who, vice);
                assert.ok(typeof told === 'object', String(told));
                return told.inventory_value;
              };
              assert.equal(await value(PEOPLE.MANAGER), 'CAD 6.00');
              // Both types of arrival, but not what the one that is gone was for.
              await (
                await roleOf(w, pool)
              )([`${PURCHASE}_read`]);
              assert.equal(
                await value(PEOPLE.BUYER),
                null,
                'told without the read of every action behind it',
              );
            },
          );
          await t.test(
            'with the type back the value is told again',
            async () => {
              await w.publish(deliveriesChange(authored));
              const told = await valueOf(w.runtime, PEOPLE.MANAGER, item);
              assert.ok(typeof told === 'object', String(told));
              assert.equal(
                told.inventory_value,
                'CAD 192.00',
                'the value after',
              );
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
