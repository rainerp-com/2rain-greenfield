// postgres-suite: postgres-24 (estimate 170 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import {
  readCompiledApplication,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { applyStaffDecision } from '../../apps/api/src/staff-decisions.js';
import { scoped } from '../../apps/api/src/staff-identity.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import { PostgresWorkflowGateway } from '../../packages/postgres-provider/src/workflow-gateway.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  authorizeCurrentPolicy,
} from '../../packages/runtime/src/request-runtime-view.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { withDecisionAccount } from '../helpers/staff-decision-checks.js';
import { relationInstallBase } from '../helpers/composed-application-suite.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const moneyApproval = {
  action: 'transition',
  permissionId: 'northstar.app:permission.purchase_order_approve',
  resourceId: 'northstar.app:entity.purchase_order_approval',
} as const;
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
        const seeded = await startComposedApplication({
          compiledApplication: relationInstallBase(
            await readCompiledApplication(),
          ),
          databaseUrl: url,
          tenantSlug,
          port: 0,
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
          await worldOver(runtime, 'postgres').invoke('legal_entity_create', {
            recordId: otherCompany,
            values: {
              'northstar.app:field.legal_entity_code': 'FIELD-B',
              'northstar.app:field.legal_entity_name': 'Second branch',
              'northstar.app:field.legal_entity_is_default': false,
              'northstar.app:field.legal_entity_status':
                'northstar.app:option.legal_entity_status_active',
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
              const revoke = (company: string) => ({
                kind: 'revoke',
                outcome: 'revoke',
                company,
                targets: [member.principal],
              });
              type Selection = ReturnType<typeof grant>;
              const review = (selection: Selection) =>
                a.identity.review(selection, a.handle);
              const issue = async (selection: Selection) => {
                const { digest: binding } = await review(selection);
                return scoped(
                  a.identity.pool,
                  a.realm,
                  async (client) =>
                    (
                      await client.query<{ proof: MintedUuid }>(
                        `SELECT platform.staff_issue_decision($1,$2,$3,$4,$5,$6,$7,$8,
                  clock_timestamp()+interval '5 minutes',$9) AS proof`,
                        [
                          tenantId,
                          environmentId,
                          digest(a.handle),
                          owner.principal,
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
              const policy = new PostgresCurrentPolicyGateway(runtimePool, [
                moneyApproval,
              ]);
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
                permissionId = moneyApproval.permissionId as string,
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
              await t.test(
                'a company membership never grants approval in another company',
                async () => {
                  assert.equal(
                    await permission(otherCompany),
                    'DENY',
                    'approval crossed the company boundary',
                  );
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
                  assert.equal(
                    await permission(otherCompany),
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
                  const pin = {
                    tenant_id: tenantId,
                    environment_id: environmentId,
                    automation_principal_id: member.principal,
                    approver_id: owner.principal,
                    release_id: runtime.activeReleaseId,
                    release_root: runtime.releaseRoot,
                    grants: { queries: [], operations: [] },
                    run_id: randomUUID(),
                    instance_id: randomUUID(),
                    pointer_id: randomUUID(),
                    initial_fence: '1',
                    execution_fence: '1',
                    unattended_operations: {},
                    approver_grants: [],
                    trigger_principal_id: owner.principal,
                    legal_entity_id: COMPANY,
                    trigger_record_id: randomUUID(),
                    event_id: randomUUID(),
                    record_type: null,
                    kind: null,
                    from_state: null,
                    to_state: null,
                    fact_id: null,
                    subject_id: null,
                  } satisfies Parameters<typeof gateway.dispatch>[0];
                  for (const kind of ['query', 'operation'] as const) {
                    await assert.rejects(
                      gateway.dispatch(
                        pin,
                        { kind, id: 'ungranted', input: {} },
                        'test',
                      ),
                      { message: 'definition-grant-refused' },
                      'a call bypassed the workflow definition grants',
                    );
                  }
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
