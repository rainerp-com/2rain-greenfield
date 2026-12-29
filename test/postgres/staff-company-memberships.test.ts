// postgres-suite: postgres-382 (estimate 163 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import pg from 'pg';
import { canonicalize } from '@north-star/canonical-model';

import {
  readCompiledApplication,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { applyStaffDecision } from '../../apps/api/src/staff-decisions.js';
import { scoped } from '../../apps/api/src/staff-identity.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import {
  quoteReceiptIdentifier,
  receiptTable,
} from '../../packages/postgres-provider/src/goods-receipt.js';
import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { PostgresWorkflowGateway } from '../../packages/postgres-provider/src/workflow-gateway.js';
import {
  sha256,
  workflowEffectId,
} from '../../packages/postgres-provider/src/workflow-execution.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  parsePinnedOperationCatalog,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  authorizeCurrentPolicy,
  trustedContextForRequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import { withDecisionAccount } from '../helpers/staff-decision-checks.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';
import { requireOrderApproval } from '../helpers/require-order-approval.js';
import { relationInstallBase } from '../helpers/composed-application-suite.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

// X30 merge with #188 (port ruling 2b, 3): purchase approval is X30's
// approval block. The two approve permissions are transition permissions on
// the purchase order, active once the release requires approval.
const releaseApprove =
  'northstar.app:permission.purchase_order_approve_release_order';
const lineApprove =
  'northstar.app:permission.purchase_order_approve_line_changes';
const approvalBindings = [releaseApprove, lineApprove].map((permissionId) => ({
  action: 'transition',
  permissionId,
  resourceId: 'northstar.app:entity.purchase_order',
})) as readonly {
  readonly action: 'transition';
  readonly permissionId: string;
  readonly resourceId: string;
}[];
const releaseMove = 'northstar.app:operation.purchase_order_release';
const supplierReference =
  'northstar.app:field.purchase_order_supplier_reference';
const authorityRefused = { message: 'decision authority refused' };

