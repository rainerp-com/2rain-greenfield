// postgres-suite: postgres-73 (estimate 150 s)
/**
 * AI-EMPLOYEE-S1 (docs/design-notes/AI-EMPLOYEE.md §14 S1): an AI employee is
 * a principal of its own that acts across operations for the person who asks.
 * One seeded world. The owner is the demo manager (it holds the manage
 * permission); the asking person is the demo buyer.
 *
 * Claims proved here, each with a control in
 * test/evidence/AI-EMPLOYEE-S1.expected-red.json:
 * - every AI write is attributed AGENT, with the person as initiating human
 *   and delegator and the issuance as delegation, and the approving human is
 *   the person only when they said yes;
 * - the owner's settings decide whether a plan asks (seeded default: create
 *   and update run, money-moving asks);
 * - the AI cannot write its own settings or role, even holding the manager's
 *   role, nor any policy row;
 * - the off switch stops issuance and refuses the next write in SQL;
 * - another tenant cannot see or act through the account;
 * - the AI holds its role intersected with the person's grants.
 */
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import {
  OperationsAgentSession,
  type ConfirmationSettings,
} from '../../packages/operations-agent/src/index.js';
import {
  AI_APPROVED_BY_PERSON_ARGUMENT,
  type AiEmployeeSession,
} from '../../packages/postgres-provider/src/ai-employees.js';
import {
  BUSINESS_CALENDAR,
  COMPANY,
  withAgentWorlds,
  type AgentWorld,
} from '../agent/agent-world.js';
import { f, ids, NAMES, op, rel } from '../agent/arrange.js';

const BUYER = { headers: { cookie: 'northstar-demo-actor=buyer' } };
const OWNER = { headers: { cookie: 'northstar-demo-actor=manager' } };

interface TrustRow {
  action_id: string;
  channel: string;
  outcome: string;
  execution_principal_kind: string;
  execution_principal_id: string;
  initiating_human_id: string | null;
  approving_human_id: string | null;
  delegation_id: string | null;
  delegating_principal_kind: string | null;
  delegating_principal_id: string | null;
}

function aiSession(
  world: AgentWorld,
  employee: AiEmployeeSession,
  asked: string[],
) {
  return new OperationsAgentSession({
    immediateEdits: firstPartyImmediateEdits(),
    runtime: { ...world.runtime, entry: employee.entry },
    personHeaders: { cookie: 'northstar-demo-actor=buyer' },
    companyId: COMPANY,
    businessCalendar: BUSINESS_CALENDAR,
    aiEmployee: {
      confirmation: async () =>
        (await employee.settings()).settings
          .confirmation as ConfirmationSettings,
      approvedArgument: AI_APPROVED_BY_PERSON_ARGUMENT,
    },
    approve: (plan) => {
      asked.push(plan.planId);
      return Promise.resolve(true);
    },
  });
}

async function lookUp(agent: OperationsAgentSession): Promise<void> {
  for (const [entity, name] of [
    ['party', NAMES.cascade],
    ['item', NAMES.notebook],
  ] as const) {
    const found = await agent.call('erp_discover', {
      mode: 'resolve',
      canonicalIds: [entity],
      search: name,
    });
    assert.equal(found.isError, false, JSON.stringify(found.content));
    assert.match(
      JSON.stringify(found.content),
      new RegExp(name, 'u'),
      JSON.stringify(found.content),
    );
  }
}

function orderIntents() {
  const { cascade, notebook } = ids();
  return [
    {
      operationId: op('purchase_order_create'),
      values: {
        [f('purchase_order_supplier_party_id')]: cascade,
        [f('purchase_order_order_date')]: new Date().toISOString(),
        [f('purchase_order_currency')]: 'CAD',
      },
    },
    {
      operationId: op('purchase_order_line_create'),
      values: {
        [f('purchase_order_line_line_number')]: '1',
        [f('purchase_order_line_item_id')]: notebook,
        [f('purchase_order_line_ordered_quantity')]: '1',
        [f('purchase_order_line_unit_price')]: '1',
      },
      relations: { [rel('purchase_order_line_order')]: { fromStep: 1 } },
    },
  ];
}

