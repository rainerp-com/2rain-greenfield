// postgres-suite: postgres-905 (estimate 190 s)
/**
 * TAX-BOXES-1 on PostgreSQL, a tax the company owes itself on goods that came
 * before their bill: what is not claimed goes into the goods, a credit and a
 * void turn both sides back, beside a tax the supplier printed. Tax S is 5 %
 * and claimed by 40 %; every figure is invented.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { T, withSupplierCredit } from '../helpers/supplier-credit-world.js';
import { supplierTaxApplication } from '../helpers/supplier-tax-design.js';
import {
  supplierTaxShop,
  TAX_A,
  TAX_S,
  TAX_SN,
} from '../helpers/supplier-tax-world.js';

test(
  'TAX-BOXES-1: goods with a tax the company owes itself',
  { timeout: 900_000 },
  async (t) => {
    await withSupplierCredit(
      'tax-boxes-goods',
      async (w) => {
        const { op, taxes, bought, draft, moved, back, credit, refused } =
          await supplierTaxShop(w);
        await taxes.code('OWED', [TAX_S]);
        await taxes.code('OWED-AND-A', [TAX_A, TAX_S]);
        await taxes.account('1330', [TAX_S]);
        await taxes.account('2310', [TAX_S], 'tax_payable');
        const turned = (legs: Record<string, number>) =>
          Object.fromEntries(Object.entries(legs).map(([k, v]) => [k, -v]));
        const LEGS = {
          accrued_liability: 10000,
          inventory_asset: 300,
          payable: -10000,
          tax_payable: -500,
          tax_recoverable: 200,
        };

        await t.test(
          'the goods cost 103.00, the supplier is owed 100.00; a void takes all back',
          async () => {
            const lot = await bought('10', '10');
            const bill = await draft(lot, '10', '10', '100', 'OWED');
            const { review } = await w.review(bill, op.issueBill);
            assert.match(
              review.summary,
              /Tax S of CAD 5\.00 is not on this paper: the company owes it itself\./u,
            );
            assert.deepEqual(
              await moved(() => w.confirm(bill, op.issueBill)),
              LEGS,
            );
            assert.deepEqual(await taxes.evidence(bill), ['tax-s 5.00 2.00']);
            await w.agree('after the bill');
            assert.deepEqual(
              await moved(() => w.voidIt(T.bill, bill)),
              turned(LEGS),
            );
            await w.agree('after the void');
          },
        );
        await t.test(
          'half goes back: the credit turns half of both sides, the second the rest',
          async () => {
            const lot = await bought('10', '10');
            await w.confirm(
              await draft(lot, '10', '10', '100', 'OWED'),
              op.issueBill,
            );
            for (const time of ['first', 'second']) {
              const sent = await back(lot, '5');
              const id = await credit(sent, '5', '50');
              const { review } = await w.review(id, op.issueCredit);
              assert.match(
                review.summary,
                /Tax S of CAD 2\.50 is not on this paper: the company owed it itself, and it is taken back\./u,
              );
              assert.deepEqual(
                await moved(() => w.confirm(id, op.issueCredit)),
                {
                  accrued_liability: -5150,
                  payable: 5000,
                  tax_payable: 250,
                  tax_recoverable: -100,
                },
                time,
              );
              await w.agree(`the ${time} credit`);
            }
          },
        );
        await t.test(
          'claimed by 100: the goods cost 100.00; a void takes all back',
          async () => {
            await taxes.code(
              'OWED-ALL',
              [TAX_S],
              '2020-01-01',
              {},
              { [TAX_S]: '100' },
            );
            const bill = await draft(
              await bought('10', '10'),
              '10',
              '10',
              '100',
              'OWED-ALL',
            );
            const legs = {
              accrued_liability: 10000,
              payable: -10000,
              tax_payable: -500,
              tax_recoverable: 500,
            };
            assert.deepEqual(
              await moved(() => w.confirm(bill, op.issueBill)),
              legs,
            );
            assert.deepEqual(
              await moved(() => w.voidIt(T.bill, bill)),
              turned(legs),
            );
            await w.agree('claimed by 100');
          },
        );
        for (const [name, code, legs, half] of [
          [
            'beside a tax that is charged, and claimed by 0: 105.00, with its credit',
            'A-AND-OWED-0',
            {
              accrued_liability: 10000,
              inventory_asset: 500,
              payable: -11000,
              tax_payable: -500,
              tax_recoverable: 1000,
            },
            {
              accrued_liability: -5250,
              payable: 5500,
              tax_payable: 250,
              tax_recoverable: -500,
            },
          ],
          [
            'without a number there nothing is claimed: 105.00, with its credit',
            'OWED-NO-NUMBER',
            {
              accrued_liability: 10000,
              inventory_asset: 500,
              payable: -10000,
              tax_payable: -500,
            },
            { accrued_liability: -5250, payable: 5000, tax_payable: 250 },
          ],
        ] as const)
          await t.test(name, async () => {
            if (code === 'A-AND-OWED-0')
              await taxes.code(
                code,
                [TAX_A, TAX_S],
                '2020-01-01',
                {},
                { [TAX_S]: '0' },
              );
            else {
              await taxes.code(code, [TAX_SN]);
              await taxes.account('2320', [TAX_SN], 'tax_payable');
            }
            const lot = await bought('10', '10');
            const bill = await draft(lot, '10', '10', '100', code);
            assert.deepEqual(
              await moved(() => w.confirm(bill, op.issueBill)),
              legs,
            );
            const id = await credit(await back(lot, '5'), '5', '50');
            assert.deepEqual(
              await moved(() => w.confirm(id, op.issueCredit)),
              half,
            );
            await w.agree(name);
          });
        await t.test(
          'beside a tax the supplier printed: that one is paid, the other is owed',
          async () => {
            const lot = await bought('10', '10');
            const bill = await draft(
              lot,
              '10',
              '10',
              '100',
              'OWED-AND-A',
              'Tax A 10.01',
            );
            assert.deepEqual(await moved(() => w.confirm(bill, op.issueBill)), {
              ...LEGS,
              payable: -11001,
              tax_recoverable: 1201,
            });
            await w.agree('printed beside it');
            assert.match(
              await refused(
                w.review(
                  await draft(
                    await bought('10', '10'),
                    '10',
                    '10',
                    '100',
                    'OWED-AND-A',
                    'Tax S 5.00',
                  ),
                  op.issueBill,
                ),
              ),
              /is no tax on this document/u,
            );
          },
        );
      },
      true,
      supplierTaxApplication(),
    );
  },
);
