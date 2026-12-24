// postgres-suite: postgres-205 (estimate 260 s)
/**
 * LINKED-STEP-MOVE-2: completing a Delivery also does Send out on the Visit
 * it links to, where Send out needs its own approval. The decision must cover
 * the Visit exactly as it is, it is used up in the Delivery's transaction,
 * and without it neither record moves.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after } from 'node:test';
import pg from 'pg';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import {
  renderSurfaceRuntimeWithData,
  submitSurfaceRuntimeIntent,
} from '../../apps/web/src/surface-runtime.js';
import { openCustomizationService } from '../../packages/postgres-provider/src/customization-service.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type LinkedStepPreview,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { manager, visitWorld } from '../helpers/booking-slot-ui-world.js';
import {
  authoredPath,
  compiledApplication,
  firstPartyAuthored,
  migrationsDirectory,
  startRuntime,
} from '../helpers/customization-fixture.js';
import {
  deliveryId,
  deliveryVisit,
  linkedMoveApprovalRelease,
  sendOutOp,
  visitId,
} from '../helpers/linked-move-fixture.js';
import { completeOp } from '../helpers/linked-step-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

type Prepared = {
  readonly review: LinkedStepPreview;
  readonly input?: Record<string, ImmutableJsonValue>;
  readonly grant?: string;
};
const RESERVED = `${NS}:state.custom_visit_reserved`;
const OUT = `${NS}:state.custom_visit_out`;
const VISIT_STATE = `${NS}:derived_state_field.machine.custom_visit`;
const DELIVERY_STATE = `${NS}:derived_state_field.machine.custom_delivery`;

async function openWorld() {
  const { world } = await visitWorld(
    'linked-approval',
    linkedMoveApprovalRelease(),
  );
  const admin = new pg.Pool({ connectionString: world.databaseUrl });
  admin.on('error', () => undefined);
  const runtimeUrl = new URL(world.databaseUrl);
  runtimeUrl.username = 'north_star_runtime';
  const runtimePool = new pg.Pool({ connectionString: runtimeUrl.toString() });
  runtimePool.on('error', () => undefined);
  const approvals = new PostgresMoveApprovalService(runtimePool);
  const [tenantId, environmentId, managerId] = await world.runtime.entry.run(
    manager,
    async (v) => [v.tenantId, v.environmentId, v.principalId],
  );
  // A second person holding only the right to approve Send out.
  const deciderId = randomUUID();
  const roleId = randomUUID();
  const permission = (
    await admin.query<{ permission_id: string }>(
      `SELECT DISTINCT permission_id FROM platform.current_policy_permission_grants
        WHERE permission_id LIKE '%custom_visit%send_out%' AND permission_id <> $1`,
      [`${NS}:permission.custom_visit_action_send_out`],
    )
  ).rows;
  assert.equal(permission.length, 1, JSON.stringify(permission));
  await admin.query(
    `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
     VALUES ($1,$2,$3,$4)`,
    [tenantId, environmentId, roleId, `la-${roleId.slice(0, 8)}`],
  );
  await admin.query(
    `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
     VALUES ($1,$2,$3,$4,$5)`,
    [tenantId, environmentId, roleId, permission[0]!.permission_id, visitId],
  );
  await admin.query(
    `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [tenantId, environmentId, randomUUID(), deciderId, roleId, COMPANY],
  );
  const contextFor = (principalId: string) =>
    new AuthenticatedRequestEntryAdapter(async () => ({
      tenantId,
      environmentId,
      principalId,
    })).enter({});
  /** The manager asks for Send out on the visit as it is; the other approves. */
  const approve = async (recordId: string): Promise<string> => {
    const expectedRevision = (await world.read('custom_visit', recordId))
      .revision;
    return world.runtime.entry.run(manager, async (v) => {
      const approvalId = await approvals.request(
        v,
        await contextFor(managerId),
        { operationId: sendOutOp, recordId, expectedRevision },
      );
      assert.equal(
        await approvals.decide(v, await contextFor(deciderId), {
          operationId: sendOutOp,
          recordId,
          approvalId,
          decision: 'APPROVED',
        }),
        'decided',
      );
      return approvalId;
    });
  };
  const status = async (approvalId: string) =>
    (
      await admin.query<{ status: string }>(
        'SELECT status FROM platform.record_move_approvals WHERE approval_id=$1',
        [approvalId],
      )
    ).rows[0]?.status;
  const visit = async (name: string, note: string | null = 'Gate 1') =>
    (
      await world.create('custom_visit', {
        name,
        ...(note === null ? {} : { driver_note: note }),
      })
    ).recordId;
  const delivery = async (name: string, visitRecord: string) =>
    (await world.create('custom_delivery', { name }, { visit: visitRecord }))
      .recordId;
  const review = (recordId: string): Promise<Prepared> =>
    world.runtime.entry.run(manager, (view) =>
      world.runtime.operationGateway.prepareMoveReview(
        view,
        world.runtime.operationMediation.issueInvocation(view, 'UI'),
        completeOp,
        recordId,
        COMPANY,
      ),
    );
  /** Confirms; a refusal comes back as a value, so the records are read first. */
  const confirm = async (prepared: Prepared) => {
    try {
      await world.runtime.entry.run(manager, (view) =>
        world.runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: completeOp,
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
      return `${String(code)}:${String(details?.reason)}`;
    }
  };
  const states = async (deliveryRecord: string, visitRecord: string) => [
    String(
      (await world.read('custom_delivery', deliveryRecord)).values[
        DELIVERY_STATE
      ],
    )
      .split('_')
      .at(-1),
    String((await world.read('custom_visit', visitRecord)).values[VISIT_STATE]),
  ];
  return {
    world,
    admin,
    runtimePool,
    approve,
    status,
    visit,
    delivery,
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
  await w.runtimePool.end();
  await w.admin.end();
  await w.world.close().catch(() => undefined);
});
const outcomeOf = (prepared: Prepared) =>
  prepared.review.moveLines?.[0]?.outcome;
