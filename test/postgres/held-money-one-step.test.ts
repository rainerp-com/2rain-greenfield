// postgres-suite: postgres-208 (estimate 300 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { publishCustomerCredit } from '../helpers/staff-customer-credit.js';
import {
  BILL,
  heldMoneyBench,
  HOLD,
  HOLD_LINE,
  ORDER,
  PAYMENT_LINE,
  publishCreditUse,
  RECEIPT,
} from '../helpers/staff-held-money.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';

// CREDIT-PART-1: one confirmed press releases a held deposit, voids its hold
// and applies it to an invoice. All of it happens or none of it, a second
// press adds nothing, and the books and the records agree after every step.
test('one press uses held money: all of its steps, or none, and never twice', async () => {
  await withStaffBrowser(
    async (f) => {
      const { session } = await publishCustomerCredit(
        f,
        passkeyPlanningSession,
      );
      const model = await publishCreditUse(session, {
        label: 'Held money',
        application: 'Hold allocation',
        prefix: 'HM',
        heldFor: ORDER,
      });
      const b = await heldMoneyBench(f, session, model.permissions);
      const ns = 'northstar.app:';
      const customer = await b.create('party', { number: 'C-01', name: 'A' });
      const other = await b.create('party', { number: 'C-02', name: 'B' });
      const order = await b.create(
        ORDER,
        { name: 'Order 1', currency: 'CAD' },
        { location: f.locationId, customer },
      );
      const hold = async (amount: string, receipt: string) => {
        const { number, balance } = await b.header(RECEIPT, receipt);
        const left = (Number(balance) - Number(amount)).toFixed(2);
        const held = await b.use(
          HOLD,
          await b.draftUse(HOLD, customer, amount, order),
          receipt,
          `Apply CAD ${Number(amount).toFixed(2)} from ${String(number)}. Available CAD ${Number(balance).toFixed(2)}. Remaining CAD ${left}.`,
        );
        const lines = await b.applied(HOLD_LINE);
        return { held, line: lines.find((l) => l.amount === amount)!.id };
      };
      const state = async (type: string, id: string) =>
        (await b.header(type, id)).state.slice(
          (ns + 'state.' + type + '_').length,
        );
      const everything = async (...records: [string, string][]) => ({
        books: await b.ledger(),
        lines: [await b.applied(HOLD_LINE), await b.applied(PAYMENT_LINE)],
        records: await Promise.all(records.map(([t, id]) => b.header(t, id))),
      });

      // ---- used on an invoice: one press, three steps
      const receipt = await b.receive(customer, '300');
      const invoice = await b.bill(customer, '80.05');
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

      // ---- given back to the customer's credit: two steps, no invoice
      const second = await hold('100', receipt.id);
      const back = await b.reviewHeldUse(receipt.id, second.line);
      assert.equal((await back.confirm()).status, 303);
      assert.equal(await b.agree(), 0);
      assert.equal(await state(HOLD, second.held.id), 'void');
      assert.equal((await b.header(RECEIPT, receipt.id)).balance, '219.95');

      // ---- the last step cannot be done: nothing of it happens
      const third = await hold('200', receipt.id);
      const late = await b.bill(customer, '40');
      const doomed = await b.reviewHeldUse(receipt.id, third.line, {
        target: late.id,
        amount: '40',
      });
      const elsewhere = await b.receive(customer, '40');
      await b.apply(elsewhere.id, late.id, '40');
      const still: [string, string][] = [
        [RECEIPT, receipt.id],
        [HOLD, third.held.id],
        [BILL, late.id],
      ];
      const held = await everything(...still);
      const refused = await doomed.confirm();
      assert.notEqual(refused.status, 303, 'a paid invoice was paid again');
      assert.deepEqual(
        await everything(...still),
        held,
        'a refused press left part of its steps behind',
      );
      assert.equal(await b.agree(), 20000);
      const { rows: failures } = await f.pool.query(
        `SELECT outcome, action_id FROM platform.trust_action_invocations
          WHERE tenant_id=$1 AND environment_id=$2 AND outcome <> 'SUCCEEDED'
            AND action_id=$3`,
        [
          f.realm.tenantId,
          f.realm.environmentId,
          ns + 'operation.' + PAYMENT_LINE + '_create',
        ],
      );
      assert.equal(failures.length, 1, 'the refused press left no audit row');

      // ---- a hold released elsewhere after the review is stale
      const stale = await b.reviewHeldUse(receipt.id, third.line);
      await b.invoke(
        await b.request(HOLD_LINE + '_archive', {
          recordId: receipt.id,
          expectedRevision: (await b.header(RECEIPT, receipt.id)).revision,
          arguments: { applicationIds: [third.line] },
        }),
      );
      const released = await everything(...still);
      assert.notEqual((await stale.confirm()).status, 303);
      assert.deepEqual(await everything(...still), released);
    },
    { drafts: true },
  );
});
