// postgres-suite: postgres-528 (estimate 100 s)
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  lineAccountBench,
  lineAccountInitial,
  OTHER_INCOME,
  REVENUE,
} from '../helpers/line-account-world.js';
import { taxCatalog } from '../helpers/sales-tax-world.js';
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
      const w = await lineAccountBench(f.pool, c);
      await taxCatalog(f.pool, c.scope as [string, string, string]);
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
    },
    { drafts: true, initial: lineAccountInitial('taxed') },
  );
});