const refused = (reason: string) => `MODULE_LINKED_STEP_REFUSED:${reason}`;
const UNMOVED = ['open', RESERVED];

test('A1: with no approval the review says so and gives no button; approved, one confirmation moves both and uses the approval up once', async () => {
  const w = await opened();
  const visit = await w.visit('A1');
  const delivery = await w.delivery('D-A1', visit);
  const without = await w.review(delivery);
  assert.equal(outcomeOf(without), 'needsApproval');
  assert.equal(without.grant, undefined);
  assert.equal(without.review.linkedSteps, undefined);
  const approval = await w.approve(visit);
  // Reviewing, even twice, uses nothing up.
  assert.equal(outcomeOf(await w.review(delivery)), 'move');
  const prepared = await w.review(delivery);
  assert.equal(outcomeOf(prepared), 'move');
  assert.equal(await w.status(approval), 'APPROVED');
  assert.equal(await w.confirm(prepared), 'done');
  assert.deepEqual(await w.states(delivery, visit), ['completed', OUT]);
  assert.equal(await w.status(approval), 'CONSUMED');
});

test('A2: the approval used up after the review -> neither record moves', async () => {
  const w = await opened();
  const visit = await w.visit('A2');
  const delivery = await w.delivery('D-A2', visit);
  const approval = await w.approve(visit);
  const prepared = await w.review(delivery);
  assert.equal(outcomeOf(prepared), 'move');
  await w.admin.query(
    `UPDATE platform.record_move_approvals
        SET status='CONSUMED', consumed_at=now(), consumed_xact=pg_current_xact_id()
      WHERE approval_id=$1`,
    [approval],
  );
  const outcome = await w.confirm(prepared);
  assert.deepEqual(
    await w.states(delivery, visit),
    UNMOVED,
    'a record moved without the approval',
  );
  assert.equal(outcome, refused('needsApproval'));
});

test('A3: an approval of an older version of the visit does not count', async () => {
  const w = await opened();
  const visit = await w.visit('A3');
  const delivery = await w.delivery('D-A3', visit);
  await w.approve(visit);
  assert.equal(outcomeOf(await w.review(delivery)), 'move');
  const row = await w.world.read('custom_visit', visit);
  await w.world.invoke('custom_visit_update', {
    recordId: visit,
    expectedRevision: row.revision,
    patch: { [`${NS}:field.custom_visit_driver_note`]: 'Gate 9' },
  });
  const prepared = await w.review(delivery);
  // Were it offered, confirming must still move nothing.
  await w.confirm(prepared);
  assert.deepEqual(
    await w.states(delivery, visit),
    UNMOVED,
    'moved on an approval of an older version',
  );
  assert.equal(outcomeOf(prepared), 'needsApproval');
  assert.equal(prepared.grant, undefined);
});

