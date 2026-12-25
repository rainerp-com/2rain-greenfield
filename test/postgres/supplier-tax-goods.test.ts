// postgres-suite: postgres-488 (estimate 170 s)
/**
 * SALES-TAX-T7A on PostgreSQL: a bill for goods that were received, with tax
 * claimed in full. The goods keep their cost, the tax stands apart, a void
 * gives back exactly. Tax that is not claimed is refused in words. Every rate
 * is invented (helpers/supplier-tax-world).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { T, withSupplierCredit } from '../helpers/supplier-credit-world.js';
import { supplierTaxApplication } from '../helpers/supplier-tax-design.js';
import { supplierTaxShop } from '../helpers/supplier-tax-world.js';

test(
  'SALES-TAX-T7A: received goods billed with tax',
  { timeout: 900_000 },
  async (t) => {
    await withSupplierCredit(
      'supplier-tax-goods',
      async (w) => {
        const { op, taxes, bought, draft, moved, back, credit, refused } =
          await supplierTaxShop(w);

        await t.test(
          '10 at 5.00 with tax A: the goods stay at 50.00, A paid 5.00, owed 55.00',
          async () => {
            const lot = await bought('10', '5');
            const bill = await draft(lot, '10', '5', '50', 'ONLY-A');
            const issue = await moved(() => w.confirm(bill, op.issueBill));
            assert.deepEqual(
              issue,
              { accrued_liability: 5000, payable: -5500, tax_recoverable: 500 },
              'the tax did not stand apart from the goods',
            );
            await w.agree('after the bill');
            assert.deepEqual(await taxes.entries(bill), [
              ['issue', '1300 tax-a D 500', '2000 C 5500', '2100 D 5000'],
            ]);
            const undone = await moved(() => w.voidIt(T.bill, bill));
            assert.deepEqual(undone, {
              accrued_liability: -5000,
              payable: 5500,
              tax_recoverable: -500,
            });
            await w.agree('after the void');
            // The arrival waits again, and the same bill can be entered anew.
            await w.confirm(
              await draft(lot, '10', '5', '50', 'ONLY-A'),
              op.issueBill,
            );
            await w.agree('billed again');
          },
        );

        await t.test(
          'the supplier prints 5.01: owed 55.01, the goods unchanged',
          async () => {
            const lot = await bought('10', '5');
            const bill = await draft(
              lot,
              '10',
              '5',
              '50',
              'ONLY-A',
              'Tax A 5.01',
            );
            assert.deepEqual(await moved(() => w.confirm(bill, op.issueBill)), {
              accrued_liability: 5000,
              payable: -5501,
              tax_recoverable: 501,
            });
            await w.agree('printed');
            // All of it back: the credit gives the printed cent back too.
            const sent = await back(lot, '10');
            assert.deepEqual(
              await moved(async () =>
                w.confirm(await credit(sent, '10', '50'), op.issueCredit),
              ),
              {
                accrued_liability: -5000,
                payable: 5501,
                tax_recoverable: -501,
              },
              'the printed cent stayed behind',
            );
            await w.agree('all credited');
          },
        );

        await t.test(
          'a code without tax, and a bill without a code',
          async () => {
            const lot = await bought('2', '5');
            assert.match(
              await refused(
                w.review(
                  await draft(lot, '2', '5', '10', undefined),
                  op.issueBill,
                ),
              ),
              /lineTaxCodeMissing|has no tax code/u,
            );
            assert.deepEqual(
              await moved(async () =>
                w.confirm(
                  await draft(lot, '2', '5', '10', 'NONE'),
                  op.issueBill,
                ),
              ),
              { accrued_liability: 1000, payable: -1000 },
            );
          },
        );

        await t.test(
          'tax that is not claimed in full waits for the accountant',
          async () => {
            for (const [code, name] of [
              ['BOTH', 'Tax B'],
              ['ONLY-H', 'Tax H'],
              ['ONLY-N', 'Tax N'],
            ] as const) {
              const lot = await bought('10', '5');
              const bill = await draft(lot, '10', '5', '50', code);
              assert.equal(
                await refused(w.review(bill, op.issueBill)),
                `“${name}” is not claimed back in full, and this bill is for goods that were received. What such tax does to the cost of the goods is a question for your accountant, so this bill waits. Nothing was issued.`,
              );
              assert.deepEqual(await taxes.entries(bill), []);
            }
          },
        );
      },
      true,
      supplierTaxApplication(),
    );
  },
);
