// postgres-suite: postgres-208 (estimate 200 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  creditBench,
  publishBillCredit,
} from '../helpers/staff-credit-lines.js';
import { publishCustomerCredit } from '../helpers/staff-customer-credit.js';
import {
  BILL,
  CREDIT,
  heldPresses,
  HOLD,
  ORDER,
  publishCreditUse,
  RECEIPT,
} from '../helpers/staff-held-money.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';

// CREDIT-PART-1: one confirmed press releases a held deposit, voids its hold
// and applies it to an invoice. All of it happens or none of it, a second
// press adds nothing, and the books and the records agree after every step.
// `held-money-refused` has the presses that cannot finish.
test('one press uses held money on an invoice once, and that invoice is then credited', async () => {
  await withStaffBrowser(
    async (f) => {
      const { session } = await publishCustomerCredit(
        f,
        passkeyPlanningSession,
      );
      await publishBillCredit(session);
      const model = await publishCreditUse(session, {
        label: 'Held money',
        application: 'Hold allocation',
        prefix: 'HM',
        heldFor: ORDER,
      });
      const c = await creditBench(f, session, model.permissions);
      const { b, customer, other } = c;
      const { hold, state, everything } = await heldPresses(
        b,
        customer,
        f.locationId,
      );

      // ---- used on an invoice: one press, three steps
      const receipt = await b.receive(customer, '300');
      const invoice = await c.bill(customer, '80.05');
      const theirs = await b.bill(other, '50');
      const first = await hold('300', receipt.id);
      assert.equal(await b.agree(), 30000);
      const all: [string, string][] = [
        [RECEIPT, receipt.id],
        [HOLD, first.held.id],
        [BILL, invoice.id],
      ];
      const before = await everything(...all);
      const page = await b.page(RECEIPT, receipt.id, 'held');
      assert.match(page, /CB-0*1 · CAD 80\.05/u, 'the invoice is not offered');
      assert.ok(
        !page.includes(theirs.id),
        "another customer's invoice is offered",
      );
      for (const to of [
        { target: invoice.id, amount: '80.06' },
        { target: theirs.id, amount: '50' },
      ])
        assert.equal(
          (await b.reviewHeldUse(receipt.id, first.line, to)).status,
          422,
          'a use that cannot be was reviewed',
        );
      const review = await b.reviewHeldUse(receipt.id, first.line, {
        target: invoice.id,
        amount: '80.05',
      });
      assert.match(
        review.html,
        /Release CAD 300\.00 held on HM-0*1, void HM-0*1 and apply CAD 80\.05 from RC-0*1 to [^?]*CB-0*1\? CAD 219\.95 of RC-0*1 is then the customer’s credit/u,
      );
      assert.deepEqual(await everything(...all), before, 'a review wrote');
      const pressed = await review.confirm();
      assert.equal(pressed.status, 303, pressed.html);
      assert.equal(await b.agree(), 0);
      assert.equal(await state(HOLD, first.held.id), 'void');
      assert.equal((await b.header(BILL, invoice.id)).balance, '0');
      assert.equal((await b.header(RECEIPT, receipt.id)).balance, '219.95');
      assert.deepEqual(await b.net(), {
        receivable: -16995,
        revenue: -13005,
        undeposited_funds: 30000,
      });
      const after = await everything(...all);
      const again = await review.confirm();
      assert.equal(again.status, 303, 'the retry was refused');
      assert.deepEqual(
        await everything(...all),
        after,
        'a second press used the deposit twice',
      );

      // ---- the deposit paid the invoice: a credit of it stays the customer's
      const back = await c.credit(invoice, [[invoice.lines[0]!, '80.05']]);
      const kept = await b.issue(CREDIT, back, (words) =>
        assert.match(words, /owes nothing now, so the whole credit stays/u),
      );
      assert.equal(kept.balance, '80.05');
      assert.equal((await b.header(RECEIPT, receipt.id)).balance, '219.95');
      assert.equal(await b.agree(), 0);
    },
    { drafts: true },
  );
});
