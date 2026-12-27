// postgres-suite: postgres-795 (estimate 230 s)
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BILLS,
  billPriceApplication,
  billPriceDesign,
} from '../helpers/bill-price-design.js';
import { withBillPrice } from '../helpers/bill-price-world.js';
import { changed } from '../helpers/part-for-record-designs.js';

// BILL-ACCOUNT-1 beside BILL-PRICE-1: a bill compared with what arrived clears
// the goods that wait. Such a line has no account to choose.
test('a line that clears goods that came in takes no account a person says', async () => {
  const design = billPriceDesign();
  await withBillPrice(
    'line-accounts-goods',
    async (w) => {
      await w.account('6000', 'expense');
      const lot = await w.lot(await w.item('Filters'), '10', '12');
      const line = { quantity: '10', price: '12', amount: '120' };
      const says = await w.draftBill(lot, [{ ...line, account: '6000' }]);
      await assert.rejects(
        w.confirm(says, w.operation.issueBill),
        /they are booked where those goods wait, and no account is chosen for them/u,
        'goods went to an account a person picked',
      );
      const silent = await w.draftBill(lot, [line]);
      assert.deepEqual(
        await w.changed(() => w.confirm(silent, w.operation.issueBill)),
        { accrued_liability: 12000, payable: -12000 },
      );
    },
    billPriceApplication(
      changed(design, {
        kind: 'declareOpenItemPosting',
        entity: BILLS,
        defaultRoleId: 'northstar.ledger:role.expense',
        allowedRoleIds: ['northstar.ledger:role.expense'],
        lineAccounts: true,
      }),
    ),
  );
});