test("A4: the visit's own rule refuses after its approval was taken -> neither record moves and the approval is kept", async () => {
  const w = await opened();
  const visit = await w.visit('A4', null);
  const delivery = await w.delivery('D-A4', visit);
  const approval = await w.approve(visit);
  const prepared = await w.review(delivery);
  assert.equal(outcomeOf(prepared), 'move');
  const outcome = await w.confirm(prepared);
  assert.deepEqual(
    await w.states(delivery, visit),
    UNMOVED,
    'one half was done',
  );
  assert.equal(await w.status(approval), 'APPROVED');
  assert.equal(outcome, refused('rule'));
});

test('A5: the delivery linked to another approved visit after the review -> neither visit moves', async () => {
  const w = await opened();
  const reviewed = await w.visit('A5');
  const other = await w.visit('A5-other');
  const delivery = await w.delivery('D-A5', reviewed);
  await w.approve(reviewed);
  await w.approve(other);
  const prepared = await w.review(delivery);
  assert.equal(outcomeOf(prepared), 'move');
  // The link alone, at the same delivery revision: only the comparison with
  // the reviewed record can notice.
  const { rows } = await w.admin.query<{ t: string; c: string }>(
    `SELECT table_name AS t, column_name AS c FROM information_schema.columns
      WHERE table_schema='north_star_module' AND data_type='uuid'
        AND table_name IN (SELECT table_name FROM information_schema.columns
                            WHERE table_schema='north_star_module' AND column_name='record_id')`,
  );
  let changed = 0;
  for (const { t, c } of rows)
    changed +=
      (
        await w.admin.query(
          `UPDATE north_star_module."${t}" SET "${c}"=$1 WHERE record_id=$2 AND "${c}"=$3`,
          [other, delivery, reviewed],
        )
      ).rowCount ?? 0;
  assert.equal(changed, 1, `the link of ${deliveryId} was not found`);
  const outcome = await w.confirm(prepared);
  assert.deepEqual(
    [await w.states(delivery, reviewed), (await w.states(delivery, other))[1]],
    [UNMOVED, RESERVED],
    'a visit nobody reviewed was moved',
  );
  assert.equal(outcome, refused('stale'));
});

