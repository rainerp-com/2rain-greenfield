// postgres-suite: postgres-143 (estimate 481 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { assertReviewerApprovals } from '../helpers/staff-passkey-review.js';
import test from 'node:test';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  assertEnrolledAuthor,
  passkeyPlanningSession,
} from '../helpers/staff-planning-session.js';
import { publishCustomerCredit } from '../helpers/staff-customer-credit.js';
import {
  publishRefund,
  settleRefund,
} from '../helpers/staff-refund-settlement.js';

// BUILDER-REFUND-SETTLE-1: a signed-in owner pays a customer back the
// credit they hold, through owner-authored types only. A customer receipt
// (published from the Builder) is issued and posted as the customer's
// credit; a customer refund (published from the Builder, approved by a
// different reviewer) is issued and posted as a cash payout, and the
// credit is applied to it with the release's own application operation.
// Every write is a published operation under the staff session; issues are
// confirmed against their own reviewed postings. Only the assertions read
// the stored headers, applications and ledger directly.
test('a signed-in owner refunds a customer from their receipt credit in cash, once, within the credit', async (t) => {
  await withStaffBrowser(
    async (f) => {
      assert.ok(f.review);
      const { session, paid } = await publishCustomerCredit(
        f,
        passkeyPlanningSession,
      );
      await assertEnrolledAuthor(session);
      const source = {
        credit: 'custom_customer_receipt',
        creditNumber: /^RC-0*1$/u,
        label: 'Customer refund',
        application: 'Refund application',
        prefix: 'RF',
        refundType: 'custom_customer_refund',
        applicationType: 'custom_refund_application',
      };
      const model = await publishRefund(session, source);
      assert.notEqual(model.release, paid.release);
      await settleRefund(f, session, model, source, t);
      await assertReviewerApprovals(f, session.actor.principalId, 3);
    },
    { drafts: true },
  );
});