/** Runs SQL as the runtime role in a trusted context naming `principal`. */
async function asPrincipal<T>(
  admin: pg.Pool,
  scope: { tenantId: string; environmentId: string },
  principal: string,
  sql: string,
  values: unknown[] = [],
): Promise<T[]> {
  const client = await admin.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE north_star_runtime');
    await client.query(
      `SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
              set_config('north_star.principal_id',$3,true), set_config('north_star.request_id',$4,true)`,
      [scope.tenantId, scope.environmentId, principal, randomUUID()],
    );
    const result = await client.query(sql, values);
    await client.query('COMMIT');
    return result.rows as T[];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/** Runs `sql` under a savepoint, so a refusal leaves the transaction usable. */
async function underSavepoint(
  client: pg.PoolClient,
  sql: string,
  values: unknown[] = [],
): Promise<pg.QueryResult> {
  await client.query('SAVEPOINT attempt');
  try {
    const result = await client.query(sql, values);
    await client.query('RELEASE SAVEPOINT attempt');
    return result;
  } catch (error) {
    await client.query('ROLLBACK TO SAVEPOINT attempt');
    throw error;
  }
}

/** Runs `work` in a transaction on its own connection, always rolled back. */
async function rolledBack<T>(
  admin: pg.Pool,
  work: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await admin.connect();
  try {
    await client.query('BEGIN');
    return await work(client);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}

/** A copy of one of the AI's SUCCEEDED trust rows, with `changes` applied. */
const CLONE_TRUST_ROW = `INSERT INTO platform.trust_action_invocations
  SELECT (jsonb_populate_record(NULL::platform.trust_action_invocations,
    to_jsonb(i) || jsonb_build_object('invocation_id', gen_random_uuid()) || $2::jsonb)).*
    FROM platform.trust_action_invocations i
   WHERE execution_principal_id = $1 AND outcome = 'SUCCEEDED' LIMIT 1`;

test('AI-EMPLOYEE-S1: an AI employee acts across operations, attributed, under the owner settings, with an off switch', async (t) => {
  await withAgentWorlds('ai-employee', async (worlds) => {
    const world = await worlds.fresh('ai-employee');
    const admin = new pg.Pool({ connectionString: world.databaseUrl });
    try {
      const scope = world.runtime.identity;
      const buyer = scope.principalId;
      const ai = world.runtime.aiEmployees;
      const rae = await ai.create(OWNER, 'Rae');
      await ai.assignRole(OWNER, rae, 'local-demo-full-release', null);
      const trustRows = () =>
        admin
          .query<TrustRow>(
            `SELECT action_id, channel, outcome, execution_principal_kind, execution_principal_id,
                    initiating_human_id, approving_human_id, delegation_id,
                    delegating_principal_kind, delegating_principal_id
               FROM platform.trust_action_invocations
              WHERE execution_principal_id = $1 ORDER BY recorded_at`,
            [rae],
          )
          .then((result) => result.rows);

      await t.test(
        'S1 attribution: a plan the setting runs is written as AGENT Rae for the buyer, and a yes names the buyer as approver',
        async () => {
          const employee = await ai.open(BUYER, rae, COMPANY);
          const asked: string[] = [];
          const agent = aiSession(world, employee, asked);
          await lookUp(agent);
          const plan = await agent.call('erp_plan', {
            intents: orderIntents(),
          });
          assert.equal(plan.isError, false, JSON.stringify(plan.content));
          const planId = (plan.content as { planId: string }).planId;
          assert.equal(typeof planId, 'string', JSON.stringify(plan.content));
          assert.deepEqual(asked, [], 'create and update must run unasked');
          assert.equal(agent.approvals[0]?.by, 'setting');
          assert.equal(agent.approvals[0]?.confirmationClass, 'createUpdate');
          const run = await agent.call('erp_execute', {
            planId,
            executionIdempotencyKey: randomUUID(),
          });
          assert.equal(run.isError, false, JSON.stringify(run.content));
          const written = (await trustRows()).filter(
            (row) => row.outcome === 'SUCCEEDED',
          );
          assert.equal(written.length, 2, JSON.stringify(written));
          for (const row of written)
            assert.deepEqual(
              {
                kind: row.execution_principal_kind,
                channel: row.channel,
                initiating: row.initiating_human_id,
                approving: row.approving_human_id,
                delegation: row.delegation_id,
                delegator: [
                  row.delegating_principal_kind,
                  row.delegating_principal_id,
                ],
              },
              {
                kind: 'AGENT',
                channel: 'AGENT',
                initiating: buyer,
                approving: null,
                delegation: employee.issuanceId,
                delegator: ['HUMAN', buyer],
              },
              'an AI write must be attributed to the AI account',
            );
          // A plan the person approves records them as approving human.
          await ai.setSettings(OWNER, rae, 'recommended');
          const again = await agent.call('erp_plan', {
            intents: orderIntents(),
          });
          assert.equal(again.isError, false, JSON.stringify(again.content));
          // Recommended keeps create/update running; switch it to ask.
          const settings = (await ai.settings(OWNER, rae)).settings;
          await ai.setSettings(OWNER, rae, {
            ...settings,
            confirmation: { ...settings.confirmation, createUpdate: 'ask' },
          });
          const askPlan = await agent.call('erp_plan', {
            intents: orderIntents(),
          });
          const askId = (askPlan.content as { planId: string }).planId;
          assert.deepEqual(asked, [askId], 'the ask setting must ask');
          const yes = await agent.call('erp_execute', {
            planId: askId,
            executionIdempotencyKey: randomUUID(),
          });
          assert.equal(yes.isError, false, JSON.stringify(yes.content));
          const approved = (await trustRows()).filter(
            (row) => row.outcome === 'SUCCEEDED' && row.approving_human_id,
          );
          assert.equal(approved.length, 2);
          assert.ok(approved.every((row) => row.approving_human_id === buyer));
          await ai.setSettings(OWNER, rae, 'default');
        },
      );

      await t.test(
        'S1 attribution in SQL: an AGENT row that does not name the issuance person is refused',
        async () => {
          const [row] = await trustRows();
          assert.ok(row);
          await assert.rejects(
            admin.query(
              `INSERT INTO platform.trust_action_invocations
               SELECT (jsonb_populate_record(NULL::platform.trust_action_invocations,
                 to_jsonb(i) || jsonb_build_object('invocation_id', gen_random_uuid(),
                   'initiating_human_id', gen_random_uuid()))).*
                 FROM platform.trust_action_invocations i
                WHERE execution_principal_id = $1 AND outcome = 'SUCCEEDED' LIMIT 1`,
              [rae],
            ),
            /ai_employee\.attribution/u,
            'an AGENT row naming another person was accepted',
          );
          await assert.rejects(
            admin.query(
              `INSERT INTO platform.trust_action_invocations
               SELECT (jsonb_populate_record(NULL::platform.trust_action_invocations,
                 to_jsonb(i) || jsonb_build_object('invocation_id', gen_random_uuid(),
                   'execution_principal_kind', 'HUMAN', 'delegation_id', NULL,
                   'delegating_principal_kind', NULL, 'delegating_principal_id', NULL,
                   'delegated_to_principal_kind', NULL, 'delegated_to_principal_id', NULL))).*
                 FROM platform.trust_action_invocations i
                WHERE execution_principal_id = $1 AND outcome = 'SUCCEEDED' LIMIT 1`,
              [rae],
            ),
            /ai_employee\.attribution/u,
            'an AI employee was recorded as a person',
          );
          // The business change document carries its own principal columns.
          const documents = await admin.query(
            'SELECT 1 FROM platform.trust_business_change_documents WHERE execution_principal_id = $1',
            [rae],
          );
          assert.ok(documents.rowCount, 'the AI wrote no change document');
          await assert.rejects(
            admin.query(
              `INSERT INTO platform.trust_business_change_documents
               SELECT (jsonb_populate_record(NULL::platform.trust_business_change_documents,
                 to_jsonb(d) || jsonb_build_object('change_document_id', gen_random_uuid(),
                   'invocation_id', gen_random_uuid(),
                   'execution_principal_kind', 'HUMAN', 'delegation_id', NULL,
                   'delegating_principal_kind', NULL, 'delegating_principal_id', NULL,
                   'delegated_to_principal_kind', NULL, 'delegated_to_principal_id', NULL))).*
                 FROM platform.trust_business_change_documents d
                WHERE execution_principal_id = $1 LIMIT 1`,
              [rae],
            ),
            /ai_employee\.attribution/u,
            'an AI employee was recorded as a person on a change document',
          );
        },
      );

      await t.test(
        'S1 intersection: Rae with the manager role still holds only what the buyer holds',
        async () => {
          await ai.assignRole(OWNER, rae, 'local-demo-manager', null);
          const employee = await ai.open(BUYER, rae, COMPANY);
          // Rae holds only the manager role; the buyer's own role loses the
          // order-create permission for this test. Rae must lose it too.
          await ai.revokeRole(OWNER, rae, 'local-demo-full-release', null);
          const narrowed = await admin.query<{ permission_id: string }>(
            `UPDATE platform.current_policy_permission_grants g SET revoked_at = clock_timestamp()
               FROM platform.current_policy_roles r
              WHERE (r.tenant_id, r.environment_id, r.role_id) = (g.tenant_id, g.environment_id, g.role_id)
                AND r.role_key = 'local-demo-full-release' AND g.revoked_at IS NULL
                AND g.permission_id = $1
             RETURNING g.permission_id`,
            ['northstar.app:permission.purchase_order_create'],
          );
          assert.equal(narrowed.rowCount, 1);
          try {
            const [creatable, lines] = await employee.entry.run(
              BUYER,
              async (view) => {
                const gateway = world.runtime.operationGateway;
                return Promise.all([
                  gateway.previewTaskEligibility(
                    view,
                    [op('purchase_order_create')],
                    COMPANY,
                  ),
                  gateway.previewTaskEligibility(
                    view,
                    [op('purchase_order_line_create')],
                    COMPANY,
                  ),
                ]);
              },
            );
            assert.equal(lines, 'eligible', 'both still hold line create');
            assert.equal(
              creatable,
              'ineligible',
              'the AI held a permission the asking person lacks',
            );
          } finally {
            await admin.query(
              `UPDATE platform.current_policy_permission_grants g SET revoked_at = NULL
                 FROM platform.current_policy_roles r
                WHERE (r.tenant_id, r.environment_id, r.role_id) = (g.tenant_id, g.environment_id, g.role_id)
                  AND r.role_key = 'local-demo-full-release' AND g.permission_id = $1`,
              ['northstar.app:permission.purchase_order_create'],
            );
            await ai.assignRole(OWNER, rae, 'local-demo-full-release', null);
          }
          await ai.revokeRole(OWNER, rae, 'local-demo-manager', null);
        },
      );

      await t.test(
        'S1 own power: the AI cannot write its own settings or role, even holding the manager role, nor any policy row',
        async () => {
          await ai.assignRole(OWNER, rae, 'local-demo-manager', null);
          try {
            // The environment default governs every AI employee without a
            // row of its own.
            await assert.rejects(
              asPrincipal(
                admin,
                scope,
                rae,
                'SELECT platform.ai_settings_set(NULL, platform.ai_settings_recommended())',
              ),
              /ai_employee\.ownerOnly/u,
              'the AI wrote the settings that govern it',
            );
            await assert.rejects(
              asPrincipal(
                admin,
                scope,
                rae,
                'SELECT platform.ai_settings_set($1, platform.ai_settings_seeded_default())',
                [rae],
              ),
              /ai_employee\.ownerOnly/u,
              'the AI wrote its own settings',
            );
            await assert.rejects(
              asPrincipal(
                admin,
                scope,
                rae,
                "SELECT platform.ai_employee_assign_role($1, 'local-demo-manager', NULL)",
                [rae],
              ),
              /ai_employee\.ownerOnly/u,
              'the AI assigned its own role',
            );
            await assert.rejects(
              asPrincipal(
                admin,
                scope,
                rae,
                `SELECT platform.ai_employee_set_state($1, 'resume')`,
                [rae],
              ),
              /ai_employee\.ownerOnly/u,
            );
            await assert.rejects(
              admin.connect().then(async (client) => {
                try {
                  await client.query('BEGIN');
                  await client.query(
                    `SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
                            set_config('north_star.principal_id',$3,true)`,
                    [scope.tenantId, scope.environmentId, rae],
                  );
                  await client.query(
                    `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id)
                     SELECT tenant_id, environment_id, gen_random_uuid(), $1, role_id FROM platform.current_policy_roles
                      WHERE tenant_id = $2 AND role_key = 'local-demo-manager'`,
                    [buyer, scope.tenantId],
                  );
                } finally {
                  await client.query('ROLLBACK');
                  client.release();
                }
              }),
              /ai_employee\.ownPolicy/u,
              'the AI wrote a policy row',
            );
          } finally {
            await ai.revokeRole(OWNER, rae, 'local-demo-manager', null);
          }
          // The person is refused too: only the owner decides.
          await assert.rejects(
            ai.setSettings(BUYER, rae, 'recommended'),
            /ai_employee\.ownerOnly/u,
          );
        },
      );

      await t.test(
        'S1 tenant isolation: another tenant sees no AI employee and cannot act through its issuance',
        async () => {
          const employee = await ai.open(BUYER, rae, COMPANY);
          const foreign = {
            tenantId: randomUUID(),
            environmentId: randomUUID(),
          };
          assert.deepEqual(
            await asPrincipal(
              admin,
              foreign,
              buyer,
              'SELECT * FROM platform.ai_employees()',
            ),
            [],
          );
          const [mine] = await asPrincipal<{ live: boolean }>(
            admin,
            scope,
            rae,
            'SELECT platform.ai_employee_may_act($1,$2,$3) AS live',
            [employee.issuanceId, buyer, COMPANY],
          );
          assert.equal(mine?.live, true);
          const [theirs] = await asPrincipal<{ live: boolean }>(
            admin,
            foreign,
            rae,
            'SELECT platform.ai_employee_may_act($1,$2,$3) AS live',
            [employee.issuanceId, buyer, COMPANY],
          );
          assert.equal(
            theirs?.live,
            false,
            'another tenant acted through the AI account',
          );
        },
      );

      await t.test(
        'S1 off switch: a stopped AI is not issued, and a write recorded after the stop is refused in SQL',
        async () => {
          const employee = await ai.open(BUYER, rae, COMPANY);
          await ai.setState(OWNER, rae, 'stop');
          try {
            // The host path: the policy gateway asks may_act, which reads the
            // switch, on the issuance opened before the stop.
            assert.equal(
              await employee.entry.run(BUYER, (view) =>
                world.runtime.operationGateway.previewTaskEligibility(
                  view,
                  [op('purchase_order_line_create')],
                  COMPANY,
                ),
              ),
              'ineligible',
              'a stopped AI employee was still eligible on the host path',
            );
            await assert.rejects(
              ai.open(BUYER, rae, COMPANY),
              /ai_employee\.stopped/u,
              'a stopped AI employee was issued',
            );
            // In SQL, whatever the host does: an accepted write naming the
            // stopped AI is refused in its own transaction.
            await assert.rejects(
              admin.query(
                `INSERT INTO platform.trust_action_invocations
                 SELECT (jsonb_populate_record(NULL::platform.trust_action_invocations,
                   to_jsonb(i) || jsonb_build_object('invocation_id', gen_random_uuid(),
                     'delegation_id', $2::uuid, 'approving_human_id', NULL))).*
                   FROM platform.trust_action_invocations i
                  WHERE execution_principal_id = $1 AND outcome = 'SUCCEEDED' LIMIT 1`,
                [rae, employee.issuanceId],
              ),
              /ai_employee\.stopped/u,
              'a write was accepted after the off switch',
            );
          } finally {
            await ai.setState(OWNER, rae, 'resume');
          }
          await ai.open(BUYER, rae, COMPANY);
        },
      );

      await t.test(
        'S1 approvals: what the AI submits is requested by the person, who cannot approve it; an AI never decides',
        async () => {
          const employee = await ai.open(BUYER, rae, COMPANY);
          const [source] = (
            await admin.query<{ release_id: string }>(
              'SELECT release_id FROM platform.trust_action_invocations WHERE execution_principal_id = $1 LIMIT 1',
              [rae],
            )
          ).rows;
          assert.ok(source);
          const request = `INSERT INTO platform.record_move_approvals (tenant_id, environment_id, approval_id,
              approval_kind, record_type, record_id, legal_entity_id, operation_id, transition_id,
              arguments_digest, release_id, pointer_fence, decider_permission_id, decider_resource_id,
              requester_may_decide, image_digest, requested_by)
            VALUES ($1, $2, gen_random_uuid(), 'move', 'northstar.app:entity.purchase_order', gen_random_uuid(),
              $3, 'northstar.app:operation.purchase_order_release', 'northstar.app:transition.release',
              repeat('a', 64), $4, 0, 'northstar.app:permission.purchase_order_release',
              'northstar.app:entity.purchase_order', false, repeat('b', 64), $5)
            RETURNING approval_id, requested_by`;
          const values = [
            scope.tenantId,
            scope.environmentId,
            COMPANY,
            source.release_id,
            rae,
          ];
          await rolledBack(admin, async (client) => {
            await client.query(
              "SELECT set_config('north_star.ai_issuance_id', $1, true)",
              [employee.issuanceId],
            );
            const [row] = (
              await client.query<{ approval_id: string; requested_by: string }>(
                request,
                values,
              )
            ).rows;
            assert.equal(
              row?.requested_by,
              buyer,
              'the AI was recorded as requester',
            );
            await assert.rejects(
              underSavepoint(
                client,
                `UPDATE platform.record_move_approvals SET status = 'APPROVED', decided_by = $2,
                        decided_at = clock_timestamp() WHERE approval_id = $1`,
                [row.approval_id, buyer],
              ),
              /check constraint/u,
              'the person approved their own request through the AI',
            );
            await assert.rejects(
              underSavepoint(
                client,
                `UPDATE platform.record_move_approvals SET status = 'APPROVED', decided_by = $2,
                        decided_at = clock_timestamp() WHERE approval_id = $1`,
                [row.approval_id, rae],
              ),
              /ai_employee\.notADecider/u,
              'an AI employee decided an approval',
            );
            await assert.rejects(
              underSavepoint(
                client,
                `INSERT INTO platform.workflow_retry_decisions
                   (tenant_id, environment_id, run_id, fence, previous_fence, decided_by, request_id)
                 VALUES ($1, $2, gen_random_uuid(), 2, 1, $3, gen_random_uuid())`,
                [scope.tenantId, scope.environmentId, rae],
              ),
              /ai_employee\.notADecider/u,
              'an AI employee decided a workflow retry',
            );
          });
          // Without an open issuance of a live AI named, the AI requests nothing.
          await rolledBack(admin, async (client) => {
            await assert.rejects(
              client.query(request, values),
              /ai_employee\.attribution/u,
              'the AI requested without an issuance',
            );
          });
        },
      );

      await t.test(
        'S1 decision authority: an AI employee never holds staff decision authority',
        async () => {
          await rolledBack(admin, async (client) => {
            for (const principal of [buyer, rae])
              await client.query(
                'SELECT platform.set_release_approver_eligibility($1, $2, true, $3, gen_random_uuid())',
                [scope.tenantId, principal, buyer],
              );
            const authority =
              'SELECT north_star_internal.staff_require_decision_authority($1, $2, $3, $4)';
            await underSavepoint(client, authority, [
              scope.tenantId,
              scope.environmentId,
              buyer,
              COMPANY,
            ]);
            await assert.rejects(
              underSavepoint(client, authority, [
                scope.tenantId,
                scope.environmentId,
                rae,
                COMPANY,
              ]),
              /decision authority refused/u,
              'an AI employee held staff decision authority',
            );
          });
        },
      );

      await t.test(
        "S1 trust trigger: an AI named as a human on another agent's row is refused, and a write in flight holds the off switch",
        async () => {
          const employee = await ai.open(BUYER, rae, COMPANY);
          const other = randomUUID();
          const otherAgent = {
            execution_principal_id: other,
            delegated_to_principal_id: other,
            delegation_id: randomUUID(),
          };
          for (const [named, change] of [
            ['initiating human', { initiating_human_id: rae }],
            ['approving human', { approving_human_id: rae }],
            ['delegator', { delegating_principal_id: rae }],
          ] as const)
            await assert.rejects(
              admin.query(CLONE_TRUST_ROW, [
                rae,
                JSON.stringify({ ...otherAgent, ...change }),
              ]),
              /ai_employee\.attribution/u,
              `an AI employee was named as the ${named} on another agent's row`,
            );
          // A write past the trigger holds the account: a stop waits for it.
          const writer = await admin.connect();
          try {
            await writer.query('BEGIN');
            await writer.query(CLONE_TRUST_ROW, [
              rae,
              JSON.stringify({
                delegation_id: employee.issuanceId,
                approving_human_id: null,
              }),
            ]);
            await assert.rejects(
              rolledBack(admin, async (client) => {
                await client.query("SET LOCAL lock_timeout = '300ms'");
                await client.query(
                  'UPDATE platform.ai_employee_accounts SET stopped = true WHERE principal_id = $1',
                  [rae],
                );
              }),
              /lock timeout/u,
              'a stop did not wait for a write in flight',
            );
          } finally {
            await writer.query('ROLLBACK');
            writer.release();
          }
        },
      );

      await t.test(
        'S1 attribution in SQL: another company, another approving human, and an ended issuance are refused',
        async () => {
          const employee = await ai.open(BUYER, rae, COMPANY);
          const under = { delegation_id: employee.issuanceId };
          await assert.rejects(
            admin.query(CLONE_TRUST_ROW, [
              rae,
              JSON.stringify({ ...under, approving_human_id: randomUUID() }),
            ]),
            /ai_employee\.attribution/u,
            'an approving human other than the person was accepted',
          );
          const [{ inputs } = { inputs: null }] = (
            await admin.query<{ inputs: unknown }>(
              `SELECT jsonb_set(policy_inputs, '{legalEntityId}',
                        jsonb_build_object('representation', 'VALUE', 'value', $2::text)) AS inputs
                 FROM platform.trust_action_invocations
                WHERE execution_principal_id = $1 AND outcome = 'SUCCEEDED' LIMIT 1`,
              [rae, randomUUID()],
            )
          ).rows;
          await assert.rejects(
            admin.query(CLONE_TRUST_ROW, [
              rae,
              JSON.stringify({
                ...under,
                approving_human_id: null,
                policy_inputs: inputs,
              }),
            ]),
            /ai_employee\.attribution/u,
            'a write into another company was accepted',
          );
          await employee.end();
          const [after] = await asPrincipal<{ live: boolean }>(
            admin,
            scope,
            rae,
            'SELECT platform.ai_employee_may_act($1,$2,$3) AS live',
            [employee.issuanceId, buyer, COMPANY],
          );
          assert.equal(after?.live, false, 'an ended issuance may still act');
          await assert.rejects(
            admin.query(CLONE_TRUST_ROW, [
              rae,
              JSON.stringify({ ...under, approving_human_id: null }),
            ]),
            /ai_employee\.stopped/u,
            'a write was accepted under an ended issuance',
          );
        },
      );

      await t.test(
        'S1 accounts: never a staff account either way, issued only in a company of the person, and retire is final',
        async () => {
          const handle = "decode(repeat('ab', 32), 'hex')";
          await rolledBack(admin, async (client) => {
            await assert.rejects(
              underSavepoint(
                client,
                `INSERT INTO platform.staff_accounts (tenant_id, environment_id, principal_id, user_handle,
                   display_name, recovery_contact, status) VALUES ($1, $2, $3, ${handle}, 'Rae', 'rae', 'active')`,
                [scope.tenantId, scope.environmentId, rae],
              ),
              /ai_employee\.notAPerson/u,
              'an AI employee became a staff account',
            );
            const person = randomUUID();
            await client.query(
              `INSERT INTO platform.staff_accounts (tenant_id, environment_id, principal_id, user_handle,
                 display_name, recovery_contact, status) VALUES ($1, $2, $3, ${handle}, 'Pat', 'pat', 'active')`,
              [scope.tenantId, scope.environmentId, person],
            );
            await assert.rejects(
              underSavepoint(
                client,
                `INSERT INTO platform.ai_employee_accounts (tenant_id, environment_id, principal_id, display_name, created_by)
                 VALUES ($1, $2, $3, 'Pat', $4)`,
                [scope.tenantId, scope.environmentId, person, buyer],
              ),
              /ai_employee\.notAPerson/u,
              'a staff account became an AI employee',
            );
          });
          // A person whose only membership is in another company is not issued here.
          const elsewhere = randomUUID();
          const outsider = randomUUID();
          await admin.query(
            `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
             SELECT tenant_id, environment_id, gen_random_uuid(), $1, role_id, $2 FROM platform.current_policy_roles
              WHERE (tenant_id, environment_id, role_key) = ($3, $4, 'local-demo-full-release')`,
            [outsider, elsewhere, scope.tenantId, scope.environmentId],
          );
          await assert.rejects(
            asPrincipal(
              admin,
              scope,
              outsider,
              'SELECT platform.ai_employee_issue($1, $2)',
              [rae, COMPANY],
            ),
            /ai_employee\.issuanceRefused/u,
            'an AI employee was issued in a company the person does not work in',
          );
          await asPrincipal(
            admin,
            scope,
            outsider,
            'SELECT platform.ai_employee_issue($1, $2)',
            [rae, elsewhere],
          );
          // Retire: final, and it stops the issuances already open.
          const sam = await ai.create(OWNER, 'Sam');
          await ai.assignRole(OWNER, sam, 'local-demo-full-release', null);
          const working = await ai.open(BUYER, sam, COMPANY);
          await ai.setState(OWNER, sam, 'retire');
          await assert.rejects(
            ai.open(BUYER, sam, COMPANY),
            /ai_employee\.stopped/u,
          );
          await assert.rejects(
            ai.setState(OWNER, sam, 'resume'),
            /ai_employee\.unknown/u,
            'a retired AI employee was resumed',
          );
          const [retired] = await asPrincipal<{ live: boolean }>(
            admin,
            scope,
            sam,
            'SELECT platform.ai_employee_may_act($1,$2,$3) AS live',
            [working.issuanceId, buyer, COMPANY],
          );
          assert.equal(retired?.live, false, 'a retired AI employee may act');
        },
      );
    } finally {
      await admin.end();
      await world.close();
    }
  });
});
