// postgres-suite: postgres-542 (estimate 150 s)
/**
 * CUSTOMER-TERMS-1 on PostgreSQL: one press of a list bills a job and issues
 * the invoice. Its draft has no due date yet, so the person and the approver
 * read the one Issue is about to store, whether it has passed, and what
 * changed when the days of the customer change in between.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { recordApprovalSteps } from '../../apps/web/src/approval-linked-step.js';
import { reviewPairs } from '../../apps/web/src/surface-composition.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { DOCGEN_BILL, docgenBillPosting } from '../helpers/docgen-fixture.js';
import {
  DOCUMENT_DATE,
  DUE_DATE,
  ORDER,
  postingBefore,
  postingRelease,
  settleSteps,
} from '../helpers/step-posting-fixture.js';
import { stepPostingWorld, textOf } from '../helpers/step-posting-world.js';

const ben = { headers: { cookie: 'northstar-demo-actor=buyer' } };
const DAYS = `${NS}:field.custom_client_days_to_pay`;

test('a list that issues tells the due date it is about to store', async (t) => {
  const [posting, tax] = docgenBillPosting();
  const plain = postingBefore([tax!, posting!], { due: true, ways: true });
  const added = applyCustomizationPatches(plain, [
    CustomizationPatchSchema.parse({
      kind: 'declareDueTerms',
      entity: DOCGEN_BILL.invoice,
      companyDays: '30',
      orders: [`${ORDER} new`],
    }),
  ]);
  assert.ok(added.status === 'applied', JSON.stringify(added).slice(0, 900));
  const before = { ...(added.authored as object), package: plain.package };
  const s = await stepPostingWorld(
    'customer-terms-steps',
    postingRelease(before, settleSteps(before)),
  );
  await s.stock('100');
  await s.books();
  const parts = { kind: `${NS}:option.custom_work_order_lines_kind_parts` };
  const agree = async (days: string) => {
    await s.press('client', 'update', s.client, { patch: { [DAYS]: days } });
  };
  /** Billed onto a draft dated 3 June, then one more line for the press. */
  const job = async (label: string) => {
    const { id } = await s.newOrder(label, [['1', '100']], parts);
    const invoice = await s.billByHand(label, id, {
      [DOCUMENT_DATE]: '2026-06-03',
    });
    await s.create(
      'work_order_lines',
      {
        line_number: '9',
        part: `${label} 9`,
        qty: '1',
        amount: '50',
        done_on: '2026-01-05',
        ...parts,
      },
      { parent: id, item: s.item },
    );
    return { id, invoice };
  };
  const due = async (invoice: string) =>
    (await s.world.read('custom_invoice', invoice)).values[DUE_DATE];
  await agree('14');

  await t.test(
    'the page says it, that it passed, and what changed',
    async () => {
      const { id, invoice } = await job('T1');
      const shown = await s.page(id);
      assert.match(
        shown.text,
        /Total CAD 157\.50.*Document date: 2026-06-03\. Due date: 2026-06-17\./u,
      );
      assert.doesNotMatch(shown.text, /No due date|as the Client says/u);
      assert.match(shown.text, /already overdue/u);
      const prepared = await s.review('work_order', 'finish', id);
      await agree('60');
      const refused = await s.confirm('work_order', 'finish', prepared);
      assert.equal(refused.outcome, 'MODULE_LINKED_STEP_REFUSED:stale');
      assert.match(refused.why!, /What changed: the due date\./u);
      assert.equal((await s.left('T1', id)).stage, 'open');
      await (await s.page(id)).confirm();
      assert.equal((await s.left('T1', id)).stage, 'done');
      assert.equal(await due(invoice), '2026-08-02');
      await agree('14');
      assert.equal(await due(invoice), '2026-08-02');
    },
  );

  await t.test('the approver reads it, and it is what is stored', async () => {
    const { runtime } = s.world;
    const approvals = runtime.recordApprovals;
    const [tenantId, environmentId, benId] = await runtime.entry.run(
      ben,
      async (view) => [view.tenantId, view.environmentId, view.principalId],
    );
    const roleId = randomUUID();
    await s.admin.query(
      `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1,$2,$3,$4)`,
      [tenantId, environmentId, roleId, `ct-${roleId.slice(0, 8)}`],
    );
    await s.admin.query(
      `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id) VALUES ($1,$2,$3,$4,$5,$6)`,
      [tenantId, environmentId, randomUUID(), benId, roleId, COMPANY],
    );
    await s.admin.query(
      `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
       SELECT DISTINCT $1::uuid, $2::uuid, $3::uuid, permission_id, resource_id FROM platform.current_policy_permission_grants
        WHERE revoked_at IS NULL AND (permission_id LIKE '%custom_invoice%read' OR permission_id LIKE '%custom_client%read'
           OR permission_id LIKE '%custom_work_order_read' OR permission_id LIKE '%custom_work_order_approve_settle')`,
      [tenantId, environmentId, roleId],
    );
    const { id, invoice } = await job('T2');
    const asked = await s.page(id, 'settle', { askApproval: 'yes' });
    assert.match(asked.text, /Approval asked for|waiting/u, asked.text);
    const request = await runtime.entry.run(ben, async (view) =>
      (await approvals.worklist(view)).findLast(
        (one) => one.recordId === id && one.status === 'PENDING',
      ),
    );
    const page = textOf(
      recordApprovalSteps([], request!, () => 'Invoice', String, reviewPairs),
    );
    assert.match(page, /Document date: 2026-06-03\. Due date: 2026-06-17\./u);
    assert.doesNotMatch(page, /No due date|as the Client says/u);
    assert.equal(
      await runtime.entry.run(ben, (view) =>
        approvals.decide(view, request!.approvalId, 'APPROVED', 'Checked'),
      ),
      'decided',
    );
    await (await s.page(id, 'settle')).confirm();
    assert.equal(await due(invoice), '2026-06-17');
  });
});
