// postgres-suite: postgres-225 (estimate 175 s)
/**
 * SUPPLIER-CREDIT-1, clicked by the owner alone, after the goods went back:
 * one of the four comes in again, the supplier credits the other three at
 * cost, the credit is used on the bill, and the bill can no longer be voided.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { useOnBill } from '../helpers/owner-clicks-part-purchase.js';
import {
  bill,
  buy,
  creditsWaiting,
  draftCredit,
  move,
  newItem,
  newSupplier,
  sendBack,
  setUpBooks,
  stockOf,
  takeAgain,
  trialBalance,
  withCreditShop,
} from '../helpers/supplier-credit-clicks.js';

test('goods sent back come in again, the rest is credited and used on the bill, by clicking', async (t) => {
  await withCreditShop(t, async ({ o, mark }) => {
    await setUpBooks(o);
    await newItem(o, 'KIT-1', 'Seal kit');
    await newSupplier(o, 'S-01', 'Supplier A');
    await o.sidebar('Customers and suppliers');
    await o.open('Supplier A');
    const supplier = new URL(o.address()).searchParams.get('record')!;
    /** "What we owe" and the supplier's statement, read against the ledger. */
    const owed = async () => {
      const at = new URL(
        `/?openAccounts=payable&company=${COMPANY}`,
        o.address(),
      ).href;
      await o.visit(at);
      assert.match(
        await o.text(),
        /this total equals the ledger’s payable account, 35\.00\./u,
      );
      await o.visit(`${at}&party=${supplier}`);
      assert.match(
        await o.text(),
        /Supplier bills BILL-000001 50\.00 50\.00 .*Supplier credit SC-000001 15\.00 35\.00 .*Closing balance 50\.00 15\.00 35\.00/u,
      );
    };
    const lot = {
      name: 'Lot one',
      item: 'Seal kit',
      quantity: '10',
      cost: '5',
      amount: '50.00',
    };
    const { receipt } = await buy(o, lot);
    const billed = await bill(o, lot, { quantity: '10', amount: '50.00' });
    const back = await sendBack(o, receipt, 'Return one', '4');
    mark('sent back');

    const again = await takeAgain(o, back.address, 'Again one', '1');
    assert.match(
      again.summary,
      /Take in again 1 of 4 at the cents they went back at, CAD 5\.00\..*no longer expected for them/u,
    );
    assert.deepEqual(await stockOf(o, 'Seal kit'), {
      onHand: '7',
      onOrder: '3',
      value: 'CAD 35.00',
    });
    assert.deepEqual(await creditsWaiting(o, back.address), [
      ['Return one', '3 EA', '4 EA', 'CAD 15.00'],
    ]);
    mark('taken in again');

    const credit = await draftCredit(o, {
      name: 'Credit one',
      goods: 'Return one',
      line: 'Goods of Lot one',
      quantity: '3',
      amount: '15.00',
    });
    await move(o, 'Issue');
    await owed();
    await o.visit(credit);
    assert.deepEqual(
      await useOnBill(o, 'Bill for Lot one · BILL-000001 · CAD 50.00', '15'),
      [['CAD 15.00', 'CAD 50.00', 'CAD 15']],
    );
    await o.visit(billed);
    assert.match(await o.text(), /Applied 15\.00 CAD Balance 35\.00 CAD/u);
    assert.deepEqual(
      (await trialBalance(o)).filter((row) => row[2] !== row[3]),
      [
        ['1200', 'Inventory', '35.00', '0.00'],
        ['2000', 'Accounts payable', '0.00', '35.00'],
      ],
    );
    await owed();
    mark('credited and used');
  });
});
