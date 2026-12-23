// postgres-suite: postgres-236 (estimate 200 s)
/**
 * ONE-DOOR-1 (b): an action that needs an approval may also do a linked step.
 * Completing a Delivery needs an approval and sends its Visit out; completing
 * a Pickup needs one and hands over the unit booked on its Visit. What is
 * approved is the record as it is and the step; the approver reads the step
 * and must be able to read the other record; nothing moves alone.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after } from 'node:test';
import pg from 'pg';

import { nameApprovalSteps } from '../../apps/web/src/approval-linked-step.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import {
  recordDisplayName,
  renderRecordApprovals,
  renderSurfaceRuntimeWithData,
  submitSurfaceRuntimeIntent,
} from '../../apps/web/src/surface-runtime.js';
import { approvalArgumentsDigest } from '../../packages/postgres-provider/src/move-approval.js';
import type { RecordApprovalRequest } from '../../packages/runtime/src/record-approvals.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type LinkedStepPreview,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { statusValue } from '../helpers/booking-rule-fixture.js';
import {
  interval,
  manager,
  visitWorld,
} from '../helpers/booking-slot-ui-world.js';
import { deliveryId, visitId } from '../helpers/linked-move-fixture.js';
import {
  completeOp,
  pickupCompleteOp,
  pickupId,
} from '../helpers/linked-step-fixture.js';
import { oneDoorRelease } from '../helpers/one-door-fixture.js';

type Prepared = {
  readonly review: LinkedStepPreview;
  readonly input?: Record<string, ImmutableJsonValue>;
  readonly grant?: string;
};
type Kind = 'custom_delivery' | 'custom_pickup';
const COMPLETE = {
  custom_delivery: completeOp,
  custom_pickup: pickupCompleteOp,
} as const;
const buyer = { headers: { cookie: 'northstar-demo-actor=buyer' } };
const VISIT_READ = `${NS}:permission.custom_visit_read`;
const stateField = (local: string) =>
  `${NS}:derived_state_field.machine.${local}`;

async function openWorld() {
  const { world, unit } = await visitWorld('one-door', oneDoorRelease());
  const admin = new pg.Pool({ connectionString: world.databaseUrl });
  admin.on('error', () => undefined);
  await admin.query(
    'CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)',
  );
  await admin.query(
    "INSERT INTO public.booking_test_clock VALUES ('2031-03-04T00:00:00Z')",
  );
  await admin.query(
    'CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$',
  );
  const [tenantId, environmentId, buyerId] = await world.runtime.entry.run(
    buyer,
    async (v) => [v.tenantId, v.environmentId, v.principalId],
  );
  const managerId = await world.runtime.entry.run(
    manager,
    async (v) => v.principalId,
  );
  /** Gives one person a role of their own holding these rights. */
  const giveTo = async (
    principalId: string,
    ...grants: readonly (readonly [string, string])[]
  ) => {
    const roleId = randomUUID();
    await admin.query(
      `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
       VALUES ($1,$2,$3,$4)`,
      [tenantId, environmentId, roleId, `od-${roleId.slice(0, 8)}`],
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
  };
  const give = (...grants: readonly (readonly [string, string])[]) =>
    giveTo(buyerId, ...grants);
  // The demo's shared roles let both people read every custom record: the
  // first keeps that right through a role of their own, the second loses it.
  await admin.query(
    'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL',
    [VISIT_READ],
  );
  await giveTo(managerId, [VISIT_READ, visitId]);
  // The approver: may approve both actions and read their records. Whether
  // they may read a Visit is what O5 turns on.
  await give(
    [`${NS}:permission.custom_delivery_approve_complete`, deliveryId],
    [`${NS}:permission.custom_delivery_read`, deliveryId],
    [`${NS}:permission.custom_pickup_approve_complete`, pickupId],
    [`${NS}:permission.custom_pickup_read`, pickupId],
  );
  const approvals = world.runtime.recordApprovals;
  const visit = async (name: string, note: string | null = 'Gate 1') =>
    (
      await world.create('custom_visit', {
        name,
        ...(note === null ? {} : { driver_note: note }),
      })
    ).recordId;
  const source = async (kind: Kind, name: string, visitRecord: string) =>
    (await world.create(kind, { name }, { visit: visitRecord })).recordId;
  const ask = async (kind: Kind, recordId: string) => {
    const expectedRevision = (await world.read(kind, recordId)).revision;
    return world.runtime.entry.run(manager, (view) =>
      approvals.submit(
        view,
        COMPLETE[kind],
        { recordId, expectedRevision },
        COMPANY,
      ),
    );
  };
  const decide = (approvalId: string, decision: 'APPROVED' | 'DECLINED') =>
    world.runtime.entry.run(buyer, (view) =>
      approvals.decide(view, approvalId, decision, 'Checked'),
    );
  const approve = async (kind: Kind, recordId: string) => {
    const approvalId = await ask(kind, recordId);
    assert.equal(await decide(approvalId, 'APPROVED'), 'decided');
    return approvalId;
  };
  /** What the second person's Record approvals page says, and its facts. */
  const worklist = (approvalId: string) =>
    world.runtime.entry.run(buyer, async (view) => {
      const requests: readonly RecordApprovalRequest[] = (
        await approvals.worklist(view)
      ).filter((request) => request.approvalId === approvalId);
      const named = await nameApprovalSteps(requests, (entity, id, company) =>
        recordDisplayName(
          view,
          readCompiledSurfaceManifest(view).surfaces,
          world.runtime,
          entity,
          id,
          company,
        ),
      );
      return {
        request: requests[0],
        html: renderRecordApprovals(view, named, null).html.replaceAll(
          '&#39;',
          "'",
        ),
      };
    });
  const status = async (approvalId: string) =>
    (
      await admin.query<{ status: string }>(
        'SELECT status FROM platform.record_move_approvals WHERE approval_id=$1',
        [approvalId],
      )
    ).rows[0]?.status;
  const review = (kind: Kind, recordId: string): Promise<Prepared> =>
    world.runtime.entry.run(manager, (view) =>
      world.runtime.operationGateway.prepareMoveReview(
        view,
        world.runtime.operationMediation.issueInvocation(view, 'UI'),
        COMPLETE[kind],
        recordId,
        COMPANY,
      ),
    );
  /** Confirms; a refusal comes back as a value, so the records are read first. */
  const confirm = async (kind: Kind, prepared: Prepared) => {
    try {
      await world.runtime.entry.run(manager, (view) =>
        world.runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: COMPLETE[kind],
            input: prepared.input ?? null,
            idempotencyKey: randomUUID(),
            confirmationGrant: prepared.grant ?? null,
          },
          world.runtime.operationMediation.issueInvocation(view, 'UI'),
        ),
      );
      return 'done';
    } catch (error) {
      const { code, details } = error as {
        code?: string;
        details?: { reason?: string };
      };
      return `${String(code)}${details?.reason ? `:${details.reason}` : ''}`;
    }
  };
  const states = async (kind: Kind, recordId: string, visitRecord: string) =>
    Promise.all(
      (
        [
          [kind, recordId],
          ['custom_visit', visitRecord],
        ] as const
      ).map(async ([local, id]) =>
        String((await world.read(local, id)).values[stateField(local)])
          .split('_')
          .at(-1),
      ),
    );
  return {
    world,
    unit,
    admin,
    give,
    visit,
    source,
    ask,
    decide,
    approve,
    worklist,
    status,
    review,
    confirm,
    states,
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
const D = 'custom_delivery' as const;
const UNMOVED = ['open', 'reserved'];
const BOTH = ['completed', 'out'];
let readsVisits = false;
/** From here on the approver may read Visits. */
const letReadVisits = async (w: World) => {
  if (!readsVisits) await w.give([VISIT_READ, visitId]);
  readsVisits = true;
};

test('O5: an approver who may not read the visit is told that there is one, without its name, and cannot approve; they may decline', async () => {
  const w = await opened();
  assert.equal(readsVisits, false, 'this test runs first');
  const visit = await w.visit('Secret-O5');
  const delivery = await w.source(D, 'D-O5', visit);
  assert.equal(
    await w.world.runtime.entry.run(buyer, (view) =>
      recordDisplayName(
        view,
        readCompiledSurfaceManifest(view).surfaces,
        w.world.runtime,
        visitId,
        visit,
        COMPANY,
      ),
    ),
    null,
    'the approver may read the visit after all',
  );
  const asked = await w.ask(D, delivery);
  const outcome = await w.decide(asked, 'APPROVED');
  assert.equal(
    await w.status(asked),
    'PENDING',
    'approved by a person who may not read the visit',
  );
  assert.equal(outcome, 'linkedReadRequired');
  const { request, html } = await w.worklist(asked);
  assert.ok(request, 'the request is on the approver’s list');
  assert.deepEqual(request.linkedSteps, [
    {
      operationId: `${NS}:operation.custom_visit_action_send_out`,
      targetEntityId: visitId,
      access: 'policy',
    },
  ]);
  assert.ok(!html.includes('Secret-O5') && !html.includes(visit));
  assert.match(
    html,
    /This action also does “Send out” on a linked Visit that you may not read\./u,
  );
  assert.match(
    html,
    /This action also changes a linked record that you may not read, so you cannot approve it\./u,
  );
  assert.doesNotMatch(html, /value="APPROVED"/u);
  assert.match(html, /value="DECLINED"/u);
  assert.equal(await w.decide(asked, 'DECLINED'), 'decided');
  assert.deepEqual(await w.states(D, delivery, visit), UNMOVED);
});

test('O1: with no approval the review gives no button; approved, one confirmation moves both and uses the approval up', async () => {
  const w = await opened();
  await letReadVisits(w);
  const visit = await w.visit('O1');
  const delivery = await w.source(D, 'D-O1', visit);
  const without = await w.review(D, delivery);
  assert.equal(without.review.needsApproval, true);
  assert.equal(without.grant, undefined);
  assert.equal(without.review.linkedSteps, undefined);
  const asked = await w.ask(D, delivery);
  const { html } = await w.worklist(asked);
  assert.match(
    html,
    /This action also does “Send out” on Visit O1, from Reserved to Out, in the same confirmation: both are done, or neither\. Your approval covers this step\./u,
  );
  assert.equal(await w.decide(asked, 'APPROVED'), 'decided');
  // Reviewing, even twice, uses nothing up.
  assert.equal((await w.review(D, delivery)).review.needsApproval, undefined);
  const prepared = await w.review(D, delivery);
  assert.equal(await w.status(asked), 'APPROVED');
  assert.equal(await w.confirm(D, prepared), 'done');
  assert.deepEqual(await w.states(D, delivery, visit), BOTH);
  assert.equal(await w.status(asked), 'CONSUMED');
});

test('O2: an approval given before the step existed does not run it', async () => {
  const w = await opened();
  await letReadVisits(w);
  const visit = await w.visit('O2');
  const delivery = await w.source(D, 'D-O2', visit);
  const asked = await w.approve(D, delivery);
  const prepared = await w.review(D, delivery);
  assert.ok(prepared.grant);
  // The approval as the release before the step stored it: the same record,
  // action and answers, nothing said of a step. That release's own number
  // stops it too; here only the step can.
  const client = await w.admin.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL session_replication_role = replica');
    const changed = await client.query(
      'UPDATE platform.record_move_approvals SET arguments_digest=$1 WHERE approval_id=$2',
      [approvalArgumentsDigest('move', { recordId: delivery }), asked],
    );
    assert.equal(changed.rowCount, 1);
    await client.query('COMMIT');
  } finally {
    client.release();
  }
  const outcome = await w.confirm(D, prepared);
  assert.deepEqual(
    await w.states(D, delivery, visit),
    UNMOVED,
    'an approval that says nothing of the step ran it',
  );
  assert.equal(outcome, 'MODULE_MOVE_APPROVAL_REQUIRED');
  assert.equal(await w.status(asked), 'APPROVED');
  assert.equal((await w.review(D, delivery)).review.needsApproval, true);
});

