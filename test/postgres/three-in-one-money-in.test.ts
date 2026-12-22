// postgres-suite: postgres-208 (estimate 260 s)
/**
 * MONEY-TO-BANK-1, customers' money: the configured company takes two
 * payments, banks them in one deposit, undoes it and banks them again; a
 * third payment type goes straight to the bank; a refund leaves the account
 * the owner picks. All by clicking. At the end undeposited funds is zero and
 * the bank holds exactly what came in less what went out.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { draftSettlement } from '../../packages/customization/src/index.js';
import { netByRole } from '../helpers/from-blank-journey.js';
import { companyToday } from '../helpers/owner-clicks-journey.js';
import type { OwnerClicks } from '../helpers/owner-clicks.js';
import {
  BANK,
  depositPage,
  depositPayments,
  pickAccount,
  voidDeposit,
} from '../helpers/three-in-one-money.js';
import {
  applyTo,
  issue,
  money,
  move,
  newParty,
  ownList,
  setUpCompany,
  trialBalance,
  withThreeInOne,
} from '../helpers/three-in-one.js';
import { TYPES, type Step } from '../helpers/three-in-one-setup.js';

/** A second way of paying, whose money needs no trip to the bank. */
const transfers: Step = {
  name: 'Bank transfers',
  draft: (authored) =>
    draftSettlement(authored, 'Bank transfers', {
      target: `northstar.app:entity.${TYPES.invoice}`,
      applicationLabel: 'Transfer uses',
      prefix: 'BT',
      goesTo: 'bank',
    }),
};

test("customers' money reaches the bank in one deposit, is undone and banked again, and a refund leaves the picked account", async (t) => {
  await withThreeInOne(
    t,
    async (shop) => {
      const { f, o, page, mark } = shop;
      await setUpCompany(shop, [], true);
      await newParty(o, 'C-01', 'Customer A');
      await invoice(o, 'Invoice one', '35');
      await invoice(o, 'Invoice two', '55');
      const today = companyToday();
      for (const [name, amount, against] of [
        ['Cheque 1', '35', 'Invoice one · INV-000001 · CAD 35.00'],
        ['Cheque 2', '40', 'Invoice two · INV-000002 · CAD 55.00'],
      ] as const) {
        await money(o, 'Customer payments', {
          name,
          customer: 'Customer A',
          amount,
        });
        await issue(o);
        await applyTo(o, against, amount + '.00');
      }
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
      await applyTo(o, 'Invoice two · INV-000002 · CAD 15.00', '15.00');
      mark('three payments received');

      // The transfer never waits; the two cheques do, and the books agree.
      const cheques = [
        `RCPT-000001 · ${today} · CAD 35.00`,
        `RCPT-000002 · ${today} · CAD 40.00`,
      ];
      const waits = {
        says: 'Waiting to be banked: 2 payments, CAD 75.00. Undeposited funds in the books is the same.',
        offers: cheques,
      };
      assert.deepEqual(await depositPage(o, page), waits);
      const reviewed = await depositPayments(o, cheques, '75');
      assert.equal(reviewed['Bank account code'], BANK);
      assert.equal(reviewed['Deposit total you expect'], 'CAD 75.00');
      assert.deepEqual(
        await depositPage(o, page),
        {
          says: 'No payment is waiting to be banked, and undeposited funds is zero.',
          offers: [],
        },
        'a banked payment is still offered',
      );
      mark('banked');

      const undone = await voidDeposit(o, page);
      assert.match(
        undone['Deposit journal entry number'] ?? '',
        /CAD 75\.00 leaves 1010 Bank and returns to undeposited funds; its 2 payments can be banked again/u,
      );
      assert.deepEqual(await depositPage(o, page), waits);
      await depositPayments(o, cheques, '75');
      mark('undone and banked again');

      // The first sale falls through: its money goes back from the bank.
      await ownList(o, 'Customer payments');
      await o.open('Cheque 1');
      await o.press('Show applied amounts');
      await o.press('Release');
      await o.press('Confirm release of an applied amount');
      await ownList(o, 'Customer invoices');
      await o.open('Invoice one');
      await move(o, 'Void');
      await money(o, 'Customer refunds', {
        name: 'Refund 1',
        customer: 'Customer A',
        amount: '35',
      });
      await o.press('Issue');
      await page.getByLabel('Cheque 1 · RCPT-000001', { exact: true }).check();
      await o.press('Review');
      assert.deepEqual(await pickAccount(o, page, BANK), [
        [BANK, '', '35.00'],
        ['1100 Accounts receivable', '35.00', ''],
      ]);
      mark('refunded from the bank');

      assert.deepEqual(await trialBalance(o), [
        ['1010', 'Bank', '55.00', '0.00'],
        ['4000', 'Revenue', '0.00', '55.00'],
      ]);
      const net = await netByRole(f);
      assert.deepEqual(
        Object.fromEntries(
          Object.entries(net).filter(([, amount]) => amount !== '0'),
        ),
        { cash: '5500', revenue: '-5500' },
      );
    },
    { extra: [transfers] },
  );
});

async function invoice(o: OwnerClicks, name: string, amount: string) {
  await ownList(o, 'Customer invoices');
  await o.press('New');
  await o.fill('Name', name);
  await o.fill('Currency', 'CAD');
  await o.fill('Document date', companyToday());
  await o.choose('Customer', 'Customer', 'Customer A');
  await o.fill('Line 1 item', 'Service');
  await o.fill('Line 1 amount', amount);
  await o.press('Save draft');
  await issue(o);
}
