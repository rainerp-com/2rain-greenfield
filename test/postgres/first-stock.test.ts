// postgres-suite: postgres-784 (estimate 90 s)
/**
 * FIRST-STOCK-1 on PostgreSQL: a company made from nothing chooses its stock
 * accounts before any record type brings goods in at a cost, and gives what lies
 * on its shelves one. By hand: 10 at 4.00 and 3 at 12.50 are 77.50; one less
 * counted (4.00) and one scrapped (12.50) leave 61.00; 10 more at 8.00 make
 * 141.00; one of 19 at 116.00 is 6.11, which leaves 134.89.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  deliveriesChange,
  DELIVERY,
  withoutOrders,
  withPurchases,
} from '../helpers/cost-home-designs.js';
import { deliver, PEOPLE, valueOf } from '../helpers/cost-home-world.js';
import { openStockDifferences } from '../helpers/count-books-world.js';
import { engineGateway, placedButton } from '../helpers/engine-press.js';
import {
  ACCOUNTS_ONLY,
  CHOSEN,
  firstStock,
} from '../helpers/first-stock-world.js';
import { ns } from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { nameStockSetupForDemoManager } from '../helpers/stock-setup-fixture.js';
import { transfers } from '../helpers/transfer-books.js';
import { COMPANY } from '../agent/agent-world.js';

test(
  'FIRST-STOCK-1: the opening stock of a new company has a cost on the first day',
  { timeout: 600_000 },
  async (t) => {
    const authored = withPurchases(withoutOrders());
    await withEphemeralPostgres(
      'first-stock',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          authored,
          undefined,
          'first-stock',
          connection,
          pool,
        );
        try {
          const s = await firstStock(w, pool);
          const [tenantId, environmentId] = w.scope as [string, string];
          const boss = await w.runtime.entry.run(w.manager, (view) =>
            Promise.resolve(view.principalId),
          );
          const pump = await w.item('PUMP');
          const vice = await w.item('VICE');
          const yard = await w.place('YARD');

          await t.test('who may not choose the accounts, cannot', async () => {
            await openStockDifferences(pool, true, 'openingStock');
            assert.deepEqual(await s.offered(), []);
            const shown = await s.review(CHOSEN);
            assert.ok(shown?.kind === 'refused');
            assert.match(shown.message, /may not hold the stock setup/u);
            await nameStockSetupForDemoManager(
              pool,
              { tenantId, environmentId },
              boss,
            );
            assert.equal((await s.review(CHOSEN))?.kind, 'reviewed');
            assert.equal(
              (await s.review(CHOSEN, PEOPLE.BUYER))?.kind,
              'refused',
            );
          });

          let bound: Readonly<Record<string, string>> = {};
          await t.test(
            'while opening stock is not open here, neither are the accounts alone',
            async () => {
              const seen = await s.review(CHOSEN);
              assert.ok(seen?.kind === 'reviewed');
              bound = seen.inputs;
              await openStockDifferences(pool, false, 'openingStock');
              assert.deepEqual(await s.offered(), []);
              const shown = await s.review(CHOSEN);
              assert.ok(shown?.kind === 'refused');
              assert.match(shown.message, /not open here yet/u);
              assert.match(
                await s.confirm(bound),
                /stockSetup\.openingNotOpen/u,
              );
              assert.deepEqual(await s.stored(), [], 'chosen while closed');
              await openStockDifferences(pool, true, 'openingStock');
            },
          );

          await t.test(
            'the button of the books offers the accounts alone, and says what cannot be undone',
            async () => {
              // BATCH-295: FIRST-STOCK-1 meets the button of BOOKS-PARTS-1 and
              // its lists of BOOKS-EASE-1.
              const button = engineGateway(w.runtime);
              const press = {
                surfaceId: `${ns}surface.legal_entity_detail`,
                actionId: placedButton(
                  'setUpStockBooks',
                  'legal_entity',
                  'detail',
                ),
                company: null,
                recordId: COMPANY,
                rowId: null,
              };
              const read = (answers: Readonly<Record<string, string>> | null) =>
                w.runtime.entry.run(w.manager, (view) =>
                  button.read(view, press, answers),
                );
              const form = await read(null);
              assert.ok(form?.kind === 'ask', JSON.stringify(form));
              const offers = (id: string) =>
                form.asks.flatMap((ask) =>
                  ask.id === id && ask.type !== 'lines'
                    ? (ask.choices ?? []).map(({ label }) => label)
                    : [],
                );
              assert.deepEqual(offers('operationId'), [ACCOUNTS_ONLY]);
              assert.equal(offers('inventoryAccount').length, 1);
              const { costOfSalesAccount: _none, ...chosen } = CHOSEN;
              const seen = await read({ company: COMPANY, ...chosen });
              assert.ok(seen?.kind === 'review', JSON.stringify(seen));
              const said = JSON.stringify(seen.parts);
              assert.match(said, /This cannot be undone\. From now on every/u);
              assert.match(said, /Choose the stock accounts before you enter/u);
              assert.deepEqual(await s.stored(), [], 'read, not chosen');
            },
          );

          await t.test(
            'the accounts are chosen, after what cannot be undone was read',
            async () => {
              assert.deepEqual(await s.offered(), [ACCOUNTS_ONLY]);
              const shown = await s.review(CHOSEN);
              assert.ok(shown?.kind === 'reviewed');
              assert.match(shown.notice!, /^This cannot be undone\./u);
              assert.match(
                shown.notice!,
                /Choose the stock accounts before you enter what you have: stock that moved before can never be put in the books\./u,
              );
              assert.match(
                shown.notice!,
                /Not open here yet: counts with a difference, scrap and damage; moving stock between places by hand\./u,
              );
              assert.match(
                shown.notice!,
                /takes or receives pieces without a cost is refused in this company from then on, and it cannot be switched to “with cost” later: its record type has to be made again\./u,
              );
              assert.match(
                shown.notice!,
                /Opening stock is booked on \d{4}-\d{2}-\d{2}, the day before your books start\. If the month of that day is closed, open it again first: .* books the goods as a stock difference, so as profit\./u,
              );
              // The checks of the accounts stay as they are.
              for (const typed of [
                { ...CHOSEN, inventoryAccount: '2100' },
                { ...CHOSEN, clearingAccount: '' },
                { ...CHOSEN, costOfSalesAccount: '5000' },
              ])
                assert.equal((await s.review(typed))?.kind, 'refused');
              assert.match(
                await s.confirm({
                  ...bound,
                  inventoryAccount: bound.clearingAccount!,
                  clearingAccount: bound.inventoryAccount!,
                }),
                /stockSetup/u,
              );
              assert.match(
                await s.confirm({ ...bound, permanent: 'no' }),
                /permanenceNotConfirmed/u,
              );
              // Nor for a company that is not theirs.
              assert.notEqual(
                await s.confirm(bound, w.manager, randomUUID()),
                'succeeded',
              );
              assert.deepEqual(await s.stored(), []);
              await s.setUp();
              assert.deepEqual(await s.stored(), [
                { company: COMPANY, asset: '1200', clearing: '2100' },
              ]);
              // Once, and not offered again.
              assert.deepEqual(await s.offered(), []);
              assert.match(await s.confirm(bound), /stockSetup\.alreadySetUp/u);
            },
          );

          const c = await s.counts();
          const RECOUNT = { type: 'correction' };
          await openStockDifferences(pool, true, 'stockTransfers');
          await t.test('10 at 4.00 and 3 at 12.50 are 77.50', async () => {
            const count = await c.counting([
              { item: pump, physical: '10' },
              { item: vice, physical: '3' },
            ]);
            const step = await c.review(count);
            const shown = await c.post(step, {
              [count.lines[0]!]: 'CAD 4.00',
              [count.lines[1]!]: 'CAD 12.50',
            });
            assert.match(shown.summary, /^CAD 77\.50 comes into Inventory/u);
            assert.deepEqual((await c.entry(step.recordId)).sort(), [
              'stock.opening C opening_balance 3750',
              'stock.opening C opening_balance 4000',
              'stock.opening D inventory_asset 3750',
              'stock.opening D inventory_asset 4000',
            ]);
            await s.agree('7750');
          });
          await t.test(
            'a move changes nothing, one less counted is 4.00, a scrap 12.50',
            async () => {
              await c.post(
                await transfers({ world: w.world, ns } as never)([
                  { item: pump, from: w.main, to: yard, quantity: '2' },
                ]),
              );
              await s.agree('7750');
              await c.post(
                await c.reviewed([{ item: pump, physical: '7' }], RECOUNT),
              );
              await s.agree('7350');
              await c.post(
                await c.adjustment([{ item: vice, quantity: '-1' }]),
              );
              await s.agree('6100');
              assert.equal((await c.balances()).differences, 1650);
            },
          );

          await t.test('before the first type nobody is told one', async () => {
            const told = await valueOf(w.runtime, PEOPLE.MANAGER, pump);
            assert.ok(
              typeof told !== 'object' || told.inventory_value === null,
              JSON.stringify(told),
            );
          });
          const value = async (item: string) => {
            const told = await valueOf(w.runtime, PEOPLE.MANAGER, item);
            assert.ok(typeof told === 'object', String(told));
            return [told.on_hand, told.inventory_value];
          };
          const RECEIVE = `${ns}operation.${DELIVERY}_action_receive_stock`;
          const enable = async () => {
            const [first] = await s.offered();
            assert.notEqual(first, ACCOUNTS_ONLY);
            const shown = await s.setUp({ ...CHOSEN, operationId: first! });
            assert.equal(shown.inputs.operationId, RECEIVE);
            // Nothing permanent is decided any more.
            assert.equal(shown.notice, undefined);
          };
          /** This moment by the company's clock: everything before it is older. */
          const arrives = () => {
            const at = new Date();
            const local = at.toLocaleString('sv-SE', {
              timeZone: 'America/Edmonton',
            });
            return deliver(w, { item: pump, quantity: '10', cost: '8' }, {
              schemaVersion: 'northstar.date-time-value/v1',
              civil: `${local.replace(' ', 'T')}.${String(at.getMilliseconds()).padStart(3, '0')}`,
            } as ReturnType<typeof w.now>);
          };
          await t.test('the first type: 10 at 8.00 make 141.00', async () => {
            await w.publish(deliveriesChange(authored));
            await enable();
            await arrives();
            await s.agree('14100');
            assert.deepEqual(await value(pump), ['19', 'CAD 116.00']);
            assert.deepEqual(await value(vice), ['2', 'CAD 25.00']);
          });
          await t.test(
            'rolled back, one less is 6.11; activated again, more come in',
            async () => {
              const rolled = await w.service.rollback();
              assert.equal(rolled.status, 'rolledBack', JSON.stringify(rolled));
              await s.agree('14100');
              await c.post(
                await c.reviewed([{ item: pump, physical: '16' }], RECOUNT),
              );
              await s.agree('13489');
              await w.publish(deliveriesChange(authored));
              // Its action is enabled still: nothing to set up again.
              await arrives();
              await s.agree('21489');
              assert.deepEqual(await value(pump), ['28', 'CAD 189.89']);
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
