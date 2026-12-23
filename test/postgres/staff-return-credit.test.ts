// postgres-suite: postgres-272 (estimate 100 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { billInitialWith } from '../helpers/staff-credit-lines.js';
import { publishThroughReview } from '../helpers/staff-customer-credit.js';
import { ORDER } from '../helpers/staff-held-money.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';

// RETURN-CREDIT-1: the box "Offer a filled-in credit draft when billed goods
// came back" goes live on a record type in use through the staff Builder's own
// form, review and approval, and is then not offered again. (Dispatch orders
// are an example only.)
const ns = 'northstar.app:';

test('the credit draft is published through review on a type in use', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await passkeyPlanningSession(f);
      const { handle, visit, builder } = session;
      const plain = await visit(builder);
      assert.match(plain.html, /name="previewAddReturnCredit" value="yes"/u);
      const form = () =>
        new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: field(plain.html, 'previewBase'),
          previewLabel: 'Dispatch orders',
          previewAdd: `${ns}entity.${ORDER}`,
          previewAddReturnCredit: 'yes',
        });
      const shown = await visit(builder, form());
      assert.match(
        shown.html,
        /Nothing is issued, refunded or used by itself, and a line never takes back more than was billed less what is credited already\./u,
        'the author does not read what the button does',
      );
      const live = await publishThroughReview(
        session,
        form(),
        'credit for what came back',
      );
      const made = live.permissions.find(
        (p: { permissionId: string }) =>
          p.permissionId === `${ns}permission.${ORDER}_bill_credit_generate`,
      );
      assert.ok(made, 'the button did not go live');
      const after = await visit(builder);
      assert.match(
        after.html,
        /Dispatch orders already has [^.]*a drafted credit for billed goods that came back/u,
      );
      assert.doesNotMatch(after.html, /name="previewAddReturnCredit"/u);
    },
    {
      drafts: true,
      initial: billInitialWith(
        { order: { stock: 'demandAndTake', partReturns: true } },
        'lineCredit',
      ),
    },
  );
});
