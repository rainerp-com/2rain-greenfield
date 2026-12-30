// postgres-suite: postgres-53 (estimate 655 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { assertReviewerApprovals } from '../helpers/staff-passkey-review.js';
import test from 'node:test';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  publishCustomerCredit,
  publishThroughReview,
} from '../helpers/staff-customer-credit.js';
import {
  planGrant,
  assertEnrolledAuthor,
  passkeyPlanningSession,
} from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';
import {
  publishRefund,
  settleRefund,
} from '../helpers/staff-refund-settlement.js';

// BUILDER-REFUND-SOURCE-REUSE-1: the same refund Builder step and the same
// published operations, from a second, separately published credit source.
// A customer deposit is published from the receipt blocks under its own
// name beside the customer receipt (as in staff-refund-publication), and a
// deposit return is published from it. The payout clears the deposit it was
// built from, never the customer's neighbouring receipt, through issue,
// application, over-refund refusal, unapply and void.
test('a signed-in owner returns a customer deposit in cash from the deposit, not a neighbouring receipt', async (t) => {
  await withStaffBrowser(
    async (f) => {
      assert.ok(f.review);
      const ns = 'northstar.app:';
      const { session } = await publishCustomerCredit(
        f,
        passkeyPlanningSession,
      );
      await assertEnrolledAuthor(session);
      const { visit, builder, handle } = session;
      const deposits = await publishThroughReview(
        session,
        new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: field((await visit(builder)).html, 'previewBase'),
          previewLabel: 'Customer deposit',
          previewReceiptTarget: ns + 'entity.custom_customer_bill',
          previewReceiptPrefix: 'DP',
          previewApplication: 'Deposit allocation',
          previewType: 'text',
        }),
        'customer deposit',
      );
      await planGrant(
        f,
        deposits.permissions,
      )(ns + 'permission.custom_customer_deposit_read');
      const source = {
        credit: 'custom_customer_deposit',
        creditNumber: /^DP-0*1$/u,
        label: 'Deposit return',
        application: 'Deposit return application',
        prefix: 'DR',
        refundType: 'custom_deposit_return',
        applicationType: 'custom_deposit_return_application',
      };
      const model = await publishRefund(session, source);
      assert.notEqual(model.release, deposits.release);
      // Both credit types stay published side by side.
      for (const entity of ['custom_customer_receipt', source.credit])
        assert.ok(
          model.definition.entities.some(
            (e) => e.entityId === ns + 'entity.' + entity,
          ),
          'not published: ' + entity,
        );
      await settleRefund(f, session, model, source, t, {
        type: 'custom_customer_receipt',
        number: /^RC-0*1$/u,
      });
      await assertReviewerApprovals(f, session.actor.principalId, 4);
    },
    { drafts: true },
  );
});