test('A6: on the delivery page, Complete says the visit needs an approval; approved, the page shows the visit move and one confirmation moves both', async () => {
  const w = await opened();
  const visit = await w.visit('A6');
  const delivery = await w.delivery('D-A6', visit);
  const url = `/?surface=${encodeURIComponent(`${NS}:surface.custom_delivery_detail`)}&record=${delivery}&${encodeURIComponent(`${NS}:parameter.custom_delivery_get_legal_entity_scope`)}=${COMPANY}`;
  const gateways = {
    queryGateway: w.world.runtime.queryGateway,
    operationGateway: w.world.runtime.operationGateway,
    operationMediation: w.world.runtime.operationMediation,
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
  const pressComplete = async () => {
    const page = await w.world.runtime.entry.run(manager, (view) =>
      renderSurfaceRuntimeWithData(view, url, gateways),
    );
    const form = Array.from(
      page.html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/gu),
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
  const without = await pressComplete();
  assert.equal(without.statusCode, 422, without.html);
  assert.match(
    without.html,
    /Visit A6 needs an approval before Send out, and none covers it as it is now\./u,
  );
  assert.ok(!without.html.includes('name="confirmationGrant"'));
  await w.approve(visit);
  const shown = await pressComplete();
  assert.equal(shown.statusCode, 200, shown.html);
  assert.match(
    shown.html,
    /This will also move Visit A6 from Reserved to Out \(Send out\)/u,
  );
  assert.deepEqual(await w.states(delivery, visit), UNMOVED);
  const done = await press(hidden(shown.html));
  assert.ok(done.statusCode < 400, done.html);
  assert.deepEqual(await w.states(delivery, visit), ['completed', OUT]);
});

test('A7: an exchanged linked step is said in words on the draft page, on the Approved page and in the text stored for Decisions', async () => {
  await withEphemeralPostgres(
    'linked-exchange',
    async ({ connection, pool }) => {
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
      const tenantSlug = 'linked-exchange';
      const runtime = await startRuntime(databaseUrl, tenantSlug);
      const opened = await openCustomizationService({
        acknowledgement: readUnboundPermissionAcknowledgementFor(
          authoredPath,
          'northstar.app:package.application',
        ),
        capabilityOperationExecutorFactories: [
          INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
          RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
        ],
        compiledApplication,
        databaseUrl,
        firstPartyAuthored,
        localDemoIdentity: true,
        migrationsDirectory,
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
        tenantSlug,
      });
      try {
        const { service } = opened;
        const type = (label: string) => ({
          kind: 'addRecordType',
          label,
          companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text' }],
        });
        const doing = (action: string) => ({
          kind: 'addLinkedStep',
          entity: deliveryId,
          action: 'Complete',
          link: deliveryVisit,
          operation: `${NS}:operation.custom_visit_action_${action}`,
        });
        const live = await service.draft(
          {
            kind: 'changeSet',
            patches: [
              type('Visit'),
              type('Delivery'),
              {
                kind: 'addLink',
                entity: deliveryId,
                label: 'Visit',
                target: visitId,
              },
              {
                kind: 'declareLifecycle',
                entity: visitId,
                initial: 'Reserved',
                states: [
                  { label: 'Reserved' },
                  { label: 'Out' },
                  { label: 'Cancelled' },
                ],
                transitions: [
                  { from: 'Reserved', to: 'Out', label: 'Send out' },
                  {
                    from: 'Reserved',
                    to: 'Cancelled',
                    label: 'Cancel visit',
                    cancels: true,
                  },
                ],
              },
              {
                kind: 'declareLifecycle',
                entity: deliveryId,
                initial: 'Open',
                states: [{ label: 'Open' }, { label: 'Completed' }],
                transitions: [
                  { from: 'Open', to: 'Completed', label: 'Complete' },
                ],
              },
              doing('send_out'),
            ],
          },
          'declarativeEditor',
        );
        assert.equal(live.status, 'drafted', JSON.stringify(live));
        if (live.status !== 'drafted') return;
        await service.approve(live.patchId);
        await service.activate(live.patchId);
        // The exchange the review names, in one set.
        const drafted = await service.draft(
          {
            kind: 'changeSet',
            patches: [
              {
                kind: 'addLinkedStep',
                entity: deliveryId,
                action: 'Complete',
                remove: true,
              },
              doing('cancel_visit'),
            ],
          },
          'declarativeEditor',
        );
        assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
        if (drafted.status !== 'drafted') return;
        const says = (where: string, text: string) => {
          assert.doesNotMatch(text, /No change a person would see/u, where);
          for (const words of [
            /does another linked step from now on: “Cancel visit” on the Visit/u,
            /It no longer does “Send out” on the Visit/u,
            /from Reserved to Cancelled \(Cancel visit\)/u,
          ])
            assert.match(text, words, where);
        };
        says('the drafted text', drafted.renderedDiff);
        assert.equal(
          drafted.changeSet?.members[0]?.title,
          'Takes off a linked step between records',
        );
        const approved = await renderCustomizeScreen(
          service as unknown as CustomizeScreenService,
          'http://local/?customize',
          { action: 'approve', patchId: drafted.patchId } as never,
        );
        assert.match(approved.html, /not live yet/u);
        says('the Approved page', approved.html);
        const { rows } = await pool.query<{ reviewed_diff: string }>(
          `SELECT p.reviewed_diff FROM platform.release_activation_preparations p
            WHERE p.target_release_id=$1 AND p.reviewed_diff IS NOT NULL`,
          [drafted.releaseId],
        );
        assert.equal(rows.length, 1);
        says('the text stored for Decisions', rows[0]!.reviewed_diff);
      } finally {
        await opened.close();
        await runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
