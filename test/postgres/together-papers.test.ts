// postgres-suite: postgres-898 (estimate 110 s)
/**
 * TOGETHER-1 on PostgreSQL: papers between own companies in the statements of
 * several companies as one. An invoice and the bill made from it are taken out
 * while they agree; one that does not is told with both numbers; and what still
 * does not come to the same is told with its amount. Two currencies are refused in words.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  useOtherCurrencies,
  withoutHomeCurrency,
} from '../helpers/other-currency.js';
import { ownBillsDesign } from '../helpers/own-company-bills-design.js';
import {
  BILL,
  INVOICE,
  today,
  withOwnBills,
} from '../helpers/own-company-bills-world.js';
import { placesType, togetherReport } from '../helpers/together-designs.js';
import { firstOf } from '../helpers/monthly-books-world.js';
import { harbour } from '../helpers/together-world.js';

type Json = Record<string, unknown>;
const HOME = 'Default legal entity';
const AWAY = 'Quayside Rentals';
const design = [
  ...ownBillsDesign().changes.map((c) => c.patch as unknown as Json),
  placesType(),
];
const BALANCE = togetherReport(design, 'balance_together', {
  label: 'Balance',
});
const DIFFERS = togetherReport(design, 'differs_together', {
  label: 'Differs',
});

test('papers between companies as one', { timeout: 900_000 }, async (t) => {
  await withOwnBills(
    'together-papers',
    async (w) => {
      const h = await harbour(w);
      await h.place(w.shop, '1100', 'Owed by customers');
      await h.place(w.rental, '2000', 'Owed to suppliers');
      const customer = await w.supplier('Quayside');
      const supplier = await w.supplier('Harbour Repairs');
      await w.nameThem(w.shop, customer, null);
      await w.nameThem(w.rental, null, supplier);
      const billed = async (amount: string) => {
        const invoice = await w.invoiceTo(customer, [{ item: 'Hull', amount }]);
        w.drafted(
          await w.confirm(invoice.recordId, await w.review(invoice.recordId)),
        );
        return { ...invoice, bill: (await w.bills()).at(-1)!.id };
      };
      const owed = async () =>
        (await h.read(BALANCE)).rows.filter(([, line]) =>
          line?.startsWith('Owed '),
        );

      const main = await billed('314');
      await t.test(
        'a bill that is a draft yet: told, nothing out',
        async () => {
          const { text } = await h.read(BALANCE);
          assert.deepEqual(
            (await owed()).map((row) => row.slice(1)),
            [
              [
                'Owed by customers',
                HOME,
                '314.00 CAD',
                '0.00 CAD',
                '314.00 CAD',
              ],
            ],
          );
          assert.match(
            text,
            /has 314\.00 CAD of invoices open at Quayside Rentals, Quayside Rentals has 0\.00 of them as bills: 314\.00 differs/u,
          );
          const [first, second] = (await h.read(DIFFERS)).rows;
          assert.deepEqual(first?.slice(2, 3), [
            'Not taken out: invoice and bill do not come to the same in this time',
          ]);
          assert.match(String(second?.[2]), /linked bill .* not booked/u);
          assert.match(String(second?.[3]), /\d/u);
          assert.equal(second?.[4], 'Not given');
        },
      );

      await w.issue(BILL, main.bill, undefined, w.rental);
      await t.test(
        'booked on both sides: 314.00 is taken out of both',
        async () => {
          const { text, rows } = await h.read(BALANCE);
          assert.deepEqual(
            (await owed()).map((row) => row.slice(1)),
            [
              [
                'Owed by customers',
                HOME,
                '314.00 CAD',
                '-314.00 CAD',
                '0.00 CAD',
              ],
              [
                'Owed to suppliers',
                AWAY,
                '-314.00 CAD',
                '314.00 CAD',
                '0.00 CAD',
              ],
            ],
          );
          assert.equal(rows.at(-1)?.at(-1), '0.00 CAD');
          assert.doesNotMatch(text, /differs on/u);
          // The income of the one and the cost of the other are out too.
          assert.doesNotMatch(text, /stays an income|no bill that stands/u);
        },
      );

      await t.test('who may not read the bills is told that, never 0.00', () =>
        w.without(`northstar.app:permission.${BILL}_read`, async () => {
          const { text } = await h.read(BALANCE);
          assert.match(
            text,
            /could not be read whole, so nothing of it is taken out/u,
          );
          // No number of a paper that is not theirs to read, and no word of it.
          assert.doesNotMatch(text, /INV-|stays an income/u);
          assert.deepEqual(
            (await owed()).map((row) => row[4]),
            ['0.00 CAD', '0.00 CAD'],
          );
        }),
      );

      await t.test('voided there and made again: no difference', async () => {
        await w.press(BILL, main.bill, 'action_void');
        assert.match(
          JSON.stringify((await h.read(DIFFERS)).rows),
          /linked bill .* not booked/u,
        );
        const again = w.drafted(
          await w.confirm(main.recordId, await w.review(main.recordId)),
        );
        await w.issue(BILL, again.billId, undefined, w.rental);
        const { rows, text } = await h.read(DIFFERS);
        assert.doesNotMatch(JSON.stringify(rows), /INV-/u);
        assert.doesNotMatch(text, /differs on|stays an income/u);
        assert.deepEqual(
          (await owed()).map((row) => row.at(-1)),
          ['0.00 CAD', '0.00 CAD'],
        );
      });

      await t.test('booked in two months: each month says both', async () => {
        const before = firstOf(-1);
        const late = await w.invoiceTo(
          customer,
          [{ item: 'Hull', amount: '1000' }],
          { date: before },
        );
        const { billId } = w.drafted(
          await w.confirm(late.recordId, await w.review(late.recordId)),
        );
        const { rows: revision } = await w.pool.query<{ r: number }>(
          `SELECT revision::int AS r FROM ${w.table(w.id('entity', BILL)).name} WHERE record_id=$1`,
          [billId],
        );
        await w.succeeded(`${BILL}_update`, {
          recordId: billId,
          expectedRevision: revision[0]!.r,
          patch: { [w.id('field', `${BILL}_document_date`)]: today() },
        });
        await w.issue(BILL, billId, undefined, w.rental);
        const last = new Date(Date.parse(firstOf(0)) - 86_400_000)
          .toISOString()
          .slice(0, 10);
        const said = async (from: string, through: string) =>
          (await h.read(BALANCE, { from, through })).text;
        assert.match(
          await said(before, last),
          / 1000\.00 CAD of it stays an income of .* and 0\.00 a cost of/u,
        );
        assert.match(
          await said(firstOf(0), today()),
          / 0\.00 CAD of it stays an income of .* and 1000\.00 a cost of/u,
        );
        // Both halves in one time: nothing is left to say.
        assert.doesNotMatch(await said(before, today()), /stays an income/u);
        await w.press(BILL, billId, 'action_void');
        await w.press(INVOICE, late.recordId, 'action_void');
      });

      await t.test(
        'dollars are told at home; books of two currencies are refused before any figure',
        async () => {
          const dollars = randomUUID();
          await useOtherCurrencies(
            w.pool,
            w.rental,
            { USD: [[today(), '1.35']] },
            { accounts: { '1020': [dollars, 'USD'] } },
          );
          w.accounts.set(`${w.rental} 1020`, dollars);
          await h.entry(
            w.rental,
            [
              ['1020', 'D', 55_55],
              ['4500', 'C', 55_55],
            ],
            'USD',
          );
          // CURRENCY-1: books with a currency of their own are told in it.
          const told = (await h.read(BALANCE)).text;
          for (const account of ['1020 Bank in USD', '4500 Quay fees'])
            assert.ok(
              told.includes(`${account} of Quayside Rentals, 74.99 CAD`),
              told,
            );
          assert.doesNotMatch(told, /55\.55|USD (?!of)/u);
          // Books of before that held two have none.
          await withoutHomeCurrency(w.pool, w.rental);
          const { text, rows } = await h.read(BALANCE);
          assert.match(
            text,
            /not all in one currency, and nothing is converted here: Default legal entity in CAD; Quayside Rentals in CAD and USD/u,
          );
          assert.deepEqual(rows, []);
          assert.doesNotMatch(text, /55\.55|314/u);
        },
      );
    },
    [placesType(), BALANCE, DIFFERS],
  );
});
