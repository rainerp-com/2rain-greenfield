// postgres-suite: postgres-216 (estimate 120 s)
/**
 * READ-RIGHT-1: whoever approves must be able to read what they approve. A
 * Visit has lines whose edits need an approval while it is Out, and a calendar
 * that shows its bookings. The calendar's own query answers with the bookings
 * right; it is never taken for the right to read the Visit.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after } from 'node:test';
import pg from 'pg';

import {
  nameRecordApprovals,
  renderRecordApprovals,
} from '../../apps/web/src/surface-runtime.js';
import type { RecordApprovalRequest } from '../../packages/runtime/src/record-approvals.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { manager, visitWorld } from '../helpers/booking-slot-ui-world.js';
import { visitId } from '../helpers/linked-move-fixture.js';
import {
  APPROVE_LINES,
  VISIT_BOOKINGS,
  VISIT_READ,
  lineQuantity,
  lineUpdateOp,
  readRightRelease,
  visitLinesId,
} from '../helpers/read-right-fixture.js';

/** Distinctive, so no ID, digest or style on the page can hold it. */
const PROPOSED = '8300471';
const PROPOSED_SHOWN = /8300471/u;
const buyer = { headers: { cookie: 'northstar-demo-actor=buyer' } };

async function openWorld() {
  const { world } = await visitWorld('read-right', readRightRelease());
  const admin = new pg.Pool({ connectionString: world.databaseUrl });
  admin.on('error', () => undefined);
  const [tenantId, environmentId, buyerId] = await world.runtime.entry.run(
    buyer,
    async (v) => [v.tenantId, v.environmentId, v.principalId],
  );
  const managerId = await world.runtime.entry.run(
    manager,
    async (v) => v.principalId,
  );
  const giveTo = async (
    principalId: string,
    ...grants: readonly (readonly [string, string])[]
  ) => {
    const roleId = randomUUID();
    await admin.query(
      `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
       VALUES ($1,$2,$3,$4)`,
      [tenantId, environmentId, roleId, `rr-${roleId.slice(0, 8)}`],
    );
    for (const [permission, resource] of grants)
      await admin.query(
        `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
         VALUES ($1,$2,$3,$4,$5)`,
        [tenantId, environmentId, roleId, permission, resource],
      );
    await admin.query(
      `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [tenantId, environmentId, randomUUID(), principalId, roleId, COMPANY],
    );
    return roleId;
  };
  const takeFromAll = (permission: string) =>
    admin.query(
      'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL',
      [permission],
    );
  // The demo's shared roles hold both rights: from here on each person has
  // exactly what a test gives them.
  await takeFromAll(VISIT_READ);
  await takeFromAll(VISIT_BOOKINGS);
  await giveTo(managerId, [VISIT_READ, visitId]);
  await giveTo(
    buyerId,
    [APPROVE_LINES, visitId],
    [`${NS}:permission.custom_visit_lines_update`, visitLinesId],
    [`${NS}:permission.custom_visit_lines_read`, visitLinesId],
  );
  const approvals = world.runtime.recordApprovals;
  /** A Visit that is Out, its line of 3, and a request to make that PROPOSED. */
  const proposed = async (name: string) => {
    const visit = await world.create('custom_visit', {
      name,
      driver_note: 'Gate 1',
    });
    const line = await world.create(
      'custom_visit_lines',
      { line_number: '1', item: 'Pump', quantity: '3' },
      { parent: visit.recordId },
    );
    await world.invoke('custom_visit_action_send_out', {
      recordId: visit.recordId,
      expectedRevision: visit.revision,
    });
    const approvalId = await world.runtime.entry.run(manager, (view) =>
      approvals.submit(
        view,
        lineUpdateOp,
        {
          recordId: line.recordId,
          expectedRevision: line.revision,
          patch: { [lineQuantity]: PROPOSED },
        },
        COMPANY,
      ),
    );
    return { approvalId, lineId: line.recordId };
  };
  const worklist = (approvalId: string) =>
    world.runtime.entry.run(buyer, async (view) => {
      const requests: readonly RecordApprovalRequest[] = (
        await approvals.worklist(view)
      ).filter((request) => request.approvalId === approvalId);
      const named = await nameRecordApprovals(view, world.runtime, requests);
      return {
        request: requests[0],
        html: renderRecordApprovals(view, named, null).html.replaceAll(
          '&#39;',
          "'",
        ),
      };
    });
  const decide = (approvalId: string, decision: 'APPROVED' | 'DECLINED') =>
    world.runtime.entry.run(buyer, (view) =>
      approvals.decide(view, approvalId, decision, 'Checked'),
    );
  const status = async (approvalId: string) =>
    (
      await admin.query<{ status: string }>(
        'SELECT status FROM platform.record_move_approvals WHERE approval_id=$1',
        [approvalId],
      )
    ).rows[0]?.status;
  const quantity = async (lineId: string) =>
    Number(
      (await world.read('custom_visit_lines', lineId)).values[lineQuantity],
    );
  return {
    world,
    admin,
    buyerId: buyerId!,
    giveTo,
    takeFromAll,
    proposed,
    worklist,
    decide,
    status,
    quantity,
  };
}
type World = Awaited<ReturnType<typeof openWorld>>;
let shared: Promise<World> | undefined;
const opened = () => (shared ??= openWorld());
after(async () => {
  if (!shared) return;
  const w = await shared;
  await w.admin.end();
  await w.world.close().catch(() => undefined);
});

test('R1: a person with the bookings right but no right to read the visit does not see the proposed change', async () => {
  const w = await opened();
  await w.giveTo(w.buyerId, [VISIT_BOOKINGS, visitId]);
  const { approvalId } = await w.proposed('R1');
  const { request, html } = await w.worklist(approvalId);
  assert.ok(request, 'the request still waits on their list');
  assert.ok(
    !JSON.stringify(request).includes(PROPOSED),
    'the proposed values were given to a person who may not read the visit',
  );
  assert.doesNotMatch(html, PROPOSED_SHOWN);
  assert.equal(request.valuesHidden, true);
  assert.equal(request.readRefused, 'policy');
  assert.match(html, /You may not read this record/u);
  // Who can change it, and that the request is not lost.
  assert.match(
    html,
    /the owner adds the permission to read the record to your staff role in Customize, and then gives you that role again\. The request waits until somebody decides it\./u,
  );
  assert.doesNotMatch(html, /value="APPROVED"/u);
  assert.match(html, /value="DECLINED"/u);
});

test('R2: their direct request to approve it is refused, and the request waits', async () => {
  const w = await opened();
  await w.giveTo(w.buyerId, [VISIT_BOOKINGS, visitId]);
  const { approvalId, lineId } = await w.proposed('R2');
  const outcome = await w.decide(approvalId, 'APPROVED');
  assert.equal(
    await w.status(approvalId),
    'PENDING',
    'approved by a person who may not read the visit',
  );
  assert.equal(await w.quantity(lineId), 3);
  assert.equal(outcome, 'readRequired');
});

test('R3: a person who may read the visit but not its bookings sees the change and approves it', async () => {
  const w = await opened();
  await w.takeFromAll(VISIT_BOOKINGS);
  await w.giveTo(w.buyerId, [VISIT_READ, visitId]);
  const { approvalId, lineId } = await w.proposed('R3');
  const { request, html } = await w.worklist(approvalId);
  assert.equal(request?.valuesHidden, undefined);
  assert.match(html, PROPOSED_SHOWN);
  assert.match(html, /value="APPROVED"/u);
  assert.equal(await w.decide(approvalId, 'APPROVED'), 'decided');
  assert.equal(await w.quantity(lineId), Number(PROPOSED));
});