test(
  'a signed staff decision writes company policy memberships',
  { timeout: 420_000 },
  async (t) => {
    await withEphemeralPostgres(
      'staff-company-roles',
      async ({ connection, pool }) => {
        const url = `postgresql://postgres@${connection.host}:${connection.port}/postgres`;
        const tenantSlug = 'staff-company-roles';
        const compiledApplication = relationInstallBase(
          await readCompiledApplication(),
        );
        const seeded = await startComposedApplication({
          compiledApplication,
          databaseUrl: url,
          tenantSlug,
          port: 0,
        });
        await requireOrderApproval({
          compiledApplication,
          databaseUrl: url,
          tenantSlug,
        });
        const { runtime } = seeded;
        const runtimePool = new pg.Pool({
          ...connection,
          user: 'north_star_runtime',
        });
        try {
          const { tenantId, environmentId } = runtime.identity;
          const owner = {
            tenantId,
            environmentId,
            principal: randomUUID(),
            company: null,
          };
          const member = { ...owner, principal: randomUUID() };
          const otherCompany = randomUUID();
          const demo = worldOver(runtime, 'postgres');
          await demo.invoke('legal_entity_create', {
            recordId: otherCompany,
            values: {
              'northstar.app:field.legal_entity_code': 'FIELD-B',
              'northstar.app:field.legal_entity_name': 'Second branch',
              'northstar.app:field.legal_entity_is_default': false,
              'northstar.app:field.legal_entity_status':
                'northstar.app:option.legal_entity_status_active',
            },
          });
          await demo.invoke('party_role_create', {
            recordId: randomUUID(),
            values: {
              [`${NS}:field.party_role_kind`]: `${NS}:option.supplier`,
              [`${NS}:field.party_role_status`]: `${NS}:option.active`,
            },
            relations: {
              [`${NS}:relation.party_role_party`]:
                '71000000-0000-4000-8000-000000000001',
            },
          });
          await pool.query(
            'SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)',
            [tenantId, owner.principal, randomUUID(), randomUUID()],
          );
          await withDecisionAccount(pool, connection, owner, async (a) => {
            await pool.query(
              `UPDATE platform.current_policy_roles SET role_key='staff-owner'
          WHERE (tenant_id,environment_id,role_id)=(SELECT tenant_id,environment_id,role_id
            FROM platform.current_policy_memberships WHERE membership_id=$1)`,
              [a.membership],
            );
            await withDecisionAccount(pool, connection, member, async (b) => {
              const roles = await a.identity.companyRoleChoices(
                COMPANY,
                a.handle,
              );
              assert.deepEqual(
                roles.map(({ label }) => label),
                ['Admin', 'Mechanic/Driver'],
              );
              const [admin, field] = roles.map(({ version }) => version) as [
                string,
                string,
              ];
              const grant = (
                company: string,
                role: string,
                staff = member.principal,
              ) => ({
                kind: 'grant',
                outcome: 'grant',
                company,
                targets: [staff, role],
              });
              const revoke = (company: string, staff = member.principal) => ({
                kind: 'revoke',
                outcome: 'revoke',
                company,
                targets: [staff],
              });
              type Selection = ReturnType<typeof grant>;
              const review = (selection: Selection) =>
                a.identity.review(selection, a.handle);
              const issue = async (
                selection: Selection,
                account = a,
                principal = owner.principal,
              ) => {
                const { digest: binding } = await account.identity.review(
                  selection,
                  account.handle,
                );
                return scoped(
                  account.identity.pool,
                  account.realm,
                  async (client) =>
                    (
                      await client.query<{ proof: MintedUuid }>(
                        `SELECT platform.staff_issue_decision($1,$2,$3,$4,$5,$6,$7,$8,
                  clock_timestamp()+interval '5 minutes',$9) AS proof`,
                        [
                          tenantId,
                          environmentId,
                          digest(account.handle),
                          principal,
                          selection.company,
                          selection.kind,
                          selection.targets,
                          binding,
                          selection.outcome,
                        ],
                      )
                    ).rows[0]!.proof,
                );
              };
              const apply = (selection: Selection, proof: MintedUuid) =>
                applyStaffDecision(a.verifier, a.realm, {
                  proof_id: proof,
                  company_id: selection.company,
                  decision_kind: selection.kind,
                });
              const decide = async (selection: Selection) =>
                apply(selection, await issue(selection));
              const policy = new PostgresCurrentPolicyGateway(
                runtimePool,
                approvalBindings,
              );
              const entry = new AuthenticatedRequestRuntimeEntryAdapter(
                new AuthenticatedRequestEntryAdapter(async () => ({
                  tenantId,
                  environmentId,
                  principalId: member.principal,
                })),
                new PostgresRequestRuntimeViewService(runtimePool),
                policy,
              );
              const permission = (
                legalEntityId: string,
                permissionId = releaseApprove,
              ) =>
                entry.run(
                  {},
                  async (view) =>
                    (
                      await authorizeCurrentPolicy(policy, view, permissionId, {
                        legalEntityId,
                      })
                    ).decision,
                );
              const stored = await governedStorageTarget();
              const table = (local: string) =>
                receiptTable(
                  stored.entities.find(
                    (entity) => entity.entityId === `${NS}:entity.${local}`,
                  )!,
                );
              const approvals = new PostgresMoveApprovalService(runtimePool);
              const asBuyer = <T>(
                work: (
                  view: Parameters<
                    Parameters<typeof runtime.entry.run<T>>[1]
                  >[0],
                ) => Promise<T>,
              ) =>
                runtime.entry.run(
                  { headers: { cookie: 'northstar-demo-actor=buyer' } },
                  work,
                );
              const releaseInput = (order: {
                recordId: string;
                revision: number;
              }) => ({
                recordId: order.recordId,
                expectedRevision: order.revision,
                arguments: { [supplierReference]: 'Reviewed supplier terms' },
              });
              /** An order and line in `company`, with the buyer's pending request to release it. */
              const orderFixture = async (
                company: string,
                total: string,
                recordId: string = randomUUID(),
              ) => {
                const world = worldOver(
                  runtime,
                  'postgres',
                  url,
                  tenantSlug,
                  company,
                );
                const order = await world.create(
                  'purchase_order',
                  {
                    supplier_party_id: '71000000-0000-4000-8000-000000000001',
                    order_date: '2026-01-01T00:00:00.000Z',
                    expected_date: null,
                    currency: 'CAD',
                    notes: null,
                  },
                  {},
                  recordId,
                );
                const line = await world.create(
                  'purchase_order_line',
                  {
                    line_number: '1',
                    item_id: '71000000-0000-4000-8000-000000000011',
                    ordered_quantity: '1',
                    unit_price: total,
                  },
                  { order: order.recordId },
                );
                const approvalId = await asBuyer((view) =>
                  runtime.recordApprovals.submit(
                    view,
                    releaseMove,
                    releaseInput(order),
                    company,
                  ),
                );
                return { world, order, line, company, approvalId };
              };
              type Order = Awaited<ReturnType<typeof orderFixture>>;
              const staffEntry = new AuthenticatedRequestRuntimeEntryAdapter(
                staffRequestEntry(runtimePool, () => ({
                  tenantId,
                  environmentId,
                  digest: digest(b.erpHandle),
                  foreground: true,
                })),
                new PostgresRequestRuntimeViewService(runtimePool),
                policy,
              );
              /** The staff member decides through the worklist (the allowed path). */
              const approve = (approvalId: string) =>
                staffEntry.run({}, (view) =>
                  runtime.recordApprovals.decide(
                    view,
                    approvalId,
                    'APPROVED',
                    'Reviewed supplier terms',
                  ),
                );
              /** The staff member's decision reaches move_approval_decide directly (port ruling 2d). */
              const refuseWith = (
                view: Parameters<Parameters<typeof staffEntry.run>[1]>[0],
                target: Order,
                companyId: string = target.company,
              ) =>
                approvals.decide(
                  view,
                  trustedContextForRequestRuntimeView(view),
                  {
                    operationId: releaseMove,
                    recordId: target.order.recordId,
                    approvalId: target.approvalId,
                    decision: 'APPROVED',
                    reason: 'Reviewed supplier terms',
                    companyId,
                    // The exact reviewed input, so a decision that is let
                    // through is a real approval, not a stale one.
                    arguments: releaseInput(target.order).arguments,
                    expectedRevision: target.order.revision,
                  },
                );
              const refuse = (target: Order, companyId?: string) =>
                staffEntry.run({}, (view) =>
                  refuseWith(view, target, companyId),
                );
              const inWorklist = (approvalId: string) =>
                staffEntry.run({}, async (view) =>
                  (await runtime.recordApprovals.worklist(view)).some(
                    (row) => row.approvalId === approvalId,
                  ),
                );
              const approvalRow = async (approvalId: string) =>
                (
                  await pool.query<{
                    status: string;
                    decided_by: string | null;
                  }>(
                    `SELECT status, decided_by::text AS decided_by FROM platform.record_move_approvals
                      WHERE (tenant_id,environment_id,approval_id)=($1,$2,$3)`,
                    [tenantId, environmentId, approvalId],
                  )
                ).rows[0];
              /** The buyer releases the order, pinned to its company (the digested recordCompanyId). */
              const release = (target: Order) =>
                asBuyer(async (view) => {
                  const input = releaseInput(target.order);
                  const definition = parsePinnedOperationCatalog(
                    view.projections.operation.payload,
                  ).find((operation) => operation.operationId === releaseMove)!;
                  return runtime.operationGateway.invoke(
                    view,
                    {
                      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                      operationId: releaseMove,
                      input,
                      idempotencyKey: randomUUID(),
                      confirmationGrant:
                        definition.confirmation === 'humanRequired'
                          ? runtime.operationMediation.issueConfirmationGrant(
                              view,
                              releaseMove,
                              input,
                            )
                          : null,
                    },
                    runtime.operationMediation.issueInvocation(
                      view,
                      'UI',
                      target.company,
                    ),
                  );
                }).then(
                  (result) => `accepted:${String(result.outcome)}`,
                  (error: unknown) =>
                    String((error as { code?: unknown }).code ?? error),
                );
              const orderRows = async (recordId: string) =>
                (
                  await pool.query<{ legal_entity_id: string; row: unknown }>(
                    `SELECT legal_entity_id, to_jsonb(o) AS row FROM ${table('purchase_order')} o
                      WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)`,
                    [tenantId, environmentId, recordId],
                  )
                ).rows;
              const lineRow = async (line: { recordId: string }) =>
                (
                  await pool.query<{ row: unknown }>(
                    `SELECT to_jsonb(l) AS row FROM ${table('purchase_order_line')} l
                      WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)`,
                    [tenantId, environmentId, line.recordId],
                  )
                ).rows[0]?.row;

              await t.test(
                'staff cannot grant a role to themselves',
                async () => {
                  await assert.rejects(
                    review(grant(COMPANY, admin, owner.principal)),
                    authorityRefused,
                    'an owner granted authority to themselves',
                  );
                },
              );
              await t.test(
                'a review requires a stored company and an offered role version',
                async () => {
                  const unavailable = {
                    message: 'decision target unavailable',
                  };
                  await assert.rejects(
                    review(grant(randomUUID(), admin)),
                    unavailable,
                  );
                  await assert.rejects(
                    review(grant(COMPANY, randomUUID())),
                    unavailable,
                  );
                },
              );
              await t.test(
                'a grant refuses the unverified pointer generation',
                async () => {
                  const table =
                    'platform.release_activation_verification_receipts';
                  const rule =
                    'release_activation_verification_receipts_reject_update';
                  await pool.query(`ALTER TABLE ${table} DISABLE RULE ${rule}`);
                  try {
                    const changed = await pool.query<{
                      verification_receipt_id: string;
                    }>(
                      `UPDATE platform.release_activation_verification_receipts v
                         SET status='SUPERSEDED'
                         FROM platform.active_release_pointers p
                        WHERE (v.tenant_id,v.environment_id,v.pointer_id,v.activated_release_id,v.fence)=
                              (p.tenant_id,p.environment_id,p.pointer_id,p.release_id,p.fence)
                          AND (p.tenant_id,p.environment_id)=($1,$2) AND v.status='SWAPPED_VERIFIED'
                        RETURNING v.verification_receipt_id`,
                      [tenantId, environmentId],
                    );
                    try {
                      assert.equal(changed.rowCount, 1);
                      await assert.rejects(
                        review(grant(COMPANY, admin)),
                        { message: 'decision target unavailable' },
                        'an unverified release offered a staff grant',
                      );
                    } finally {
                      await pool.query(
                        `UPDATE platform.release_activation_verification_receipts
                            SET status='SWAPPED_VERIFIED'
                          WHERE verification_receipt_id=ANY($1::uuid[])`,
                        [
                          changed.rows.map(
                            (row) => row.verification_receipt_id,
                          ),
                        ],
                      );
                    }
                  } finally {
                    await pool.query(
                      `ALTER TABLE ${table} ENABLE RULE ${rule}`,
                    );
                  }
                },
              );
              const assignAdmin = grant(COMPANY, admin);
              const adminProof = await issue(assignAdmin);
              assert.equal(await permission(COMPANY), 'DENY');
              await assert.rejects(
                apply(grant(otherCompany, admin), adminProof),
                { message: 'decision proof scope changed' },
              );
              await apply(assignAdmin, adminProof);
              await apply(assignAdmin, adminProof);
              assert.equal(await permission(COMPANY), 'ALLOW');
              const {
                rows: [decisionTime],
              } = await pool.query<{ matches: boolean }>(
                `SELECT d.decided_at=m.granted_at AS matches
                 FROM platform.staff_decision_receipts d
                 JOIN platform.current_policy_memberships m USING (tenant_id,environment_id)
                 WHERE d.proof_id=$1 AND (m.principal_id,m.legal_entity_id,m.role_id)=($2,$3,$4)`,
                [adminProof, member.principal, COMPANY, admin],
              );
              assert.equal(decisionTime?.matches, true);
              await t.test(
                'each company decides its own order when purchase order IDs collide',
                async () => {
                  const orderId = randomUUID();
                  const orderA = await orderFixture(COMPANY, '1200', orderId);
                  const orderB = await orderFixture(
                    otherCompany,
                    '9000',
                    orderId,
                  );
                  assert.equal(
                    await approve(orderA.approvalId),
                    'decided',
                    'Company A could not decide its own order',
                  );
                  assert.equal(
                    (await approvalRow(orderB.approvalId))?.status,
                    'PENDING',
                    'Company A decided Company B order',
                  );
                  const crossed = await refuse(orderB);
                  assert.equal(
                    crossed,
                    'notDecidable',
                    `Company A decided Company B order (${crossed})`,
                  );
                  assert.equal(
                    (await approvalRow(orderB.approvalId))?.status,
                    'PENDING',
                  );
                  const otherOrder = await orderRows(orderId);
                  const otherBefore = otherOrder.find(
                    (row) => row.legal_entity_id === otherCompany,
                  )?.row;
                  const otherLine = await lineRow(orderB.line);
                  const released = await release(orderA);
                  assert.equal(
                    released,
                    'accepted:succeeded',
                    `the release of A did not move only A: ${released}`,
                  );
                  assert.deepEqual(
                    (await orderRows(orderId)).find(
                      (row) => row.legal_entity_id === otherCompany,
                    )?.row,
                    otherBefore,
                    `the release of A did not move only A: ${released}`,
                  );
                  assert.deepEqual(await lineRow(orderB.line), otherLine);
                  await decide(grant(otherCompany, admin));
                  try {
                    assert.equal(
                      await approve(orderB.approvalId),
                      'decided',
                      'an Admin granted in B could not decide B',
                    );
                  } finally {
                    await decide(revoke(otherCompany));
                  }
                },
              );
              await t.test(
                'approval refuses a company role revoked after authorization',
                async () => {
                  // (i) A view taken before the revoke decides nothing after it.
                  const stale = await orderFixture(COMPANY, '5000');
                  let revoked = false;
                  try {
                    const outcome = await staffEntry.run({}, async (view) => {
                      await decide(revoke(COMPANY));
                      revoked = true;
                      return refuseWith(view, stale);
                    });
                    assert.equal(
                      outcome,
                      'notDecidable',
                      `a revoked approver committed an approval (${outcome})`,
                    );
                    assert.deepEqual(await approvalRow(stale.approvalId), {
                      status: 'PENDING',
                      decided_by: null,
                    });
                  } finally {
                    if (revoked) await decide(assignAdmin);
                  }
                  // (ii) An uncommitted decision holds the policy epoch, so a
                  // revoke cannot overtake it.
                  const held = await orderFixture(COMPANY, '5100');
                  const blocker = await pool.connect();
                  const revoker = await pool.connect();
                  try {
                    await blocker.query('BEGIN');
                    await blocker.query(
                      `SELECT 1 FROM platform.record_move_approvals
                        WHERE (tenant_id,environment_id,approval_id)=($1,$2,$3) FOR UPDATE`,
                      [tenantId, environmentId, held.approvalId],
                    );
                    let settled = false;
                    const deciding = refuse(held).finally(() => {
                      settled = true;
                    });
                    for (let attempt = 0; attempt < 300; attempt += 1) {
                      // The decision itself waits on the approval row, after
                      // its policy hold (move_approval_decide).
                      const waiting = await pool.query<{ waiting: string }>(
                        `SELECT count(*) AS waiting FROM pg_stat_activity
                          WHERE wait_event_type = 'Lock' AND query LIKE '%move_approval_decide%'`,
                      );
                      if (Number(waiting.rows[0]?.waiting) > 0 || settled)
                        break;
                      await new Promise((resolve) => setTimeout(resolve, 100));
                    }
                    assert.equal(
                      settled,
                      false,
                      'the decision did not wait on its approval row',
                    );
                    let overtaken = 'acquired';
                    await revoker.query('BEGIN');
                    try {
                      await revoker.query(
                        `SELECT 1 FROM platform.current_policy_epochs
                          WHERE (tenant_id,environment_id)=($1,$2) FOR UPDATE NOWAIT`,
                        [tenantId, environmentId],
                      );
                    } catch (error) {
                      overtaken = String((error as { code?: unknown }).code);
                    } finally {
                      await revoker.query('ROLLBACK');
                    }
                    await blocker.query('ROLLBACK');
                    const decided = await deciding;
                    assert.equal(
                      overtaken,
                      '55P03',
                      `a revoke overtook an uncommitted decision (${overtaken})`,
                    );
                    assert.equal(
                      decided,
                      'decided',
                      `the held decision did not decide once released (${decided})`,
                    );
                  } finally {
                    await blocker.query('ROLLBACK').catch(() => undefined);
                    blocker.release();
                    revoker.release();
                  }
                  // (iii) A decision whose Admin is revoked no longer releases.
                  const replayed = await orderFixture(COMPANY, '5200');
                  assert.equal(await approve(replayed.approvalId), 'decided');
                  await decide(revoke(COMPANY));
                  try {
                    const outcome = await release(replayed);
                    assert.equal(
                      outcome,
                      'MODULE_MOVE_APPROVAL_REQUIRED',
                      `a revoked approver replayed an approval (${outcome})`,
                    );
                  } finally {
                    await decide(assignAdmin);
                  }
                },
              );
              await t.test(
                'a delayed revoke cannot remove a re-granted assignment of the same role',
                async () => {
                  const remove = revoke(COMPANY);
                  const delayed = await issue(remove);
                  await decide(remove);
                  await decide(assignAdmin);
                  try {
                    await assert.rejects(
                      apply(remove, delayed),
                      { message: 'reviewed decision changed' },
                      'a delayed proof removed a different assignment of the same role',
                    );
                    assert.equal(await permission(COMPANY), 'ALLOW');
                  } finally {
                    if ((await permission(COMPANY)) === 'DENY')
                      await decide(assignAdmin);
                  }
                },
              );
              await t.test(
                'a verified fence change invalidates an outstanding grant of an unchanged role',
                async () => {
                  const selection = grant(otherCompany, field);
                  const proof = await issue(selection);
                  const moveFence = (step: number) =>
                    pool.query(
                      `
                  WITH moved AS (
                    UPDATE platform.active_release_pointers SET fence=fence+$3
                    WHERE (tenant_id,environment_id)=($1,$2) RETURNING *
                  ), swapped AS (
                    UPDATE platform.release_activation_swap_receipts s SET fence=p.fence
                    FROM moved p WHERE (s.tenant_id,s.environment_id,s.pointer_id,s.activated_release_id,s.fence)=
                      (p.tenant_id,p.environment_id,p.pointer_id,p.release_id,p.fence-$3)
                    RETURNING s.activation_attempt_id,s.fence
                  )
                  UPDATE platform.release_activation_verification_receipts v SET fence=s.fence
                  FROM swapped s WHERE (v.tenant_id,v.environment_id,v.activation_attempt_id)=($1,$2,s.activation_attempt_id)
                `,
                      [tenantId, environmentId, step],
                    );
                  const tables = [
                    'release_activation_swap_receipts',
                    'release_activation_verification_receipts',
                  ];
                  for (const name of tables)
                    await pool.query(
                      `ALTER TABLE platform.${name} DISABLE RULE ${name}_reject_update`,
                    );
                  const pointerGuard = 'platform.active_release_pointers';
                  const exactSwap = 'active_release_pointer_exact_swap';
                  await pool.query(
                    `ALTER TABLE ${pointerGuard} DISABLE TRIGGER ${exactSwap}`,
                  );
                  try {
                    assert.equal((await moveFence(1)).rowCount, 1);
                    try {
                      assert.deepEqual(
                        await a.identity.companyRoleChoices(
                          otherCompany,
                          a.handle,
                        ),
                        roles,
                      );
                      await assert.rejects(
                        apply(selection, proof),
                        { message: 'reviewed decision changed' },
                        'a grant crossed the verified release fence',
                      );
                      assert.equal(
                        await permission(
                          otherCompany,
                          'northstar.runtime:permission.legal-entity-read-scope',
                        ),
                        'DENY',
                      );
                    } finally {
                      assert.equal((await moveFence(-1)).rowCount, 1);
                      if (
                        (await permission(
                          otherCompany,
                          'northstar.runtime:permission.legal-entity-read-scope',
                        )) === 'ALLOW'
                      )
                        await decide(revoke(otherCompany));
                    }
                  } finally {
                    await pool.query(
                      `ALTER TABLE ${pointerGuard} ENABLE TRIGGER ${exactSwap}`,
                    );
                    for (const name of tables)
                      await pool.query(
                        `ALTER TABLE platform.${name} ENABLE RULE ${name}_reject_update`,
                      );
                  }
                },
              );
              await t.test(
                'the delegated ceiling checks the same verified role the writer would use',
                async () => {
                  const selection = grant(COMPANY, field, owner.principal);
                  const proof = await issue(selection, b, member.principal);
                  const grantTable =
                    'platform.current_policy_permission_grants';
                  const changeCeiling = (revoked: boolean) =>
                    pool.query(
                      `UPDATE ${grantTable} SET revoked_at=CASE WHEN $4 THEN clock_timestamp() END
                     WHERE (tenant_id,environment_id,role_id,permission_id)=($1,$2,$3,
                       'northstar.runtime:permission.semantic-operation-boundary')`,
                      [tenantId, environmentId, admin, revoked],
                    );
                  await pool.query(
                    `ALTER TABLE ${grantTable} DISABLE TRIGGER staff_seal_role_grants`,
                  );
                  try {
                    assert.equal((await changeCeiling(true)).rowCount, 1);
                    const pendingLookup = await b.identity
                      .receipt(proof, b.handle)
                      .then(
                        () => null,
                        (error: unknown) => {
                          if (!(error instanceof Error)) throw error;
                          return error.message;
                        },
                      );
                    await assert.rejects(
                      apply(selection, proof),
                      authorityRefused,
                      'a delegated grant exceeded the live permission ceiling',
                    );
                    const receipt = (await b.identity.receipt(
                      proof,
                      b.handle,
                    )) as { refusal?: string; decidedAt: string | null };
                    assert.deepEqual(
                      { pendingLookup, refusal: receipt.refusal },
                      {
                        pendingLookup: authorityRefused.message,
                        refusal: 'role-ceiling-changed',
                      },
                    );
                    assert.equal(receipt.decidedAt, null);
                    await scoped(b.verifier, b.realm, async (client) =>
                      assert.equal(
                        (
                          await client.query(
                            'SELECT FROM platform.staff_pending_decisions($1,$2) WHERE proof_id=$3',
                            [tenantId, environmentId, proof],
                          )
                        ).rowCount,
                        0,
                      ),
                    );
                    await assert.rejects(
                      apply(selection, proof),
                      authorityRefused,
                    );
                    assert.deepEqual(
                      await b.identity.receipt(proof, b.handle),
                      receipt,
                    );
                  } finally {
                    await changeCeiling(false);
                    await pool.query(
                      `ALTER TABLE ${grantTable} ENABLE TRIGGER staff_seal_role_grants`,
                    );
                  }
                },
              );
              await t.test(
                'the verifier refuses an expired grant after waiting for the policy lock',
                async () => {
                  const selection = grant(otherCompany, field);
                  const proof = await issue(selection);
                  const clock = (
                    await pool.query<{ definition: string }>(
                      "SELECT pg_get_functiondef('platform.staff_observed_time()'::regprocedure) AS definition",
                    )
                  ).rows[0]!.definition;
                  const { last_value: floor } = (
                    await pool.query<{ last_value: string }>(
                      'SELECT last_value FROM north_star_internal.staff_clock_microseconds',
                    )
                  ).rows[0]!;
                  await pool.query(
                    'CREATE TABLE public.staff_company_test_clock (instant timestamptz)',
                  );
                  await pool.query(
                    `
                  INSERT INTO public.staff_company_test_clock
                  SELECT expires_at-interval '1 second' FROM platform.staff_decision_proofs WHERE proof_id=$1
                `,
                    [proof],
                  );
                  // Replace only the time source. Preserve the real locking schedule.
                  await pool.query(
                    clock.replace(
                      'clock_timestamp()',
                      '(SELECT instant FROM public.staff_company_test_clock)',
                    ),
                  );
                  const blocker = await pool.connect();
                  try {
                    await blocker.query('BEGIN');
                    const { pid } = (
                      await blocker.query<{ pid: number }>(
                        'SELECT pg_backend_pid() AS pid',
                      )
                    ).rows[0]!;
                    await blocker.query(
                      'SELECT 1 FROM platform.current_policy_epochs WHERE (tenant_id,environment_id)=($1,$2) FOR UPDATE',
                      [tenantId, environmentId],
                    );
                    const applying = assert.rejects(
                      apply(selection, proof),
                      { message: 'decision proof expired' },
                      'a grant committed after its proof expired while blocked',
                    );
                    // Attach immediately so fixture failures cannot leave a rejected promise unobserved.
                    void applying.catch(() => {});
                    try {
                      const timeout = performance.now() + 10_000;
                      for (;;) {
                        const { rows } = await pool.query<{ waiting: boolean }>(
                          `
                        SELECT EXISTS (SELECT FROM pg_stat_activity
                        WHERE usename='north_star_activation_verifier' AND $1=ANY(pg_blocking_pids(pid))) AS waiting
                      `,
                          [pid],
                        );
                        if (rows[0]!.waiting) break;
                        assert.ok(
                          performance.now() < timeout,
                          'verifier never waited for the policy lock',
                        );
                        await setImmediate();
                      }
                      await pool.query(
                        "UPDATE public.staff_company_test_clock SET instant=instant+interval '2 seconds'",
                      );
                    } finally {
                      await blocker.query('ROLLBACK');
                      await applying;
                    }
                    assert.equal(
                      (
                        await pool.query(
                          'SELECT FROM platform.staff_decision_receipts WHERE proof_id=$1',
                          [proof],
                        )
                      ).rowCount,
                      0,
                    );
                  } finally {
                    blocker.release();
                    await pool.query(clock);
                    await pool.query(
                      "SELECT setval('north_star_internal.staff_clock_microseconds',$1)",
                      [floor],
                    );
                    await pool.query(
                      'DROP TABLE public.staff_company_test_clock',
                    );
                    if (
                      (await permission(
                        otherCompany,
                        'northstar.runtime:permission.legal-entity-read-scope',
                      )) === 'ALLOW'
                    )
                      await decide(revoke(otherCompany));
                  }
                },
              );
              await t.test(
                'a competing staff assignment leaves a terminal review-required receipt',
                async () => {
                  const subject = { ...member, principal: randomUUID() };
                  await withDecisionAccount(
                    pool,
                    connection,
                    subject,
                    async () => {
                      const first = grant(COMPANY, field, subject.principal);
                      const second = grant(COMPANY, admin, subject.principal);
                      const firstProof = await issue(first);
                      const secondProof = await issue(
                        second,
                        b,
                        member.principal,
                      );
                      await apply(first, firstProof);
                      await assert.rejects(apply(second, secondProof), {
                        message: 'reviewed decision changed',
                      });
                      const receipt = (await b.identity.receipt(
                        secondProof,
                        b.handle,
                      )) as {
                        refusal?: string;
                        decidedAt: string | null;
                        expired: boolean;
                      };
                      assert.equal(receipt.decidedAt, null);
                      assert.equal(receipt.expired, false);
                      await scoped(b.verifier, b.realm, async (client) =>
                        assert.equal(
                          (
                            await client.query(
                              'SELECT FROM platform.staff_pending_decisions($1,$2) WHERE proof_id=$3',
                              [tenantId, environmentId, secondProof],
                            )
                          ).rowCount,
                          0,
                        ),
                      );
                      await assert.rejects(apply(second, secondProof), {
                        message: 'reviewed decision changed',
                      });
                      assert.deepEqual(
                        await b.identity.receipt(secondProof, b.handle),
                        receipt,
                      );
                      await apply(
                        second,
                        await issue(second, b, member.principal),
                      );
                      assert.equal(
                        receipt.refusal,
                        'review-required',
                        'a refused proof was left awaiting processing',
                      );
                    },
                  );
                },
              );
              await t.test(
                'a company membership never grants approval in another company',
                async () => {
                  assert.equal(
                    await permission(otherCompany),
                    'DENY',
                    'approval crossed the company boundary',
                  );
                  const foreign = await orderFixture(otherCompany, '700');
                  const crossed = await refuse(foreign);
                  assert.equal(
                    crossed,
                    'notDecidable',
                    `approval crossed the company boundary (${crossed})`,
                  );
                  assert.equal(
                    await inWorklist(foreign.approvalId),
                    false,
                    'approval crossed the company boundary (worklist)',
                  );
                  const unknown = await refuse(foreign, 'not-a-company').then(
                    (outcome) => outcome,
                    (error: unknown) =>
                      String((error as { code?: unknown }).code ?? error),
                  );
                  // A malformed company is refused before any decision: the
                  // database refuses the cast (22P02) and nothing is written.
                  assert.equal(
                    unknown,
                    '22P02',
                    `a malformed company reached the decision (${unknown})`,
                  );
                  assert.deepEqual(await approvalRow(foreign.approvalId), {
                    status: 'PENDING',
                    decided_by: null,
                  });
                },
              );
              await t.test(
                'the assigned role version cannot be widened in place',
                async () => {
                  await assert.rejects(
                    pool.query(
                      `INSERT INTO platform.current_policy_permission_grants
              (tenant_id,environment_id,role_id,permission_id,resource_id)
              VALUES ($1,$2,$3,'northstar.test:permission.unreviewed','northstar.test:entity.unreviewed')`,
                      [tenantId, environmentId, admin],
                    ),
                    { message: 'staff role version is immutable' },
                    'the assigned role changed without a new version',
                  );
                },
              );

              await decide(grant(otherCompany, field));
              assert.equal(
                await permission(
                  otherCompany,
                  'northstar.runtime:permission.legal-entity-read-scope',
                ),
                'ALLOW',
              );
              assert.equal(await permission(COMPANY), 'ALLOW');
              await decide(revoke(COMPANY));
              assert.equal(
                await permission(
                  COMPANY,
                  'northstar.runtime:permission.legal-entity-read-scope',
                ),
                'DENY',
              );
              assert.equal(
                await permission(
                  otherCompany,
                  'northstar.runtime:permission.legal-entity-read-scope',
                ),
                'ALLOW',
              );
              await t.test(
                'Mechanic/Driver cannot approve a purchase order',
                async () => {
                  const pending = await orderFixture(otherCompany, '800');
                  const outcome = await refuse(pending);
                  assert.equal(
                    outcome,
                    'notDecidable',
                    `the field role could approve a purchase order (${outcome})`,
                  );
                  assert.equal(
                    await inWorklist(pending.approvalId),
                    false,
                    'the field role could approve a purchase order (worklist)',
                  );
                  for (const permissionId of [releaseApprove, lineApprove])
                    assert.equal(
                      await permission(otherCompany, permissionId),
                      'DENY',
                      'the field role could approve a purchase order',
                    );
                },
              );
              await t.test(
                'Mechanic/Driver cannot manage staff in their company',
                async () => {
                  await assert.rejects(
                    b.identity.review(
                      grant(otherCompany, field, owner.principal),
                      b.handle,
                    ),
                    authorityRefused,
                    'the field role could manage staff',
                  );
                },
              );
              await decide(revoke(otherCompany));
              assert.equal(
                await permission(
                  otherCompany,
                  'northstar.runtime:permission.legal-entity-read-scope',
                ),
                'DENY',
              );
              await decide(grant(otherCompany, field));
              assert.equal(
                await permission(
                  otherCompany,
                  'northstar.runtime:permission.legal-entity-read-scope',
                ),
                'ALLOW',
              );

              for (const role of [
                'north_star_runtime',
                'north_star_workflow_worker',
              ]) {
                await t.test(
                  role + ' cannot write staff authority directly',
                  async () => {
                    const login = new pg.Client({ ...connection, user: role });
                    await login.connect();
                    try {
                      for (const [table, insert] of [
                        [
                          'roles',
                          "(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,gen_random_uuid(),'unreviewed')",
                        ],
                        [
                          'permission_grants',
                          "(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,'northstar.test:permission.unreviewed','northstar.test:entity.unreviewed')",
                        ],
                        [
                          'memberships',
                          '(tenant_id,environment_id,role_id,principal_id,membership_id) VALUES($1,$2,$3,gen_random_uuid(),gen_random_uuid())',
                        ],
                      ]) {
                        await assert.rejects(
                          login.query(
                            'INSERT INTO platform.current_policy_' +
                              table +
                              ' ' +
                              insert,
                            table === 'roles'
                              ? [tenantId, environmentId]
                              : [tenantId, environmentId, admin],
                          ),
                          { code: '42501' },
                          role + ' wrote current policy ' + table,
                        );
                      }
                    } finally {
                      await login.end();
                    }
                  },
                );
              }

              await t.test(
                'the gateway refuses a call omitted from the run definition',
                async () => {
                  const gateway = new PostgresWorkflowGateway(runtimePool, []);
                  const actor = runtime.identity.principalId;
                  const approver = await runtime.entry.run(
                    { headers: { cookie: 'northstar-demo-actor=manager' } },
                    (view) => view.principalId,
                  );
                  const view = await gateway.loadView({
                    tenantId,
                    environmentId,
                    principalId: actor,
                  });
                  const id = `${NS}:operation.purchase_order_line_create`;
                  const { order } = await orderFixture(COMPANY, '1200');
                  const orderId = order.recordId;
                  const orderType = `${NS}:entity.purchase_order`;
                  const operation = parsePinnedOperationCatalog(
                    view.projections.operation.payload,
                  ).find((op) => op.operationId === id)!;
                  assert.ok(operation.inputContract);
                  const unattended = {
                    [id]: {
                      releaseRoot: view.release.contentHash,
                      operationDigest: sha256(canonicalize(operation)),
                      inputContractDigest: sha256(
                        canonicalize(operation.inputContract),
                      ),
                      reachableWriteEntities: [
                        `${NS}:entity.purchase_order_line`,
                      ],
                      tierBIntersections: [],
                    },
                  };
                  const grants = { queries: [], operations: [] };
                  const call = {
                    kind: 'operation',
                    id,
                    input: {
                      recordId: randomUUID(),
                      legalEntityId: COMPANY,
                      relations: {
                        [`${NS}:relation.purchase_order_line_order`]: orderId,
                      },
                      values: {
                        [`${NS}:field.purchase_order_line_line_number`]: '2',
                        [`${NS}:field.purchase_order_line_item_id`]:
                          '71000000-0000-4000-8000-000000000011',
                        [`${NS}:field.purchase_order_line_ordered_quantity`]:
                          '1',
                        [`${NS}:field.purchase_order_line_unit_price`]: '200',
                      },
                    },
                  } as const;
                  const { pin, key } = await scoped(pool, a.realm, (client) =>
                    stageOrderWorkflow(client, {
                      tenantId,
                      environmentId,
                      actor,
                      approver,
                      orderId,
                      orderType,
                      pointerId: view.pointer.pointerId,
                      releaseId: view.release.releaseId,
                      root: view.release.contentHash,
                      fence: String(view.pointer.fence),
                      grants,
                      unattended,
                      call,
                    }),
                  );
                  const orderColumn = stored.relations.find(
                    (relation) =>
                      relation.relationId ===
                      `${NS}:relation.purchase_order_line_order`,
                  )!.relationColumn.physicalName;
                  const lines = async () =>
                    (
                      await pool.query(
                        `SELECT * FROM ${table('purchase_order_line')}
                     WHERE (tenant_id,environment_id,legal_entity_id,${quoteReceiptIdentifier(orderColumn)})=($1,$2,$3,$4)
                     ORDER BY record_id`,
                        [tenantId, environmentId, COMPANY, orderId],
                      )
                    ).rows;
                  const before = await lines();
                  assert.equal(before.length, 1);
                  await assert.rejects(
                    gateway.dispatch(pin, call, key),
                    { message: 'definition-grant-refused' },
                    'a call bypassed the workflow definition grants',
                  );
                  assert.deepEqual(
                    await lines(),
                    before,
                    'the refused call changed the $1,200 purchase order',
                  );

                  // Hold the run, effect, trigger and live policy fixed. Allowing
                  // this definition grant alone must make the same call run.
                  await gateway.dispatch(
                    { ...pin, grants: { queries: [], operations: [id] } },
                    call,
                    key,
                  );
                  assert.equal((await lines()).length, 2);
                },
              );
            });
          });
        } finally {
          await Promise.all([seeded.close(), runtimePool.end()]);
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

type WorkflowPin = Parameters<PostgresWorkflowGateway['dispatch']>[0];
async function stageOrderWorkflow(
  client: pg.PoolClient,
  fixture: {
    tenantId: string;
    environmentId: string;
    actor: string;
    approver: string;
    orderId: string;
    orderType: string;
    pointerId: string;
    releaseId: string;
    root: string;
    fence: string;
    grants: WorkflowPin['grants'];
    unattended: WorkflowPin['unattended_operations'];
    call: Parameters<PostgresWorkflowGateway['dispatch']>[1];
  },
) {
  const {
    tenantId,
    environmentId,
    actor,
    approver,
    orderId,
    orderType,
    pointerId,
    releaseId,
    root,
    fence,
    grants,
    unattended,
    call,
  } = fixture;
  const scope = [tenantId, environmentId];
  const workflow = 'purchase-order-definition-grant';
  const { rows: events } = await client.query<{
    outbox_id: string;
    domain_event_id: string;
    event_type: string;
  }>(
    `SELECT e.outbox_id,e.domain_event_id,e.event_type FROM platform.trust_domain_events e
     JOIN platform.trust_business_change_documents d USING (tenant_id,environment_id,change_document_id)
     WHERE (d.tenant_id,d.environment_id,d.record_id,d.record_type)=($1,$2,$3,$4)
     ORDER BY e.occurred_at LIMIT 1`,
    [...scope, orderId, orderType],
  );
  const event = events[0];
  assert.ok(event);
  const body = Buffer.from('{"body":"","fixtures":[]}');
  await client.query(
    'INSERT INTO platform.workflow_body_blobs VALUES($1,$2,$3,$4)',
    [...scope, sha256(body), body],
  );
  const executable = Buffer.from('fixture');
  const definition = (
    await client.query<{ digest: string }>(
      `INSERT INTO platform.workflow_definitions AS d
      (tenant_id,environment_id,release_id,workflow_id,event_type,body_digest,executable,
       executable_digest,sdk_digest,engine_build,host_version,sdk_version,automation_principal_id,authored_by,grants)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$8,'fixture','fixture','fixture',$9,$10,$11)
     RETURNING platform.workflow_definition_digest(d) AS digest`,
      [
        ...scope,
        releaseId,
        workflow,
        event.event_type,
        sha256(body),
        executable,
        sha256(executable),
        actor,
        approver,
        grants,
      ],
    )
  ).rows[0]!;
  const {
    rows: [snapshot],
  } = await client.query<{ approver_grants: WorkflowPin['approver_grants'] }>(
    `INSERT INTO platform.workflow_activation_watermarks
       (tenant_id,environment_id,pointer_id,fence,release_id,release_root,activation_attempt_id,
        approver_id,approver_grants,definition_bindings,verified_approval_binding)
     SELECT $1,$2,$3,$4,$5,$6,v.activation_attempt_id,$7,(
       SELECT jsonb_agg(jsonb_build_array(g.permission_id,g.resource_id,m.legal_entity_id,m.role_id))
       FROM platform.current_policy_memberships m
       JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
       JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
       WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$7)
         AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
     ),$8,true FROM platform.release_activation_verification_receipts v
     WHERE (v.tenant_id,v.environment_id,v.pointer_id,v.fence,v.activated_release_id)=($1,$2,$3,$4,$5)
       AND v.status='SWAPPED_VERIFIED'
     RETURNING approver_grants`,
    [
      ...scope,
      pointerId,
      fence,
      releaseId,
      root,
      approver,
      {
        [workflow]: {
          digest: definition.digest,
          eventType: event.event_type,
          unattendedOperations: unattended,
        },
      },
    ],
  );
  assert.ok(snapshot);
  await client.query(
    `INSERT INTO platform.workflow_event_occurrences(tenant_id,environment_id,outbox_id,pointer_id,fence,disposition)
     VALUES($1,$2,$3,$4,$5,'CLAIMED')`,
    [...scope, event.outbox_id, pointerId, fence],
  );
  const instance = randomUUID(),
    run = randomUUID(),
    key = workflowEffectId(instance, 0);
  await client.query(
    `INSERT INTO platform.workflow_instances
      (tenant_id,environment_id,instance_id,outbox_id,event_id,workflow_id,legal_entity_id,receipt_id,trigger_principal_id)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      ...scope,
      instance,
      event.outbox_id,
      event.domain_event_id,
      workflow,
      COMPANY,
      orderId,
      approver,
    ],
  );
  await client.query(
    `INSERT INTO platform.workflow_runs
      (tenant_id,environment_id,run_id,instance_id,workflow_id,pointer_id,release_id,release_root,initial_fence,execution_fence)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$9)`,
    [...scope, run, instance, workflow, pointerId, releaseId, root, fence],
  );
  await client.query(
    `WITH request AS (
       INSERT INTO platform.workflow_journal(tenant_id,environment_id,run_id,cursor,kind,canonical_bytes)
       VALUES($1,$2,$3,0,'REQUEST',$4) RETURNING journal_id
     )
     INSERT INTO platform.workflow_effect_outbox
       (tenant_id,environment_id,run_id,cursor,request_journal_id,idempotency_key)
     SELECT $1,$2,$3,0,journal_id,$5 FROM request`,
    [...scope, run, Buffer.from(canonicalize(call)), key],
  );
  const pin: WorkflowPin = {
    tenant_id: tenantId,
    environment_id: environmentId,
    automation_principal_id: actor,
    approver_id: approver,
    release_id: releaseId,
    release_root: root,
    pointer_id: pointerId,
    run_id: run,
    instance_id: instance,
    initial_fence: fence,
    execution_fence: fence,
    grants,
    unattended_operations: unattended,
    approver_grants: snapshot.approver_grants,
    trigger_principal_id: approver,
    legal_entity_id: COMPANY,
    trigger_record_id: orderId,
    event_id: event.domain_event_id,
    record_type: orderType,
    kind: 'created',
    from_state: null,
    to_state: null,
    fact_id: null,
    subject_id: null,
  };
  return { pin, key };
}
