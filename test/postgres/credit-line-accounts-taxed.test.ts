// postgres-suite: postgres-630 (estimate 100 s)
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  lineAccountBench,
  EXPENSE,
  lineAccountInitial,
  OTHER_EXPENSE,
  OTHER_INCOME,
  REVENUE,
  SUPPLIER_CREDIT,
} from '../helpers/line-account-world.js';
import {
  supplierTaxes,
  TAX_A,
  TAX_B,
  TAX_H,
} from '../helpers/supplier-tax-world.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { creditBench } from '../helpers/staff-credit-lines.js';
import { BILL, CREDIT } from '../helpers/staff-held-money.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';

// CREDIT-LINE-ACCOUNT-1 with sales tax: invented rates, tax A 10 %, tax B 4 %.
// The price goes back to the account of its line, each tax to its own.
test('a credit with sales tax lowers the account of each line and gives each tax back', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await passkeyPlanningSession(f);
      const model = await session.active();
      const c = await creditBench(f, session, model.permissions);
      const { b, accounts, credit } = c;
      const w = await lineAccountBench(f, model.permissions, c);
      const taxes = await supplierTaxes(
        f.pool,
        c.scope as [string, string, string],
      );
      await taxes.account('2100', [TAX_A], 'tax_payable');
      await taxes.account('2110', [TAX_B], 'tax_payable');
      await taxes.account('1300', [TAX_A, TAX_H]);
      const bill = await w.billed(
        ['30', REVENUE, 'BOTH'],
        ['15', OTHER_INCOME, 'ONLY-A'],
      );
      assert.deepEqual(await accounts(bill.id), [
        '1100 D 5070',
        '2100 C 450',
        '2110 C 120',
        '4000 C 3000',
        '4500 C 1500',
      ]);
      const [work, hall] = bill.lines as [string, string];
      const part = await credit(bill, [[hall, '5']]);
      await b.issue(CREDIT, part);
      assert.deepEqual(
        await accounts(part),
        ['1100 C 550', '2100 D 50', '4500 D 500'],
        'a taxed credit lowered another account than its line’s',
      );
      const rest = await credit(bill, [
        [work, '30'],
        [hall, '10'],
      ]);
      await b.issue(CREDIT, rest);
      assert.deepEqual(await accounts(rest), [
        '1100 C 4520',
        '2100 D 400',
        '2110 D 120',
        '4000 D 3000',
        '4500 D 1000',
      ]);
      assert.equal((await b.header(BILL, bill.id)).balance, '0');
      assert.deepEqual(await b.net(), {}, 'the books are not as before');

      // ---- a supplier's bill, its tax claimed back: both go back with it
      const cost = await w.supplied(
        ['30', EXPENSE, 'ONLY-A'],
        ['15', OTHER_EXPENSE, 'ONLY-A'],
      );
      assert.deepEqual(await accounts(cost.id), [
        '1300 D 450',
        '2000 C 4950',
        '6000 D 3000',
        '6900 D 1500',
      ]);
      const less = await w.supplierCredit(cost, [
        [cost.lines[0]!, '30'],
        [cost.lines[1]!, '15'],
      ]);
      await b.issue(SUPPLIER_CREDIT, less);
      assert.deepEqual(
        await accounts(less),
        ['1300 C 450', '2000 D 4950', '6000 C 3000', '6900 C 1500'],
        'a taxed supplier credit lowered another account than its line’s',
      );
      assert.deepEqual(await b.net(), {}, 'the books are not as before');
      // TAX-IN-COST-1: a tax claimed by half stands in the cost by half, and the
      // credit takes both halves back from where they stand.
      const half = await w.supplied(['20', EXPENSE, 'ONLY-H']);
      const halved = await w.supplierCredit(half, [[half.lines[0]!, '20']]);
      await b.issue(SUPPLIER_CREDIT, halved);
      assert.deepEqual(
        await accounts(halved),
        ['1300 C 100', '2000 D 2200', '6000 C 2100'],
        'a credit gave back another tax than was claimed',
      );
      assert.deepEqual(await b.net(), {}, 'the books are not as before');
    },
    { drafts: true, initial: lineAccountInitial('taxed') },
  );
});
