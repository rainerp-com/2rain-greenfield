// postgres-suite: postgres-123 (estimate 510 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { netByRole } from '../helpers/from-blank-journey.js';
import { clickedDocument } from '../helpers/owner-clicks-journey.js';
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
  trialBalance,
} from '../helpers/owner-clicks-deposit.js';

// BOOKED-STAGES-1, the deposit: money held for a contracted record is said on
// it and before it is closed, and once released it is the customer's credit
// again, by the owner alone in a blank company. The receipt's form needs an
// invoice type, which the day price makes. That such a credit pays an invoice
// and the rest is paid back is owner-clicks-deposit.test.ts. What is done by a
// fixture: test/helpers/owner-clicks-contract.ts.
test(
  'an owner alone holds a deposit for a contracted record and releases it before closing',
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
        ],
      },
      async ({ f, o, page, mark }) => {
        await clickBooks(o);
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

        // ---- Released and its hold voided: the customer's own credit again.
        await o.home();
        await o.sidebar('Customer receipt');
        await o.open('Money received');
        await o.press('Show held amounts');
        await o.press('Release');
        await o.press('Confirm release of an applied amount');
        await o.sidebar('Held money');
        await o.open('Held for the visit');
        await o.pressVoid('Entered by mistake');
        await o.press('Confirm Void');
        assert.match(
          await o.text(),
          /Void complete\./u,
          'the deposit is still on the books: its hold was not voided',
        );
        await open();
        assert.match(
          await o.text(),
          /Nothing is held for this record now\./u,
          'the visit still shows a deposit',
        );
        await clickMove(o, 'Close');
        mark('deposit released, closed');

        // ---- The books on the page (it says "Balanced"), then storage.
        assert.deepEqual(
          await trialBalance(o),
          [RECEIVED, ['1100', 'Accounts receivable', '0.00', '300.00']],
          'the deposit is still on the books',
        );
        assert.deepEqual(await netByRole(f), {
          other_current_liability: '0',
          receivable: '-30000',
          undeposited_funds: '30000',
        });
        assert.deepEqual(
          [
            await clickedDocument(f, 'custom_customer_receipt', money),
            await clickedDocument(f, 'custom_held_money', hold),
          ],
          [
            { state: 'open', number: 'RC-000001', balance: '300' },
            { state: 'void', number: 'HM-000001', balance: '0' },
          ],
        );
      },
    );
  },
);
