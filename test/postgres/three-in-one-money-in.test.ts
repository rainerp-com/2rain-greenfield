// postgres-suite: postgres-523 (estimate 259 s)
/**
 * MONEY-TO-BANK-1, customers' money: the configured company takes two
 * payments, banks them in one deposit and undoes it; two people then bank
 * them at the same moment and one is told so; a refund leaves the account
 * the owner picks. Straight-to-bank payments: `owner-clicks-bank-receipt`.
 * All by clicking. At the end undeposited funds is zero and
 * the bank holds exactly what came in less what went out.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { calledAct } from '../helpers/books-act-press.js';
import { netByRole } from '../helpers/from-blank-journey.js';
import { companyToday } from '../helpers/owner-clicks-journey.js';
import { ownerClicks } from '../helpers/owner-clicks.js';
import {
  BANK,
  depositPage,
  depositPayments,
  invoice,
  reviewDepositOf,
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

test("customers' money reaches the bank in one deposit, is undone and banked again, and a refund leaves the picked account", async (t) => {
  await withThreeInOne(t, async (shop) => {
    const { f, o, page, mark } = shop;
    await setUpCompany(shop, [], true);
    await newParty(o, 'C-01', 'Customer A');
    await invoice(o, 'Invoice one', '35');
    await invoice(o, 'Invoice two', '40');
    const today = companyToday();
    for (const [name, amount, against] of [
      ['Cheque 1', '35', 'Invoice one · INV-000001 · CAD 35.00'],
      ['Cheque 2', '40', 'Invoice two · INV-000002 · CAD 40.00'],
    ] as const) {
      await money(o, 'Customer payments', {
        name,
        customer: 'Customer A',
        amount,
      });
      await issue(o);
      await applyTo(o, against, amount + '.00');
    }
    mark('two payments received');

    // The two cheques wait, and the books agree.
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
    assert.equal(reviewed['Bank account'], BANK);
    assert.equal(reviewed['Total of the deposit'], 'CAD 75.00');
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
      undone['Which deposit'] ?? '',
      /CAD 75\.00 leaves 1010 Bank and returns to undeposited funds; its 2 payments can be banked again/u,
    );
    assert.deepEqual(await depositPage(o, page), waits);
    // Two people banked them again at the same moment: both reviewed, both
    // confirm. One deposit stands, the other person is told in words.
    const [beside, second] = await shop.unwatched(async () => {
      const tab = await page.context().newPage();
      tab.setDefaultTimeout(15000);
      const person = ownerClicks(
        tab,
        f.realm.erpOrigin,
        f.realm.identityOrigin,
      );
      await person.visit(o.address());
      await person.watch();
      shop.joins(person);
      return [tab, person] as const;
    });
    assert.deepEqual(await depositPage(second, beside), waits);
    const both = [o, second];
    for (const one of both) await reviewDepositOf(one, cheques, '75');
    await Promise.all(
      both.map((one) => one.pressRefused(calledAct('depositReceipts'), false)),
    );
    const told = await Promise.all(both.map((one) => one.text()));
    assert.equal(
      told.filter((one) => one.includes('Done: ')).length,
      1,
      told.join('\n---\n'),
    );
    assert.match(
      told.find((one) => !one.includes('Done: '))!,
      /is not a payment waiting to be banked in this company\. It may already be in a deposit\. Nothing was posted\./u,
      'the second person is not told in words',
    );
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
      ['1010', 'Bank', '40.00', '0.00'],
      ['4000', 'Revenue', '0.00', '40.00'],
    ]);
    const net = await netByRole(f);
    assert.deepEqual(
      Object.fromEntries(
        Object.entries(net).filter(([, amount]) => amount !== '0'),
      ),
      { cash: '4000', revenue: '-4000' },
    );
  });
});
