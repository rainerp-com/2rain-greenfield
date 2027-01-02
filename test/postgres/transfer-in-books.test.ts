// postgres-suite: postgres-707 (estimate 106 s)
/**
 * MOVE-IN-BOOKS-1 (a): a transfer by hand between two places of a company that
 * keeps its stock in the books. Quantity moves, value does not: one stock
 * account for the company, one average for an item over all places. The amounts
 * are this file's own arithmetic.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  countBooks,
  openStockDifferences,
  type Step,
} from '../helpers/count-books-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { partReturns } from '../helpers/part-return-world.js';
import { stockCosts } from '../helpers/stock-cost-world.js';
import { transfers } from '../helpers/transfer-books.js';

test(
  'a transfer by hand in the books moves the pieces and no value',
  { timeout: 600_000 },
  async (t) =>
    withStockDocuments(
      'part',
      async (w) => {
        const { pool, location: main } = w;
        const p = await partReturns(w, true);
        const c = await countBooks(w, p);
        await c.account(true, undefined, '5300');
        const costs = await stockCosts(w, p);
        const draft = transfers(w);
        const yard = await c.place('YARD2');
        const open = (opened: boolean) =>
          openStockDifferences(pool, opened, 'stockTransfers');
        const at = async (item: string) => {
          const { rows } = await pool.query<{ place: string; n: string }>(
            `SELECT location_id::text AS place,sum(quantity_delta)::float8::text AS n
               FROM platform.inventory_movement_facts WHERE company_id=$1 AND item_id=$2 GROUP BY 1`,
            [COMPANY, item],
          );
          return [main, yard].map((place) =>
            Number(rows.find((r) => r.place === place)?.n ?? 0),
          );
        };
        const lines = async () =>
          (
            await pool.query<{ n: string }>(
              'SELECT count(*)::text AS n FROM platform.ledger_lines WHERE company_id=$1',
              [COMPANY],
            )
          ).rows[0]!.n;
        const outcomes = async (step: Step) =>
          (
            await pool.query<{ said: string }>(
              `SELECT DISTINCT o.disposition AS said FROM platform.stock_accounting_outcomes o
                 JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
                WHERE m.source_record_id=$1`,
              [step.recordId],
            )
          ).rows.map((r) => r.said);
        const pump = await p.newItem();
        await p.receive(pump, [['3', '4000']]);

        await t.test('closed until it is opened by name', async () => {
          const step = await draft([{ item: pump, from: main, to: yard }]);
          const shown = await c.preview(step);
          assert.ok(shown?.kind === 'refused', JSON.stringify(shown));
          assert.match(shown.message, /is not open here yet/u);
          await assert.rejects(c.confirm(step, null), /is not open here yet/u);
          assert.deepEqual(await at(pump), [3, 0]);
          await open(true);
        });

        await t.test(
          '3 pumps at 4,000.00: 0 and 3 becomes 1 and 2, the account stays 12,000.00, and back',
          async () => {
            const before = await lines();
            const there = await draft([{ item: pump, from: main, to: yard }]);
            const shown = await c.post(there);
            assert.equal(
              shown.summary,
              'This moves stock from one place to another. The value of stock in the books does not change.',
            );
            assert.equal(shown.rows[0]!.at(-1), 'YARD2 yard');
            assert.deepEqual(await at(pump), [2, 1]);
            assert.deepEqual(await outcomes(there), ['neutralTransfer']);
            assert.deepEqual(await c.value(pump), ['3', 'CAD 12000.00', '0']);
            await c.agree('one in the second yard', 1200000, 0);
            assert.equal(
              await lines(),
              before,
              'a transfer wrote a ledger line',
            );
            // The same press again answers what it did, and does nothing.
            await c.confirm(there, shown);
            assert.deepEqual(
              await at(pump),
              [2, 1],
              'the same press moved twice',
            );
            await c.post(await draft([{ item: pump, from: yard, to: main }]));
            assert.deepEqual(await at(pump), [3, 0]);
            await c.agree('back again', 1200000, 0);
            assert.equal(await lines(), before);
          },
        );

        await t.test(
          '100.00 on three: a later take costs 33.33 with the pair and without it',
          async () => {
            for (const moved of [false, true]) {
              const item = await p.newItem();
              await p.receive(item, [
                ['1', '33.33'],
                ['1', '33.33'],
                ['1', '33.34'],
              ]);
              const start = (await c.balances()).stock;
              if (moved)
                await c.post(await draft([{ item, from: main, to: yard }]));
              await p.take(item, '1');
              assert.equal((await c.balances()).stock - start, -3333);
              assert.deepEqual(await c.value(item), ['2', 'CAD 66.67', '0']);
              await p.agrees('after a take');
            }
          },
        );

        await t.test(
          'freight of 90.00 later: 12,090.00, and the next one costs 4,030.00',
          async () => {
            const item = await p.newItem();
            await p.receive(item, [['3', '4000']]);
            await c.post(await draft([{ item, from: main, to: yard }]));
            const start = (await c.balances()).stock;
            const bill = await costs.bill(9000);
            const [receipts] = await costs.received(item);
            await costs.add(bill, {
              amount: '90.00',
              split: 'value',
              receipts: receipts!,
            });
            assert.equal((await c.balances()).stock - start, 9000);
            assert.deepEqual(await c.value(item), ['3', 'CAD 12090.00', '0']);
            await p.take(item, '1');
            assert.equal((await c.balances()).stock - start, 9000 - 403000);
            assert.deepEqual(await c.value(item), ['2', 'CAD 8060.00', '0']);
            await p.agrees('after the freight');
          },
        );

        await t.test('the last piece, moved by two at once: once', async () => {
          const item = await p.newItem();
          await p.receive(item, [['1', '10']]);
          const [one, two] = [
            await draft([{ item, from: main, to: yard }]),
            await draft([{ item, from: main, to: yard }]),
          ];
          const pressed = await Promise.allSettled([
            c.confirm(one, null),
            c.confirm(two, null),
          ]);
          assert.deepEqual(pressed.map((r) => r.status).sort(), [
            'fulfilled',
            'rejected',
          ]);
          assert.deepEqual(await at(item), [0, 1]);
          await p.agrees('after two at once');
        });

        await t.test(
          'a closed day is refused in words, both kinds',
          async () => {
            const day = 86_400_000;
            const item = await p.newItem();
            await p.receive(
              item,
              [['1', '10']],
              new Date(Date.now() - 4 * day).toISOString(),
            );
            const old = await draft(
              [{ item, from: main, to: yard }],
              new Date(Date.now() - 2 * day).toISOString(),
            );
            const closeBooks = (through: string | null) =>
              setClosedThroughAsOwner(
                pool,
                'UPDATE platform.ledger_companies SET closed_through=north_star_internal.ledger_civil_date($2) WHERE company_id=$1',
                [COMPANY, through],
              );
            await closeBooks(
              new Date(Date.now() - day).toISOString().slice(0, 10),
            );
            const shown = await c.preview(old);
            assert.ok(shown?.kind === 'refused', JSON.stringify(shown));
            assert.match(shown.message, /the books are closed through/u);
            await assert.rejects(
              c.confirm(old, null),
              /the books are closed through/u,
            );
            await closeBooks(null);
            assert.deepEqual(await at(item), [1, 0]);
            await pool.query(
              `UPDATE north_star_module.${physicalNameFor('table', w.ns + 'entity.inventory_period_lock')}
                SET ${physicalNameFor('column', w.ns + 'field.inventory_period_lock_closed_through')}=date_trunc('milliseconds',now()-interval '1 day')`,
            );
            await assert.rejects(
              c.confirm(old, null),
              /Stock is closed through .* Set its date and time to an open day/u,
            );
            assert.deepEqual(await at(item), [1, 0]);
          },
        );
      },
      true,
      'purchases',
    ),
);
