// postgres-suite: postgres-328 (estimate 946 s)
import test from 'node:test';
import { assertReviewerApprovals } from '../helpers/staff-passkey-review.js';
import {
  assertEnrolledAuthor,
  passkeyPlanningSession,
} from '../helpers/staff-planning-session.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { staffFulfilledSale } from '../helpers/staff-fulfilled-sale.js';
import { refundReturnedSale } from '../helpers/staff-return-refund.js';

// SALE-RETURN-REFUND-1: the signed-in owner's own stock sale is shipped,
// billed CAD 33.06 and paid with the owner-published customer receipt. The
// stock comes back and the allocation is released. The invoice is then
// reversed, and the same customer is refunded that payment in cash through a
// refund the owner publishes in the Builder (approved by another person),
// settled once from the same receipt, which stays posted as received.
test('a signed-in owner refunds the payment for a returned stock sale in cash, from the same receipt', async (t) => {
  await withStaffBrowser(
    async (f) => {
      // Enrollment, sign-in, invitation and five browser decisions use all
      // 30 source requests. Check the extra pre-grant refusal with the same
      // signed-in identity service as the post-approval check. The stock sale
      // also checks the pre-grant refusal over HTTP.
      const session = await passkeyPlanningSession(f, 'identity');
      await assertEnrolledAuthor(session);
      await staffFulfilledSale(
        f,
        { opening: 'owner', session },
        'Charge',
        t,
        refundReturnedSale,
      );
      await assertReviewerApprovals(f, session.actor.principalId, 5);
    },
    { drafts: true },
  );
});
