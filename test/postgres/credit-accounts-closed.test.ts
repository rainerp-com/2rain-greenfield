// postgres-suite: postgres-655 (estimate 200 s)
import assert from 'node:assert/strict';
import test from 'node:test';

import { csrf } from '../../apps/api/src/staff-protocol.js';
import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import { draftSettlement } from '../../packages/customization/src/index.js';
import { STAFF_PRICE_PART_CLOSED } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import {
  lineAccountInitial,
  REVENUE,
  SUPPLIER_BILL,
} from '../helpers/line-account-world.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { billInitial } from '../helpers/staff-credit-lines.js';
import { BILL } from '../helpers/staff-held-money.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';

const ns = 'northstar.app:entity.';
const creditOf = (type: string) => ({
  target: ns + type,
  applicationLabel: 'Use less',
  prefix: 'LS',
  creditRole: CREDIT_INVOICE_LINES as never,
});

/** What the form shows and answers, and what the worker and SQL do with it. */
async function form(f: Parameters<typeof passkeyPlanningSession>[0]) {
  const session = await passkeyPlanningSession(f);
  const { visit, builder, handle, review, actor, pool } = session;
  const opened = (await visit(builder)).html;
  const preview = async (type: string, role: string) =>
    (
      await visit(
        builder,
        new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: field(opened, 'previewBase'),
          previewLabel: 'Less',
          previewReceiptTarget: ns + type,
          previewReceiptPrefix: 'LS',
          previewApplication: 'Use less',
          previewCreditRole: role,
          previewType: 'text',
        }),
      )
    ).html;
  /** The same change, brought past the page: [the worker, the database]. */
  const past = async (type: string) => {
    const live = await session.active();
    const drafted = await review.drafting.draftStaffPreview(
      draftSettlement(live.definition, 'Less', creditOf(type)),
      actor,
      live.generation,
    );
    assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
    const { patchId } = drafted as { patchId: string };
    const { rows } = await pool.query<{ admitted: boolean }>(
      `SELECT north_star_internal.staff_change_admitted($1,$2,k.channel,convert_from(k.payload,'UTF8')::jsonb) AS admitted
         FROM platform.customization_patches k WHERE k.patch_id=$3`,
      [session.tenantId, session.environmentId, patchId],
    );
    await review.drafting.requestStaffReview(patchId, actor, live.generation);
    return [
      (await review.prepareRequested()).map(({ code }) => code),
      rows[0]!.admitted,
    ];
  };
  return { opened, preview, past };
}
const offered = new RegExp(`<option value="${CREDIT_INVOICE_LINES}"`, 'u');

// BATCH-276, the ruling on CREDIT-LINE-ACCOUNT-1: a credit that lowers the
// account each of its lines was billed to waits for a ruling that names it.
test('line by line, a supplier’s bill and an invoice whose lines choose are refused at the page, at the press and in SQL', async () => {
  await withStaffBrowser(
    async (f) => {
      const { opened, preview, past } = await form(f);
      assert.doesNotMatch(opened, offered, 'the page offers what is closed');
      for (const [type, label] of [
        [SUPPLIER_BILL, 'Supplier bill'],
        [BILL, 'Customer bill'],
      ] as const) {
        const why = `Line by line, ${label} cannot be credited here. ${STAFF_PRICE_PART_CLOSED}`;
        assert.ok(opened.includes(why), `the page does not say: ${why}`);
        const answer = await preview(type, CREDIT_INVOICE_LINES);
        assert.ok(
          answer.includes(`<p role="alert">${why}</p>`),
          'the press is not refused in one sentence',
        );
        assert.doesNotMatch(answer, /name="previewSave"/u);
        assert.deepEqual(
          await past(type),
          [['KIND_NOT_ADMITTED'], false],
          `${label}: a closed credit was admitted past the page`,
        );
      }
      // Against one account, as before.
      assert.doesNotMatch(
        await preview(BILL, REVENUE),
        /role="alert"/u,
        'a credit against one account is refused',
      );
    },
    { drafts: true, initial: lineAccountInitial('plain') },
  );
});

test('line by line, an invoice of one account is credited from the form as before', async () => {
  await withStaffBrowser(
    async (f) => {
      const { opened, preview, past } = await form(f);
      assert.match(opened, offered, 'the page lost what it offered');
      assert.doesNotMatch(opened, /cannot be credited here/u);
      assert.doesNotMatch(
        await preview(BILL, CREDIT_INVOICE_LINES),
        /role="alert"/u,
      );
      const [, admitted] = await past(BILL);
      assert.equal(admitted, true, 'the database refuses what the form did');
    },
    { drafts: true, initial: billInitial() },
  );
});
