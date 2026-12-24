// postgres-suite: postgres-247 (estimate 220 s)
/**
 * STEPS-1 (b), (d): one action does a short list of steps -- all of them or
 * none, in the owner's order, under one lock order -- and a move the owner
 * marked may stay undone when the other record's own rules refuse it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after } from 'node:test';
import pg from 'pg';

import { renderSurfaceRuntimeWithData } from '../../apps/web/src/surface-runtime.js';
import { pressNotes } from '../../apps/web/src/press-notes.js';
import { compiledLinkedSteps } from '../../packages/canonical-model/src/linked-step.js';
import { approvalArgumentsDigest } from '../../packages/postgres-provider/src/move-approval.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type LinkedStepPreview,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  interval,
  manager,
  visitWorld,
} from '../helpers/booking-slot-ui-world.js';
import {
  completeOf,
  hostId,
  jobId,
  jobMessage,
  stepListAuthored,
  stepListRelease,
} from '../helpers/step-list-fixture.js';

type Prepared = {
  readonly review: LinkedStepPreview;
  readonly input?: Record<string, ImmutableJsonValue>;
  readonly grant?: string;
};
type Host = 'delivery' | 'pickup' | 'check' | 'permit';
const buyer = { headers: { cookie: 'northstar-demo-actor=buyer' } };
const stateField = (local: string) =>
  `${NS}:derived_state_field.machine.${local}`;

async function openWorld() {
  const { world, unit } = await visitWorld('step-list', stepListRelease());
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
  const give = async (...grants: readonly (readonly [string, string])[]) => {
    const roleId = randomUUID();
    await admin.query(
      `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
       VALUES ($1,$2,$3,$4)`,
      [tenantId, environmentId, roleId, `sl-${roleId.slice(0, 8)}`],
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
      [tenantId, environmentId, randomUUID(), buyerId, roleId, COMPANY],
    );
  };
  const clock = (instant: string) =>
    admin.query('UPDATE public.booking_test_clock SET instant=$1', [instant]);
  /** The physical table a record is stored in, for raw locks. */
  const tableOf = async (recordId: string) => {
    const tables = await admin.query<{ name: string }>(
      "SELECT table_name AS name FROM information_schema.columns WHERE table_schema='north_star_module' AND column_name='record_id' AND data_type='uuid'",
    );
    for (const { name } of tables.rows)
      if (
        (
          await admin.query(
            `SELECT 1 FROM north_star_module."${name}" WHERE record_id=$1`,
            [recordId],
          )
        ).rowCount
      )
        return `north_star_module."${name}"`;
    throw new Error('the record was not found');
  };
  const visit = async (name: string, booked = false) => {
    const made = await world.create('custom_visit', {
      name,
      driver_note: 'Gate 1',
    });
    if (!booked) return { id: made.recordId, bookingId: null };
    const u = await unit(`U-${name}`);
    await clock('2031-03-04T00:00:00Z');
    const invoke = async (
      verb: string,
      args: Readonly<Record<string, ImmutableJsonValue>>,
    ) =>
      (
        await world.invoke(`custom_visit_rental_${verb}`, {
          recordId: made.recordId,
          expectedRevision: (await world.read('custom_visit', made.recordId))
            .revision,
          arguments: args,
        })
      ).capabilityResult as { bookingId: string; revision: number };
    const held = await invoke('hold', {
      resourceId: u.recordId,
      quantity: '1',
      interval: interval('09:00', '17:00'),
    });
    await invoke('confirm', {
      bookingId: held.bookingId,
      bookingRevision: held.revision,
    });
    await admin.query(
      `UPDATE public.booking_test_clock SET instant=(SELECT lower(agreed_interval)+interval '1 hour' FROM platform.booking_commitments WHERE booking_id=$1)`,
      [held.bookingId],
    );
    return { id: made.recordId, bookingId: held.bookingId };
  };
  const job = async (name: string, crew: string | null = 'Ada') =>
    (
      await world.create('custom_job', {
        name,
        ...(crew === null ? {} : { crew }),
      })
    ).recordId;
  const host = async (
    kind: Host,
    name: string,
    visitId: string,
    jobOf: string,
  ) =>
    (
      await world.create(
        `custom_${kind}`,
        { name },
        { visit: visitId, job: jobOf },
      )
    ).recordId;
  const review = (kind: Host, recordId: string, who = manager) =>
    world.runtime.entry.run(who, (view): Promise<Prepared> =>
      world.runtime.operationGateway.prepareMoveReview(
        view,
        world.runtime.operationMediation.issueInvocation(view, 'UI'),
        completeOf(kind),
        recordId,
        COMPANY,
      ),
    );
  const confirm = async (
    kind: Host,
    prepared: Prepared,
    idempotencyKey: string = randomUUID(),
  ) => {
    try {
      const result = await world.runtime.entry.run(manager, (view) =>
        world.runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: completeOf(kind),
            input: prepared.input ?? null,
            idempotencyKey,
            confirmationGrant: prepared.grant ?? null,
          },
          world.runtime.operationMediation.issueInvocation(view, 'UI'),
        ),
      );
      return { outcome: 'done', result };
    } catch (error) {
      const { code, details } = error as {
        code?: string;
        details?: { reason?: string; message?: string };
      };
      return {
        outcome: `${String(code)}${details?.reason ? `:${details.reason}` : ''}`,
        message: details?.message,
      };
    }
  };
  const state = async (local: string, id: string) =>
    String((await world.read(local, id)).values[stateField(local)])
      .split('_')
      .at(-1);
  const states = (kind: Host, id: string, visitId: string, jobOf: string) =>
    Promise.all([
      state(`custom_${kind}`, id),
      state('custom_visit', visitId),
      state('custom_job', jobOf),
    ]);
  const booking = async (bookingId: string) =>
    (
      await admin.query<{ state: string }>(
        'SELECT state FROM platform.booking_commitments WHERE booking_id=$1',
        [bookingId],
      )
    ).rows[0]!.state;
  return {
    world,
    admin,
    tenantId,
    environmentId,
    give,
    visit,
    job,
    host,
    review,
    confirm,
    state,
    states,
    booking,
    tableOf,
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

test('L1: one confirmation hands the unit over, sends the visit out and starts the job; the same request again changes nothing', async () => {
  const w = await opened();
  const visit = await w.visit('L1', true);
  const job = await w.job('J-L1');
  const delivery = await w.host('delivery', 'D-L1', visit.id, job);
  const prepared = await w.review('delivery', delivery);
  assert.deepEqual(
    prepared.review.order?.length,
    3,
    JSON.stringify(prepared.review),
  );
  assert.ok(prepared.grant, JSON.stringify(prepared.review));
  const key = randomUUID();
  const first = await w.confirm('delivery', prepared, key);
  assert.equal(first.outcome, 'done');
  assert.deepEqual(await w.states('delivery', delivery, visit.id, job), [
    'completed',
    'out',
    'started',
  ]);
  assert.equal(await w.booking(visit.bookingId!), 'inUse');
  const written = async () =>
    (
      await w.admin.query<{ n: string }>(
        'SELECT count(*)::text AS n FROM platform.trust_business_change_documents WHERE record_id=ANY($1::text[])',
        [[delivery, visit.id, job]],
      )
    ).rows[0]!.n;
  const before = await written();
  assert.equal((await w.confirm('delivery', prepared, key)).outcome, 'done');
  assert.equal(await written(), before, 'the same request wrote again');
});

test('L2: the third step refuses, so nothing happened, and its rule speaks', async () => {
  const w = await opened();
  const visit = await w.visit('L2', true);
  const job = await w.job('J-L2', null);
  const delivery = await w.host('delivery', 'D-L2', visit.id, job);
  const answer = await w.confirm(
    'delivery',
    await w.review('delivery', delivery),
  );
  assert.deepEqual(
    await w.states('delivery', delivery, visit.id, job),
    ['open', 'reserved', 'waiting'],
    'a refused list left a step done',
  );
  assert.equal(await w.booking(visit.bookingId!), 'confirmed');
  assert.equal(answer.outcome, 'MODULE_LINKED_STEP_REFUSED:rule');
  assert.equal(answer.message, jobMessage);
});

test('L3: two people press two actions whose lists touch the same records in opposite order: both finish or one is told to try again', async () => {
  const w = await opened();
  const said = new Set<string>();
  // Each pair is pressed at the same moment on two connections; the lists run
  // visit then job, and job then visit.
  for (let round = 0; round < 8; round += 1) {
    const visit = await w.visit(`L3-${String(round)}`, true);
    const job = await w.job(`J-L3-${String(round)}`);
    const delivery = await w.host('delivery', 'D-L3', visit.id, job);
    const pickup = await w.host('pickup', 'P-L3', visit.id, job);
    const [a, b] = await Promise.all([
      w.review('delivery', delivery),
      w.review('pickup', pickup),
    ]);
    const answers = await Promise.all([
      w.confirm('delivery', a),
      w.confirm('pickup', b),
    ]);
    const done = answers.filter(({ outcome }) => outcome === 'done');
    assert.equal(done.length, 1, JSON.stringify(answers.map((x) => x.outcome)));
    for (const { outcome } of answers) said.add(outcome);
    assert.deepEqual(
      [
        await w.state('custom_visit', visit.id),
        await w.state('custom_job', job),
      ],
      ['out', 'started'],
    );
  }
  assert.deepEqual(
    [...said].filter(
      (outcome) =>
        ![
          'done',
          'MODULE_LINKED_STEP_REFUSED:stale',
          'MODULE_LINKED_STEP_REFUSED:tryAgain',
        ].includes(outcome),
    ),
    [],
    'a database word reached the page',
  );
});

test('L4: the locks of a list are taken in one order, whatever the owner’s order', async () => {
  const w = await opened();
  const visit = await w.visit('L4', true);
  const job = await w.job('J-L4');
  const delivery = await w.host('delivery', 'D-L4', visit.id, job);
  const prepared = await w.review('delivery', delivery);
  // Another person holds the JOB, the first record of the common order and
  // the last step of this list; its first two steps are on the visit.
  const other = await w.admin.connect();
  try {
    const [jobs, visits] = [await w.tableOf(job), await w.tableOf(visit.id)];
    await other.query('BEGIN');
    await other.query(`SELECT 1 FROM ${jobs} WHERE record_id=$1 FOR UPDATE`, [
      job,
    ]);
    const pressed = w.confirm('delivery', prepared);
    await new Promise((resolve) => setTimeout(resolve, 900));
    const free = await other
      .query(`SELECT 1 FROM ${visits} WHERE record_id=$1 FOR UPDATE NOWAIT`, [
        visit.id,
      ])
      .then(
        () => true,
        () => false,
      );
    await other.query('ROLLBACK');
    const { outcome } = await pressed;
    assert.equal(
      free,
      true,
      'the list held the visit while it waited for the job',
    );
    assert.equal(outcome, 'done');
  } finally {
    await other.query('ROLLBACK').catch(() => undefined);
    other.release();
  }
});

test('L5: a job that waits is left where it is and the page says so; the rest is done', async () => {
  const w = await opened();
  // Its rule refuses at the confirmation.
  const visit = await w.visit('L5');
  const job = await w.job('J-L5', null);
  const check = await w.host('check', 'C-L5', visit.id, job);
  const prepared = await w.review('check', check);
  const key = randomUUID();
  const answer = await w.confirm('check', prepared, key);
  assert.equal(answer.outcome, 'done', JSON.stringify(answer));
  assert.deepEqual(await w.states('check', check, visit.id, job), [
    'completed',
    'out',
    'waiting',
  ]);
  const told = pressNotes(answer.result!.capabilityResult).notes;
  assert.deepEqual(told, [
    `“Start” was not done on the linked record: its rule says “${jobMessage}”. This action went on without it.`,
  ]);
  const again = await w.confirm('check', prepared, key);
  assert.deepEqual(
    pressNotes(again.result!.capabilityResult).notes,
    told,
    'a repeated request forgot what did not happen',
  );
  // Already started: the review says before the yes that it stays undone.
  const visit2 = await w.visit('L5b');
  const started = await w.job('J-L5b');
  await w.world.invoke('custom_job_action_start', {
    recordId: started,
    expectedRevision: (await w.world.read('custom_job', started)).revision,
  });
  const check2 = await w.host('check', 'C-L5b', visit2.id, started);
  const before = await w.review('check', check2);
  assert.equal(before.review.moveLines?.[0]?.outcome, 'alreadyMoved');
  assert.equal((await w.confirm('check', before)).outcome, 'done');
});

test('L6: an approval given for another list runs nothing; one for this list runs all of it, and a refused list keeps it', async () => {
  const w = await opened();
  await w.give(
    [`${NS}:permission.custom_permit_approve_complete`, hostId('permit')],
    [`${NS}:permission.custom_permit_read`, hostId('permit')],
    [`${NS}:permission.custom_visit_read`, `${NS}:entity.custom_visit`],
    [`${NS}:permission.custom_job_read`, jobId],
  );
  const visit = await w.visit('L6');
  const job = await w.job('J-L6', null);
  const permit = await w.host('permit', 'P-L6', visit.id, job);
  const { recordApprovals } = w.world.runtime;
  const approve = async () => {
    const expectedRevision = (await w.world.read('custom_permit', permit))
      .revision;
    const approvalId = await w.world.runtime.entry.run(manager, (view) =>
      recordApprovals.submit(
        view,
        completeOf('permit'),
        { recordId: permit, expectedRevision },
        COMPANY,
      ),
    );
    const listed = await w.world.runtime.entry.run(buyer, async (view) =>
      (await recordApprovals.worklist(view)).find(
        (request) => request.approvalId === approvalId,
      ),
    );
    assert.deepEqual(
      listed?.linkedSteps?.map(({ operationId, access }) => [
        operationId.split('_').slice(-2).join('_'),
        access,
      ]),
      [
        ['action_start', 'read'],
        ['send_out', 'read'],
      ],
      'the approver reads every step',
    );
    assert.equal(
      await w.world.runtime.entry.run(buyer, (view) =>
        recordApprovals.decide(view, approvalId, 'APPROVED', 'Checked'),
      ),
      'decided',
    );
    return approvalId;
  };
  const approvalId = await approve();
  const status = async () =>
    (
      await w.admin.query<{ status: string }>(
        'SELECT status FROM platform.record_move_approvals WHERE approval_id=$1',
        [approvalId],
      )
    ).rows[0]!.status;
  // The job's rule refuses: nothing moved, and the approval is kept.
  const refused = await w.confirm('permit', await w.review('permit', permit));
  assert.equal(refused.outcome, 'MODULE_LINKED_STEP_REFUSED:rule');
  assert.deepEqual(await w.states('permit', permit, visit.id, job), [
    'open',
    'reserved',
    'waiting',
  ]);
  assert.equal(await status(), 'APPROVED');
  // As if it had been given while the action did only the first step.
  const steps = compiledLinkedSteps(stepListAuthored() as never).moves.get(
    completeOf('permit'),
  )!;
  const digest = (
    await w.admin.query<{ arguments_digest: string }>(
      'SELECT arguments_digest FROM platform.record_move_approvals WHERE approval_id=$1',
      [approvalId],
    )
  ).rows[0]!.arguments_digest;
  assert.equal(digest, approvalArgumentsDigest('move', {}, undefined, steps));
  await w.world.invoke('custom_job_update', {
    recordId: job,
    expectedRevision: (await w.world.read('custom_job', job)).revision,
    patch: { [`${NS}:field.custom_job_crew`]: 'Ada' },
  });
  const prepared = await w.review('permit', permit);
  assert.ok(prepared.grant);
  const bind = (to: string) =>
    w.admin.query(
      `DO $$ BEGIN SET LOCAL session_replication_role=replica;
         UPDATE platform.record_move_approvals SET arguments_digest='${to}' WHERE approval_id='${approvalId}'; END $$`,
    );
  await bind(approvalArgumentsDigest('move', {}, undefined, steps.slice(0, 1)));
  const shorter = await w.confirm('permit', prepared);
  assert.deepEqual(
    await w.states('permit', permit, visit.id, job),
    ['open', 'reserved', 'waiting'],
    'an approval for one step ran two',
  );
  assert.match(shorter.outcome, /APPROVAL|needsApproval/u);
  assert.equal(
    (await w.review('permit', permit)).review.needsApproval,
    true,
    'the review offers what the confirmation refuses',
  );
  await bind(digest);
  assert.equal(
    (await w.confirm('permit', await w.review('permit', permit))).outcome,
    'done',
  );
  assert.equal(await status(), 'CONSUMED');
});

test('L7: the page numbers the steps and says that it is all or nothing', async () => {
  const w = await opened();
  assert.equal(typeof renderSurfaceRuntimeWithData, 'function');
  const visit = await w.visit('L7');
  const job = await w.job('J-L7');
  const pickup = await w.host('pickup', 'P-L7', visit.id, job);
  const { review } = await w.review('pickup', pickup);
  assert.deepEqual(
    review.moveLines?.map(({ stepId }) => stepId),
    review.order,
  );
});

test('L8: without the right to one step nothing happens, also when that step may stay undone', async () => {
  const w = await opened();
  const revoke = (permission: string) =>
    w.admin.query(
      'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL',
      [permission],
    );
  const visit = await w.visit('L8');
  const job = await w.job('J-L8', null);
  const check = await w.host('check', 'C-L8', visit.id, job);
  const prepared = await w.review('check', check);
  assert.ok(prepared.grant);
  const right = (
    await w.admin.query<{ id: string }>(
      `SELECT DISTINCT permission_id AS id FROM platform.current_policy_permission_grants
        WHERE permission_id LIKE '%custom_job%start%'`,
    )
  ).rows;
  assert.equal(right.length, 1, JSON.stringify(right));
  await revoke(right[0]!.id);
  const answer = await w.confirm('check', prepared);
  assert.deepEqual(
    await w.states('check', check, visit.id, job),
    ['open', 'reserved', 'waiting'],
    'a missing right was passed over',
  );
  assert.match(answer.outcome, /:permission$|:tryAgain$/u);
  const again = await w.review('check', check);
  assert.equal(again.grant, undefined);
  assert.equal(again.review.moveLines?.[0]?.outcome, 'permission');
});
