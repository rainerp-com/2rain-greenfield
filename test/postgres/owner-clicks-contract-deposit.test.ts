// postgres-suite: postgres-257 (estimate 400 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { netByRole } from '../helpers/from-blank-journey.js';
import {
  clickedDocument,
  companyTask,
} from '../helpers/owner-clicks-journey.js';
import {
  clickBooks,
  clickCustomer,
  clickMove,
  clickQuote,
  JOURNEY_LIMIT,
  RECEIPT_DESIGN,
  VISIT,
  VISIT_DAILY_RULE,
  VISIT_HOLD,
  VISIT_MONEY_DESIGN,
  visitClicks,
  visitCompany,
} from '../helpers/owner-clicks-contract.js';
import {
  chooseCredit,
  clickMoney,
  confirmIssue,
  HOLD_DESIGN,
  legs,
  REFUND_DESIGN,
  trialBalance,
} from '../helpers/owner-clicks-deposit.js';

// BOOKED-STAGES-1, the deposit: money held for a contracted record is said on
// it and before it is closed, and given back, by the owner alone in a blank
// company. The receipt's form needs an invoice type, which the day price
// makes. That a deposit pays an invoice is owner-clicks-deposit.test.ts. What
// is done by a fixture: test/helpers/owner-clicks-contract.ts.
test(
  'an owner alone holds a deposit for a contracted record and gives it back',
  JOURNEY_LIMIT,
  async (t) => {
    await visitCompany(
      t,
      {
        designs: [
          VISIT_MONEY_DESIGN,
          VISIT_DAILY_RULE,
          RECEIPT_DESIGN,
          { ...HOLD_DESIGN, ...VISIT_HOLD },
          REFUND_DESIGN,
        ],
      },
      async ({ f, o, page, mark }) => {
        await clickBooks(o);
        // A refund needs one cash account: the unused one is switched off.
        const unused = {
          'Account code': '1000',
          'Kind (a core role name, such as cash)': 'cash',
          Name: 'Cash on hand',
          'Active (yes or no)': 'no',
          'Current name (empty for a new code)': 'Cash on hand',
          'Currently active (yes or no; empty for a new code)': 'yes',
        };
        await companyTask(o, 'Put account', unused, unused);
        await clickCustomer(o);
        const { approve, open } = visitClicks(o);
        await clickQuote(o);
        await approve('Alone here; price checked');
        await clickMove(o, 'Contract');
        mark('books and one contracted record');

        // ---- The deposit comes in and is held for the visit.
        const money = await clickMoney(
          o,
          'Customer receipt',
          'Money received',
          '300',
        );
        await o.press('Issue');
        await confirmIssue(o);
        const credit = 'Money received · RC-000001';
        const hold = await clickMoney(
          o,
          'Held money',
          'Held for the visit',
          '300',
          VISIT,
        );
        await chooseCredit(o, page, credit);
        await confirmIssue(o);
        const RECEIVED = ['1050', 'Undeposited funds', '300.00', '0.00'];
        assert.deepEqual(await trialBalance(o), [
          RECEIVED,
          ['2500', 'Other current liabilities', '0.00', '300.00'],
        ]);
        await open();
        assert.match(
          await o.text(),
          /CAD 300\.00 still held for this record and owed back\./u,
        );
        await o.press('Close');
        assert.match(
          await o.text(),
          /Still booked as held for this record and owed back: CAD 300\.00\./u,
          'closing does not say what is still held',
        );
        mark('deposit held');

        // ---- Released, its hold voided, and all of it goes back.
        await o.home();
        await o.sidebar('Customer receipt');
        await o.open('Money received');
        await o.press('Show held amounts');
        await o.press('Release');
        await o.press('Confirm release of an applied amount');
        await o.sidebar('Held money');
        await o.open('Held for the visit');
        await o.press('Void');
        await o.press('Confirm Void');
        assert.match(
          await o.text(),
          /Void complete\./u,
          'the deposit is still on the books: its hold was not voided',
        );
        const refund = await clickMoney(
          o,
          'Customer refund',
          'Deposit returned',
          '300.00',
        );
        await chooseCredit(o, page, credit);
        assert.deepEqual(legs(await confirmIssue(o)), [
          ['1010 Bank', '', '300.00'],
          ['1100 Accounts receivable', '300.00', ''],
        ]);
        await open();
        assert.match(
          await o.text(),
          /Nothing is held for this record now\./u,
          'the visit still shows a deposit',
        );
        await clickMove(o, 'Close');
        mark('deposit given back, closed');

        // ---- The books on the page (it says "Balanced"), then storage.
        assert.deepEqual(
          await trialBalance(o),
          [['1010', 'Bank', '0.00', '300.00'], RECEIVED],
          'the deposit is still on the books',
        );
        assert.deepEqual(await netByRole(f), {
          cash: '-30000',
          other_current_liability: '0',
          receivable: '0',
          undeposited_funds: '30000',
        });
        const settled = (number: string) => ({
          state: 'settled',
          number,
          balance: '0',
        });
        assert.deepEqual(
          [
            await clickedDocument(f, 'custom_customer_receipt', money),
            await clickedDocument(f, 'custom_customer_refund', refund),
            await clickedDocument(f, 'custom_held_money', hold),
          ],
          [
            settled('RC-000001'),
            settled('RF-000001'),
            { state: 'void', number: 'HM-000001', balance: '0' },
          ],
        );
      },
    );
  },
);
