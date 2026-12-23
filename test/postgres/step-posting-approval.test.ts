// postgres-suite: postgres-278 (estimate 110 s)
/**
 * STEPS-2: an approval of an action that posts covers the figures. Whoever
 * approves reads exactly what is posted, and only where they may read it; when
 * one figure changed since, nothing is posted and an approval is asked again.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { recordApprovalSteps } from '../../apps/web/src/approval-linked-step.js';
import { reviewPairs } from '../../apps/web/src/surface-composition.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { ORDER, SLIP, TAKE_SLIP } from '../helpers/step-posting-fixture.js';
import { stepPostingWorld } from '../helpers/step-posting-world.js';

const ana = { headers: { cookie: 'northstar-demo-actor=manager' } };
const ben = { headers: { cookie: 'northstar-demo-actor=buyer' } };
const TAKE = `${NS}:operation.custom_work_order_action_take`;

test('an approval of an action that posts covers its figures', async (t) => {
  const s = await stepPostingWorld('step-posting-approval');
  const { runtime } = s.world;
  const approvals = runtime.recordApprovals;
  await s.stock('10');
  const [tenantId, environmentId, benId] = await runtime.entry.run(
    ben,
    async (view) => [view.tenantId, view.environmentId, view.principalId],
  );
  const give = async (...grants: readonly (readonly [string, string])[]) => {
    const roleId = randomUUID();
    await s.admin.query(
      `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1,$2,$3,$4)`,
      [tenantId, environmentId, roleId, `sp-${roleId.slice(0, 8)}`],
    );
    for (const [permission, resource] of grants)
      await s.admin.query(
        `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1,$2,$3,$4,$5)`,
        [tenantId, environmentId, roleId, permission, resource],
      );
    await s.admin.query(
      `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id) VALUES ($1,$2,$3,$4,$5,$6)`,
      [tenantId, environmentId, randomUUID(), benId, roleId, COMPANY],
    );
  };
  const ask = async (recordId: string) =>
    runtime.entry.run(ana, async (view) =>
      approvals.submit(
        view,
        TAKE,
        {
          recordId,
          expectedRevision: await s.revisionOf('work_order', recordId),
        },
        COMPANY,
      ),
    );
  const seen = (approvalId: string) =>
    runtime.entry.run(ben, async (view) =>
      (await approvals.worklist(view)).find(
        (request) => request.approvalId === approvalId,
      ),
    );
  const approve = (approvalId: string) =>
    runtime.entry.run(ben, (view) =>
      approvals.decide(view, approvalId, 'APPROVED', 'Checked'),
    );
  const take = (id: string) => s.review('work_order', 'take', id);
  const nothing = {
    stage: 'open',
    slips: [],
    invoices: [],
    onHand: 10,
  };
  await give(
    [`${NS}:permission.custom_work_order_approve_take`, ORDER],
    [`${NS}:permission.custom_work_order_read`, ORDER],
  );
  // What the review of a take reads: the slip, its lines, the part, the place.
  const reads = await runtime.entry.run(ben, async (view) => {
    const operation = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find((op) => op.operationId === TAKE_SLIP)!;
    const { queries } = view.projections.query.payload as unknown as {
      queries: {
        queryId: string;
        permissionId: string;
        sourceEntityId: string;
      }[];
    };
    return [operation.readBackQueryId, ...s.stockReads(TAKE_SLIP)].map(
      (queryId) => {
        const query = queries.find((one) => one.queryId === queryId)!;
        return [query.permissionId, query.sourceEntityId] as const;
      },
    );
  });
  // Ben may read the order, and none of what is taken.
  await s.admin.query(
    `UPDATE platform.current_policy_permission_grants g SET revoked_at=now()
      WHERE g.permission_id=ANY($2::text[]) AND g.revoked_at IS NULL AND g.role_id IN
        (SELECT role_id FROM platform.current_policy_memberships WHERE principal_id=$1)`,
    [
      benId,
      reads.flatMap(([permission, entity]) =>
        entity === ORDER ? [] : [permission],
      ),
    ],
  );
  const { id } = await s.newOrder('A1', [['2', '10']]);
  let asked = '';

  await t.test(
    'A1: without an approval the figures are read and no yes is offered; who may not read what is posted cannot approve it and is shown none of it',
    async () => {
      const told = await take(id);
      assert.equal(told.grant, undefined, 'a yes without an approval');
      assert.equal(told.review.needsApproval, true, JSON.stringify(told));
      assert.match(
        told.review.actionLines!.at(-1)!.figures!.summary,
        /^Issue stock/u,
      );
      asked = await ask(id);
      const request = await seen(asked);
      assert.equal(request!.linkedSteps!.at(-1)!.access, 'policy');
      assert.doesNotMatch(
        JSON.stringify(request),
        /FILTER-1/u,
        'a figure was told to a person who may not read it',
      );
      assert.equal(await approve(asked), 'linkedReadRequired');
      assert.deepEqual(await s.left('A1', id), nothing);
    },
  );

  await t.test(
    'A2: who may read it approves exactly that; the action then posts it once',
    async () => {
      assert.ok(reads.some(([, entity]) => entity === SLIP));
      await give(...new Map(reads));
      const request = await seen(asked);
      const step = request!.linkedSteps!.at(-1)!;
      assert.equal(step.access, 'read');
      assert.deepEqual(
        step.figures!.rows.map((row) => row.slice(0, 3)),
        [['Filter (FILTER-1)', 'Van one (VAN-1)', '2']],
      );
      const page = recordApprovalSteps(
        [],
        request!,
        () => 'Slip',
        String,
        reviewPairs,
      );
      assert.match(page, /Your approval covers exactly these figures/u);
      assert.match(page, /FILTER-1/u);
      assert.equal(await approve(asked), 'decided');
      const prepared = await take(id);
      assert.ok(prepared.grant, JSON.stringify(prepared.review));
      assert.deepEqual(await s.left('A1', id), nothing);
      const done = await s.confirm('work_order', 'take', prepared);
      assert.equal(done.outcome, 'done', done.why);
      assert.deepEqual(await s.left('A1', id), {
        stage: 'taken',
        slips: ['taken'],
        invoices: [],
        onHand: 8,
      });
    },
  );

  await t.test(
    'A3: a figure changed after the approval: the review asks for another approval, and a yes read before the change posts nothing',
    async () => {
      const { id: second } = await s.newOrder('A3', [['3', '10']]);
      assert.equal(await approve(await ask(second)), 'decided');
      const prepared = await take(second);
      assert.ok(prepared.grant, JSON.stringify(prepared.review));
      // The order itself stays as it was approved; what is taken is not the
      // part the approver read.
      await s.world.invoke('item_update', {
        recordId: s.item,
        expectedRevision: (await s.world.read('item', s.item)).revision,
        patch: { [`${NS}:field.item_name`]: 'Another filter' },
      });
      const refused = await s.confirm('work_order', 'take', prepared);
      assert.deepEqual(
        await s.left('A3', second),
        { ...nothing, onHand: 8 },
        'an approval covered figures nobody approved',
      );
      assert.equal(refused.outcome, 'MODULE_LINKED_STEP_REFUSED:stale');
      const again = await take(second);
      assert.equal(again.grant, undefined);
      assert.equal(again.review.needsApproval, true);
      assert.equal(await approve(await ask(second)), 'decided');
      assert.equal(
        (await s.confirm('work_order', 'take', await take(second))).outcome,
        'done',
      );
      assert.equal(await s.onHand(), 5);
    },
  );

  await t.test(
    'A4: the approval no longer stands when the action is confirmed: nothing is posted',
    async () => {
      const { id: third } = await s.newOrder('A4', [['1', '10']]);
      assert.equal(await approve(await ask(third)), 'decided');
      const prepared = await take(third);
      assert.ok(prepared.grant, JSON.stringify(prepared.review));
      // Who approved it may not approve any more.
      await s.revoke('custom_work_order_approve_take');
      const refused = await s.confirm('work_order', 'take', prepared);
      assert.deepEqual(
        await s.left('A4', third),
        { ...nothing, onHand: 5 },
        'it was posted without a standing approval',
      );
      assert.match(refused.outcome, /MOVE_APPROVAL_REQUIRED/u);
    },
  );
});
