// postgres-suite: postgres-859 (estimate 110 s)
/**
 * TOGETHER-1 on PostgreSQL: papers between own companies in the statements of
 * several companies as one. An invoice and the bill made from it are taken out
 * while they agree; one that does not is told with both numbers; and what still
 * counts twice is told with its amount. Two currencies are refused in words.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { ownBillsDesign } from '../helpers/own-company-bills-design.js';
import {
  BILL,
  today,
  withOwnBills,
} from '../helpers/own-company-bills-world.js';
import { placesType, togetherReport } from '../helpers/together-designs.js';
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
            'Billed in this time: income, cost and any gain in the goods still count',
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
          assert.ok(
            text.includes(
              `${HOME} billed ${AWAY} 314.00 CAD from ${today().slice(0, 4)}-01-01 through ${today()}. This income, its cost and any gain still in the goods are not taken out.`,
            ),
          );
          assert.match(text, /from which no bill was made are not known here/u);
        },
      );

      await t.test('who may not read the bills is told that, never 0.00', () =>
        w.without(`northstar.app:permission.${BILL}_read`, async () => {
          const { text } = await h.read(BALANCE);
          assert.match(
            text,
            /could not be read whole, so nothing of it is taken out/u,
          );
          assert.deepEqual(
            (await owed()).map((row) => row[4]),
            ['0.00 CAD', '0.00 CAD'],
          );
        }),
      );

      await t.test('two currencies are refused before any figure', async () => {
        await h.entry(
          w.rental,
          [
            ['1010', 'D', 55_55],
            ['4500', 'C', 55_55],
          ],
          'USD',
        );
        const { text, rows } = await h.read(BALANCE);
        assert.match(
          text,
          /not all in one currency, and nothing is converted here: Default legal entity in CAD; Quayside Rentals in CAD and USD/u,
        );
        assert.deepEqual(rows, []);
        assert.doesNotMatch(text, /55\.55|314/u);
      });
    },
    [placesType(), BALANCE, DIFFERS],
  );
});
