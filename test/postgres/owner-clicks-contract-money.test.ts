// postgres-suite: postgres-54 (estimate 654 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { netByRole } from '../helpers/from-blank-journey.js';
import {
  clickedDocument,
  companyToday,
} from '../helpers/owner-clicks-journey.js';
import {
  BOOKING,
  clickBooking,
  clickBooks,
  clickCustomer,
  clickMove,
  clickQuote,
  clickTool,
  CUSTOMER,
  JOURNEY_LIMIT,
  UNIT,
  VISIT_DAILY_RULE,
  VISIT_FEE_RULE,
  VISIT_MONEY_DESIGN,
  visitClicks,
  visitCompany,
  wall,
} from '../helpers/owner-clicks-contract.js';
import {
  confirmIssue,
  legs,
  trialBalance,
} from '../helpers/owner-clicks-deposit.js';
import {
  papersNotSent,
  publishPapersList,
} from '../helpers/issued-papers-clicks.js';
import { chargesOf } from '../helpers/owner-clicks-rental-reads.js';

// BOOKED-STAGES-1, billing: a contracted record's time and fee are billed
// once, by the owner alone in a blank company. The form is clicked without
// stock or document, and its two price rules. Read on the way: hours before
// the contract, which the rule as the form offers it does not charge
// (EARLY-OUT-1), are said before they are recorded; Close
// says what is not billed; and once the contract is taken back for a change,
// charges are refused until it is approved and contracted again. What is done
// by a fixture: test/helpers/owner-clicks-contract.ts, and before the start the
// list "Issued papers" (test/helpers/issued-papers-clicks.ts).
test(
  'an owner alone bills a contracted record once, and never while it is a quote again',
  JOURNEY_LIMIT,
  async (t) => {
    await visitCompany(
      t,
      {
        designs: [VISIT_MONEY_DESIGN, VISIT_DAILY_RULE, VISIT_FEE_RULE],
        debts: { servicePublishesPapersList: 1 },
        afterInstall: publishPapersList,
      },
      async ({ f, o, mark }) => {
        await clickBooks(o);
        await clickCustomer(o);
        await clickTool(o);
        mark('books and one tool');

        // ---- The quote with its two prices, approved and contracted.
        const { approve, open, task, withheld } = visitClicks(o);
        const visit = await clickQuote(o);
        await o.press('Show prices');
        for (const [rule, words, price] of [
          ['Daily rate', 'per day', '45'],
          ['Delivery fee', 'once, at the start', '25.00'],
        ] as const) {
          await o.fill(`${rule} ${words} (CAD)`, price);
          await o.fill(`${rule} applies from`, '2026-01-01');
          await o.press(`Review ${rule} price`);
          await o.press('Confirm price');
        }
        await withheld('Quote', [...BOOKING, 'Contract', 'Close']);
        await approve('Alone here; price checked');
        await clickMove(o, 'Contract');
        mark('quoted, approved and contracted');

        // ---- Booked, out and back. Hours that start before the record are
        // said not to be charged at the review, before anybody records them.
        await open();
        await o.press('Hold Tool');
        await o.fill('Start', wall(-30));
        await o.fill('End', wall(2 * 24 * 60));
        await o.fill('Which Tool', UNIT);
        await o.press('Review Hold Tool');
        assert.match(
          await o.text(),
          /The contract starts at .*\. It is charged from then: the time before is not charged\./u,
          'hours that are not billed are not said',
        );
        const opened = await clickBooking(o);
        await opened();
        assert.doesNotMatch(
          await task('Hand over Tool'),
          /can be billed only after|the time before is not charged/u,
          'hours the record bills are said to be unbillable',
        );
        await task('Return Tool');
        mark('booked, out and back');

        // ---- Closing now would leave money open: the page says how much.
        await open();
        await o.press('Close');
        assert.match(
          await o.text(),
          /Not billed yet: CAD 70\.00 before tax\. Generate charges first, or after this\./u,
        );

        // ---- A quote again: its charges wait for the approval and Contract.
        await clickMove(o, 'Change the contract');
        await open();
        await o.press('Generate charges');
        await o.press('Review Generate charges');
        assert.match(
          await o.text(),
          /Nothing was drafted\. Charges are generated only while this record is “Contracted” or “Closed”; it is “Quote”\. Press “Approve”, then “Contract” first/u,
          'a quote is billed',
        );
        assert.deepEqual(await chargesOf(f, visit), []);
        await approve('The same terms, checked again');
        await clickMove(o, 'Contract');
        mark('taken back and contracted again');

        // ---- The time out and the fee, once.
        await open();
        await o.press('Generate charges');
        await o.press('Review Generate charges');
        assert.deepEqual(
          (await o.table()).rows.map((row) => [row[0], row[3]]),
          [
            ['Daily rate', 'CAD 45.00'],
            ['Delivery fee', 'CAD 25.00'],
          ],
        );
        await o.press('Confirm Generate charges');
        assert.match(await o.text(), /Generate charges: done/u);
        // A second press: its review has nothing left, and confirming it adds
        // nothing.
        await open();
        await o.press('Generate charges');
        await o.press('Review Generate charges');
        assert.match(
          await o.text(),
          /Nothing new to charge\./u,
          'the same time was billed twice',
        );
        await o.press('Confirm Generate charges');
        assert.match(await o.text(), /Generate charges: done/u);
        assert.deepEqual(
          (await chargesOf(f, visit)).map(({ plan, cents }) => [plan, cents]),
          [
            ['Daily rate', '4500'],
            ['Delivery fee', '2500'],
          ],
          'the same time was billed twice',
        );
        await o.home();
        await o.sidebar('Rental invoice');
        await o.openRow(CUSTOMER, 'Draft');
        const invoice = o.record();
        await o.press('Edit');
        await o.fill('Document date', companyToday());
        await o.press('Save draft');
        await o.press('Issue');
        assert.deepEqual(legs(await confirmIssue(o)), [
          ['1100 Accounts receivable', '70.00', ''],
          ['4000 Revenue', '', '70.00'],
        ]);
        await clickMove(o, 'Close');
        mark('billed and closed');

        // ---- BATCH-258 (MARK-SENT-1): the invoice of a closed record, which
        // nobody can edit, is still marked as sent. It bills nothing anew.
        // SOURCES-MORE-1: it waits on "Issued, not sent" of "Issued papers".
        assert.equal((await papersNotSent(o)).length, 1);
        await o.openRow('Rental invoice', 'Not sent yet');
        assert.equal(o.record(), invoice, 'another paper waits to be sent');
        const sentOn = companyToday();
        const sentPage = o.address();
        await o.press('Mark as sent');
        await o.fill('Sent on', sentOn);
        await o.fill('How it was sent', 'Email');
        await o.fill('Sent to', CUSTOMER);
        await o.press('Review');
        await o.press('Mark as sent');
        await o.visit(sentPage);
        assert.ok(
          (await o.text()).includes(`Sent on ${sentOn}, by email, to `),
          'the invoice of a closed record cannot be marked as sent',
        );
        assert.deepEqual(await papersNotSent(o), [], 'it still waits');

        // ---- The books on the page (it says "Balanced"), then storage.
        assert.deepEqual(await trialBalance(o), [
          ['1100', 'Accounts receivable', '70.00', '0.00'],
          ['4000', 'Revenue', '0.00', '70.00'],
        ]);
        assert.deepEqual(await netByRole(f), {
          receivable: '7000',
          revenue: '-7000',
        });
        assert.deepEqual(
          await clickedDocument(f, 'custom_rental_invoice', invoice),
          { state: 'open', number: 'RI-000001', balance: '70' },
        );
      },
    );
  },
);
