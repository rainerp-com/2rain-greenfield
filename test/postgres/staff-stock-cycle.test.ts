// postgres-suite: postgres-69 (estimate 617 s)
import '../helpers/use-orders-design.js';
import test from 'node:test';
import { assertReviewerApprovals } from '../helpers/staff-passkey-review.js';
import {
  assertEnrolledAuthor,
  passkeyPlanningSession,
} from '../helpers/staff-planning-session.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { staffFulfilledSale } from '../helpers/staff-fulfilled-sale.js';

test('a signed-in owner publishes both sides and sells stock from their own receipt', async (t) => {
  await withStaffBrowser(
    async (f) => {
      const session = await passkeyPlanningSession(f);
      await assertEnrolledAuthor(session);
      await staffFulfilledSale(
        f,
        { opening: 'ownerWithStarter', session },
        'Quote',
        t,
      );
      await assertReviewerApprovals(f, session.actor.principalId, 4);
    },
    {
      drafts: true,
    },
  );
});