test('O3: the visit refuses -> neither record moves and the approval is kept', async () => {
  const w = await opened();
  await letReadVisits(w);
  const visit = await w.visit('O3', null);
  const delivery = await w.source(D, 'D-O3', visit);
  const asked = await w.approve(D, delivery);
  const outcome = await w.confirm(D, await w.review(D, delivery));
  assert.deepEqual(
    await w.states(D, delivery, visit),
    UNMOVED,
    'one half was done',
  );
  assert.equal(await w.status(asked), 'APPROVED');
  assert.equal(outcome, 'MODULE_LINKED_STEP_REFUSED:rule');
});

test('O4: the delivery changed after it was approved -> the approval does not count', async () => {
  const w = await opened();
  await letReadVisits(w);
  const visit = await w.visit('O4');
  const delivery = await w.source(D, 'D-O4', visit);
  await w.approve(D, delivery);
  await w.world.invoke('custom_delivery_update', {
    recordId: delivery,
    expectedRevision: (await w.world.read(D, delivery)).revision,
    patch: { [`${NS}:field.custom_delivery_name`]: 'D-O4 changed' },
  });
  const prepared = await w.review(D, delivery);
  assert.equal(prepared.review.needsApproval, true);
  assert.equal(prepared.grant, undefined);
});

test('O6: on the delivery page the person asks for the approval, reads the step, and after the yes confirms both', async () => {
  const w = await opened();
  await letReadVisits(w);
  const visit = await w.visit('O6');
  const delivery = await w.source(D, 'D-O6', visit);
  const url = `/?surface=${encodeURIComponent(`${NS}:surface.custom_delivery_detail`)}&record=${delivery}&${encodeURIComponent(`${NS}:parameter.custom_delivery_get_legal_entity_scope`)}=${COMPANY}`;
  const { queryGateway, operationGateway, operationMediation } =
    w.world.runtime;
  const gateways = {
    queryGateway,
    operationGateway,
    operationMediation,
    recordApprovals: w.world.runtime.recordApprovals,
  };
  const hidden = (html: string): Record<string, string> =>
    Object.fromEntries(
      Array.from(
        html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/gu),
        (m) => [m[1]!, m[2]!.replaceAll('&quot;', '"')],
      ),
    );
  const press = (fields: Record<string, string>) =>
    w.world.runtime.entry.run(manager, (view) =>
      submitSurfaceRuntimeIntent(view, url, fields, gateways),
    );
  const page = (actor: typeof manager) =>
    w.world.runtime.entry.run(actor, (view) =>
      renderSurfaceRuntimeWithData(view, url, gateways),
    );
  const pressComplete = async () => {
    const form = Array.from(
      (await page(manager)).html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/gu),
      (m) => m[1]!,
    ).find((f) => />\s*Complete\s*<\/button>/u.test(f));
    assert.ok(form, 'the delivery page offers Complete');
    const fields = hidden(form);
    const button =
      /<button[^>]*\bname="([^"]+)"[^>]*\bvalue="([^"]*)"[^>]*>\s*Complete\s*<\/button>/u.exec(
        form,
      );
    if (button) fields[button[1]!] = button[2]!;
    return press(fields);
  };
  const ask = await pressComplete();
  assert.match(ask.html, /<h1>Complete needs an approval<\/h1>/u, ask.html);
  assert.match(
    ask.html,
    /The approval also covers its linked step\. This will also move Visit O6 from Reserved to Out \(Send out\)/u,
  );
  assert.ok(!ask.html.includes('name="confirmationGrant"'));
  const asked = await press(hidden(ask.html));
  assert.match(asked.html, /<h1>Approval asked for<\/h1>/u, asked.html);
  assert.match(
    (await pressComplete()).html,
    /<h1>Complete is waiting for approval<\/h1>/u,
  );
  // The approver reads the step on the record's own page too.
  const rail = (await page(buyer)).html;
  assert.match(
    rail,
    /This action also does “Send out” on Visit O6, from Reserved to Out/u,
  );
  const request = (
    await w.world.runtime.entry.run(manager, (view) =>
      w.world.runtime.recordApprovals.history(view, {
        entityId: deliveryId,
        recordId: delivery,
        companyId: COMPANY,
      }),
    )
  ).at(-1)!;
  assert.equal(await w.decide(request.approvalId, 'APPROVED'), 'decided');
  const shown = await pressComplete();
  assert.match(
    shown.html,
    /This will also move Visit O6 from Reserved to Out/u,
  );
  assert.deepEqual(await w.states(D, delivery, visit), UNMOVED);
  const done = await press(hidden(shown.html));
  assert.ok(done.statusCode < 400, done.html);
  assert.deepEqual(await w.states(D, delivery, visit), BOTH);
});

