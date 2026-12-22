// postgres-suite: postgres-211 (estimate 260 s)
/**
 * MONEY-TO-BANK-1, money that needs no trip to the bank: the owner of the
 * configured company makes a second payment type in Customize, says it goes
 * straight to the bank account, sends it for review, approves it and sees it
 * live. One customer then pays that way: the money is in the account the
 * owner picks, and never waits for a deposit. All by clicking.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { netByRole } from '../helpers/from-blank-journey.js';
import {
  approveOnDecisions,
  clickSettlementDesign,
  openDecisionsFromCustomize,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
import {
  BANK,
  depositPage,
  invoice,
  pickAccount,
} from '../helpers/three-in-one-money.js';
import {
  applyTo,
  money,
  newParty,
  setUpCompany,
  trialBalance,
  withThreeInOne,
} from '../helpers/three-in-one.js';

test('a payment type made in Customize goes straight to the bank: approved, live, and its money never waits', async (t) => {
  await withThreeInOne(
    t,
    async (shop) => {
      const { f, o, page, mark } = shop;
      await setUpCompany(shop, [], true);
      mark('company set up');
      const title = await clickSettlementDesign(o, {
        section: 'New payment or receipt',
        button: 'Preview settlement',
        nameLabel: 'Payment or receipt record name',
        name: 'Bank transfers',
        title:
          'Bank transfers and Transfer uses: new record types and 7 more changes',
        targetLabel: 'Apply to',
        target: 'Receive from customer · Customer invoices · Party',
        prefixLabel: 'Number prefix',
        prefix: 'BT',
        application: 'Transfer uses',
        received: {
          choice: 'Goes straight to the bank account',
          says: /Issuing a receipt debits the bank account and credits receivables\. This money never waits for a deposit\./u,
        },
      });
      await openDecisionsFromCustomize(o, title);
      await approveOnDecisions(page, title, true);
      await waitUntilLive(o, title, 'Bank transfers');
      mark('made, approved and live');

      await newParty(o, 'C-01', 'Customer A');
      await invoice(o, 'Invoice one', '15');
      await money(o, 'Bank transfers', {
        name: 'Transfer 1',
        customer: 'Customer A',
        amount: '15',
      });
      await o.press('Issue');
      assert.deepEqual(await pickAccount(o, page, BANK), [
        [BANK, '15.00', ''],
        ['1100 Accounts receivable', '', '15.00'],
      ]);
      await applyTo(o, 'Invoice one · INV-000001 · CAD 15.00', '15.00');
      assert.deepEqual(
        await depositPage(o, page),
        {
          says: 'No payment is waiting to be banked, and undeposited funds is zero.',
          offers: [],
        },
        'money already in the bank waits for a deposit',
      );
      assert.deepEqual(await trialBalance(o), [
        ['1010', 'Bank', '15.00', '0.00'],
        ['4000', 'Revenue', '0.00', '15.00'],
      ]);
      const net = await netByRole(f);
      assert.deepEqual(
        Object.fromEntries(
          Object.entries(net).filter(([, amount]) => amount !== '0'),
        ),
        { cash: '1500', revenue: '-1500' },
      );
      mark('one payment in the bank');
    },
    { worker: true },
  );
});
