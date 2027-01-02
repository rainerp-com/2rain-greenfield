// postgres-suite: postgres-232 (estimate 146 s)
/**
 * BATCH-282, INTERCO-REPORT-1 with INTERCO-BILL-1: an invoice of one of your own
 * companies to another and the bill made from it stand on receivable and on
 * payable. Put together they are taken out, once, as far as both sides have
 * them open: 314.00 is 0.00 and 0.00. A draft bill is no bill yet, so 314.00
 * stays owed. What cannot be read or proved reads "not taken out". A credit that
 * stands but is not on its paper yet lowers what is taken out just the same.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BILL,
  BILL_CREDIT,
  CREDIT,
  today,
  withOwnBills,
} from '../helpers/own-company-bills-world.js';

test(
  'BATCH-282: linked papers of two own companies, put together',
  { timeout: 900_000 },
  async (t) =>
    withOwnBills('linked-together', async (w) => {
      const customer = await w.supplier('Quayside');
      const supplier = await w.supplier('Harbour Repairs');
      await w.nameThem(w.shop, customer, null);
      await w.nameThem(w.rental, null, supplier);
      const year = today().slice(0, 4);
      /** Receivable and payable: each company, between, and together. */
      const read = async () => {
        const answer = await w.as((view) =>
          w.app.runtime.companiesTogether.read(view, {
            companies: [w.shop, w.rental],
            from: `${year}-01-01`,
            // Its end has not come yet, as with any report of a running year.
            through: `${year}-12-31`,
          }),
        );
        assert.ok(answer.kind === 'together', JSON.stringify(answer));
        assert.ok(answer.balance.balanced, 'the sheet does not balance');
        const line = (code: string) => {
          const found = answer.balance.lines.find((one) => one.code === code);
          return found
            ? [...found.companies, found.between, found.together]
            : null;
        };
        return {
          receivable: line('1100'),
          payable: line('2000'),
          linked: answer.linked,
        };
      };
      const pair = { seller: w.shop, buyer: w.rental };

      const invoice = await w.invoiceTo(customer);
      w.drafted(
        await w.confirm(invoice.recordId, await w.review(invoice.recordId)),
      );
      const bill = (await w.bills()).at(-1)!.id;
      await t.test('a draft bill: 314.00 stays owed', async () => {
        assert.deepEqual(await read(), {
          receivable: ['314.00', '0.00', '0.00', '314.00'],
          payable: null,
          linked: [
            {
              ...pair,
              owedToSeller: '314.00',
              owedByBuyer: '0.00',
              difference: '314.00',
              // TOGETHER-1: which papers differ, by their numbers.
              papers: [
                {
                  invoice: { number: 'INV-000001', open: '314.00' },
                  bill: { number: null, open: '0.00' },
                },
              ],
              taken: '0.00',
            },
          ],
        });
      });

      await w.issue(BILL, bill, undefined, w.rental);
      const issued = {
        receivable: ['314.00', '0.00', '-314.00', '0.00'],
        payable: ['0.00', '314.00', '-314.00', '0.00'],
        linked: [
          {
            ...pair,
            owedToSeller: '314.00',
            owedByBuyer: '314.00',
            difference: null,
            taken: '314.00',
          },
        ],
      };
      await t.test('invoiced and billed: 0.00 and 0.00', async () => {
        assert.deepEqual(
          await read(),
          issued,
          'an invoice and its bill stand twice',
        );
      });

      await t.test(
        'who may not open the bills: not taken out, never 0.00',
        async () => {
          await w.without(w.id('permission', `${BILL}_read`), async () =>
            assert.deepEqual(
              await read(),
              {
                receivable: ['314.00', '0.00', '0.00', '314.00'],
                payable: ['0.00', '314.00', '0.00', '314.00'],
                // Both ways, whether papers stand there or not: TOGETHER-1 asks
                // the right first and says no more than that.
                linked: [
                  { ...pair, taken: null, why: 'unread' },
                  {
                    seller: pair.buyer,
                    buyer: pair.seller,
                    taken: null,
                    why: 'unread',
                  },
                ],
              },
              'papers that were not read were taken for nothing',
            ),
          );
          assert.deepEqual(await read(), issued);
        },
      );

      await t.test(
        'a credit of 14.00 on one side, then on both, and only then put on the papers: what a stranger owes stays',
        async () => {
          await w.invoiceTo(await w.supplier('A stranger'));
          const said = (
            to: string,
            by: string,
            difference: string | null,
            payable: string,
          ) => ({
            receivable: ['614.00', '0.00', '-300.00', '314.00'],
            payable: ['0.00', payable, '-300.00', difference ?? '0.00'],
            linked: [
              {
                ...pair,
                owedToSeller: to,
                owedByBuyer: by,
                difference,
                taken: '300.00',
              },
            ],
          });
          const one = said('300.00', '314.00', '14.00', '314.00');
          const both = said('300.00', '300.00', null, '300.00');
          const loose = 'money of a stranger was taken out';
          const credit = await w.creditOf(customer, invoice, '14');
          assert.deepEqual(await read(), one, loose);
          const theirs = await w.paper(BILL_CREDIT, w.rental, { supplier }, [
            { item: 'Parts sent back', amount: '14' },
          ]);
          assert.deepEqual(await read(), both, loose);
          await w.use(CREDIT, credit.recordId, w.shop, '14', invoice.recordId);
          // The credit stands on the invoice already and on the bill not yet.
          assert.deepEqual(await read(), {
            ...both,
            linked: [
              {
                ...both.linked[0]!,
                papers: [
                  {
                    invoice: { number: 'INV-000001', open: '300.00' },
                    bill: { number: 'OB-000001', open: '314.00' },
                  },
                ],
              },
            ],
          });
          await w.use(BILL_CREDIT, theirs.recordId, w.rental, '14', bill);
          assert.deepEqual(await read(), both);
        },
      );
    }),
);