test('O8: with an approval too, a pickup hands over the unit booked on its visit, once', async () => {
  const w = await opened();
  await letReadVisits(w);
  const unit = await w.world.create('custom_equipment', {
    name: 'U-O8',
    status: statusValue('ready'),
    zone: 'East',
  });
  const visit = await w.visit('O8');
  const rental = async (verb: string, args: Record<string, unknown>) =>
    (
      await w.world.invoke(`custom_visit_rental_${verb}`, {
        recordId: visit,
        expectedRevision: (await w.world.read('custom_visit', visit)).revision,
        arguments: args as never,
      })
    ).capabilityResult as { bookingId: string; revision: number };
  const held = await rental('hold', {
    resourceId: unit.recordId,
    quantity: '1',
    interval: interval('09:00', '17:00'),
  });
  const booked = await rental('confirm', {
    bookingId: held.bookingId,
    bookingRevision: held.revision,
  });
  await w.admin.query(
    `UPDATE public.booking_test_clock SET instant =
       (SELECT lower(agreed_interval) + interval '1 hour'
          FROM platform.booking_commitments WHERE booking_id=$1)`,
    [booked.bookingId],
  );
  const pickup = await w.source('custom_pickup', 'P-O8', visit);
  const bookingState = async () =>
    (
      await w.admin.query<{ state: string }>(
        'SELECT state FROM platform.booking_commitments WHERE booking_id=$1',
        [booked.bookingId],
      )
    ).rows[0]!.state;
  assert.equal(
    (await w.review('custom_pickup', pickup)).review.needsApproval,
    true,
  );
  const asked = await w.approve('custom_pickup', pickup);
  const prepared = await w.review('custom_pickup', pickup);
  assert.equal(prepared.review.lines[0]?.outcome, 'handOver');
  assert.equal(await w.confirm('custom_pickup', prepared), 'done');
  assert.equal(await bookingState(), 'inUse');
  assert.equal(await w.status(asked), 'CONSUMED');
});

// Last: it takes the right away from everybody.
test('O7: without the right to send the visit out nothing moves, and the approval is kept', async () => {
  const w = await opened();
  await letReadVisits(w);
  const visit = await w.visit('O7');
  const delivery = await w.source(D, 'D-O7', visit);
  const asked = await w.approve(D, delivery);
  const prepared = await w.review(D, delivery);
  assert.ok(prepared.grant);
  await w.admin.query(
    'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL',
    [`${NS}:permission.custom_visit_action_send_out`],
  );
  const outcome = await w.confirm(D, prepared);
  assert.deepEqual(
    await w.states(D, delivery, visit),
    UNMOVED,
    'moved without the second permission',
  );
  assert.match(
    outcome,
    /^MODULE_LINKED_STEP_REFUSED:(?:permission|tryAgain)$/u,
  );
  const again = await w.review(D, delivery);
  assert.equal(again.review.moveLines?.[0]?.outcome, 'permission');
  assert.equal(again.grant, undefined);
  assert.equal(await w.status(asked), 'APPROVED');
});
